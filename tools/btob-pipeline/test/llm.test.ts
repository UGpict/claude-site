// runStage の制御を偽クライアントで確かめる（API は呼ばない）
import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { Ledger } from "../src/cost.ts";
import { runStage, StageError } from "../src/llm.ts";

type FakeMessage = {
  model: string;
  stop_reason: string;
  stop_details?: { category: string } | null;
  content: unknown[];
  usage: { input_tokens: number; output_tokens: number; server_tool_use?: { web_search_requests: number } };
  parsed_output?: unknown;
};

function fakeClient(replies: FakeMessage[]) {
  const sent: unknown[] = [];
  const client = {
    beta: {
      messages: {
        countTokens: async () => ({ input_tokens: 1_000 }),
        stream: (params: { messages: unknown[] }) => {
          sent.push(structuredClone(params.messages));
          const reply = replies.shift();
          if (!reply) throw new Error("想定より多く呼ばれた");
          return { finalMessage: async () => reply };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, sent };
}

const base = { stage: "t", model: "claude-sonnet-5", system: "s", prompt: "p", maxTokens: 1_000, effort: "low" as const };

test("pause_turn は履歴に応答を足して再開し、検索結果と費用を全回分集める", async () => {
  const search = (url: string) => ({
    type: "web_search_tool_result",
    content: [{ type: "web_search_result", url, title: url }],
  });
  const { client, sent } = fakeClient([
    { model: "claude-sonnet-5", stop_reason: "pause_turn", content: [search("https://a.example/")], usage: { input_tokens: 2_000, output_tokens: 100, server_tool_use: { web_search_requests: 1 } } },
    { model: "claude-sonnet-5", stop_reason: "end_turn", content: [search("https://b.example/"), { type: "text", text: "完了" }], usage: { input_tokens: 3_000, output_tokens: 200, server_tool_use: { web_search_requests: 1 } } },
  ]);
  const ledger = new Ledger({ hardCapUsd: 1, targetUsd: 0.5 });
  const res = await runStage(client, ledger, { ...base, maxSearches: 2 });
  assert.equal(res.text, "完了");
  assert.deepEqual(res.searchResults.map((r) => r.url), ["https://a.example/", "https://b.example/"]);
  assert.equal((sent[1] as unknown[]).length, 2, "2回目は user＋assistant の履歴で送る");
  assert.equal(ledger.calls.length, 2);
  assert.equal(ledger.spentUsd.toFixed(4), ((5_000 * 2 + 300 * 10) / 1e6 + 0.02).toFixed(4));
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
