import fs from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { DEFAULTS, EDITORIAL_GUIDELINE, MODELS, OUT_DIR, REPO_ROOT } from "./config.ts";
import { BudgetExceededError, Ledger } from "./cost.ts";
import { loadApprovedKnowledge, type KnowledgeEntry } from "./knowledge.ts";
import { lintJa, formatFindings, type LintFinding } from "./lint-ja.ts";
import { runStage } from "./llm.ts";
import { assertGeneratable, type Plan } from "./plan.ts";
import {
  extractPrompt, researchPrompt, reviewPrompt, writePrompt,
  ReviewSchema, SourcesSchema, type Review, type Sources,
} from "./prompts.ts";

export type RunOptions = {
  hardCapUsd: number;
  targetUsd: number;
  maxReviewRounds: number;
  force: boolean;
};

/** 朝の確認で選ぶ前の状態。承認・修正依頼・保留の判断は人が行う */
export type RunStatus = "ready_for_review" | "needs_attention" | "hold" | "failed";

type RunRecord = {
  planId: string;
  planVersion: number;
  status: RunStatus;
  startedAt: string;
  finishedAt?: string;
  models: typeof MODELS;
  knowledgeUsed: Array<{ id: string; version: number }>;
  calls: Ledger["calls"];
  totalUsd: number;
  targetUsd: number;
  hardCapUsd: number;
  error?: string;
};

const STYLE_GUIDE = path.join(REPO_ROOT, ".claude", "skills", "natural-ja-writing", "SKILL.md");

async function readOptional(file: string): Promise<string> {
  try {
    return await fs.readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw err;
  }
}

const PreviousRunSchema = z.object({ status: z.string() });

/** 読めない run.json は失敗扱い（作り直しを妨げない） */
export function previousStatus(json: string): string {
  try {
    const parsed = PreviousRunSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data.status : "failed";
  } catch {
    return "failed";
  }
}

