import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui } from "@/components/ui";
import { setCompanyStatus } from "../actions";
import { TermsForm, AddVenueForm, AddLocationForm, AddAdminForm, ResetPasswordButton } from "./forms";

export const metadata = { title: "Company · ValetFlow admin" };

type Company = {
  id: string;
  name: string;
  name_ar: string | null;
  status: "active" | "suspended";
  contact_email: string | null;
  contact_phone: string | null;
  company_terms: { commission_pct: number; min_commission_qar: number; subscription_fee_qar: number } | null;
  venues: {
    id: string;
    name: string;
    name_ar: string | null;
    created_at: string;
    locations: { id: string; name: string; created_at: string }[];
  }[];
};

export default function CompanyPage({ params }: PageProps<"/admin/companies/[id]">) {
  return (
    <>
      <Link href="/admin/companies" className="text-sm font-bold">
        ← All companies
      </Link>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">Loading company…</p>}>
        <CompanyDetails params={params} />
      </Suspense>
    </>
  );
}

async function CompanyDetails({
  params,
}: {
  params: PageProps<"/admin/companies/[id]">["params"];
}) {
  await requireSuperAdmin();
  const { id } = await params;
  const supabase = await createClient();

  const [{ data }, { data: admins }] = await Promise.all([
    supabase
      .from("companies")
      .select(
        "id, name, name_ar, status, contact_email, contact_phone, company_terms(commission_pct, min_commission_qar, subscription_fee_qar), venues(id, name, name_ar, created_at, locations(id, name, created_at))",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("id, full_name, is_active")
      .eq("company_id", id)
      .eq("role", "company_admin"),
  ]);

  if (!data) notFound();
  const company = data as unknown as Company;
  const venues = [...company.venues].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const active = company.status === "active";

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-[26px] font-extrabold">{company.name}</h1>
            <span className={active ? ui.badgeActive : ui.badgeMuted}>
              {active ? "Active" : "Suspended"}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            {[company.name_ar, company.contact_email, company.contact_phone]
              .filter(Boolean)
              .join(" · ") || "No contact details"}
          </p>
        </div>
        <form action={setCompanyStatus}>
          <input type="hidden" name="company_id" value={company.id} />
          <input type="hidden" name="status" value={active ? "suspended" : "active"} />
          <button
            type="submit"
            className={active ? `${ui.secondary} text-warn` : ui.primary}
          >
            {active ? "Suspend company" : "Reactivate company"}
          </button>
        </form>
      </div>

      <div className="mt-5 flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[2_1_480px] flex-col gap-4">
          <section className={`${ui.card} p-[22px]`}>
            <h2 className="text-lg font-extrabold">Venues and entrances</h2>
            {venues.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No venues yet. Add the first one below.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-3">
                {venues.map((v) => (
                  <li key={v.id} className="rounded-xl border-[1.5px] border-line p-4">
                    <div className="text-base font-extrabold">
                      {v.name}
                      {v.name_ar && (
                        <span className="ml-2 text-sm font-semibold text-muted" dir="rtl">{v.name_ar}</span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {[...v.locations]
                        .sort((a, b) => a.created_at.localeCompare(b.created_at))
                        .map((l) => (
                          <span key={l.id} className="rounded-lg bg-ground px-2.5 py-1 text-[13px] font-semibold">
                            {l.name}
                          </span>
                        ))}
                    </div>
                    <div className="mt-3">
                      <AddLocationForm venueId={v.id} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5 border-t border-line pt-5">
              <h3 className="mb-3 text-[15px] font-extrabold">Add a venue</h3>
              <AddVenueForm companyId={company.id} />
            </div>
          </section>

          <section className={`${ui.card} p-[22px]`}>
            <h2 className="text-lg font-extrabold">Company admins</h2>
            <p className="mt-1 text-sm text-muted">
              They manage this company&apos;s venues, prices and staff. They never see your commission.
            </p>
            {(admins ?? []).length > 0 && (
              <ul className="mt-3 flex flex-col gap-2">
                {(admins ?? []).map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ground px-4 py-3">
                    <span className="flex items-center gap-3">
                      <span className="text-sm font-bold">{a.full_name ?? "Unnamed"}</span>
                      <span className={a.is_active ? ui.badgeActive : ui.badgeMuted}>
                        {a.is_active ? "Active" : "Disabled"}
                      </span>
                    </span>
                    <ResetPasswordButton userId={a.id} />
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4">
              <AddAdminForm companyId={company.id} />
            </div>
          </section>
        </div>

        <section className={`${ui.card} min-w-0 flex-[1_1_300px] p-[22px]`}>
          <h2 className="mb-1 text-lg font-extrabold">Commission and subscription</h2>
          <p className="mb-4 text-sm text-muted">Only visible to you.</p>
          <TermsForm
            companyId={company.id}
            commission={company.company_terms ? Number(company.company_terms.commission_pct) : null}
            minCommission={company.company_terms ? Number(company.company_terms.min_commission_qar) : null}
            subscription={company.company_terms ? Number(company.company_terms.subscription_fee_qar) : null}
          />
        </section>
      </div>
    </>
  );
}
