import Anthropic from "@anthropic-ai/sdk";
import { EST_INPUT_TOKENS_PER_SEARCH } from "./config.ts";
import { BudgetExceededError, type Ledger } from "./cost.ts";
import { collectCitations, collectSearchOutcome, type Citation, type SearchOutcome } from "./grounding.ts";
import { DEFAULT_RETRY, withRetry, type RetryDeps, type RetryPolicy } from "./retry.ts";

type StreamParams = Parameters<Anthropic["beta"]["messages"]["stream"]>[0];
type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export type StageRequest = {
  stage: string;
  model: string;
  system: string;
  prompt: string;
  maxTokens: number;
  effort: Effort;
  /** web_search を使う場合の上限回数。0 なら検索ツールを渡さない */
  maxSearches?: number;
  format?: NonNullable<NonNullable<StreamParams["output_config"]>["format"]>;
  /** 拒否時にサーバー側で別モデルが続ける（Opus 5.5 の既定） */
  serverFallback?: boolean;
};

export type StageResult = {
  text: string;
  parsed: unknown;
  servedModel: string;
  search: SearchOutcome;
  citations: Citation[];
  /** 調査用に保存する、全ターンの応答ブロック */
  raw: Anthropic.Beta.BetaContentBlock[][];
};

export type StageOptions = { retry?: RetryPolicy; retryDeps?: Partial<RetryDeps> };

/** 再試行しても結果が変わらない失敗（拒否・出力切れなど） */
export class StageError extends Error {}

const MAX_PAUSE_RESUMES = 5;

/**
 * 検索は基本版（web_search_20250305）を使う。新しい版は検索をコード実行の中で行うため、
 * 結果と引用がコード実行の出力に入り、出典として取り出せない（MFG-001 の初回で空振りした原因）。
 */
function searchTool(maxSearches: number): StreamParams["tools"] {
  if (maxSearches <= 0) return undefined;
  return [{
    type: "web_search_20250305",
    name: "web_search",
    max_uses: maxSearches,
    user_location: { type: "approximate", country: "JP", timezone: "Asia/Tokyo" },
  }];
}

export async function runStage(client: Anthropic, ledger: Ledger, req: StageRequest, opts: StageOptions = {}): Promise<StageResult> {
  const policy = opts.retry ?? DEFAULT_RETRY;
  const maxSearches = req.maxSearches ?? 0;
  const tools = searchTool(maxSearches);
  const fallbackModels = req.serverFallback ? ["claude-opus-5"] : [];
  let remaining = maxSearches;
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: req.prompt }];
  const betas = req.serverFallback ? ["server-side-fallback-2026-07-01"] : undefined;

  const counted = await withRetry(`${req.stage}（トークン見積もり）`,
    () => client.beta.messages.countTokens({ model: req.model, system: req.system, messages, tools, betas }),
    policy, opts.retryDeps);
  let estInput = counted.input_tokens;

  let final: (Anthropic.Beta.BetaMessage & { parsed_output?: unknown }) | undefined;
  const search: SearchOutcome = { results: [], errors: [] };
  const citations: Citation[] = [];
  const raw: StageResult["raw"] = [];
  let fallback = false;

  for (let resume = 0; resume <= MAX_PAUSE_RESUMES; resume++) {
    ledger.assertCanAfford({
      stage: req.stage,
      model: req.model,
      estInputTokens: estInput + remaining * EST_INPUT_TOKENS_PER_SEARCH,
      fallbackModels,
      maxOutputTokens: req.maxTokens,
      maxSearches: remaining,
    });
    // 失敗した呼び出しは応答が完成していないので、費用は成功した回だけを計上する
    const msg = await withRetry(req.stage, () =>
      client.beta.messages.stream({
        model: req.model,
        max_tokens: req.maxTokens,
        system: req.system,
        messages,
        tools: searchTool(remaining),
        betas,
        ...(req.serverFallback ? { fallbacks: fallbackModels.map((model) => ({ model })) } : {}),
        output_config: { effort: req.effort, ...(req.format ? { format: req.format } : {}) },
      }).finalMessage(), policy, opts.retryDeps);
    fallback ||= msg.content.some((b) => b.type === "fallback");
    ledger.record({
      stage: req.stage,
      requestedModel: req.model,
      servedModel: msg.model,
      fallback,
      stopReason: msg.stop_reason,
      usage: msg.usage,
    });
    if (ledger.spentUsd > ledger.hardCapUsd) {
      throw new BudgetExceededError("応答の実費が見積上限を超えたため、後続の処理を停止します");
    }
    remaining = Math.max(0, remaining - (msg.usage.server_tool_use?.web_search_requests ?? 0));
    raw.push(msg.content);
    collectSearchOutcome(msg.content, search);
    collectCitations(msg.content, citations);
    final = msg;
    if (msg.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: msg.content });
    // 再開時の入力は、直前の入力に直前の応答を足したものになる
    estInput = msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0)
      + (msg.usage.cache_creation_input_tokens ?? 0) + msg.usage.output_tokens;
  }

  if (!final) throw new StageError(`${req.stage}: 応答がありません`);
  switch (final.stop_reason) {
    case "end_turn":
    case "stop_sequence":
      break;
    case "refusal":
      throw new StageError(`${req.stage}: モデルが応答を拒否しました（${final.stop_details?.category ?? "分類なし"}）`);
    case "max_tokens":
      throw new StageError(`${req.stage}: max_tokens（${req.maxTokens}）に達して出力が途中で切れました`);
    case "pause_turn":
      throw new StageError(`${req.stage}: ${MAX_PAUSE_RESUMES}回再開しても処理が終わりませんでした`);
    default:
      throw new StageError(`${req.stage}: 想定外の stop_reason=${final.stop_reason}`);
  }

  // 再開をまたいだ場合も、全ターンの本文をつなげる
  const text = raw.flat()
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  if (req.format && final.parsed_output == null) {
    throw new StageError(`${req.stage}: 構造化出力を読み取れませんでした`);
  }
  return { text, parsed: final.parsed_output ?? null, servedModel: final.model, search, citations, raw };
}
