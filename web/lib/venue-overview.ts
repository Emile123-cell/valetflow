import "server-only";
import { createClient } from "@/lib/supabase/server";

export type VenueNumbers = {
  venue_id: string;
  venue_name: string;
  status: "active" | "suspended";
  checked_in: number;
  parked: number;
  waiting: number;
  on_the_way: number;
  ready: number;
  longest_wait_since: string | null;
  tickets_today: number;
  completed_today: number;
  revenue_today_qar: number;
  drivers_on_shift: number;
  drivers_total: number;
};

// Today's numbers for each venue the signed-in person looks after.
// Counted by the database, so they stay right however many tickets there are.
export async function venueOverview(): Promise<VenueNumbers[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("venue_overview");
  if (error) throw new Error(`Could not load the venue numbers: ${error.message}`);
  return ((data ?? []) as VenueNumbers[]).map((v) => ({
    ...v,
    revenue_today_qar: Number(v.revenue_today_qar),
  }));
}

export function sum(rows: VenueNumbers[], pick: (v: VenueNumbers) => number): number {
  return rows.reduce((total, v) => total + pick(v), 0);
}

export function openCars(v: VenueNumbers): number {
  return v.checked_in + v.parked + v.waiting + v.on_the_way + v.ready;
}

// "5 min", "1 h 05 min"
export function since(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}
