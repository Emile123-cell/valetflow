"use server";

import { refresh } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ArticleState = { error: string | null; ok?: string | null };

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

// Add or update a help article the guest assistant answers from (BR-12).
export async function saveArticle(_prev: ArticleState, formData: FormData): Promise<ArticleState> {
  await requireSuperAdmin();
  const id = text(formData, "id");
  const row = {
    title_en: text(formData, "title_en"),
    body_en: text(formData, "body_en"),
    title_ar: text(formData, "title_ar") || null,
    body_ar: text(formData, "body_ar") || null,
    updated_at: new Date().toISOString(),
  };
  if (!row.title_en || !row.body_en) return { error: "Add the English question and answer." };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("kb_articles").update(row).eq("id", id)
    : await supabase.from("kb_articles").insert(row);
  if (error) return { error: "Could not save. Try again." };
  refresh();
  return { error: null, ok: id ? "Saved." : "Article added." };
}

export async function setArticleActive(formData: FormData) {
  await requireSuperAdmin();
  const supabase = await createClient();
  await supabase
    .from("kb_articles")
    .update({ is_active: text(formData, "active") === "true", updated_at: new Date().toISOString() })
    .eq("id", text(formData, "id"));
  refresh();
}
