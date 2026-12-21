// 中断テスト用の偽クライアントと企画（API は呼ばない）
import type Anthropic from "@anthropic-ai/sdk";
import type { Plan } from "../../src/plan.ts";

export const testPlan: Plan = {
  id: "TST-001",
  version: 1,
  status: "approved_outline",
  reader: "テスト読者",
  query: "テスト",
  goal: "テスト",
  outline: ["見出し"],
  knowledge_required: false,
  knowledge_tags: [],
  knowledge_ids: [],
  cta: "テスト",
  max_searches: 1,
};

const usage = { input_tokens: 1_000, output_tokens: 100, server_tool_use: { web_search_requests: 1 } };

export const researchReply = {
  model: "claude-sonnet-5",
  stop_reason: "end_turn",
  content: [
    { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://a.example/", title: "A", page_age: null }] },
    {
      type: "text",
      text: "事実。",
      citations: [{ type: "web_search_result_location", url: "https://a.example/", title: "A", cited_text: "原文", encrypted_index: "" }],
    },
  ],
  usage,
};

export const writeReply = { model: "claude-sonnet-5", stop_reason: "end_turn", content: [{ type: "text", text: "# 記事\n\n本文。\n" }], usage };

export const reviewPassReply = {
  model: "claude-opus-5-5",
  stop_reason: "end_turn",
  content: [{ type: "text", text: "{}" }],
  parsed_output: { verdict: "pass", summary: "問題なし", issues: [], questions: [], edits: [] },
  usage,
};

/** 返答を順に返す。関数を入れると、その回はそれを実行する（強制終了の再現に使う） */
export function fakeClient(replies: Array<unknown | (() => never)>): Anthropic {
  return {
    beta: {
      messages: {
        countTokens: async () => ({ input_tokens: 1_000 }),
        stream: () => {
          const reply = replies.shift();
          if (reply === undefined) throw new Error("想定より多く呼ばれた");
          return { finalMessage: async () => (typeof reply === "function" ? (reply as () => never)() : reply) };
        },
      },
    },
  } as unknown as Anthropic;
}
