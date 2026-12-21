import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const PIPELINE_ROOT = path.resolve(here, "..");
export const REPO_ROOT = path.resolve(PIPELINE_ROOT, "..", "..");
export const PLANS_DIR = path.join(PIPELINE_ROOT, "plans");
/** 生成物の置き場所。BTOB_OUT_DIR はテストで本物の out/ を汚さないための差し替え */
export const OUT_DIR = process.env.BTOB_OUT_DIR || path.join(PIPELINE_ROOT, "out");
export const EDITORIAL_GUIDELINE = path.join(REPO_ROOT, "docs", "btob-media", "editorial-guideline.md");
export const KNOWLEDGE_APPROVED_DIR = path.join(REPO_ROOT, "docs", "btob-media", "knowledge", "approved");

/** docs/btob-media/editorial-guideline.md 第6節の割り当て */
export const MODELS = {
  writer: "claude-sonnet-5",
  reviewer: "claude-opus-5-5",
} as const;

/** USD / 100万トークン。2026-12-21 に料金ページで確認（article-pipeline.md §5） */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
  // レビューの拒否時に server-side fallback が別モデルで続けた場合の計算用
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
};

/** 表にないモデルで応答が返った場合は、高めの単価で見積もって過小計上を避ける */
export const UNKNOWN_MODEL_PRICE = { input: 10, output: 50 };

export const WEB_SEARCH_USD_PER_CALL = 0.01;

/** 調査で検索1回あたりに増える入力トークンの見積もり（費用ガード用の安全側の仮定） */
export const EST_INPUT_TOKENS_PER_SEARCH = 10_000;

export const DEFAULTS = {
  /** 1本あたりの目標（article-pipeline.md §5）。超えたら run.json と確認メモに記録する */
  // 2026-12-21 オーナー決定で $0.50 → $0.60（試作2本目の改修後が $0.606。残りを削ると出典数か検証回数が減るため）
  targetUsd: 0.6,
  /**
   * 「使用済み＋次の呼び出しの最悪値（出力が max_tokens いっぱい）」がこれを超えるなら呼ばない。
   * 最悪値で見るため目標より高く置く。レビュー1回の最悪値は約 $0.75
   */
  hardCapUsd: 1.5,
  maxSearches: 6,
  /** 自動修正は最大2回（article-pipeline.md §4） */
  maxReviewRounds: 2,
  maxTokens: { research: 16_000, write: 24_000, review: 32_000 },
  /** レビューは high だと試作1回目で $0.55（全体の約7割）かかったため medium に下げた（2026-12-21） */
  effort: { research: "medium", write: "medium", review: "medium" },
} as const;
