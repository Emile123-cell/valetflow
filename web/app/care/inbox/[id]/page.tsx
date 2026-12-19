import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCare } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui } from "@/components/ui";
import { ReplyForm } from "../reply-form";
import { resolveConversation } from "../actions";

export const metadata = { title: "Conversation · ValetFlow care" };

type Conversation = {
  id: string;
  status: string;
  created_at: string;
  customers: { email: string | null; phone: string | null; full_name: string | null } | null;
  tickets: {
    ticket_code: string;
    plate_number: string;
    status: string;
    venues: { name: string } | null;
  } | null;
  messages: { id: number; body: string; sender_type: string; created_at: string }[];
};

const STATUS_LABEL: Record<string, string> = {
  waiting_agent: "Open",
  with_agent: "Replied",
  closed: "Resolved",
  bot: "With the assistant",
};

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Qatar",
  });
}

export default function ConversationPage({ params }: PageProps<"/care/inbox/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading conversation…</p>}>
      <ConversationView params={params} />
    </Suspense>
  );
}

async function ConversationView({ params }: { params: PageProps<"/care/inbox/[id]">["params"] }) {
  await requireCare();
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("conversations")
    .select(
      "id, status, created_at, customers(email, phone, full_name), tickets(ticket_code, plate_number, status, venues(name)), messages(id, body, sender_type, created_at)",
    )
    .eq("id", id)
    .order("created_at", { referencedTable: "messages", ascending: true })
    .maybeSingle();
  if (!data) notFound();
  const c = data as unknown as Conversation;
  const guest = c.customers?.full_name || c.customers?.email || c.customers?.phone || "Guest";

  return (
    <>
      <Link href="/care/inbox" className="text-sm font-bold text-blue">← Inbox</Link>
      <h1 className="mt-2 text-[26px] font-extrabold">{guest}</h1>
      <p className="mt-1 text-sm text-muted">
        {STATUS_LABEL[c.status] ?? c.status} · started {when(c.created_at)}
        {c.customers?.email && c.customers.email !== guest ? ` · ${c.customers.email}` : ""}
        {c.customers?.phone ? ` · ${c.customers.phone}` : ""}
      </p>

      <div className="mt-5 flex flex-wrap items-start gap-4">
        <section className={`${ui.card} min-w-0 flex-[2_1_420px] p-[22px]`}>
          <ol className="flex flex-col gap-3">
            {c.messages.map((m) => (
              <li
                key={m.id}
                className={
                  m.sender_type === "agent"
                    ? "ml-8 rounded-[12px] bg-blue-soft px-4 py-3"
                    : "mr-8 rounded-[12px] bg-ground px-4 py-3"
                }
              >
                <div className="text-xs font-bold text-muted">
                  {m.sender_type === "agent" ? "Care" : m.sender_type === "bot" ? "Assistant" : "Guest"} · {when(m.created_at)}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm">{m.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-5">
            <ReplyForm conversationId={c.id} />
          </div>
        </section>

        <aside className={`${ui.card} min-w-0 flex-[1_1_260px] p-[22px]`}>
          <h2 className="text-lg font-extrabold">Trip</h2>
          {c.tickets ? (
            <>
              <p className="mt-2 text-sm font-bold">
                {c.tickets.plate_number} · {c.tickets.ticket_code}
              </p>
              <p className="text-sm text-muted">
                {c.tickets.venues?.name ?? ""} · {c.tickets.status}
              </p>
              <Link
                href={`/care?q=${encodeURIComponent(c.tickets.ticket_code)}`}
                className={`${ui.secondary} mt-3 inline-flex items-center`}
              >
                Refund or waive
              </Link>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted">Not linked to a trip.</p>
          )}
          {c.status !== "closed" && (
            <form action={resolveConversation} className="mt-5">
              <input type="hidden" name="conversation_id" value={c.id} />
              <button type="submit" className={ui.dark}>Mark resolved</button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
