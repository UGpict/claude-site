import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { z } from "zod";
import { PLANS_DIR } from "./config.ts";

export const PlanSchema = z.object({
  id: z.string().regex(/^[A-Z]+-\d{3,}$/, "id は MFG-001 の形式"),
  version: z.number().int().positive(),
  status: z.enum(["outlined", "approved_outline", "drafted", "published", "dropped"]),
  priority: z.number().int().optional(),
  role: z.enum(["parent", "child"]).optional(),
  reader: z.string().min(1),
  query: z.string().min(1),
  goal: z.string().min(1),
  outline: z.array(z.string().min(1)).min(1),
  knowledge_required: z.boolean(),
  /** 使ってよい承認済みナレッジのタグ。空なら照合しない */
  knowledge_tags: z.array(z.string()).default([]),
  /** 使う承認済みナレッジの id。指定したらこれだけを使い、knowledge_tags は見ない */
  knowledge_ids: z.array(z.string()).default([]),
  cta: z.string().min(1),
  max_searches: z.number().int().min(0).max(20).optional(),
  notes: z.string().optional(),
});

export type Plan = z.infer<typeof PlanSchema>;

export async function loadPlan(idOrPath: string): Promise<{ plan: Plan; file: string }> {
  const file = idOrPath.endsWith(".yaml") || idOrPath.endsWith(".yml")
    ? path.resolve(idOrPath)
    : path.join(PLANS_DIR, `${idOrPath}.yaml`);
  const raw = await fs.readFile(file, "utf8");
  const result = PlanSchema.safeParse(YAML.parse(raw));
  if (!result.success) {
    throw new Error(`企画ファイルの形式が不正です（${file}）:\n${z.prettifyError(result.error)}`);
  }
  return { plan: result.data, file };
}

/** 構成承認前の企画は生成しない（article-pipeline.md §3） */
export function assertGeneratable(plan: Plan): void {
  if (plan.status !== "approved_outline") {
    throw new Error(
      `${plan.id} v${plan.version} は status=${plan.status} です。構成を承認したら status を approved_outline に変えてから実行してください。`,
    );
  }
}
