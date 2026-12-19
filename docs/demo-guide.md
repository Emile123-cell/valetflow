# Try the ValetFlow demo

Everything runs in demo mode: card payments go through a **DEMO checkout**
that never asks for card details and moves no money, and the demo data is
made-up companies, staff, a guest and trips.

There are two ways to run it. **Option A** needs nothing but your computer.
**Option B** gives you a link you can open from anywhere.

## Demo logins

The demo script creates these logins. They all use the password you choose
as `DEMO_PASSWORD`.

| Who | Email | Where |
| --- | --- | --- |
| Platform owner (super admin) | owner@example.com | Dashboard |
| Valet company admin | admin@example.com | Dashboard |
| Venue manager | manager@example.com | Dashboard |
| Customer care | care@example.com | Dashboard |
| Driver | driver@example.com (also driver2@example.com) | Driver app |
| Guest | guest@example.com | Guest app |
| Another company's admin (to check they see nothing of the first) | bravo-admin@example.com | Dashboard |

The demo data has: two valet companies, the Sharq Village Hotel with one
entrance (QAR 20 fee, 3 minutes free wait, QAR 10 late fee), three finished
trips (cash, demo card, walk-in), one car waiting in the queue, the guest's
car parked and ready to request, and a guest problem report with a care reply.

## Option A: on your computer

Needs Docker Desktop, Node 22 and the Supabase CLI
(`npm install -g supabase`, or use `npx supabase`).

1. Start a local Supabase (this applies every migration):
   ```bash
   supabase start
   supabase status -o env
   ```
   Note `API_URL`, `PUBLISHABLE_KEY` and `SECRET_KEY`.
2. Set up the dashboard:
   ```bash
   cd web
   cp .env.example .env.local
   ```
   Put the three values in `.env.local` and keep `PAYMENT_GATEWAY=demo`.
3. Add the demo data (choose any password of 10+ characters):
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=<API_URL> NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY> \
   SUPABASE_SECRET_KEY=<SECRET_KEY> DEMO_PASSWORD=<your password> \
   node scripts/seed-demo.mjs --this-is-a-demo-project
   ```
4. Start the dashboard: `npm install` then `npm run dev`, and open
   http://localhost:3000/login.
5. Phones: install **Expo Go**. Find your computer's address on your Wi-Fi
   (for example `192.168.1.20`). In `customer/src/config.ts` and
   `driver/src/config.ts`, set `SUPABASE_URL` to `http://192.168.1.20:54321`
   and `SUPABASE_PUBLISHABLE_KEY` to the local `PUBLISHABLE_KEY`. In
   `customer/src/config.ts` also set `WEB_URL` to `http://192.168.1.20:3000`.
   Then in each of `customer/` and `driver/` run `npm install` and
   `npx expo start`, and scan the QR code with Expo Go.
   (Don't commit these config changes; they point at your computer.)

## Option B: a link you can open anywhere

Two steps here are yours, because they use your accounts:

1. **Create a separate free Supabase project for the demo** (so demo data
   never mixes with real guests). Then, from the repo folder:
   ```bash
   supabase link --project-ref <demo project ref>
   supabase db push
   ```
   and run step 3 of Option A with that project's URL and keys
   (Project settings > API keys).
2. **Point Vercel at the dashboard.** Your Vercel project builds the repo's
   root folder, which has no app in it, so its previews finish in seconds.
   In Vercel > the project > Settings:
   - Build and Deployment > Root Directory: `web`
   - Environment Variables: `NEXT_PUBLIC_SUPABASE_URL`,
     `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (the demo
     project's) and `PAYMENT_GATEWAY` = `demo`

   Each pull request then gets a working preview link, and the main branch
   gets the live demo address.

For the phones, set the demo project's URL and key in both apps'
`config.ts`, and `WEB_URL` to the Vercel address, then use Expo Go as in
Option A.

## A 10-minute walk-through

1. **Guest app** (guest@example.com): the Ticket tab shows the parked Range
   Rover. Press **Bring my car**.
2. **Driver app** (driver@example.com): the request appears in the queue.
   Accept it, start retrieving, then mark it ready.
3. **Guest app**: the 3-minute free wait starts counting down. Press
   **Pay by card (demo)**, then **Simulate successful payment** on the DEMO
   page. (Try **Simulate declined card** first if you like.) Back in the app
   the ticket shows Paid.
4. **Driver app**: hand the car over.
5. **Dashboard as owner**: Transactions shows the QAR 20 split into QAR 3
   commission and QAR 17 for the company; Payouts shows what the company is
   owed, and you can record a payout (it refuses more than is owed).
6. **Dashboard as company admin**: Earnings shows only the company's share,
   never the gross or the commission.
7. **Dashboard as care**: Trip lookup, search `112233`, and refund the trip
   or waive a late fee (each works once). Inbox shows the guest's report.
8. **Guest app**: Help tab. Ask "what is the late fee?", or report a
   problem on a past visit and watch care's reply arrive.
9. **Dashboard as owner**: Companies > suspend Pearl Valet Co. The driver
   and company admin lose access straight away. Reactivate it afterwards.

## Turning demo payments off

Remove `PAYMENT_GATEWAY` (or leave it empty). The "Pay by card" checkout
then refuses, and the DEMO page returns "not found". Use this for any real
pilot until a licensed Qatar gateway is connected.
