# Pilot readiness (BRD Phase 1)

This branch closes the Phase 1 gaps that need no business decision. The
rules live in the database, so the web dashboard, the driver app and the
customer app all follow them, whatever screen they use.

## What changed

| BRD item | Before | Now |
| --- | --- | --- |
| BRU-4, BRU-6 commission | Percentage only | Valet fee: larger of % and per-company minimum (new field in the admin company forms), never above the fee. Late fee: % only |
| FR-A3 rate changes | Read live from company terms | Terms locked on each ticket when parked (`ticket_terms`, super admin only) |
| BR-06, BRU-7, BRU-9 ledger | `platform_earnings` rows, deleted on change | Append-only `ledger_entries`, posted at hand-over; reversals only |
| BR-09, FR-C2 refund and waiver | Not built | `refund_payment()` and `waive_late_fee()` for customer care, each once, logged |
| BR-10, FR-A5, BRU-10 payouts | Not built | `record_payout()` blocks payouts above what is owed; `company_balance()` |
| BR-07, BRU-11 hidden money | Staff could read gross and edit payments | Gross column hidden from staff and drivers; payments written only by database functions |
| BRU-12 suspension | Suspending a company changed nothing | Staff of a suspended company lose all data access at once; web sign-in refuses them |
| Security: audit log | None | `audit_log` for company, commission, price review, staff access, refunds, waivers, payouts |
| Security: cookies, HTTPS | Defaults | Secure cookies in production; HSTS and other security headers |
| Payments | Cash only | Card payment entry point `record_card_payment()` (server only, amount checked, repeats ignored) and a gateway interface in `web/lib/payments/gateway.ts` that refuses until a gateway is chosen |

Money stays in exact decimal (`numeric(10,2)`), which meets the BRD's
"totals are exact" aim without converting to fils.

## How to run the checks

```bash
supabase/tests/run.sh
```

Needs Postgres 15+ installed locally (no Docker, no Supabase project). It
applies every migration to a throwaway database and runs
`supabase/tests/pilot_acceptance.sql`: 68 checks (87 with the screens branch) covering the commission
rules, posting at hand-over, late fee window, waiver once, refund once,
payouts, hidden money, tenant isolation and suspension. GitHub runs the same
checks on every pull request that touches `supabase/`.

## Phase 1 acceptance criteria (BRD section 14)

| Criterion | Status |
| --- | --- |
| New tenant created, admin logs in with temporary password | Already built (web admin); not covered by the database checks |
| Valet scans guest code, guest sees car within 5 seconds | Built (check-in + realtime); timing needs a test on a real device |
| Accept, retrieve, ready; hand-over posts correct ledger entries | Checked |
| Commission rule and commission + share = amount paid | Checked |
| Late fee only after 3 minutes, waivable once | Checked |
| Refund reverses the company share, not repeatable | Checked |
| No tenant or valet data contains gross or commission | Checked (see open decision on fees below) |
| Tenant can't see or change another tenant's tickets | Checked |
| Payout larger than owed is rejected | Checked |
| Suspended tenant can't log in; active session ended | Checked in the database; web sign-in updated |

## Still open (needs the founder)

1. **Payment gateway**: which licensed Qatar gateway. The adapter then goes in
   `web/lib/payments/gateway.ts`, plus a webhook route.
2. **Who pays the gateway fee**: platform, company or guest. This changes the
   split, so it should be settled before card payments go live.
3. **Hosting**: where the web dashboard runs (HTTPS) and which Supabase plan
   (daily backups need a paid plan).
4. **Fees seen by drivers**: BRU-11 says valets never see the fee, but drivers
   collect cash and the app shows the amount to collect. Keep cash, or go card
   only for the pilot?
5. **Who sets the guest fee**: BR-02 says only the aggregator; the app lets
   venues propose a fee for the super admin to approve.
6. **Privacy policy text**, and whether the pilot needs Arabic.

## Screens (second branch)

| BRD item | Where |
| --- | --- |
| FR-A4 transaction log with filters and CSV export | Admin > Transactions |
| FR-A5 payouts, blocked above what is owed | Admin > Payouts |
| FR-A6 add, deactivate and reactivate care agents | Admin > Customer care users |
| FR-C2, FR-C3 trip lookup, refund, waive late fee | Customer care (`/care`, care agents sign in on the same page) |
| FR-T4 company earnings: owed, today, 7 days, payouts, per-trip share | Venue dashboard > Earnings (company admin only) |

Still to build: the care inbox and guest chat (BR-11), the chatbot (BR-12),
Arabic, and a "suspended" message in the driver app (its data simply stops
loading today).
