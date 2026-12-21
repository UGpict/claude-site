import fs from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { DEFAULTS, EDITORIAL_GUIDELINE, MODELS, OUT_DIR, REPO_ROOT } from "./config.ts";
import { BudgetExceededError, Ledger } from "./cost.ts";
import {
  buildSources, checkGrounding, formatGrounding, hasArticleBody, jstDate, numberDiff, searchFailureKind,
  type GroundingFinding, type Sources,
} from "./grounding.ts";
import { loadApprovedKnowledge, missingKnowledge, type KnowledgeEntry } from "./knowledge.ts";
import { lintJa, formatFindings, type LintFinding } from "./lint-ja.ts";
import { runStage, type StageOptions, type StageResult } from "./llm.ts";
import { notifyFailure } from "./notify.ts";
import { assertGeneratable, type Plan } from "./plan.ts";
import { applyEdits, type FailedEdit } from "./edits.ts";
import { researchPrompt, reviewPrompt, writePrompt, ReviewSchema, type Review } from "./prompts.ts";
import { TransientError, withRetry } from "./retry.ts";

export type RunOptions = {
  hardCapUsd: number;
  targetUsd: number;
  maxReviewRounds: number;
  force: boolean;
};

/** 朝の確認で選ぶ前の状態。承認・修正依頼・保留の判断は人が行う */
export type RunStatus = "ready_for_review" | "needs_attention" | "hold" | "failed" | "running";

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
  stage?: string;
  error?: string;
};

/** 検索で根拠を1件も得られなかった。再試行しても同じなので人に戻す */
export class GroundingError extends Error {}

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

/** プロセスが生きているか。権限がなくて調べられない（EPERM）ときは生きているとみなす */
export function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

export class LockHeldError extends Error {}

/**
 * ロックを取る。持ち主のプロセスが死んでいれば（強制終了などで後始末が走らなかった）引き継ぐ。
 * PID が別のプロセスに再利用されていると生きているとみなして止まる（安全側）。
 */
