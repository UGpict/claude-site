// runStage の制御を偽クライアントで確かめる（API は呼ばない）
import assert from "node:assert/strict";
import { test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { BudgetExceededError, Ledger } from "../src/cost.ts";
import { runStage, StageError, type StageOptions } from "../src/llm.ts";
import { RetryExhaustedError } from "../src/retry.ts";

type FakeMessage = {
  model: string;
  stop_reason: string;
  stop_details?: { category: string } | null;
  content: unknown[];
  usage: { input_tokens: number; output_tokens: number; server_tool_use?: { web_search_requests: number } };
  parsed_output?: unknown;
};

/** 返答の代わりに Error を入れると、その回は失敗する */
function fakeClient(replies: Array<FakeMessage | Error>) {
  const sent: Array<{ messages: unknown[]; tools?: unknown }> = [];
  const client = {
    beta: {
      messages: {
        countTokens: async () => ({ input_tokens: 1_000 }),
        stream: (params: { messages: unknown[]; tools?: unknown }) => {
          sent.push(structuredClone({ messages: params.messages, tools: params.tools }));
          const reply = replies.shift();
          if (!reply) throw new Error("想定より多く呼ばれた");
          return { finalMessage: async () => { if (reply instanceof Error) throw reply; return reply; } };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, sent };
}

const noWait: StageOptions = { retryDeps: { sleep: async () => {}, random: () => 0 } };
const base = { stage: "t", model: "claude-sonnet-5", system: "s", prompt: "p", maxTokens: 1_000, effort: "low" as const };

test("pause_turn は履歴に応答を足して再開し、本文・検索結果・引用・費用を全ターン分集める", async () => {
  const search = (url: string) => ({
    type: "web_search_tool_result",
    content: [{ type: "web_search_result", url, title: url, page_age: null }],
  });
  const cite = (text: string, url: string) => ({
    type: "text", text, citations: [{ type: "web_search_result_location", url, title: url, cited_text: `原文 ${url}`, encrypted_index: "" }],
  });
  const { client, sent } = fakeClient([
    { model: "claude-sonnet-5", stop_reason: "pause_turn", content: [search("https://a.example/"), cite("前半。", "https://a.example/")], usage: { input_tokens: 2_000, output_tokens: 100, server_tool_use: { web_search_requests: 1 } } },
    { model: "claude-sonnet-5", stop_reason: "end_turn", content: [search("https://b.example/"), { type: "text", text: "完了" }], usage: { input_tokens: 3_000, output_tokens: 200, server_tool_use: { web_search_requests: 1 } } },
  ]);
  const ledger = new Ledger({ hardCapUsd: 1, targetUsd: 0.5 });
  const res = await runStage(client, ledger, { ...base, maxSearches: 2 }, noWait);
  assert.equal(res.text, "前半。完了");
  assert.deepEqual(res.search.results.map((r) => r.url), ["https://a.example/", "https://b.example/"]);
  assert.deepEqual(res.citations.map((c) => c.citedText), ["原文 https://a.example/"]);
  assert.equal(res.raw.length, 2);
  assert.equal(sent[1]?.messages.length, 2, "2回目は user＋assistant の履歴で送る");
  assert.equal(ledger.calls.length, 2);
  assert.equal(ledger.spentUsd.toFixed(4), ((5_000 * 2 + 300 * 10) / 1e6 + 0.02).toFixed(4));
});

test("検索ツールは結果がそのまま返る基本版（web_search_20250305）を使う", async () => {
  const { client, sent } = fakeClient([{ model: "claude-sonnet-5", stop_reason: "end_turn", content: [], usage: { input_tokens: 1, output_tokens: 1 } }]);
  await runStage(client, new Ledger({ hardCapUsd: 1, targetUsd: 0.5 }), { ...base, maxSearches: 3 }, noWait);
  assert.deepEqual((sent[0]?.tools as Array<{ type: string; max_uses: number }>).map((t) => [t.type, t.max_uses]), [["web_search_20250305", 3]]);
});

test("API の一時エラー（529）は再試行し、費用は成功した回だけ計上する", async () => {
  const ok: FakeMessage = { model: "claude-sonnet-5", stop_reason: "end_turn", content: [{ type: "text", text: "ok" }], usage: { input_tokens: 100, output_tokens: 10 } };
  const { client, sent } = fakeClient([Anthropic.APIError.generate(529, undefined, "overloaded", new Headers()), ok]);
  const ledger = new Ledger({ hardCapUsd: 1, targetUsd: 0.5 });
  const res = await runStage(client, ledger, base, noWait);
  assert.equal(res.text, "ok");
  assert.equal(sent.length, 2);
  assert.equal(ledger.calls.length, 1);
});

test("一時エラーが3回続いたら RetryExhaustedError で止まる", async () => {
  const err = () => new Anthropic.APIConnectionError({ message: "reset" });
  const { client, sent } = fakeClient([err(), err(), err()]);
  await assert.rejects(runStage(client, new Ledger({ hardCapUsd: 1, targetUsd: 0.5 }), base, noWait), RetryExhaustedError);
  assert.equal(sent.length, 3);
});

test("拒否と出力切れは止めて、費用だけは記録する", async () => {
  for (const [stop_reason, pattern] of [["refusal", /拒否/], ["max_tokens", /途中で切れ/]] as const) {
    const { client } = fakeClient([{ model: "claude-sonnet-5", stop_reason, stop_details: null, content: [], usage: { input_tokens: 10, output_tokens: 10 } }]);
    const ledger = new Ledger({ hardCapUsd: 1, targetUsd: 0.5 });
    await assert.rejects(runStage(client, ledger, base), (e: unknown) => e instanceof StageError && pattern.test(e.message));
    assert.equal(ledger.calls.length, 1);
  }
});

test("構造化出力を指定したのに読み取れなければ止める", async () => {
  const { client } = fakeClient([{ model: "claude-sonnet-5", stop_reason: "end_turn", content: [], usage: { input_tokens: 10, output_tokens: 10 }, parsed_output: null }]);
  const format = { type: "json_schema", schema: {} } as unknown as NonNullable<Parameters<typeof runStage>[2]["format"]>;
  await assert.rejects(runStage(client, new Ledger({ hardCapUsd: 1, targetUsd: 0.5 }), { ...base, format }), /構造化出力/);
});

test("サーバー側フォールバックで別モデルが応答したら、そのモデルの単価で記録する", async () => {
  const { client } = fakeClient([{
    model: "claude-opus-5",
    stop_reason: "end_turn",
    content: [{ type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "claude-opus-5" } }, { type: "text", text: "ok" }],
    usage: { input_tokens: 1_000_000, output_tokens: 0 },
  }]);
  const ledger = new Ledger({ hardCapUsd: 100, targetUsd: 0.5 });
  const res = await runStage(client, ledger, { ...base, model: "claude-opus-5-5", serverFallback: true });
  assert.equal(res.servedModel, "claude-opus-5");
  assert.equal(ledger.calls[0]?.fallback, true);
  assert.equal(ledger.calls[0]?.usd, 5);
});

test("上限を超えそうなら1回も呼ばない", async () => {
  const { client, sent } = fakeClient([]);
  await assert.rejects(runStage(client, new Ledger({ hardCapUsd: 0.001, targetUsd: 0.001 }), base), /上限/);
  assert.equal(sent.length, 0);
});

test("代替モデルの見積額が上限超過なら送信しない", async () => {
  const { client, sent } = fakeClient([]);
  const ledger = new Ledger({ hardCapUsd: 0.65, targetUsd: 0.6 });
  await assert.rejects(runStage(client, ledger, {
    ...base, model: "claude-opus-5-5", maxTokens: 32_000, serverFallback: true,
  }), BudgetExceededError);
  assert.equal(sent.length, 0);
});

test("検索再開時に残り1検索の入力と検索代を確保できなければ停止", async () => {
  const { client, sent } = fakeClient([{
    model: base.model, stop_reason: "pause_turn", content: [],
    usage: { input_tokens: 20_000, output_tokens: 100, server_tool_use: { web_search_requests: 1 } },
  }]);
  const ledger = new Ledger({ hardCapUsd: 0.11, targetUsd: 0.1 });
  await assert.rejects(runStage(client, ledger, { ...base, maxSearches: 2 }), BudgetExceededError);
  assert.equal(sent.length, 1);
  assert.equal(ledger.calls.length, 1);
});

test("実費超過時は最終応答の費用を記録して停止", async () => {
  const { client } = fakeClient([{
    model: base.model, stop_reason: "end_turn", content: [],
    usage: { input_tokens: 100_000, output_tokens: 100 },
  }]);
  const ledger = new Ledger({ hardCapUsd: 0.1, targetUsd: 0.1 });
  await assert.rejects(runStage(client, ledger, base), BudgetExceededError);
  assert.ok(ledger.spentUsd > ledger.hardCapUsd);
});
