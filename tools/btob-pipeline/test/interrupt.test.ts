// 途中で止まった実行の後始末（ロックの引き継ぎ・費用の途中記録）を確かめる（API は呼ばない）
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// 本物の out/ を汚さないよう、pipeline を読み込む前に出力先を一時フォルダへ向ける
const outDir = await fs.mkdtemp(path.join(os.tmpdir(), "btob-out-"));
process.env.BTOB_OUT_DIR = outDir;
const { acquireLock, closeStaleRuns, LockHeldError, runPipeline } = await import("../src/pipeline.ts");
const { fakeClient, researchReply, reviewPassReply, testPlan, writeReply } = await import("./helpers/fake-pipeline.ts");

const here = path.dirname(fileURLToPath(import.meta.url));

test("ロック：持ち主が死んでいれば引き継ぎ、生きていれば止まる", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lock-"));
  const lock = path.join(dir, ".lock");
  assert.deepEqual(await acquireLock(lock), {});
  // 自分が持っているロックは生きている扱い
  await assert.rejects(acquireLock(lock), LockHeldError);
  await fs.writeFile(lock, "424242");
  assert.deepEqual(await acquireLock(lock, () => false), { takenOverFrom: 424242 });
  assert.equal(await fs.readFile(lock, "utf8"), String(process.pid));
  // 中身が壊れていても（PID が読めない）引き継ぐ
  await fs.writeFile(lock, "壊れた");
  assert.ok("takenOverFrom" in (await acquireLock(lock)));
});

test("中断した実行：running のままの run.json だけを failed に直す", async () => {
  const keyDir = await fs.mkdtemp(path.join(os.tmpdir(), "key-"));
  const put = async (name: string, rec: object) => {
    await fs.mkdir(path.join(keyDir, name));
    await fs.writeFile(path.join(keyDir, name, "run.json"), JSON.stringify(rec));
  };
  await put("a", { status: "running", stage: "write", totalUsd: 0.2 });
  await put("b", { status: "ready_for_review", totalUsd: 0.6 });
  const stale = await closeStaleRuns(keyDir);
  assert.deepEqual(stale.map((s) => [path.basename(s.dir), s.stage, s.spentUsd]), [["a", "write", 0.2]]);
  const a = JSON.parse(await fs.readFile(path.join(keyDir, "a", "run.json"), "utf8"));
  assert.equal(a.status, "failed");
  assert.match(a.error, /中断/);
  const b = JSON.parse(await fs.readFile(path.join(keyDir, "b", "run.json"), "utf8"));
  assert.equal(b.status, "ready_for_review");
});

test("強制終了：それまでの費用が run.json に残り、次の実行がロックを引き継いで完走する", async () => {
  // 1回目：子プロセスが執筆の途中で終了する
  const child = promisify(execFile)(process.execPath, [path.join(here, "helpers", "kill-mid-run.ts")], {
    env: { ...process.env, BTOB_OUT_DIR: outDir },
  });
  await assert.rejects(child, (err: { code?: number }) => err.code === 137);

  const keyDir = path.join(outDir, `${testPlan.id}-v${testPlan.version}`);
  assert.ok((await fs.readFile(path.join(keyDir, ".lock"), "utf8")).trim().length > 0, "ロックが残っている");
  const runDirs = (await fs.readdir(keyDir, { withFileTypes: true })).filter((e) => e.isDirectory());
  assert.equal(runDirs.length, 1);
  const interrupted = runDirs[0]!;
  const rec = JSON.parse(await fs.readFile(path.join(keyDir, interrupted.name, "run.json"), "utf8"));
  assert.equal(rec.status, "running");
  assert.equal(rec.stage, "write");
  assert.equal(rec.calls.length, 1, "調査の1回分が記録されている");
  assert.ok(rec.totalUsd > 0);

  // 2回目：同じプロセスで実行。死んだ持ち主のロックを引き継ぎ、中断分を failed にして完走する
  const logs: string[] = [];
  const res = await runPipeline(testPlan, { hardCapUsd: 1, targetUsd: 0.6, maxReviewRounds: 1, force: false }, (m) => logs.push(m), {
    client: fakeClient([researchReply, writeReply, reviewPassReply]),
    stage: { retryDeps: { sleep: async () => {}, random: () => 0 } },
  });
  assert.equal(res.status, "ready_for_review");
  assert.ok(logs.some((l) => l.includes("ロックを引き継ぎました")));
  assert.ok(logs.some((l) => l.includes("中断していた実行を失敗として記録")));
  const closed = JSON.parse(await fs.readFile(path.join(keyDir, interrupted.name, "run.json"), "utf8"));
  assert.equal(closed.status, "failed");
  await assert.rejects(fs.access(path.join(keyDir, ".lock")), "完走後はロックが外れている");
});