export async function acquireLock(lock: string, isAlive = isProcessAlive): Promise<{ takenOverFrom?: number }> {
  try {
    await fs.writeFile(lock, String(process.pid), { flag: "wx" });
    return {};
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
  const owner = Number((await readOptional(lock)).trim());
  if (isAlive(owner)) throw new LockHeldError(`実行中です（${lock}、PID ${owner}）`);
  await fs.unlink(lock).catch(() => {});
  // 消してから取り直す。同時に引き継ごうとした別プロセスがいれば、ここで EEXIST になって止まる
  try {
    await fs.writeFile(lock, String(process.pid), { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new LockHeldError(`実行中です（${lock}）`);
    throw err;
  }
  return { takenOverFrom: owner };
}

export type StaleRun = { dir: string; spentUsd: number; stage: string };

/** 途中で止まった実行（run.json が running のまま）を failed に直し、一覧で返す */
export async function closeStaleRuns(keyDir: string): Promise<StaleRun[]> {
  const stale: StaleRun[] = [];
  for (const entry of await fs.readdir(keyDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(keyDir, entry.name, "run.json");
    const prev = await readOptional(file);
    if (!prev || previousStatus(prev) !== "running") continue;
    const rec = JSON.parse(prev) as Partial<RunRecord>;
    rec.status = "failed";
    rec.error = `中断（${rec.stage ?? "不明"} の途中でプロセスが終了。次回実行時に検出）`;
    await fs.writeFile(file, JSON.stringify(rec, null, 2), "utf8");
    stale.push({ dir: path.join(keyDir, entry.name), spentUsd: rec.totalUsd ?? 0, stage: rec.stage ?? "不明" });
  }
  return stale;
}

/** 記事IDと構成版ごとの作業フォルダ。同じキーの同時実行を .lock で防ぐ */
async function acquireRunDir(plan: Plan, force: boolean, log: (msg: string) => void): Promise<{ dir: string; release: () => Promise<void> }> {
  const keyDir = path.join(OUT_DIR, `${plan.id}-v${plan.version}`);
  await fs.mkdir(keyDir, { recursive: true });
  const lock = path.join(keyDir, ".lock");
  let takenOverFrom: number | undefined;
  try {
    ({ takenOverFrom } = await acquireLock(lock));
  } catch (err) {
    if (err instanceof LockHeldError) throw new Error(`${plan.id} v${plan.version} は${err.message}。`);
    throw err;
  }
  const release = () => fs.rm(lock, { force: true });
  try {
    if (takenOverFrom !== undefined) {
      log(`前回の実行（PID ${takenOverFrom || "不明"}）が後始末をせずに終わっていたため、ロックを引き継ぎました。`);
      for (const st of await closeStaleRuns(keyDir)) {
        log(`中断していた実行を失敗として記録：${path.basename(st.dir)}（${st.stage} の途中、記録済みの費用 $${st.spentUsd.toFixed(4)}）`);
        await notifyFailure({
          planId: plan.id,
          planVersion: plan.version,
          stage: st.stage,
          message: "前回の実行が途中で終了していました（次回実行時に検出）",
          runDir: st.dir,
          spentUsd: st.spentUsd,
        });
      }
    }
    if (!force) {
      for (const entry of await fs.readdir(keyDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const prev = await readOptional(path.join(keyDir, entry.name, "run.json"));
        // running はロックを持つ自分以外に動いている実行がないので、中断の跡として扱う
        if (prev && !["failed", "running"].includes(previousStatus(prev))) {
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

export type PipelineDeps = { client?: Anthropic; stage?: StageOptions };

export function exitCode(status: RunStatus): number {
  // running は完走後に返らないが、型を網羅するため失敗と同じ扱いにする
  const codes: Record<RunStatus, number> = { ready_for_review: 0, needs_attention: 3, hold: 4, failed: 1, running: 1 };
  return codes[status];
}

export async function runPipeline(
  plan: Plan,
  opts: RunOptions,
  log: (msg: string) => void,
  deps: PipelineDeps = {},
): Promise<{ dir: string; status: RunStatus }> {
  const prepare = async () => {
    assertGeneratable(plan);
    const knowledge = await loadApprovedKnowledge({ ids: plan.knowledge_ids, tags: plan.knowledge_tags });
    const missing = missingKnowledge(plan, knowledge);
    if (missing.length > 0) {
      // 検索の前に止める（費用ゼロ）。著者の経験を推測で埋めない
      throw new Error(`${plan.id} は承認済みナレッジが必要ですが、不足しています：${missing.join("、")}。knowledge/approved/ に承認済みの要約を置いてから実行してください。`);
    }
    const guideline = await fs.readFile(EDITORIAL_GUIDELINE, "utf8");
    const styleGuide = await readOptional(STYLE_GUIDE);

    const { dir, release } = await acquireRunDir(plan, opts.force, log);
    return { knowledge, guideline, styleGuide, dir, release };
  };
  const { knowledge, guideline, styleGuide, dir, release } = await prepare().catch(async (err) => {
    await notifyFailure({ planId: plan.id, planVersion: plan.version, stage: "preflight",
      message: err instanceof Error ? err.message : String(err), spentUsd: 0 });
    throw err;
  });
  const ledger = new Ledger({ hardCapUsd: opts.hardCapUsd, targetUsd: opts.targetUsd });
  const record: RunRecord = {
    planId: plan.id,
    planVersion: plan.version,
    status: "running",
    startedAt: new Date().toISOString(),
    models: MODELS,
    knowledgeUsed: knowledge.map((k) => ({ id: k.id, version: k.version })),
    calls: ledger.calls,
    totalUsd: 0,
    targetUsd: opts.targetUsd,
    hardCapUsd: opts.hardCapUsd,
  };
  const write = (name: string, body: string) => fs.writeFile(path.join(dir, name), body, "utf8");
  const saveRaw = (stage: string, res: StageResult) => write(`raw-${stage}.json`, JSON.stringify(res.raw, null, 2));
  // 強制終了では finally が走らないため、API を1回呼ぶたびに run.json を書いて費用の記録を残す
  const checkpoint = async () => {
    record.totalUsd = ledger.spentUsd;
    await write("run.json", JSON.stringify(record, null, 2));
  };
  const stageOpts: StageOptions = {
    ...deps.stage,
    retryDeps: {
      ...deps.stage?.retryDeps,
      onRetry: ({ label, attempt, delayMs, error }) =>
        log(`${label}: 一時的な失敗（${error instanceof Error ? error.message : String(error)}）。${(delayMs / 1000).toFixed(1)}秒後に再試行 ${attempt}回目`),
    },
  };

  try {
    await checkpoint();
    // SDK 側の自動再試行は切り、再試行は withRetry に一本化する（二重に回さない）
    const client = deps.client ?? new Anthropic({ maxRetries: 0 });
    const maxSearches = plan.max_searches ?? DEFAULTS.maxSearches;
    // 呼ぶ前にも書く（中断時に、どの工程で止まったかを残す）
    const callStage = async (req: Parameters<typeof runStage>[2]) => {
      await checkpoint();
      try {
        return await runStage(client, ledger, req, stageOpts);
      } finally {
        await checkpoint();
      }
    };

    record.stage = "research";
    const hold = async (reason: string) => {
      await write("review.md", `# 保留｜${plan.id} v${plan.version}\n\n${reason}\n`);
      record.status = "hold";
      record.error = reason;
      log(reason);
      return { dir, status: record.status };
    };
    let sources: Sources = { sources: [], openQuestions: [] };
    let researchText = "";
    if (maxSearches > 0) {
      log("調査（Web検索）…");
      // 検索ツールが一時エラーで全滅したときは、調査をやり直す（API 自体の失敗は runStage 内で再試行済み）
      const research = await withRetry("research", async () => {
        const res = await callStage({
          stage: "research",
          model: MODELS.writer,
          ...researchPrompt(plan, maxSearches),
          maxTokens: DEFAULTS.maxTokens.research,
          effort: DEFAULTS.effort.research,
          maxSearches,
        });
        await saveRaw("research", res);
        const kind = searchFailureKind(res.search);
        if (kind === "transient") throw new TransientError(`検索ツールが一時エラーを返しました（${res.search.errors.join(", ")}）`);
        if (kind === "empty") {
          throw new GroundingError(`検索結果を1件も得られませんでした${res.search.errors.length ? `（${res.search.errors.join(", ")}）` : ""}。検索語か企画を見直してください。`);
        }
        return res;
      }, stageOpts.retry, stageOpts.retryDeps);
      researchText = research.text;
      sources = buildSources(research.citations, research.search, research.text, jstDate());
      log(`検索結果 ${research.search.results.length} 件、引用 ${research.citations.length} 件 → 出典 ${sources.sources.length} 件`);
    } else {
      log("この企画は検索なし（一般式と仮定だけで書く）");
    }
    await write("research.md", researchText || "（検索なしの企画）");
    await write("sources.json", JSON.stringify(sources, null, 2));
    if (maxSearches > 0 && !sources.sources.length) {
      return await hold("検索結果と照合できた原文引用がありません。出典を確認してください。");
    }
    const sourceIds = sources.sources.map((s) => s.id);

    record.stage = "write";
    log("執筆…");
    const draft = await callStage({
      stage: "write",
      model: MODELS.writer,
      ...writePrompt(plan, guideline, styleGuide, sources, knowledge),
      maxTokens: DEFAULTS.maxTokens.write,
      effort: DEFAULTS.effort.write,
    });
    await write("draft.md", draft.text);

    if (!hasArticleBody(draft.text)) return await hold("初稿に本文がありません。");
    let article = draft.text;
    const reviews: Review[] = [];
    let unverifiedFix = false;
    let stoppedByBudget = false;
    const failedEdits: (FailedEdit & { round: number })[] = [];
    for (let round = 1; round <= opts.maxReviewRounds; round++) {
      record.stage = `review-${round}`;
      log(`レビュー ${round} 回目…`);
      let res;
      try {
        res = await callStage({
          stage: `review-${round}`,
          model: MODELS.reviewer,
          ...reviewPrompt(plan, guideline, sources, knowledge, article, lintJa(article), checkGrounding(article, sourceIds), round),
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
      const result = applyEdits(article, review.edits);
      failedEdits.push(...result.failed.map((f) => ({ ...f, round })));
      if (result.applied.length === 0) {
        // 1件も当てられなければ直せていないので、人に戻す
        review.verdict = "hold";
        review.summary += "（修正箇所を本文に当てられなかったため保留）";
        break;
      }
      if (!hasArticleBody(result.text)) return await hold("変更後の本文が空になるため修正を中止しました。");
      article = result.text;
      unverifiedFix = true;
    }
    if (reviews.at(-1)?.verdict !== "fix") unverifiedFix = false;
    await write("article.md", article);

    record.stage = "finalize";
    const last = reviews.at(-1);
    if (!last) throw new Error("レビュー結果がありません");
    const checks: FinalChecks = {
      lint: lintJa(article),
      grounding: checkGrounding(article, sourceIds),
      numbers: numberDiff(draft.text, article),
    };
    record.status = decideStatus(last, unverifiedFix, checks);
    record.totalUsd = ledger.spentUsd;
    await write("review.md", morningMemo({ plan, record, reviews, checks, sources, knowledge, unverifiedFix, stoppedByBudget, failedEdits }));
    return { dir, status: record.status };
  } catch (err) {
    record.status = "failed";
    record.error = err instanceof Error ? err.message : String(err);
    await notifyFailure({
      planId: plan.id,
      planVersion: plan.version,
      stage: record.stage ?? "start",
      message: record.error,
      runDir: dir,
      spentUsd: ledger.spentUsd,
    });
    throw err;
  } finally {
    record.totalUsd = ledger.spentUsd;
    record.finishedAt = new Date().toISOString();
    // run.json が書けなくてもロックは必ず外す（残ると以後の実行がすべて止まる）
    try {
      await write("run.json", JSON.stringify(record, null, 2));
    } finally {
      await release();
    }
  }
}

export type FinalChecks = {
  lint: LintFinding[];
  grounding: GroundingFinding[];
  numbers: { added: string[]; removed: string[] };
};

export function decideStatus(last: Review, unverifiedFix: boolean, checks: FinalChecks): RunStatus {
  if (last.verdict === "hold") return "hold";
  if (checks.numbers.added.length || checks.numbers.removed.length || checks.grounding.length) return "needs_attention";
  if (unverifiedFix) return "needs_attention";
  if (checks.lint.some((f) => f.severity === "error")) return "needs_attention";
  if (last.issues.some((i) => i.severity === "critical")) return "needs_attention";
  return "ready_for_review";
}

const STATUS_LABEL: Record<RunStatus, string> = {
  ready_for_review: "確認待ち",
  needs_attention: "要注意（下の指摘を先に確認）",
  hold: "保留",
  failed: "失敗",
  running: "実行中",
};

const EDIT_FAIL_LABEL: Record<FailedEdit["reason"], string> = {
  not_found: "該当なし",
  ambiguous: "複数か所に一致",
  empty_find: "置き換え前が空",
};

function morningMemo(m: {
  plan: Plan;
  record: RunRecord;
  reviews: Review[];
  checks: FinalChecks;
  sources: Sources;
  knowledge: KnowledgeEntry[];
  unverifiedFix: boolean;
  stoppedByBudget: boolean;
  failedEdits: (FailedEdit & { round: number })[];
}): string {
  const { plan, record, reviews, checks, sources, knowledge } = m;
  const last = reviews.at(-1);
  const overTarget = record.totalUsd > record.targetUsd;
  const why = m.stoppedByBudget ? "費用の上限に近づいたため" : "自動修正が上限の回数に達したため";
  const { added, removed } = checks.numbers;
  const lines = [
    `# 朝の確認メモ｜${plan.id} v${plan.version}「${plan.query}」`,
    "",
    `**${STATUS_LABEL[record.status]}**　${last?.summary ?? ""}`,
    m.unverifiedFix ? `\n${why}、最後の修正はレビューで再検証していません。draft.md との差分を確認してください。` : "",
    "",
    `読者：${plan.reader}`,
    `読後にできること：${plan.goal}`,
    "",
    "## 確認したいこと",
    ...(last?.questions.length ? last.questions.map((q) => `- ${q}`) : ["- なし"]),
    "",
    "## 指摘と対応",
    ...reviews.flatMap((r, i) => [
      `### レビュー ${i + 1} 回目（${r.verdict}）`,
      ...(r.issues.length ? r.issues.map((x) => `- [${x.severity}] ${x.heading}：${x.problem} → ${x.fix}`) : ["- 指摘なし"]),
    ]),
    ...(m.failedEdits.length
      ? [
          "",
          "## 本文に当てられなかった修正",
          "レビューが示した置き換え前の文が本文に1か所だけ見つからず、適用していません。必要なら手で直してください。",
          ...m.failedEdits.map((f) => `- ${f.round}回目（${EDIT_FAIL_LABEL[f.reason]}）「${f.find}」→「${f.replace}」`),
        ]
      : []),
    "",
    "## 機械チェック（最終版）",
    formatFindings(checks.lint),
    formatGrounding(checks.grounding),
    added.length || removed.length
      ? `初稿から変わった数値：追加 ${added.join("、") || "なし"} ／ 削除 ${removed.join("、") || "なし"}`
      : "初稿から変わった数値：なし",
    "",
    "## 出典",
    ...(sources.sources.length
      ? sources.sources.map((s) => `- [${s.id}] ${s.publisher}「${s.title}」${s.url}（確認日 ${s.accessed}、原文の引用 ${s.quotes.length} 件）`)
      : ["- なし"]),
    ...(sources.openQuestions.length ? ["", "確認できなかった点：", ...sources.openQuestions.map((q) => `- ${q}`)] : []),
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
    "- research.md / sources.json：調査メモと出典（sources.json の quotes は API が返した原文）",
    "- raw-research.json：検索の生の応答（調査用）",
    "- run.json：実行記録",
  ];
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n") + "\n";
}
