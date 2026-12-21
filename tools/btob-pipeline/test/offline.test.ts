// API を呼ばないテスト。`npm test`
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { BudgetExceededError, Ledger, usdOf } from "../src/cost.ts";
import { loadApprovedKnowledge, missingKnowledge, parseKnowledgeFile } from "../src/knowledge.ts";
import { lintJa } from "../src/lint-ja.ts";
import { applyEdits } from "../src/edits.ts";
import { decideStatus, previousStatus, type FinalChecks } from "../src/pipeline.ts";
import { assertGeneratable, loadPlan } from "../src/plan.ts";

test("費用：article-pipeline.md §5 の標準ケース（Sonnet 5 / Opus 5.5）と一致する", () => {
  const zero = { cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const sonnet = usdOf("claude-sonnet-5", { input_tokens: 46_800, output_tokens: 13_650, web_search_requests: 6, ...zero });
  const opus = usdOf("claude-opus-5-5", { input_tokens: 31_200, output_tokens: 5_850, web_search_requests: 0, ...zero });
  assert.equal((sonnet + opus).toFixed(4), "0.5319");
});

test("費用：表にないモデルは高めの単価で計上する", () => {
  const u = { input_tokens: 1_000_000, output_tokens: 0, web_search_requests: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  assert.ok(usdOf("unknown-model", u) > usdOf("claude-opus-5-5", u));
});

test("費用ガード：使用済み＋最大見積もりが上限を超えたら止める", () => {
  const ledger = new Ledger({ hardCapUsd: 0.5, targetUsd: 0.5 });
  ledger.record({
    stage: "a", requestedModel: "claude-sonnet-5", servedModel: "claude-sonnet-5", fallback: false, stopReason: "end_turn",
    usage: { input_tokens: 100_000, output_tokens: 10_000 },
  });
  assert.equal(ledger.spentUsd.toFixed(2), "0.30");
  const call = { stage: "b", estInputTokens: 10_000, maxOutputTokens: 10_000 };
  assert.doesNotThrow(() => ledger.assertCanAfford({ ...call, model: "claude-sonnet-5", maxSearches: 0 }));
  assert.throws(() => ledger.assertCanAfford({ ...call, model: "claude-opus-5-5", maxSearches: 1 }), BudgetExceededError);
});

test("再実行：読めない run.json は失敗扱いにして作り直しを妨げない", () => {
  assert.equal(previousStatus('{"status":"hold"}'), "hold");
  assert.equal(previousStatus("{壊れた"), "failed");
  assert.equal(previousStatus('{"other":1}'), "failed");
});

test("禁止表現：第3節の主要パターンを拾い、コードブロックは無視する", () => {
  const md = [
    "# タイトル",
    "## 出展費",
    "大事なのは数字です——それが基本。",
    "それだけです。",
    "## 1. 見出し",
    "```",
    "それだけです。",
    "```",
    "必ず成果が出ます。",
    "鍵は粗利—売上ではない。",
  ].join("\n");
  const rules = lintJa(md).map((f) => `${f.line}:${f.rule}`);
  assert.deepEqual(rules, [
    "3:ダッシュ締め（——）",
    "4:言い切り強調（それだけです／これだけです）",
    "5:見出しの手打ち連番",
    "9:誇張・保証表現",
    "10:ダッシュ締め（——）",
  ]);
});

test("禁止表現：H2 直後の書き出しが3回同じなら warning", () => {
  const md = ["## A", "まず確認するのは費用です。", "## B", "まず確認するのは粗利です。", "## C", "まず確認するのは率です。"].join("\n");
  assert.equal(lintJa(md).filter((f) => f.rule === "セクションの入りが同型").length, 3);
});

test("ナレッジ：approved・reusable・approved_at ありの最新版だけを使う", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kb-"));
  const doc = (id: string, v: number, status: string, scope: string, at: string | null, body: string) =>
    `---\nid: "${id}"\nversion: ${v}\nstatus: "${status}"\nscope: "${scope}"\napproved_at: ${at ? `"${at}"` : "null"}\ntags: ["展示会"]\n---\n${body}\n`;
  await fs.writeFile(path.join(dir, "K1-v1.md"), doc("K1", 1, "approved", "reusable", "2026-12-01", "古い"));
  await fs.writeFile(path.join(dir, "K1-v2.md"), doc("K1", 2, "approved", "reusable", "2026-12-10", "新しい"));
  await fs.writeFile(path.join(dir, "K2.md"), doc("K2", 1, "approved", "this_article", "2026-12-10", "再利用不可"));
  await fs.writeFile(path.join(dir, "K3.md"), doc("K3", 1, "approved", "reusable", null, "日付なし"));
  assert.deepEqual(await loadApprovedKnowledge({ ids: [], tags: [] }, dir), []);
  const entries = await loadApprovedKnowledge({ ids: [], tags: ["展示会"] }, dir);
  assert.deepEqual(entries.map((e) => [e.id, e.version, e.body]), [["K1", 2, "新しい"]]);
  assert.deepEqual(await loadApprovedKnowledge({ ids: [], tags: ["別タグ"] }, dir), []);
  assert.deepEqual(await loadApprovedKnowledge({ ids: [], tags: [] }, path.join(dir, "none")), []);
  // id 指定はタグより優先し、指定外の id は混ぜない
  await fs.writeFile(path.join(dir, "K4.md"), doc("K4", 1, "approved", "reusable", "2026-12-10", "同じタグ"));
  const byId = await loadApprovedKnowledge({ ids: ["K1"], tags: ["展示会"] }, dir);
  assert.deepEqual(byId.map((e) => e.id), ["K1"]);
});

test("ナレッジ：必須なのに足りなければ不足を返し、生成前に止められる", () => {
  const k1 = { id: "K1", version: 1, tags: [], body: "", file: "" };
  assert.deepEqual(missingKnowledge({ knowledge_required: true, knowledge_ids: ["K1", "K2"] }, [k1]), ["K2"]);
  assert.deepEqual(missingKnowledge({ knowledge_required: true, knowledge_ids: ["K1"] }, [k1]), []);
  assert.equal(missingKnowledge({ knowledge_required: true, knowledge_ids: [] }, []).length, 1);
  assert.deepEqual(missingKnowledge({ knowledge_required: false, knowledge_ids: ["K9"] }, []), []);
});

test("ナレッジ：drafts の形式（status=draft）は使わない", async () => {
  // drafts の実ファイルは承認で approved/ へ移るため、同じ形式の固定文字列で確かめる
  const text = ["---", 'id: "Q99"', "version: 1", 'kind: "judgment"', 'tags: ["実績"]', 'status: "draft"', 'scope: "editorial_review"', "approved_at: null", "---", "本文"].join("\n");
  assert.equal(parseKnowledgeFile(text, "Q99.md"), null);
});

test("企画：plans/ の YAML は形式どおりに読め、構成承認前は生成しない", async () => {
  const { plan } = await loadPlan("MFG-001");
  assert.equal(plan.id, "MFG-001");
  for (const status of ["outlined", "drafted", "published", "dropped"] as const) {
    assert.throws(() => assertGeneratable({ ...plan, status }), /approved_outline/);
  }
  assert.doesNotThrow(() => assertGeneratable({ ...plan, status: "approved_outline" }));
});

test("状態：保留・未検証の修正・禁止表現や出典IDの誤りを区別する", () => {
  const base = { summary: "", issues: [], questions: [], edits: [] };
  const clean: FinalChecks = { lint: [], grounding: [], numbers: { added: [], removed: [] } };
  const err = [{ rule: "x", severity: "error" as const, line: 1, text: "" }];
  assert.equal(decideStatus({ ...base, verdict: "hold" }, false, clean), "hold");
  assert.equal(decideStatus({ ...base, verdict: "pass" }, false, clean), "ready_for_review");
  assert.equal(decideStatus({ ...base, verdict: "fix" }, true, clean), "needs_attention");
  assert.equal(decideStatus({ ...base, verdict: "pass" }, false, { ...clean, lint: err }), "needs_attention");
  assert.equal(decideStatus({ ...base, verdict: "pass" }, false, { ...clean, grounding: err }), "needs_attention");
});

test("修正の適用：1か所だけ一致するものを順に当て、0か所・複数・空は当てない", () => {
  const article = "見出しA\n本文は良い。本文は良い。\n価格は$5です。\n";
  const { text, applied, failed } = applyEdits(article, [
    { find: "見出しA", replace: "見出しB" },
    { find: "見出しB\n", replace: "見出しC\n" }, // 前の修正の結果にも当たる（順に適用）
    { find: "本文は良い。", replace: "x" }, // 2か所に一致
    { find: "存在しない文", replace: "y" },
    { find: "", replace: "z" },
    { find: "$5", replace: "$$&6" }, // 置換パターンとして解釈しない
  ]);
  assert.equal(text, "見出しC\n本文は良い。本文は良い。\n価格は$$&6です。\n");
  assert.equal(applied.length, 3);
  assert.deepEqual(failed.map((f) => f.reason), ["ambiguous", "not_found", "empty_find"]);
});
