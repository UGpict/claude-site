/**
 * editorial-guideline.md 第3節の禁止表現を機械的に拾う。
 * 日本語Humanizer の導入（採用決定済み）までのつなぎで、見つけた箇所はレビューエージェントに渡して直させる。
 * 文脈で可否が変わるもの（指示語オチ・N個予告など）は warning にとどめ、判定はレビューに任せる。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type LintFinding = {
  rule: string;
  severity: "error" | "warning";
  line: number;
  text: string;
};

type LineRule = { rule: string; severity: LintFinding["severity"]; pattern: RegExp };

const LINE_RULES: LineRule[] = [
  // 1本の「—」も同じ癖として拾う（日本語の本文で em dash を使う場面はほぼない）
  { rule: "ダッシュ締め（——）", severity: "error", pattern: /[—―]/ },
  { rule: "言い切り強調（それだけです／これだけです）", severity: "error", pattern: /(それ|これ)だけ(です|でした|なんです)。?/ },
  { rule: "指示語オチ", severity: "warning", pattern: /(それ|これ|そんな)(が|こそ).{0,24}(正体|本質|役割分担|理由|答え)(です|でした|になります)。/ },
  { rule: "N個予告", severity: "warning", pattern: /(これから|以下で|ここでは)?[0-9０-９一二三四五六七八九十]+(個|つ)(のポイント|の方法|のコツ)?を?(挙げ|紹介し|見てい)きます|(実際に)?効いたのはこの[0-9０-９一二三四五六七八九十]+つ/ },
  { rule: "見出しの手打ち連番", severity: "error", pattern: /^#{1,6}\s*([0-9０-９]+[.．、)）]|[①-⑳]|第[0-9０-９一二三四五六七八九十]+[章節])/ },
  { rule: "誇張・保証表現", severity: "error", pattern: /必ず(成果|受注|上が|増え)|誰でも|すぐに成果|確実に(成果|受注|増え)/ },
];

/** コードブロックの中は対象外にする */
function contentLines(markdown: string): Array<{ no: number; text: string }> {
  const out: Array<{ no: number; text: string }> = [];
  let inFence = false;
  markdown.split(/\r?\n/).forEach((text, i) => {
    if (/^\s*(```|~~~)/.test(text)) {
      inFence = !inFence;
      return;
    }
    if (!inFence) out.push({ no: i + 1, text });
  });
  return out;
}

export function lintJa(markdown: string): LintFinding[] {
  const lines = contentLines(markdown);
  const findings: LintFinding[] = [];
  for (const { no, text } of lines) {
    for (const r of LINE_RULES) {
      if (r.pattern.test(text)) findings.push({ rule: r.rule, severity: r.severity, line: no, text: text.trim() });
    }
  }
  findings.push(...sameOpenings(lines));
  return findings.sort((a, b) => a.line - b.line);
}

/** 各 H2 直後の最初の段落が、3回以上同じ書き出し（先頭6文字）で始まっていないか */
function sameOpenings(lines: Array<{ no: number; text: string }>): LintFinding[] {
  const openings: Array<{ no: number; text: string; key: string }> = [];
  let waiting = false;
  for (const { no, text } of lines) {
    if (/^##\s/.test(text)) {
      waiting = true;
      continue;
    }
    const t = text.trim();
    if (!waiting || t === "" || /^([-*|>#]|\d+\.)/.test(t)) continue;
    openings.push({ no, text: t, key: t.slice(0, 6) });
    waiting = false;
  }
  const byKey = new Map<string, typeof openings>();
  for (const o of openings) byKey.set(o.key, [...(byKey.get(o.key) ?? []), o]);
  return [...byKey.values()]
    .filter((group) => group.length >= 3)
    .flatMap((group) =>
      group.map((o) => ({ rule: "セクションの入りが同型", severity: "warning" as const, line: o.no, text: o.text })),
    );
}

export function formatFindings(findings: LintFinding[]): string {
  if (findings.length === 0) return "禁止表現の機械チェック：該当なし";
  return findings.map((f) => `- [${f.severity}] ${f.line}行目 ${f.rule}：${f.text}`).join("\n");
}

// `node src/lint-ja.ts <file.md>` で単体実行
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) {
    console.error("使い方: node src/lint-ja.ts <file.md>");
    process.exit(2);
  }
  const findings = lintJa(await fs.readFile(file, "utf8"));
  console.log(formatFindings(findings));
  process.exit(findings.some((f) => f.severity === "error") ? 1 : 0);
}
