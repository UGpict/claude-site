import Anthropic from "@anthropic-ai/sdk";
import { EST_INPUT_TOKENS_PER_SEARCH } from "./config.ts";
import type { Ledger } from "./cost.ts";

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
  searchResults: Array<{ url: string; title: string }>;
};

export class StageError extends Error {}

const MAX_PAUSE_RESUMES = 5;

export async function runStage(client: Anthropic, ledger: Ledger, req: StageRequest): Promise<StageResult> {
  const maxSearches = req.maxSearches ?? 0;
  const tools: StreamParams["tools"] = maxSearches > 0
    ? [{
        type: "web_search_20260318",
        name: "web_search",
        max_uses: maxSearches,
        user_location: { type: "approximate", country: "JP", timezone: "Asia/Tokyo" },
      }]
    : undefined;
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: req.prompt }];
  const betas = req.serverFallback ? ["server-side-fallback-2026-07-01"] : undefined;

  const counted = await client.beta.messages.countTokens({ model: req.model, system: req.system, messages, tools, betas });
  let estInput = counted.input_tokens + maxSearches * EST_INPUT_TOKENS_PER_SEARCH;

  let final: (Anthropic.Beta.BetaMessage & { parsed_output?: unknown }) | undefined;
  const searchResults: StageResult["searchResults"] = [];
  let fallback = false;

  for (let attempt = 0; attempt <= MAX_PAUSE_RESUMES; attempt++) {
    ledger.assertCanAfford({
      stage: req.stage,
      model: req.model,
      estInputTokens: estInput,
      maxOutputTokens: req.maxTokens,
      maxSearches: attempt === 0 ? maxSearches : 0,
    });
    const stream = client.beta.messages.stream({
      model: req.model,
      max_tokens: req.maxTokens,
      system: req.system,
      messages,
      tools,
      betas,
      ...(req.serverFallback ? { fallbacks: "default" as const } : {}),
      output_config: { effort: req.effort, ...(req.format ? { format: req.format } : {}) },
    });
    const msg = await stream.finalMessage();
    fallback ||= msg.content.some((b) => b.type === "fallback");
    ledger.record({
      stage: req.stage,
      requestedModel: req.model,
      servedModel: msg.model,
      fallback,
      stopReason: msg.stop_reason,
      usage: msg.usage,
    });
    collectSearchResults(msg.content, searchResults);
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

  const text = final.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  if (req.format && final.parsed_output == null) {
    throw new StageError(`${req.stage}: 構造化出力を読み取れませんでした`);
  }
  return { text, parsed: final.parsed_output ?? null, servedModel: final.model, searchResults };
}

/** 成功した検索結果の URL だけを集める（エラー時の content は配列ではなくオブジェクト） */
function collectSearchResults(content: Anthropic.Beta.BetaContentBlock[], into: StageResult["searchResults"]): void {
  for (const block of content) {
    if (block.type !== "web_search_tool_result" || !Array.isArray(block.content)) continue;
    for (const r of block.content) {
      if (r.type === "web_search_result" && !into.some((x) => x.url === r.url)) {
        into.push({ url: r.url, title: r.title });
      }
    }
  }
}
