import { Suspense } from "react";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui } from "@/components/ui";
import { AddCareUserForm, ResetCarePasswordButton } from "./forms";
import { setCareUserActive } from "./actions";

export const metadata = { title: "Customer care users · ValetFlow admin" };

type Agent = { id: string; full_name: string | null; is_active: boolean; created_at: string };

export default function CareUsersPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Customer care users</h1>
      <p className="mt-1 text-sm text-muted">
        Agents can look up trips, refund a trip and waive a late fee. They never see commission.
      </p>
      <div className="mt-5 flex flex-wrap items-start gap-4">
        <section className={`${ui.card} min-w-0 flex-[2_1_420px] overflow-x-auto`}>
          <Suspense fallback={<p className="p-6 text-sm text-muted">Loading agents…</p>}>
            <Agents />
          </Suspense>
        </section>
        <section className={`${ui.card} min-w-0 flex-[1_1_300px] p-[22px]`}>
          <h2 className="mb-4 text-lg font-extrabold">Add an agent</h2>
          <AddCareUserForm />
        </section>
      </div>
    </>
  );
}

async function Agents() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, is_active, created_at")
    .eq("role", "customer_care")
    .order("created_at");
  const agents = (data ?? []) as Agent[];

  if (agents.length === 0) {
    return <p className="p-6 text-sm text-muted">No agents yet. Add the first one here.</p>;
  }

  return (
    <table className="w-full min-w-[420px] border-collapse text-sm">
      <thead>
        <tr className="text-left text-xs uppercase tracking-wider text-muted">
          <th className="px-[22px] py-3 font-bold">Agent</th>
          <th className="px-[22px] py-3 font-bold">Status</th>
          <th className="px-[22px] py-3" />
        </tr>
      </thead>
      <tbody>
        {agents.map((a) => (
          <tr key={a.id} className="border-t border-line">
            <td className="px-[22px] py-3.5 font-bold">{a.full_name ?? "Unnamed"}</td>
            <td className="px-[22px] py-3.5">
              <span className={a.is_active ? ui.badgeActive : ui.badgeMuted}>
                {a.is_active ? "Active" : "Deactivated"}
              </span>
            </td>
            <td className="flex flex-col items-end gap-2 px-[22px] py-3.5">
              <form action={setCareUserActive}>
                <input type="hidden" name="user_id" value={a.id} />
                <input type="hidden" name="active" value={a.is_active ? "false" : "true"} />
                <button type="submit" className={ui.secondary}>
                  {a.is_active ? "Deactivate" : "Reactivate"}
                </button>
              </form>
              {a.is_active && <ResetCarePasswordButton userId={a.id} />}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
