// 執筆の途中でプロセスごと終了する（強制終了の再現）。finally は走らない。
// BTOB_OUT_DIR を一時フォルダに向けて、子プロセスとして起動する。
import { runPipeline } from "../../src/pipeline.ts";
import { fakeClient, researchReply, testPlan } from "./fake-pipeline.ts";

const client = fakeClient([researchReply, () => process.exit(137)]);
await runPipeline(testPlan, { hardCapUsd: 1, targetUsd: 0.6, maxReviewRounds: 1, force: true }, () => {}, {
  client,
  stage: { retryDeps: { sleep: async () => {}, random: () => 0 } },
});
