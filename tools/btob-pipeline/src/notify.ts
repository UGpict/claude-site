import fs from "node:fs/promises";
import path from "node:path";

export type Failure = {
  planId: string;
  planVersion: number;
  stage: string;
  message: string;
  runDir?: string;
  spentUsd: number;
};

export function noticeText(f: Failure): string {
  return [
    `# 生成を停止しました｜${f.planId} v${f.planVersion}`,
    "",
    `- 工程：${f.stage}`,
    `- 理由：${f.message}`,
    `- ここまでの費用：$${f.spentUsd.toFixed(4)}`,
    f.runDir ? `- 実行フォルダ：${f.runDir}` : "",
    "",
    "一時的な失敗は2回まで再試行済み。原因を直してから、同じコマンドで再実行してください（失敗した回は再実行を妨げません）。",
  ].filter((l) => l !== "").join("\n") + "\n";
}

/**
 * 失敗を人に知らせる。実行フォルダに NOTICE.md を残し、標準エラーに出す。
 * BTOB_NOTIFY_WEBHOOK が設定されているときだけ、その URL に JSON を POST する
 * （Slack は text、Discord は content を読む）。通知の失敗で本来のエラーを隠さない。
 */
export async function notifyFailure(f: Failure, webhook = process.env.BTOB_NOTIFY_WEBHOOK): Promise<void> {
  const text = noticeText(f);
  console.error(`\n${text}`);
  if (f.runDir) {
    await fs.writeFile(path.join(f.runDir, "NOTICE.md"), text, "utf8").catch((err: unknown) =>
      console.error(`NOTICE.md を書けませんでした: ${String(err)}`));
  }
  if (!webhook) return;
  try {
    const res = await fetch(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, content: text.slice(0, 1900) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`通知の送信に失敗しました（HTTP ${res.status}）`);
  } catch (err) {
    console.error(`通知の送信に失敗しました: ${err instanceof Error ? err.message : String(err)}`);
  }
}
