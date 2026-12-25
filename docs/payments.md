# Payments and revenue (BRD v1.0, phase 7)

This replaces the money rules of the earlier pilot BRD described in
`pilot-readiness.md` where the two differ.

| BRD item | How it works |
| --- | --- |
| PAY-01, BR-10 | A price has a fee, included hours, a late fee and the hour the late fee starts. The late fee is charged once, when the car has been with the valet that many hours. |
| PAY-02 to 04 | An approved entrance price wins over the venue price. Prices can't be edited, only replaced. Approvals and rejections record who, when and why. |
| PAY-05, 06 | The database works out the amount. A ticket can't be completed until cash is recorded, or a venue manager marks it complimentary with a reason. |
| PAY-07 | Each payment stores method, amount charged, cash received, currency, who and when. |
| PAY-09 | Commission is % x amount paid, rounded per ticket. Companies see what guests paid, never the split per ticket. |
| PAY-10, 11 | On the 1st (00:05 in Qatar) each company gets an invoice and a settlement for the month that ended, as drafts. |

A settlement goes draft, issued, paid (Admin > Settlements and invoices). The
company sees it from "issued" (Billing). Amounts are locked once issued; "Back
to draft" allows a correction until it is paid.

## Rules the BRD leaves open, and what the code does

- A refund lowers the settlement of the month in which it is made.
- The subscription is the full monthly fee, also for a company's first month.
- A suspended company with no paid tickets that month is not charged a subscription.
- Settlements are due on the 15th.
- A price proposed before this update has no included hours, so it charges no
  late fee until the venue proposes a new one.
- The optional minimum commission per company still exists. It must stay at 0
  for the commission to be exactly the percentage.

## Monthly run

The billing migration schedules the run with `pg_cron`, which Supabase
provides. Where it is missing, the migration says so and the super admin
starts each month with "Create missing drafts". The run is safe to repeat.

The hand calculation for one month of tickets is in
`supabase/tests/pilot_z_billing.sql`.
