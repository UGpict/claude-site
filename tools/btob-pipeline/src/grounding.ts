/**
 * 出典まわりを、モデルの自己申告ではなく API の応答と機械的な検査で固める。
 * - 出典の根拠は、検索結果に付く citations の cited_text（API が返す原文）だけを使う
 * - 本文の [S数字] が出典一覧に実在するか、出典のない数値がないか、修正で数値が変わっていないかを検査する
 */
import type Anthropic from "@anthropic-ai/sdk";

type Block = Anthropic.Beta.BetaContentBlock;

export type SearchOutcome = {
  results: Array<{ url: string; title: string; pageAge: string | null }>;
  errors: string[];
};

export type Citation = { url: string; title: string; citedText: string; claim: string };

export type Source = {
  id: string;
  url: string;
  title: string;
  /** URL のホスト名。発行元の目安 */
  publisher: string;
  /** 確認日（日本時間の実行日） */
  accessed: string;
  /** API が返した原文の抜粋 */
  quotes: string[];
  /** その原文を引いた調査メモの文 */
  claims: string[];
};

export type Sources = { sources: Source[]; openQuestions: string[] };

/** 検索ツールの結果とエラーを集める（エラー時の content は配列ではなくオブジェクト） */
export function collectSearchOutcome(content: Block[], into: SearchOutcome): void {
  for (const block of content) {
    if (block.type !== "web_search_tool_result") continue;
    if (!Array.isArray(block.content)) {
      into.errors.push(block.content.error_code);
      continue;
    }
    for (const r of block.content) {
      if (r.type === "web_search_result" && !into.results.some((x) => x.url === r.url)) {
        into.results.push({ url: r.url, title: r.title, pageAge: r.page_age ?? null });
      }
    }
  }
}

/** 本文ブロックに付いた検索結果の引用を、その文と組にして集める */
export function collectCitations(content: Block[], into: Citation[]): void {
  for (const block of content) {
    if (block.type !== "text" || !block.citations) continue;
    const claim = block.text.trim().slice(0, 300);
    for (const c of block.citations) {
      if (c.type !== "web_search_result_location") continue;
      into.push({ url: c.url, title: c.title ?? c.url, citedText: c.cited_text.trim(), claim });
    }
  }
}

/** 検索がすべて一時エラーで、結果が0件のときだけ「再試行で直る見込み」とみなす */
const TRANSIENT_SEARCH_ERRORS = new Set(["unavailable", "too_many_requests"]);

export function searchFailureKind(outcome: SearchOutcome): "ok" | "transient" | "empty" {
  if (outcome.results.length > 0) return "ok";
  if (outcome.errors.length > 0 && outcome.errors.every((e) => TRANSIENT_SEARCH_ERRORS.has(e))) return "transient";
  return "empty";
}

export function jstDate(d = new Date()): string {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/**
 * 引用を URL ごとにまとめて出典一覧にする。検索で実際に返った URL 以外は使わない
 * （引用は検索結果からしか作られないが、念のため突き合わせる）
 */
export function buildSources(citations: Citation[], outcome: SearchOutcome, researchText: string, accessed: string): Sources {
  const returned = new Set(outcome.results.map((r) => r.url));
  const byUrl = new Map<string, Source>();
  for (const c of citations) {
    if (!returned.has(c.url) || !c.citedText.trim()) continue;
    let s = byUrl.get(c.url);
    if (!s) {
      s = { id: `S${byUrl.size + 1}`, url: c.url, title: c.title, publisher: hostOf(c.url), accessed, quotes: [], claims: [] };
      byUrl.set(c.url, s);
    }
    if (c.citedText && !s.quotes.includes(c.citedText)) s.quotes.push(c.citedText);
    if (c.claim && !s.claims.includes(c.claim)) s.claims.push(c.claim);
  }
  return { sources: [...byUrl.values()], openQuestions: parseOpenQuestions(researchText) };
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "不明";
  }
}

/** 調査メモ末尾の「確認できなかった点」見出しの箇条書きを読む */
export function parseOpenQuestions(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6}\s*.*確認できなかった点/.test(l));
  if (start < 0) return [];
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(line)) break;
    const m = /^\s*(?:[-*]\s+|・\s*)(.+)$/.exec(line);
    if (m?.[1]) out.push(m[1].trim());
  }
  return out;
}

export type GroundingFinding = { rule: string; severity: "error" | "warning"; line: number; text: string };