/** 記事IDと構成版ごとの作業フォルダ。同じキーの同時実行を .lock で防ぐ */
async function acquireRunDir(plan: Plan, force: boolean): Promise<{ dir: string; release: () => Promise<void> }> {
  const keyDir = path.join(OUT_DIR, `${plan.id}-v${plan.version}`);
  await fs.mkdir(keyDir, { recursive: true });
  const lock = path.join(keyDir, ".lock");
  try {
    await fs.writeFile(lock, String(process.pid), { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`${plan.id} v${plan.version} は実行中です（${lock}）。前回が異常終了した場合だけ、このファイルを消してください。`);
    }
    throw err;
  }
  const release = () => fs.rm(lock, { force: true });
  try {
    if (!force) {
      for (const entry of await fs.readdir(keyDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const prev = await readOptional(path.join(keyDir, entry.name, "run.json"));
        if (prev && previousStatus(prev) !== "failed") {
          throw new Error(`${plan.id} v${plan.version} は生成済みです（${entry.name}）。作り直すときは --force を付けてください。`);
        }
      }
    }
    const dir = path.join(keyDir, new Date().toISOString().replace(/[:.]/g, "-"));
    await fs.mkdir(dir);
    return { dir, release };
  } catch (err) {
    await release();
    throw err;
  }
}

export async function runPipeline(plan: Plan, opts: RunOptions, log: (msg: string) => void): Promise<{ dir: string; status: RunStatus }> {
  assertGeneratable(plan);
  const knowledge = await loadApprovedKnowledge(plan.knowledge_tags);
  if (plan.knowledge_required && knowledge.length === 0) {
    // 検索の前に止める（費用ゼロ）。著者の経験を推測で埋めない
    throw new Error(`${plan.id} は承認済みナレッジが必要ですが、該当するものがありません。knowledge/approved/ に承認済みの要約を置いてから実行してください。`);
  }
  const guideline = await fs.readFile(EDITORIAL_GUIDELINE, "utf8");
  const styleGuide = await readOptional(STYLE_GUIDE);

  const { dir, release } = await acquireRunDir(plan, opts.force);
  const ledger = new Ledger({ hardCapUsd: opts.hardCapUsd, targetUsd: opts.targetUsd });
  const record: RunRecord = {
    planId: plan.id,
    planVersion: plan.version,
    status: "failed",
    startedAt: new Date().toISOString(),
    models: MODELS,
    knowledgeUsed: knowledge.map((k) => ({ id: k.id, version: k.version })),
    calls: ledger.calls,
    totalUsd: 0,
    targetUsd: opts.targetUsd,
    hardCapUsd: opts.hardCapUsd,
  };
  const write = (name: string, body: string) => fs.writeFile(path.join(dir, name), body, "utf8");

  try {
    const client = new Anthropic();
    const maxSearches = plan.max_searches ?? DEFAULTS.maxSearches;

    log("調査（Web検索）…");
    const research = await runStage(client, ledger, {
      stage: "research",
      model: MODELS.writer,
      ...researchPrompt(plan, maxSearches),
      maxTokens: DEFAULTS.maxTokens.research,
      effort: DEFAULTS.effort.research,
      maxSearches,
    });
    await write("research.md", research.text);

    log("出典の整理…");
    const extracted = await runStage(client, ledger, {
      stage: "extract",
      model: MODELS.writer,
      ...extractPrompt(research.text, research.searchResults),
      maxTokens: DEFAULTS.maxTokens.extract,
      effort: "low",
      format: betaZodOutputFormat(SourcesSchema),
    });
    const sources = keepReturnedUrls(SourcesSchema.parse(extracted.parsed), research.searchResults);
    await write("sources.json", JSON.stringify(sources, null, 2));

    log("執筆…");
    const draft = await runStage(client, ledger, {
      stage: "write",
      model: MODELS.writer,
      ...writePrompt(plan, guideline, styleGuide, sources, knowledge),
      maxTokens: DEFAULTS.maxTokens.write,
      effort: DEFAULTS.effort.write,
    });
    await write("draft.md", draft.text);

    let article = draft.text;
    const reviews: Review[] = [];
    let unverifiedFix = false;
    let stoppedByBudget = false;
    for (let round = 1; round <= opts.maxReviewRounds; round++) {
      log(`レビュー ${round} 回目…`);
      const lint = lintJa(article);
      let res;
      try {
        res = await runStage(client, ledger, {
          stage: `review-${round}`,
          model: MODELS.reviewer,
          ...reviewPrompt(plan, guideline, sources, knowledge, article, lint, round),
          maxTokens: DEFAULTS.maxTokens.review,
          effort: DEFAULTS.effort.review,
          format: betaZodOutputFormat(ReviewSchema),
          serverFallback: true,
        });
      } catch (err) {
        // 2回目以降が上限で呼べないときは、直前の修正版を未検証のまま人に回す
        if (round > 1 && err instanceof BudgetExceededError) {
          log(err.message);
          stoppedByBudget = true;
          break;
        }
        throw err;
      }
      const review = ReviewSchema.parse(res.parsed);
      reviews.push(review);
      if (review.verdict !== "fix") break;
      if (!review.revised_article) {
        // 修正版が返らなければ直せていないので、人に戻す
        review.verdict = "hold";
        review.summary += "（修正版が返らなかったため保留）";
        break;
      }
      article = review.revised_article;
      unverifiedFix = true;
    }
    if (reviews.at(-1)?.verdict !== "fix") unverifiedFix = false;
    await write("article.md", article);

    const finalLint = lintJa(article);
    const last = reviews.at(-1)!;
    record.status = decideStatus(last, unverifiedFix, finalLint);
    record.totalUsd = ledger.spentUsd;
    await write("review.md", morningMemo(plan, record, reviews, finalLint, sources, knowledge, unverifiedFix, stoppedByBudget));
    return { dir, status: record.status };
  } catch (err) {
    record.error = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    record.totalUsd = ledger.spentUsd;
    record.finishedAt = new Date().toISOString();
    await write("run.json", JSON.stringify(record, null, 2));
    await release();
  }
}

/** 検索で実際に返った URL 以外の出典は捨てる（モデルが URL を作ることへの備え） */
export function keepReturnedUrls(sources: Sources, returned: Array<{ url: string }>): Sources {
  const allowed = new Set(returned.map((r) => r.url));
  const kept = sources.sources.filter((s) => allowed.has(s.url));
  const dropped = sources.sources.filter((s) => !allowed.has(s.url));
  return {
    sources: kept,
    open_questions: [
      ...sources.open_questions,
      ...dropped.map((s) => `出典URLが検索結果に見つからないため除外：${s.supports}（${s.url}）`),
    ],
  };
}

export function decideStatus(last: Review, unverifiedFix: boolean, finalLint: LintFinding[]): RunStatus {
  if (last.verdict === "hold") return "hold";
  if (unverifiedFix || finalLint.some((f) => f.severity === "error")) return "needs_attention";
  if (last.issues.some((i) => i.severity === "critical")) return "needs_attention";
  return "ready_for_review";
}

const STATUS_LABEL: Record<RunStatus, string> = {
  ready_for_review: "確認待ち",
  needs_attention: "要注意（下の指摘を先に確認）",
  hold: "保留",
  failed: "失敗",
};

function morningMemo(
  plan: Plan,
  record: RunRecord,
  reviews: Review[],
  finalLint: LintFinding[],
  sources: Sources,
  knowledge: KnowledgeEntry[],
  unverifiedFix: boolean,
  stoppedByBudget: boolean,
): string {
  const last = reviews.at(-1)!;
  const overTarget = record.totalUsd > record.targetUsd;
  const why = stoppedByBudget ? "費用の上限に近づいたため" : "自動修正が上限の回数に達したため";
  const lines = [
    `# 朝の確認メモ｜${plan.id} v${plan.version}「${plan.query}」`,
    "",
    `**${STATUS_LABEL[record.status]}**　${last.summary}`,
    unverifiedFix ? `\n${why}、最後の修正はレビューで再検証していません。draft.md との差分を確認してください。` : "",
    "",
    `読者：${plan.reader}`,
    `読後にできること：${plan.goal}`,
    "",
    "## 確認したいこと",
    ...(last.questions.length ? last.questions.map((q) => `- ${q}`) : ["- なし"]),
    "",
    "## 指摘と対応",
    ...reviews.flatMap((r, i) => [
      `### レビュー ${i + 1} 回目（${r.verdict}）`,
      ...(r.issues.length ? r.issues.map((x) => `- [${x.severity}] ${x.heading}：${x.problem} → ${x.fix}`) : ["- 指摘なし"]),
    ]),
    "",
    "## 禁止表現の機械チェック（最終版）",
    formatFindings(finalLint),
    "",
    "## 出典",
    ...(sources.sources.length ? sources.sources.map((s) => `- [${s.id}] ${s.publisher}「${s.title}」${s.primary ? "（一次資料）" : ""} ${s.url}`) : ["- なし"]),
    ...(sources.open_questions.length ? ["", "確認できなかった点：", ...sources.open_questions.map((q) => `- ${q}`)] : []),
    "",
    "## 使用した知識",
    ...(knowledge.length ? knowledge.map((k) => `- ${k.id} v${k.version}`) : ["- なし"]),
    "",
    "## 費用",
    `合計 $${record.totalUsd.toFixed(4)}（目標 $${record.targetUsd.toFixed(2)}${overTarget ? "を超過" : "以内"}）`,
    ...record.calls.map((c) =>
      `- ${c.stage}：${c.servedModel}${c.fallback ? "（フォールバック）" : ""} 入力 ${c.usage.input_tokens.toLocaleString()} ／ 出力 ${c.usage.output_tokens.toLocaleString()} ／ 検索 ${c.usage.web_search_requests} → $${c.usd.toFixed(4)}`),
    "",
    "## ファイル",
    "- article.md：確認対象の最終版",
    "- draft.md：執筆直後の初稿（差分確認用）",
    "- research.md / sources.json：調査メモと出典",
    "- run.json：実行記録",
  ];
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n") + "\n";
}
