-- =====================================================================
-- ValetFlow: update 10 — "Checked in" status (BRD section 7)
-- A car is Checked in when the driver scans the QR or card, and Parked
-- once the driver has parked it and added the bay note.
-- In its own file because Postgres can't use a new status value in the
-- same transaction that adds it.
-- =====================================================================
alter type public.ticket_status add value if not exists 'checked_in' before 'parked';