const MARKER = /\[S(\d+)\]/g;
/** 仮定は同じ文だけに適用し、隣の実績値に波及させない。 */
const ASSUMPTION = /仮定|仮に|と置く|とする(?:と|[。、]|$)|試算|説明用/;
export function hasArticleBody(markdown: string): boolean {
  const body = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
  return bodyLines(body).some(({ text }) =>
    !/^\s*(?:#{1,6}(?:\s|$)|\|)/.test(text) && /\p{L}/u.test(text.replace(MARKER, "")));
}

function bodyLines(markdown: string) {
  let inFence = false;
  return markdown.split(/\r?\n/).flatMap((text, i) => {
    if (/^\s*(?:```|~~~)/.test(text)) {
      inFence = !inFence;
      return [];
    }
    return inFence || !text.trim() ? [] : [{ no: i + 1, text }];
  });
}

const HAS_MARKER = /\[S\d+\]/;
/** 範囲（2.5〜5倍、20〜35%）は1つの値として扱う。後で同じ範囲を言い直したときに照合するため */
const UNIT = "(?:万|億|千)?\\s*(?:円|%|％|件|社|人|名|年|か月|ヶ月|倍|日|時間|枚|回|小間)";
const NUMBER_VALUE = new RegExp(`\\d[\\d,.]*(?:\\s*[〜～~]\\s*\\d[\\d,.]*)?\\s*${UNIT}`, "g");
/** 「1件あたり」「1件とカウントする」は単位の言い方で、数量の主張ではない */
const PER_UNIT = /^(?:あたり|当たり|ごと|毎|につき|単位|と(?:数え|カウント|みな))/;
/** 式の文（÷・×・＝）は、前に出た値からの計算として扱う。検算はレビューに任せる */
const CALCULATION = /[÷×＝]/;

function normalizeValue(v: string): string {
  return v.replace(/[\s,]/g, "").replace(/[～~]/g, "〜").replace(/％/g, "%");
}

/**
 * 出典のない数値を warning にする。次の値は除く。
 * - 出典つきの文・仮定の文・計算の文で、それより前に出た値（同じ値の言い直し）
 * - 「1件あたり」のような単位の言い方
 * 新しい値の主張は、前の文の出典や仮定を流用しない（同じ値でなければ拾う）。
 */
export function checkGrounding(article: string, sourceIds: string[]): GroundingFinding[] {
  const known = new Set(sourceIds);
  const findings: GroundingFinding[] = [];
  const grounded = new Set<string>();
  for (const { no, text } of bodyLines(article)) {
    for (const m of text.matchAll(MARKER)) {
      if (!known.has(`S${m[1]}`)) {
        findings.push({ rule: "出典一覧にない出典ID", severity: "error", line: no, text: text.trim() });
      }
    }
    const isHeading = /^#{1,6}\s/.test(text);
    // 表は仮定の計算表が多いため対象外にし、レビューの目視に任せる
    const isTable = text.trim().startsWith("|");
    if (isHeading || isTable) continue;
    let flagged = false;
    for (const sentence of text.split(/(?<=。)/)) {
      const values = [...sentence.matchAll(NUMBER_VALUE)]
        .filter((m) => !(/^1\D/.test(m[0]) && PER_UNIT.test(sentence.slice(m.index + m[0].length))))
        .map((m) => normalizeValue(m[0]));
      if (values.length === 0) continue;
      if (HAS_MARKER.test(sentence) || ASSUMPTION.test(sentence) || CALCULATION.test(sentence)) {
        for (const v of values) grounded.add(v);
        continue;
      }
      if (values.some((v) => !grounded.has(v))) flagged = true;
    }
    if (flagged) findings.push({ rule: "出典のない数値", severity: "warning", line: no, text: text.trim() });
  }
  return findings.sort((a, b) => a.line - b.line);
}

const NUMBER_TOKEN = /\d[\d,.]*\s*(?:万|億|千)?\s*(?:円|%|％|件|社|人|名|年|か月|ヶ月|倍|日|時間|枚|回|小間)?/g;

function numberTokens(markdown: string, withContext = false): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { text } of bodyLines(markdown)) {

    const line = text.replace(MARKER, "");
    for (const m of line.matchAll(NUMBER_TOKEN)) {
      const prefix = line.slice(0, m.index).split(/[。、]/).at(-1)?.trim().slice(-24);
      const suffix = line.slice(m.index + m[0].length).split(/[。、]/)[0]?.trim().slice(0, 12);
      const key = m[0].replace(/\s+/g, "").replace(/,/g, "");
      const label = withContext ? `${prefix}【${key}】${suffix}` : key;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return counts;
}

/** 初稿から最終版で増えた・消えた数値（設計書 §2：数値の変更は差分に出す） */
function diffCounts(a: Map<string, number>, b: Map<string, number>) {
  const added: string[] = [];
  const removed: string[] = [];
  for (const [k, n] of b) if (n > (a.get(k) ?? 0)) added.push(k);
  for (const [k, n] of a) if (n > (b.get(k) ?? 0)) removed.push(k);
  return { added: added.sort(), removed: removed.sort() };
}

export function numberDiff(draft: string, final: string) {
  const diff = diffCounts(numberTokens(draft), numberTokens(final));
  if (diff.added.length || diff.removed.length) return diff;
  // 値が同じでも、対応する項目が変わった場合は前後の文言を表示する。
  return diffCounts(numberTokens(draft, true), numberTokens(final, true));
}

export function formatGrounding(findings: GroundingFinding[]): string {
  if (findings.length === 0) return "出典の機械チェック：該当なし";
  return findings.map((f) => `- [${f.severity}] ${f.line}行目 ${f.rule}：${f.text}`).join("\n");
}
