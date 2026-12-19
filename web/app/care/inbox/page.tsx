import { Suspense } from "react";
import Link from "next/link";
import { requireCare } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui } from "@/components/ui";

export const metadata = { title: "Inbox · ValetFlow care" };

// Database status -> what care calls it (FR-C1: open, replied, resolved)
const FILTERS = [
  { key: "open", label: "Open", status: "waiting_agent" },
  { key: "replied", label: "Replied", status: "with_agent" },
  { key: "resolved", label: "Resolved", status: "closed" },
] as const;

type Row = {
  id: string;
  status: string;
  last_message_at: string;
  customers: { email: string | null; phone: string | null; full_name: string | null } | null;
  tickets: { ticket_code: string; plate_number: string } | null;
  messages: { body: string; sender_type: string; created_at: string }[];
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

export default function InboxPage({ searchParams }: PageProps<"/care/inbox">) {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Inbox</h1>
      <p className="mt-1 text-sm text-muted">Problems guests reported from the app, newest first.</p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading inbox…</p>}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Inbox({ searchParams }: { searchParams: PageProps<"/care/inbox">["searchParams"] }) {
  await requireCare();
  const params = await searchParams;
  const raw = Array.isArray(params.show) ? params.show[0] : params.show;
  const filter = FILTERS.find((f) => f.key === raw) ?? FILTERS[0];

  const supabase = await createClient();
  const { data } = await supabase
    .from("conversations")
    .select(
      "id, status, last_message_at, customers(email, phone, full_name), tickets(ticket_code, plate_number), messages(body, sender_type, created_at)",
    )
    .eq("status", filter.status)
    .order("last_message_at", { ascending: false })
    .order("created_at", { referencedTable: "messages", ascending: false })
    .limit(1, { referencedTable: "messages" })
    .limit(100);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <nav aria-label="Inbox filter" className="mt-5 flex gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/care/inbox?show=${f.key}`}
            aria-current={f.key === filter.key ? "page" : undefined}
            className={f.key === filter.key ? `${ui.dark} flex items-center` : `${ui.secondary} flex items-center`}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      <div className={`${ui.card} mt-3 overflow-hidden`}>
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted">Nothing here.</p>
        ) : (
          <ul>
            {rows.map((r) => {
              const last = r.messages[0];
              const guest = r.customers?.full_name || r.customers?.email || r.customers?.phone || "Guest";
              return (
                <li key={r.id} className="border-t border-line first:border-t-0">
                  <Link href={`/care/inbox/${r.id}`} className="flex flex-wrap gap-x-4 gap-y-1 px-[22px] py-4 hover:bg-ground">
                    <span className="min-w-0 flex-[1_1_200px] font-extrabold">
                      {guest}
                      {r.tickets ? (
                        <span className="font-semibold text-muted"> · {r.tickets.plate_number} · {r.tickets.ticket_code}</span>
                      ) : null}
                    </span>
                    <span className="text-[13px] text-muted">{when(r.last_message_at)}</span>
                    <span className="w-full truncate text-sm text-muted">
                      {last ? `${last.sender_type === "agent" ? "You: " : ""}${last.body}` : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
