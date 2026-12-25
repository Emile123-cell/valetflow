// Working out which price is in force, shared by the prices pages.

export type Plan = {
  id: string;
  venue_id: string;
  location_id: string | null;
  valet_fee_qar: number;
  included_hours: number | null;
  late_fee_start_hour: number | null;
  late_fee_qar: number;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at: string | null;
};

export const PLAN_COLUMNS =
  "id, venue_id, location_id, valet_fee_qar, included_hours, late_fee_start_hour, late_fee_qar, status, created_at, reviewed_at";

function inScope(plans: Plan[], venueId: string, locationId: string | null): Plan[] {
  return plans.filter((p) => p.venue_id === venueId && p.location_id === locationId);
}

// The price being charged now for a whole venue (locationId null) or for one
// entrance's own price: the newest approval wins, as in the database.
export function currentPlan(plans: Plan[], venueId: string, locationId: string | null): Plan | undefined {
  return inScope(plans, venueId, locationId)
    .filter((p) => p.status === "approved")
    .sort((a, b) => (b.reviewed_at ?? "").localeCompare(a.reviewed_at ?? ""))[0];
}

// What the next proposal should build on: a request still waiting for
// approval, otherwise the current price. That way a new valet fee and a new
// late-fee rule sent one after the other don't undo each other.
export function latestPlan(plans: Plan[], venueId: string, locationId: string | null): Plan | undefined {
  const pending = inScope(plans, venueId, locationId)
    .filter((p) => p.status === "pending")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return pending ?? currentPlan(plans, venueId, locationId);
}

export type LateFeeRule = Pick<Plan, "included_hours" | "late_fee_start_hour" | "late_fee_qar">;

export const NO_LATE_FEE: LateFeeRule = { included_hours: null, late_fee_start_hour: null, late_fee_qar: 0 };

// The late-fee part of a plan. Plans from before hours were introduced have
// no included hours, and the database charges no late fee on them.
export function lateFeeRule(plan: Plan | undefined): LateFeeRule {
  if (!plan || plan.included_hours === null) return NO_LATE_FEE;
  return {
    included_hours: plan.included_hours,
    late_fee_start_hour: plan.late_fee_start_hour ?? plan.included_hours,
    late_fee_qar: Number(plan.late_fee_qar),
  };
}

export function hours(n: number): string {
  return n === 1 ? "1 hour" : `${n} hours`;
}

export function describeLateFee(rule: LateFeeRule, qar: (n: number) => string): string {
  if (rule.included_hours === null || Number(rule.late_fee_qar) === 0) return "No late fee";
  return `${qar(Number(rule.late_fee_qar))} after ${hours(rule.late_fee_start_hour ?? rule.included_hours)}`;
}
