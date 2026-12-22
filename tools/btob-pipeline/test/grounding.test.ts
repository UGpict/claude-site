// 出典まわりの機械処理のテスト（API は呼ばない）
import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import {
  buildSources, checkGrounding, collectCitations, collectSearchOutcome, jstDate, numberDiff,
  parseOpenQuestions, searchFailureKind, type Citation, type SearchOutcome,
} from "../src/grounding.ts";

type Block = Anthropic.Beta.BetaContentBlock;
const blocks = (x: unknown[]) => x as Block[];

const searchResult = (urls: string[]) => ({
  type: "web_search_tool_result",
  tool_use_id: "t",
  content: urls.map((url) => ({ type: "web_search_result", url, title: `title ${url}`, page_age: null, encrypted_content: "" })),
});
const cited = (text: string, url: string, citedText: string) => ({
  type: "text",
  text,
  citations: [{ type: "web_search_result_location", url, title: `title ${url}`, cited_text: citedText, encrypted_index: "" }],
});

test("検索結果と引用を集め、URL ごとに原文つきの出典にまとめる", () => {
  const content = blocks([
    searchResult(["https://a.go.jp/x", "https://b.example/y"]),
    cited("小間料は1小間あたり40万円。", "https://a.go.jp/x", "1小間 400,000円（税別）"),
    cited("申込締切は6月末。", "https://a.go.jp/x", "申込締切 6月30日"),
    cited("検索結果にない引用", "https://not-returned.example/", "x"),
    { type: "text", text: "\n## 確認できなかった点\n- 成約率の業界平均\n- 来場者の属性\n" },
  ]);
  const outcome: SearchOutcome = { results: [], errors: [] };
  const citations: Citation[] = [];
  collectSearchOutcome(content, outcome);
  collectCitations(content, citations);
  const text = content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const s = buildSources(citations, outcome, text, "2026-12-21");

  assert.equal(outcome.results.length, 2);
  assert.deepEqual(s.sources.map((x) => [x.id, x.publisher, x.quotes.length, x.accessed]), [["S1", "a.go.jp", 2, "2026-12-21"]]);
  assert.deepEqual(s.sources[0]?.quotes, ["1小間 400,000円（税別）", "申込締切 6月30日"]);
  assert.deepEqual(s.openQuestions, ["成約率の業界平均", "来場者の属性"]);
});

test("検索の失敗を、一時エラー（再試行）と空振り（停止）に分ける", () => {
  const outcome = (errors: string[], urls: string[] = []): SearchOutcome => ({ results: urls.map((url) => ({ url, title: "", pageAge: null })), errors });
  assert.equal(searchFailureKind(outcome([], ["https://a"])), "ok");
  assert.equal(searchFailureKind(outcome(["unavailable", "too_many_requests"])), "transient");
  assert.equal(searchFailureKind(outcome(["max_uses_exceeded"])), "empty");
  assert.equal(searchFailureKind(outcome([])), "empty");

  const errs: SearchOutcome = { results: [], errors: [] };
  collectSearchOutcome(blocks([{ type: "web_search_tool_result", tool_use_id: "t", content: { type: "web_search_tool_result_error", error_code: "unavailable" } }]), errs);
  assert.deepEqual(errs.errors, ["unavailable"]);
});

test("確認できなかった点：見出しがなければ空、次の見出しで止まる", () => {
  assert.deepEqual(parseOpenQuestions("本文だけ"), []);
  assert.deepEqual(parseOpenQuestions("## 確認できなかった点\n- A\n・B\n## 次\n- C"), ["A", "B"]);
});

test("出典チェック：一覧にない [S数字] は error、出典も仮定もない数値は warning", () => {
  const md = [
    "# t",
    "",
    "展示会の来場者は3万人だった [S1]。",
    "",
    "主催者によると出展社は500社 [S9]。",
    "",
    "平均の成約率は12%と言われる。",
    "",
    "仮に粗利を50万円とすると、必要受注数は4件になる。",
    "",
    "| 成約率 | 必要商談数 |",
    "| 10% | 40件 |",
    "",
    "```",
    "100件",
    "```",
  ].join("\n");
  const rules = checkGrounding(md, ["S1"]).map((f) => `${f.line}:${f.rule}`);
  assert.deepEqual(rules, ["5:出典一覧にない出典ID", "7:出典のない数値"]);
});

test("数値の差分：修正で増えた・消えた数値を出す（出典IDの数字は数えない）", () => {
  const draft = "出展費は190万円。必要受注数は3.8件 [S1]。";
  const final = "出展費は200万円。必要受注数は3.8件 [S2]。";
  assert.deepEqual(numberDiff(draft, final), { added: ["200万円"], removed: ["190万円"] });
});

test("確認日は日本時間の日付", () => {
  assert.equal(jstDate(new Date("2026-12-20T15:30:00Z")), "2026-12-21");
});

test("出典チェック：言い直し・単位の言い方・計算の文は拾わず、新しい値は拾う", () => {
  const lines = [
    "総額は出展料の2.5〜5倍とされる[S1]。受注率20〜35%が目安とされる[S1]。", // 1 出典つき
    "2.5〜5倍とする資料の差は前提の違いによる。初期値の受注率20〜35%を除く。", // 2 同じ値の言い直し
    "計算の起点は1件あたりの粗利である。どの時点を1件とカウントするかを決める。", // 3 単位の言い方
    "仮に受注20件とする。", // 4 仮定
    "必要な商談は67件（20件÷30%）になる。", // 5 計算
    "切り上げた67件から計算すると670枚になる。", // 6 新しい値 670枚 → 拾う
    "自社の受注は1件だった。", // 7 「1件」でも数量の主張 → 拾う
    "受注率は35%である。", // 8 範囲の一部だけ → 拾う
  ];
  const md = lines.join("\n\n");
  const flagged = checkGrounding(md, ["S1"]).map((f) => lines.indexOf(f.text) + 1);
  assert.deepEqual(flagged, [6, 7, 8]);
});
