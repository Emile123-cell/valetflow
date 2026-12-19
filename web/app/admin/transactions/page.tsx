import { Suspense } from "react";
import { requireSuperAdmin } from "@/lib/auth";
import { ui, qar } from "@/components/ui";
import { ENTRY_TYPES, TYPE_LABELS, loadCompanies, loadEntries, readFilters } from "./data";

export const metadata = { title: "Transactions · ValetFlow admin" };

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Qatar",
  });
}

export default function TransactionsPage({ searchParams }: PageProps<"/admin/transactions">) {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Transactions</h1>
      <p className="mt-1 text-sm text-muted">
        Every money movement, newest first. Entries are never edited; refunds and waivers appear as their own lines.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading transactions…</p>}>
        <Transactions searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Transactions({
  searchParams,
}: {
  searchParams: PageProps<"/admin/transactions">["searchParams"];
}) {
  await requireSuperAdmin();
  const filters = readFilters(await searchParams);
  const [entries, companies] = await Promise.all([loadEntries(filters, 200), loadCompanies()]);

  const exportQuery = new URLSearchParams();
  if (filters.company) exportQuery.set("company", filters.company);
  if (filters.type) exportQuery.set("type", filters.type);
  if (filters.search) exportQuery.set("q", filters.search);

  const totals = entries.reduce(
    (t, e) => ({
      gross: t.gross + Number(e.gross_qar),
      commission: t.commission + Number(e.commission_qar),
    }),
    { gross: 0, commission: 0 },
  );

  return (
    <>
      <form method="get" className={`${ui.card} mt-5 flex flex-wrap items-end gap-3 p-4`}>
        <div className="flex-[1_1_180px]">
          <label htmlFor="company" className={ui.label}>Company</label>
          <select id="company" name="company" defaultValue={filters.company} className={ui.input}>
            <option value="">All companies</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="flex-[1_1_160px]">
          <label htmlFor="type" className={ui.label}>Type</label>
          <select id="type" name="type" defaultValue={filters.type} className={ui.input}>
            <option value="">All types</option>
            {ENTRY_TYPES.map((t) => (
              <option key={t} value={t}>{TYPE_LABELS[t]}</option>
            ))}
          </select>
        </div>
        <div className="flex-[2_1_200px]">
          <label htmlFor="q" className={ui.label}>Ticket code or plate</label>
          <input id="q" name="q" defaultValue={filters.search} className={ui.input} />
        </div>
        <button type="submit" className={ui.dark}>Filter</button>
        <a href={`/admin/transactions/export?${exportQuery.toString()}`} className={`${ui.secondary} flex items-center`}>
          Export CSV
        </a>
      </form>

      <p className="mt-3 text-sm text-muted">
        {entries.length === 200 ? "Latest 200 shown" : `${entries.length} shown`} · gross {qar(totals.gross)} · commission {qar(totals.commission)}
      </p>

      <div className={`${ui.card} mt-2 overflow-x-auto`}>
        {entries.length === 0 ? (
          <p className="p-6 text-sm text-muted">No transactions match. Money is posted when a car is handed over.</p>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-4 py-3 font-bold">When</th>
                <th className="px-4 py-3 font-bold">Company</th>
                <th className="px-4 py-3 font-bold">Type</th>
                <th className="px-4 py-3 font-bold">Ticket</th>
                <th className="px-4 py-3 text-right font-bold">Gross</th>
                <th className="px-4 py-3 text-right font-bold">Commission</th>
                <th className="px-4 py-3 text-right font-bold">Company share</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-t border-line">
                  <td className="px-4 py-3 whitespace-nowrap">{when(e.created_at)}</td>
                  <td className="px-4 py-3 font-bold">{e.companies?.name ?? ""}</td>
                  <td className="px-4 py-3">
                    {TYPE_LABELS[e.entry_type] ?? e.entry_type}
                    {e.method ? <span className="text-muted"> · {e.method}</span> : null}
                    {e.note ? <div className="text-xs text-muted">{e.note}</div> : null}
                  </td>
                  <td className="px-4 py-3">
                    {e.tickets ? `${e.tickets.ticket_code} · ${e.tickets.plate_number}` : ""}
                  </td>
                  <td className="px-4 py-3 text-right">{qar(Number(e.gross_qar))}</td>
                  <td className="px-4 py-3 text-right">{qar(Number(e.commission_qar))}</td>
                  <td className="px-4 py-3 text-right">{qar(Number(e.company_share_qar))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
