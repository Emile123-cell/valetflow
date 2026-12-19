"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import { saveArticle, type ArticleState } from "./actions";

const initial: ArticleState = { error: null };

type Article = {
  id: string;
  title_en: string;
  body_en: string;
  title_ar: string | null;
  body_ar: string | null;
};

const area = "w-full rounded-[10px] border-[1.5px] border-line px-3 py-2 text-sm font-medium outline-none focus:border-navy";

export function ArticleForm({ article }: { article?: Article }) {
  const [state, action, pending] = useActionState(saveArticle, initial);
  const key = article?.id ?? "new";
  return (
    <form action={action} className="flex flex-col gap-3">
      {article && <input type="hidden" name="id" value={article.id} />}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3">
        <div className="flex flex-col gap-2">
          <label htmlFor={`title_en-${key}`} className={ui.label}>Question (English)</label>
          <input id={`title_en-${key}`} name="title_en" required defaultValue={article?.title_en ?? ""} className={ui.input} />
          <label htmlFor={`body_en-${key}`} className={ui.label}>Answer (English)</label>
          <textarea id={`body_en-${key}`} name="body_en" required rows={4} defaultValue={article?.body_en ?? ""} className={area} />
        </div>
        <div className="flex flex-col gap-2" dir="rtl">
          <label htmlFor={`title_ar-${key}`} className={ui.label}>السؤال (عربي)</label>
          <input id={`title_ar-${key}`} name="title_ar" defaultValue={article?.title_ar ?? ""} className={ui.input} />
          <label htmlFor={`body_ar-${key}`} className={ui.label}>الجواب (عربي)</label>
          <textarea id={`body_ar-${key}`} name="body_ar" rows={4} defaultValue={article?.body_ar ?? ""} className={area} />
        </div>
      </div>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.ok && <p role="status" className={ui.ok}>{state.ok}</p>}
      <button type="submit" disabled={pending} className={`${ui.dark} self-start`}>
        {pending ? "Saving…" : article ? "Save" : "Add article"}
      </button>
    </form>
  );
}
