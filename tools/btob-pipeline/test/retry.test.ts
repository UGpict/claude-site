// 再試行・ジッター・通知のテスト（待ち時間と乱数は差し替えて実時間を使わない）
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { notifyFailure } from "../src/notify.ts";
import { backoffMs, DEFAULT_RETRY, isTransient, RetryExhaustedError, TransientError, withRetry } from "../src/retry.ts";

const apiError = (status: number, headers: Record<string, string> = {}) =>
  Anthropic.APIError.generate(status, undefined, `HTTP ${status}`, new Headers(headers));

function recorder() {
  const waits: number[] = [];
  return { waits, deps: { sleep: async (ms: number) => void waits.push(ms), random: () => 0.5 } };
}

test("一時的な失敗は2回まで再試行し、3回目で成功すれば結果を返す", async () => {
  const { waits, deps } = recorder();
  let calls = 0;
  const result = await withRetry("t", async () => {
    calls++;
    if (calls < 3) throw apiError(529);
    return "ok";
  }, DEFAULT_RETRY, deps);
  assert.equal(result, "ok");
  assert.equal(calls, 3);
  assert.deepEqual(waits, [1_500, 3_000]);
});

test("2回再試行しても失敗したら RetryExhaustedError で止まり、それ以上は試さない", async () => {
  const { waits, deps } = recorder();
  let calls = 0;
  await assert.rejects(
    withRetry("research", async () => {
      calls++;
      throw new Anthropic.APIConnectionError({ message: "socket hang up" });
    }, DEFAULT_RETRY, deps),
    (e: unknown) => e instanceof RetryExhaustedError && e.attempts === 3 && /2回再試行/.test(e.message),
  );
  assert.equal(calls, 3);
  assert.equal(waits.length, 2);
});

test("認証エラーや入力不正は再試行しない", async () => {
  for (const status of [400, 401, 403, 404]) {
    const { waits, deps } = recorder();
    let calls = 0;
    await assert.rejects(withRetry("t", async () => {
      calls++;
      throw apiError(status);
    }, DEFAULT_RETRY, deps));
    assert.equal(calls, 1, `HTTP ${status}`);
    assert.equal(waits.length, 0);
  }
});

test("再試行の対象：429・5xx・接続エラー・TransientError。使い切った後は対象外", () => {
  assert.equal(isTransient(apiError(429)), true);
  assert.equal(isTransient(apiError(500)), true);
  assert.equal(isTransient(apiError(529)), true);
  assert.equal(isTransient(new Anthropic.APIConnectionError({ message: "x" })), true);
  assert.equal(isTransient(new TransientError("search unavailable")), true);
  assert.equal(isTransient(new RetryExhaustedError("x", 3)), false);
  assert.equal(isTransient(new Error("refusal")), false);
});

test("ジッター：n回目の待ちは base×2^(n-1) の半分〜全部、上限あり", () => {
  const p = DEFAULT_RETRY;
  assert.equal(backoffMs(1, p, null, () => 0), 1_000);
  assert.equal(backoffMs(1, p, null, () => 1), 2_000);
  assert.equal(backoffMs(2, p, null, () => 0), 2_000);
  assert.equal(backoffMs(2, p, null, () => 1), 4_000);
  assert.equal(backoffMs(10, p, null, () => 1), p.maxDelayMs);
});

test("ジッター：retry-after があればそれより短く待たない", () => {
  assert.equal(backoffMs(1, DEFAULT_RETRY, apiError(429, { "retry-after": "7" }), () => 0), 7_000);
  assert.equal(backoffMs(1, DEFAULT_RETRY, apiError(429, { "retry-after": "999" }), () => 0), DEFAULT_RETRY.maxDelayMs);
});

test("通知：NOTICE.md を残し、webhook 未設定なら外部に送らない", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "notice-"));
  const originalFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = (async () => {
    fetched++;
    return new Response("ok");
  }) as typeof fetch;
  const originalError = console.error;
  console.error = () => {};
  try {
    await notifyFailure({ planId: "MFG-001", planVersion: 1, stage: "research", message: "検索結果0件", runDir: dir, spentUsd: 0.2 }, undefined);
    const notice = await fs.readFile(path.join(dir, "NOTICE.md"), "utf8");
    assert.match(notice, /research/);
    assert.match(notice, /検索結果0件/);
    assert.equal(fetched, 0);

    await notifyFailure({ planId: "MFG-001", planVersion: 1, stage: "write", message: "x", spentUsd: 0 }, "https://hooks.example/abc");
    assert.equal(fetched, 1);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});
