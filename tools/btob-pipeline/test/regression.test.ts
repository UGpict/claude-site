import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test, type TestContext } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { OUT_DIR } from "../src/config.ts";
import { checkGrounding, numberDiff } from "../src/grounding.ts";
import { exitCode, runPipeline } from "../src/pipeline.ts";
import type { Plan } from "../src/plan.ts";

// テストプロセスから実際の通知先へは送信しない。
delete process.env.BTOB_NOTIFY_WEBHOOK;

const plan: Plan = {
  id: "CHECK-001", version: 1, status: "approved_outline", reader: "営業", query: "展示会",
  goal: "判断", outline: ["費用"], cta: "試算", knowledge_required: false,
  knowledge_ids: [], knowledge_tags: [], max_searches: 0,
};
const opts = { hardCapUsd: 1.5, targetUsd: 0.6, maxReviewRounds: 2, force: false };
const pass = { verdict: "pass", issues: [], questions: [], summary: "OK", edits: [] };
const draft = (text: string) => ({ content: [{ type: "text", text }] });
const research = (url?: string, cited_text = "一次資料") => ({
  content: [
    { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://a.example", title: "a" }] },
    { type: "text", text: "調査", citations: url ? [
      { type: "web_search_result_location", url, cited_text, title: "a" },
    ] : [] },
  ],
});

async function simulate(t: TestContext, replies: unknown[], searches = 0) {
  const id = "CHECK-" + process.pid + Date.now() + Math.floor(Math.random() * 10000);
  const key = path.join(OUT_DIR, id + "-v1");
  t.after(() => fs.rm(key, { recursive: true, force: true }));
  const client = { beta: { messages: {
    countTokens: async () => ({ input_tokens: 100 }),
    stream: () => ({ finalMessage: async () => {
      assert.ok(replies.length, "想定外の呼び出し");
      return { model: "claude-sonnet-5", stop_reason: "end_turn",
        usage: { input_tokens: 100, output_tokens: 20 }, content: [], ...Object(replies.shift()) };
    } }),
  } } } as unknown as Anthropic;
  const result = await runPipeline({ ...plan, id, max_searches: searches }, opts, () => {}, { client });
  assert.equal(replies.length, 0);
  const record = JSON.parse(await fs.readFile(path.join(result.dir, "run.json"), "utf8"));
  assert.equal(record.status, result.status);
  assert.deepEqual(record.knowledgeUsed, []);
  await fs.access(path.join(result.dir, "review.md"));
  await assert.rejects(fs.access(path.join(key, ".lock")), { code: "ENOENT" });
  return result.status;
}

for (const [label, reply] of [
  ["引用なし", research()], ["URL不一致", research("https://b.example")],
  ["原文なし", research("https://a.example", "  ")],
] as const) {
  test(label + "なら執筆前に保留", async t => {
    assert.equal(await simulate(t, [reply], 1), "hold");
  });
}

test("原文がある調査はレビューへ進む", async t => {
  assert.equal(await simulate(t, [research("https://a.example"), draft("本文です [S1]。"), { parsed_output: pass }], 1), "ready_for_review");
});
test("検索なしの仮定は生成できる", async t => {
  assert.equal(await simulate(t, [draft("仮に10件とする。"), { parsed_output: pass }]), "ready_for_review");
});
test("空、空白、見出しだけの初稿はレビュー前に保留", async t => {
  for (const s of ["", "  ", "# タイトル\n\n## 小見出し"]) assert.equal(await simulate(t, [draft(s)]), "hold");
});
test("修正で本文が全削除される場合は保留", async t => {
  const fix = { ...pass, verdict: "fix", edits: [{ find: "本文", replace: "" }] };
  assert.equal(await simulate(t, [draft("# 題\n本文"), { parsed_output: fix }]), "hold");
});
test("自社の実績は仮定扱いにしない。前の文の仮定や出典も流用しない", async t => {
  const s = "自社の受注は120件です。";
  for (const before of ["", "仮に2件とする。", "10件[S1]。"]) {
    assert.equal(checkGrounding(before + s, ["S1"]).length, 1);
  }
  assert.equal(await simulate(t, [draft(s), { parsed_output: pass }]), "needs_attention");
});
test("見積と受注の件数の交換は再レビューpassでも要注意", async t => {
  const a = "仮に見積20件、受注2件とする。";
  const b = "仮に見積2件、受注20件とする。";
  assert.ok(numberDiff(a, b).added.length);
  assert.deepEqual(numberDiff(a, a), { added: [], removed: [] });
  const fix = { ...pass, verdict: "fix", edits: [{ find: a, replace: b }] };
  assert.equal(await simulate(t, [draft(a), { parsed_output: fix }, { parsed_output: pass }]), "needs_attention");
});
test("事前停止は費用ゼロで一度だけ通知", async t => {
  const logs = t.mock.method(console, "error", () => {});
  await assert.rejects(runPipeline({ ...plan, knowledge_required: true }, opts, () => {}), /不足/);
  assert.equal(logs.mock.callCount(), 1);
  assert.match(String(logs.mock.calls[0]?.arguments[0]), /preflight[\s\S]*0\.0000/);
});
test("確認待ちだけが生成成功", () => {
  assert.deepEqual([exitCode("ready_for_review"), exitCode("needs_attention"), exitCode("hold"), exitCode("failed")], [0,3,4,1]);
});
