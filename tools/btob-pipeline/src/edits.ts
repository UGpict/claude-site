// レビューが返す「置き換え前後の文」を記事に当てる。
// 記事全文を返させると、レビュー出力の多くが本文の書き写しになる（試作2本でレビュー1回目の出力が約1.2万トークン）。差分だけを受け取る。

export type Edit = { find: string; replace: string };
export type FailedEdit = Edit & { reason: "not_found" | "ambiguous" | "empty_find" };

function countOccurrences(text: string, needle: string): number {
  let n = 0;
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) n++;
  return n;
}

/**
 * 先頭から順に当てる。find が現在の本文にちょうど1か所あるときだけ置き換える。
 * 0か所・2か所以上・空文字は当てずに failed へ回す（推測で場所を選ばない）。
 */
export function applyEdits(article: string, edits: Edit[]): { text: string; applied: Edit[]; failed: FailedEdit[] } {
  let text = article;
  const applied: Edit[] = [];
  const failed: FailedEdit[] = [];
  for (const edit of edits) {
    if (edit.find.length === 0) {
      failed.push({ ...edit, reason: "empty_find" });
      continue;
    }
    const n = countOccurrences(text, edit.find);
    if (n === 0) {
      failed.push({ ...edit, reason: "not_found" });
      continue;
    }
    if (n > 1) {
      failed.push({ ...edit, reason: "ambiguous" });
      continue;
    }
    const at = text.indexOf(edit.find);
    text = text.slice(0, at) + edit.replace + text.slice(at + edit.find.length);
    applied.push(edit);
  }
  return { text, applied, failed };
}
