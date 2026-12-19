import "server-only";
import { createClient } from "@/lib/supabase/server";

export const ENTRY_TYPES = ["valet_fee", "late_fee", "refund", "late_fee_waiver", "payout"] as const;

export const TYPE_LABELS: Record<string, string> = {
  valet_fee: "Valet fee",
  late_fee: "Late fee",
  refund: "Refund",
  late_fee_waiver: "Late fee waived",
  payout: "Payout",
};

export type Filters = { company: string; type: string; search: string };

export type Entry = {
  id: number;
  created_at: string;
  entry_type: string;
  method: string | null;
  gross_qar: number;
  commission_qar: number;
  company_share_qar: number;
  note: string | null;
  companies: { name: string } | null;
  tickets: { ticket_code: string; plate_number: string } | null;
};

export function readFilters(params: Record<string, string | string[] | undefined>): Filters {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const type = one(params.type);
  return {
    company: one(params.company),
    type: (ENTRY_TYPES as readonly string[]).includes(type) ? type : "",
    search: one(params.q).trim(),
  };
}

// The ledger, newest first. Only the super admin can read it (database rule).
export async function loadEntries(filters: Filters, limit: number): Promise<Entry[]> {
  const supabase = await createClient();
  // Payouts have no ticket, so the ticket join only narrows rows when searching
  const select: string = filters.search
    ? "id, created_at, entry_type, method, gross_qar, commission_qar, company_share_qar, note, companies(name), tickets!inner(ticket_code, plate_number)"
    : "id, created_at, entry_type, method, gross_qar, commission_qar, company_share_qar, note, companies(name), tickets(ticket_code, plate_number)";
  let query = supabase
    .from("ledger_entries")
    .select(select);
  if (filters.search) {
    const term = filters.search.replace(/[%,()*]/g, "");
    query = query.or(`ticket_code.ilike.%${term}%,plate_number.ilike.%${term}%`, {
      referencedTable: "tickets",
    });
  }
  if (filters.company) query = query.eq("company_id", filters.company);
  if (filters.type) query = query.eq("entry_type", filters.type);

  const { data } = await query.order("id", { ascending: false }).limit(limit);
  return (data ?? []) as unknown as Entry[];
}

export async function loadCompanies(): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("companies").select("id, name").order("name");
  return (data ?? []) as { id: string; name: string }[];
}
