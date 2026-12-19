import { requireSuperAdmin } from "@/lib/auth";
import { TYPE_LABELS, loadEntries, readFilters } from "../data";

// CSV of the ledger with the same filters as the Transactions page (FR-A4).
export async function GET(request: Request) {
  await requireSuperAdmin();
  const url = new URL(request.url);
  const filters = readFilters(Object.fromEntries(url.searchParams.entries()));
  const entries = await loadEntries(filters, 10000);

  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    // Quote every cell; a leading = + - @ is neutralised so spreadsheets don't run it
    const safe = /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const header = ["When (UTC)", "Company", "Type", "Method", "Ticket", "Plate", "Gross QAR", "Commission QAR", "Company share QAR", "Note"];
  const rows = entries.map((e) =>
    [
      e.created_at,
      e.companies?.name,
      TYPE_LABELS[e.entry_type] ?? e.entry_type,
      e.method,
      e.tickets?.ticket_code,
      e.tickets?.plate_number,
      Number(e.gross_qar).toFixed(2),
      Number(e.commission_qar).toFixed(2),
      Number(e.company_share_qar).toFixed(2),
      e.note,
    ]
      .map(cell)
      .join(","),
  );

  const csv = [header.map(cell).join(","), ...rows].join("\r\n");
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="valetflow-transactions-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
