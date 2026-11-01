import { Suspense } from "react";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";

export const metadata = { title: "Live board · ValetFlow" };

const STATUS_LABEL: Record<string, string> = {
  parked: "Parked",
  requested: "In queue",
  accepted: "Accepted",
  retrieving: "Retrieving",
  ready: "Ready",
};

const STATUS_STYLE: Record<string, string> = {
  parked: ui.badgeMuted,
  requested: "rounded-xl bg-warn-bg px-2.5 py-1 text-xs font-extrabold text-warn",
  accepted: "rounded-xl bg-blue px-2.5 py-1 text-xs font-extrabold text-white",
  retrieving: "rounded-xl bg-blue px-2.5 py-1 text-xs font-extrabold text-white",
  ready: "rounded-xl bg-navy px-2.5 py-1 text-xs font-extrabold text-white",
};

type TicketRow = {
  id: string;
  plate_number: string;
  car_make: string | null;
  car_model: string | null;
  car_color: string | null;
  parking_spot: string | null;
  key_number: string | null;
  status: string;
  created_at: string;
  requested_at: string | null;
  venues: { name: string } | null;
  locations: { name: string } | null;
  driver: { full_name: string | null } | null;
};

export default function LiveBoardPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading live board…</p>}>
      <LiveBoard />
    </Suspense>
  );
}

function startOfTodayInQatar(): string {
  const qatar = new Date(Date.now() + 3 * 60 * 60 * 1000);
  qatar.setUTCHours(0, 0, 0, 0);
  return new Date(qatar.getTime() - 3 * 60 * 60 * 1000).toISOString();
}

function since(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  return `${h} h ${String(minutes % 60).padStart(2, "0")} min`;
}

async function LiveBoard() {
  const profile = await requireVenueStaff();
  const supabase = await createClient();
  const now = Date.now();

  const [{ data: tickets }, { data: drivers }, { data: payments }, { data: company }] =
    await Promise.all([
      supabase
        .from("tickets")
        .select(
          "id, plate_number, car_make, car_model, car_color, parking_spot, key_number, status, created_at, requested_at, venues(name), locations(name), driver:profiles!tickets_assigned_driver_id_fkey(full_name)",
        )
        .not("status", "in", "(completed,cancelled)")
        .order("created_at", { ascending: false }),
      supabase.from("driver_status").select("driver_id, state"),
      supabase
        .from("payments")
        .select("company_share_qar")
        .eq("status", "paid")
        .gte("paid_at", startOfTodayInQatar()),
      profile.companyId
        ? supabase.from("companies").select("name").eq("id", profile.companyId).single()
        : Promise.resolve({ data: null }),
    ]);

  const rows = (tickets ?? []) as unknown as TicketRow[];
  const count = (s: string[]) => rows.filter((t) => s.includes(t.status)).length;
  const queue = rows
    .filter((t) => t.status === "requested")
    .sort((a, b) => (a.requested_at ?? "").localeCompare(b.requested_at ?? ""));
  const queuePos = new Map(queue.map((t, i) => [t.id, i + 1]));
  const onShift = (drivers ?? []).filter((d) => d.state !== "off_shift").length;
  const earnings = (payments ?? []).reduce((s, p) => s + Number(p.company_share_qar ?? 0), 0);

  return (
    <>
      <h1 className="text-[26px] font-extrabold">Live board</h1>
      <p className="mt-1 text-sm text-muted">
        {(company as { name: string } | null)?.name ?? ""}
        {profile.role === "company_admin" ? " · all venues" : ""} · refresh the page to update
      </p>

      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
        <Stat label="Parked" value={String(count(["parked"]))} />
        <Stat label="Waiting in queue" value={String(queue.length)} highlight={queue.length > 0} />
        <Stat label="Being retrieved" value={String(count(["accepted", "retrieving"]))} />
        <Stat label="Drivers on shift" value={`${onShift} of ${(drivers ?? []).length}`} />
        <Stat label="Today's earnings" value={qar(earnings)} small />
      </div>

      <div className={`${ui.card} mt-5 overflow-x-auto`}>
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted">
            No cars right now. Cars appear here as soon as a driver checks one in.
          </p>
        ) : (
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-[18px] py-3.5 font-bold">Plate</th>
                <th className="px-[18px] py-3.5 font-bold">Car</th>
                <th className="px-[18px] py-3.5 font-bold">Venue · Entrance</th>
                <th className="px-[18px] py-3.5 font-bold">Spot · Key</th>
                <th className="px-[18px] py-3.5 font-bold">Driver</th>
                <th className="px-[18px] py-3.5 font-bold">Status</th>
                <th className="px-[18px] py-3.5 font-bold">Time</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="border-t border-line">
                  <td className="px-[18px] py-3.5 font-extrabold">{t.plate_number}</td>
                  <td className="px-[18px] py-3.5">
                    {[t.car_color, t.car_make, t.car_model].filter(Boolean).join(" ") || "—"}
                  </td>
                  <td className="px-[18px] py-3.5">
                    {t.venues?.name} · {t.locations?.name}
                  </td>
                  <td className="px-[18px] py-3.5">
                    {t.parking_spot ?? "—"} · {t.key_number ? `#${t.key_number}` : "—"}
                  </td>
                  <td className="px-[18px] py-3.5 text-muted">{t.driver?.full_name ?? "—"}</td>
                  <td className="px-[18px] py-3.5">
                    <span className={STATUS_STYLE[t.status] ?? ui.badgeMuted}>
                      {STATUS_LABEL[t.status] ?? t.status}
                      {t.status === "requested" ? ` · ${queuePos.get(t.id)}` : ""}
                    </span>
                  </td>
                  <td className="px-[18px] py-3.5 text-muted">
                    {since(t.requested_at ?? t.created_at, now)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-3 text-xs text-muted">
        Customer names and phone numbers are not shown to venue staff.
      </p>
    </>
  );
}

function Stat({
  label,
  value,
  highlight = false,
  small = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  small?: boolean;
}) {
  return (
    <div
      className={`rounded-[14px] bg-white px-[18px] py-4 ${
        highlight ? "shadow-[inset_0_0_0_2px_#0066FF]" : ""
      }`}
    >
      <div className="text-[13px] font-semibold text-muted">{label}</div>
      <div className={`mt-1 font-extrabold ${small ? "text-[22px]" : "text-[30px]"}`}>{value}</div>
    </div>
  );
}
