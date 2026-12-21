import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { z } from "zod";
import { KNOWLEDGE_APPROVED_DIR } from "./config.ts";

const FrontmatterSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  status: z.string(),
  scope: z.string(),
  approved_at: z.union([z.string(), z.date()]).nullable(),
  tags: z.array(z.string()).default([]),
});

export type KnowledgeEntry = {
  id: string;
  version: number;
  tags: string[];
  body: string;
  file: string;
};

export function parseKnowledgeFile(text: string, file: string): KnowledgeEntry | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) return null;
  const [, frontmatter = "", body = ""] = match;
  const fm = FrontmatterSchema.safeParse(YAML.parse(frontmatter));
  if (!fm.success) return null;
  const { id, version, status, scope, approved_at, tags } = fm.data;
  // knowledge/README.md：approved・reusable・approved_at 記入済みだけを渡す
  if (status !== "approved" || scope !== "reusable" || !approved_at) return null;
  return { id, version, tags, body: body.trim(), file };
}

/** 企画で使うナレッジの絞り方。ids を指定したらそれだけを使い、tags は見ない */
export type KnowledgeFilter = { ids: string[]; tags: string[] };

/** 承認済みの各 id の最新版を返す。drafts は読まない */
export async function loadApprovedKnowledge(filter: KnowledgeFilter, dir = KNOWLEDGE_APPROVED_DIR): Promise<KnowledgeEntry[]> {
  if (!filter.ids.length && !filter.tags.length) return [];
  let names: string[];
  try {
    names = (await fs.readdir(dir)).filter((n) => n.endsWith(".md"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const latest = new Map<string, KnowledgeEntry>();
  for (const name of names) {
    const file = path.join(dir, name);
    const entry = parseKnowledgeFile(await fs.readFile(file, "utf8"), file);
    if (!entry) continue;
    const prev = latest.get(entry.id);
    if (!prev || entry.version > prev.version) latest.set(entry.id, entry);
  }
  const all = [...latest.values()].sort((a, b) => a.id.localeCompare(b.id));
  if (filter.ids.length > 0) return all.filter((e) => filter.ids.includes(e.id));
  return all.filter((e) => e.tags.some((t) => filter.tags.includes(t)));
}

/**
 * 生成前に足りないナレッジを返す。ids 指定なら承認済みでない id を、
 * 指定なしで必須なら「該当なし」を返す。空配列なら生成してよい
 */
export function missingKnowledge(plan: { knowledge_required: boolean; knowledge_ids: string[] }, found: KnowledgeEntry[]): string[] {
  if (!plan.knowledge_required) return [];
  if (plan.knowledge_ids.length > 0) return plan.knowledge_ids.filter((id) => !found.some((e) => e.id === id));
  return found.length === 0 ? ["（該当するナレッジなし）"] : [];
}
