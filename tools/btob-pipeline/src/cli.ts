import fs from "node:fs/promises";
import { parseArgs } from "node:util";
import { DEFAULTS, EDITORIAL_GUIDELINE, MODELS } from "./config.ts";
import { BudgetExceededError } from "./cost.ts";
import { loadApprovedKnowledge, missingKnowledge } from "./knowledge.ts";
import { notifyFailure } from "./notify.ts";
import { runPipeline, exitCode } from "./pipeline.ts";
import { loadPlan } from "./plan.ts";
import { researchPrompt } from "./prompts.ts";

const USAGE = `使い方:
  npm run generate -- <企画ID または plans/xxx.yaml> [オプション]

オプション:
  --dry-run              API を呼ばず、企画の検査と入力の確認だけ行う
  --hard-cap <USD>       1本あたりの上限。超えそうなら次の呼び出しをしない（既定 ${DEFAULTS.hardCapUsd}）
  --target <USD>         1本あたりの目標。超えたら確認メモに記録（既定 ${DEFAULTS.targetUsd}）
  --review-rounds <n>    レビュー（自動修正）の最大回数（既定 ${DEFAULTS.maxReviewRounds}）
  --force                生成済みでも作り直す`;

function positiveNumber(name: string, raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} には正の数を指定してください（${raw}）`);
  return n;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean", default: false },
      "hard-cap": { type: "string" },
      target: { type: "string" },
      "review-rounds": { type: "string" },
      force: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const target = positionals[0];
  if (values.help || positionals.length !== 1 || !target) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }

  const { plan, file } = await loadPlan(target).catch(async (err) => {
    if (!values["dry-run"]) {
      await notifyFailure({ planId: target, stage: "loadPlan", spentUsd: 0,
        message: "企画を読み込めません。ファイルの場所と形式を確認してください。" });
    }
    throw err;
  });
  const hardCapUsd = positiveNumber("hard-cap", values["hard-cap"], DEFAULTS.hardCapUsd);
  const targetUsd = positiveNumber("target", values.target, DEFAULTS.targetUsd);
  const maxReviewRounds = positiveNumber("review-rounds", values["review-rounds"], DEFAULTS.maxReviewRounds);
  if (!Number.isInteger(maxReviewRounds)) throw new Error("--review-rounds には1以上の整数を指定してください");
  if (targetUsd > hardCapUsd) throw new Error("--target は --hard-cap 以下にしてください");

  if (values["dry-run"]) {
    const knowledge = await loadApprovedKnowledge({ ids: plan.knowledge_ids, tags: plan.knowledge_tags });
    const missing = missingKnowledge(plan, knowledge);
    const guideline = await fs.readFile(EDITORIAL_GUIDELINE, "utf8");
    const research = researchPrompt(plan, plan.max_searches ?? DEFAULTS.maxSearches);
    console.log([
      `企画: ${plan.id} v${plan.version}（${file}）`,
      `状態: ${plan.status}${plan.status === "approved_outline" ? "" : " → 生成するには approved_outline への変更が必要"}`,
      `承認済みナレッジ: ${knowledge.length} 件${knowledge.length ? `（${knowledge.map((k) => `${k.id} v${k.version}`).join("、")}）` : ""}`,
      ...(missing.length ? [`不足: ${missing.join("、")} → 生成時はここで止まる`] : []),
      `編集方針: ${guideline.length.toLocaleString()} 文字`,
      `モデル: 作成 ${MODELS.writer} ／ レビュー ${MODELS.reviewer}`,
      `上限: $${hardCapUsd} ／ 目標: $${targetUsd} ／ レビュー最大 ${maxReviewRounds} 回`,
      "",
      "--- 調査プロンプト ---",
      research.prompt,
    ].join("\n"));
    return 0;
  }

  const started = Date.now();
  const { dir, status } = await runPipeline(plan, { hardCapUsd, targetUsd, maxReviewRounds, force: values.force }, (m) =>
    console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s] ${m}`));
  console.log(`\n完了: ${status}\n確認メモ: ${dir}\\review.md`);
  return exitCode(status);
}

main().then(
  (code) => process.exit(code),
  (err) => {
    const prefix = err instanceof BudgetExceededError ? "費用上限で停止" : "エラー";
    console.error(`${prefix}: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  },
);
