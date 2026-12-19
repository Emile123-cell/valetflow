import { Suspense } from "react";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui } from "@/components/ui";
import { ArticleForm } from "./article-form";
import { setArticleActive } from "./actions";

export const metadata = { title: "Chatbot knowledge base · ValetFlow admin" };

type Article = {
  id: string;
  title_en: string;
  body_en: string;
  title_ar: string | null;
  body_ar: string | null;
  is_active: boolean;
};

export default function KnowledgeBasePage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Chatbot knowledge base</h1>
      <p className="mt-1 text-sm text-muted">
        The guest app&apos;s assistant answers from these articles, in English or Arabic. It also answers questions about the
        guest&apos;s own car and fees from their ticket. Hidden articles are never shown.
      </p>
      <section className={`${ui.card} mt-5 p-[22px]`}>
        <h2 className="mb-4 text-lg font-extrabold">Add an article</h2>
        <ArticleForm />
      </section>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading articles…</p>}>
        <Articles />
      </Suspense>
    </>
  );
}

async function Articles() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("kb_articles")
    .select("id, title_en, body_en, title_ar, body_ar, is_active")
    .order("updated_at", { ascending: false });
  const articles = (data ?? []) as Article[];

  return (
    <div className="mt-4 flex flex-col gap-3">
      {articles.map((a) => (
        <details key={a.id} className={`${ui.card} px-[22px] py-4`}>
          <summary className="flex cursor-pointer flex-wrap items-center gap-3">
            <span className="flex-1 font-extrabold">{a.title_en}</span>
            <span className={a.is_active ? ui.badgeActive : ui.badgeMuted}>{a.is_active ? "Shown" : "Hidden"}</span>
          </summary>
          <div className="mt-4 flex flex-col gap-4">
            <ArticleForm article={a} />
            <form action={setArticleActive}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="active" value={a.is_active ? "false" : "true"} />
              <button type="submit" className={ui.secondary}>{a.is_active ? "Hide from guests" : "Show to guests"}</button>
            </form>
          </div>
        </details>
      ))}
    </div>
  );
}
