import { PRICES, UNKNOWN_MODEL_PRICE, WEB_SEARCH_USD_PER_CALL } from "./config.ts";

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
};

export type CallRecord = {
  stage: string;
  requestedModel: string;
  servedModel: string;
  fallback: boolean;
  stopReason: string | null;
  usage: Required<Pick<Usage, "input_tokens" | "output_tokens">> & {
    cache_creation_input_tokens: number;
    cache_read_input_tokens: number;
    web_search_requests: number;
  };
  usd: number;
};

export function priceOf(model: string) {
  return PRICES[model] ?? UNKNOWN_MODEL_PRICE;
}

/** キャッシュ書き込みは5分TTLの1.25倍、読み込みは安全側で0.1倍として計算する */
export function usdOf(model: string, u: CallRecord["usage"]): number {
  const p = priceOf(model);
  const input =
    u.input_tokens * p.input +
    u.cache_creation_input_tokens * p.input * 1.25 +
    u.cache_read_input_tokens * p.input * 0.1;
  return (input + u.output_tokens * p.output) / 1e6 + u.web_search_requests * WEB_SEARCH_USD_PER_CALL;
}

export function normalizeUsage(u: Usage): CallRecord["usage"] {
  return {
    input_tokens: u.input_tokens,
    output_tokens: u.output_tokens,
    cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
    web_search_requests: u.server_tool_use?.web_search_requests ?? 0,
  };
}

export class BudgetExceededError extends Error {}

export class Ledger {
  readonly calls: CallRecord[] = [];
  readonly hardCapUsd: number;
  readonly targetUsd: number;

  constructor(opts: { hardCapUsd: number; targetUsd: number }) {
    this.hardCapUsd = opts.hardCapUsd;
    this.targetUsd = opts.targetUsd;
  }

  get spentUsd(): number {
    return this.calls.reduce((sum, c) => sum + c.usd, 0);
  }

  /** 呼び出し前に、使用済み＋入力見積もり＋出力上限＋検索上限が上限内か確かめる */
  assertCanAfford(c: { stage: string; model: string; estInputTokens: number; maxOutputTokens: number; maxSearches: number; fallbackModels?: string[] }): void {
    const worst = Math.max(...[c.model, ...(c.fallbackModels ?? [])].map((model) => {
      const p = priceOf(model);
      return (c.estInputTokens * p.input + c.maxOutputTokens * p.output) / 1e6;
    })) + c.maxSearches * WEB_SEARCH_USD_PER_CALL;
    const total = this.spentUsd + worst;
    if (total > this.hardCapUsd) {
      throw new BudgetExceededError(
        `${c.stage}: 最悪で $${total.toFixed(3)}（使用済み $${this.spentUsd.toFixed(3)} ＋ この呼び出し最大 $${worst.toFixed(3)}）となり、上限 $${this.hardCapUsd.toFixed(2)} を超えるため実行しません。`,
      );
    }
  }

  /**
   * 応答の usage から費用を計上する。サーバー側フォールバックが起きた応答は、
   * usage 全体を応答したモデルの単価で計算する（拒否したモデル分との按分はしない近似）
   */
  record(c: Omit<CallRecord, "usage" | "usd"> & { usage: Usage }): CallRecord {
    const usage = normalizeUsage(c.usage);
    const rec: CallRecord = { ...c, usage, usd: usdOf(c.servedModel, usage) };
    this.calls.push(rec);
    return rec;
  }
}
