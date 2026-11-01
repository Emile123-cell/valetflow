import { Suspense } from "react";
import Link from "next/link";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";
import { OnboardForm } from "./onboard-form";

export const metadata = { title: "Companies · ValetFlow admin" };

type Row = {
  id: string;
  name: string;
  status: "active" | "suspended";
  venues: { id: string; locations: { count: number }[] }[];
  company_terms: { commission_pct: number; subscription_fee_qar: number } | null;
};

export default function CompaniesPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Companies</h1>
      <p className="mt-1 text-sm text-muted">
        Commission and subscription are visible only to you.
      </p>

      <div className="mt-5 flex flex-wrap items-start gap-4">
        <section className={`${ui.card} min-w-0 flex-[2_1_480px] overflow-x-auto`}>
          <Suspense fallback={<p className="p-6 text-sm text-muted">Loading companies…</p>}>
            <CompanyTable />
          </Suspense>
        </section>

        <section className={`${ui.card} min-w-0 flex-[1_1_320px] p-[22px]`}>
          <h2 className="mb-4 text-lg font-extrabold">Onboard a company</h2>
          <OnboardForm />
        </section>
      </div>
    </>
  );
}

async function CompanyTable() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("companies")
    .select(
      "id, name, status, venues(id, locations(count)), company_terms(commission_pct, subscription_fee_qar)",
    )
    .order("created_at", { ascending: false });

  const rows = (data ?? []) as unknown as Row[];

  if (rows.length === 0) {
    return (
      <p className="p-6 text-sm text-muted">
        No companies yet. Use the form to onboard your first one.
      </p>
    );
  }

  return (
    <table className="w-full min-w-[620px] border-collapse text-sm">
      <thead>
        <tr className="text-left text-xs uppercase tracking-wider text-muted">
          <th className="px-5 py-3.5 font-bold">Company</th>
          <th className="px-5 py-3.5 font-bold">Venues · Entrances</th>
          <th className="px-5 py-3.5 font-bold">Commission</th>
          <th className="px-5 py-3.5 font-bold">Subscription</th>
          <th className="px-5 py-3.5 font-bold">Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => {
          const entrances = c.venues.reduce(
            (sum, v) => sum + (v.locations?.[0]?.count ?? 0),
            0,
          );
          return (
            <tr key={c.id} className="border-t border-line hover:bg-[#F8FAFE]">
              <td className="px-5 py-3.5 font-extrabold">
                <Link href={`/admin/companies/${c.id}`} className="text-navy hover:text-blue">
                  {c.name}
                </Link>
              </td>
              <td className="px-5 py-3.5">
                {c.venues.length} · {entrances}
              </td>
              <td className="px-5 py-3.5 font-bold">
                {c.company_terms ? `${Number(c.company_terms.commission_pct)}%` : "—"}
              </td>
              <td className="px-5 py-3.5">
                {c.company_terms
                  ? `${qar(Number(c.company_terms.subscription_fee_qar))} / month`
                  : "—"}
              </td>
              <td className="px-5 py-3.5">
                <span className={c.status === "active" ? ui.badgeActive : ui.badgeMuted}>
                  {c.status === "active" ? "Active" : "Suspended"}
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
