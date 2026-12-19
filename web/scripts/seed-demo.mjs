#!/usr/bin/env node
// =====================================================================
// ValetFlow demo data: sample companies, staff for every role, a guest,
// and trips in every state, created through the same database functions
// the apps use (so the ledger, earnings and reports are realistic).
//
// Use ONLY on a demo or local Supabase project, never on one with real
// guests. Run from the web/ folder:
//
//   NEXT_PUBLIC_SUPABASE_URL=...  SUPABASE_SECRET_KEY=...  \
//   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...  DEMO_PASSWORD=...  \
//   node scripts/seed-demo.mjs --this-is-a-demo-project
//
// Every demo login uses DEMO_PASSWORD (at least 10 characters). Safe to run
// twice: anything that already exists is reused.
// =====================================================================
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const password = process.env.DEMO_PASSWORD;

if (!process.argv.includes("--this-is-a-demo-project")) {
  console.error("Refusing to run without --this-is-a-demo-project (it adds sample users and trips).");
  process.exit(1);
}
if (!url || !secret || !publishable) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.");
  process.exit(1);
}
if (!password || password.length < 10) {
  console.error("Set DEMO_PASSWORD to the password every demo login should use (at least 10 characters).");
  process.exit(1);
}

const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

function must(result, what) {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

// A signed-in client for one demo user, to act exactly as the apps do
async function as(email) {
  const client = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  must(await client.auth.signInWithPassword({ email, password }), `sign in ${email}`);
  return client;
}

const PEOPLE = [
  { key: "owner", email: "owner@example.com", name: "Demo Owner", role: "super_admin" },
  { key: "admin", email: "admin@example.com", name: "Amal (company admin)", role: "company_admin", company: "pearl" },
  { key: "manager", email: "manager@example.com", name: "Omar (venue manager)", role: "venue_manager", company: "pearl", venue: true },
  { key: "driver", email: "driver@example.com", name: "Ravi (driver)", role: "driver", company: "pearl", venue: true, location: true },
  { key: "driver2", email: "driver2@example.com", name: "Joseph (driver)", role: "driver", company: "pearl", venue: true, location: true },
  { key: "care", email: "care@example.com", name: "Sara (customer care)", role: "customer_care" },
  { key: "bravo", email: "bravo-admin@example.com", name: "Bravo admin", role: "company_admin", company: "bravo" },
  { key: "guest", email: "guest@example.com", name: "Demo Guest", role: "customer", guest: true },
];

async function findUserByEmail(email) {
  for (let page = 1; page <= 20; page++) {
    const data = must(await admin.auth.admin.listUsers({ page, perPage: 200 }), "list users");
    const hit = data.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function ensureUser(p) {
  const existing = await findUserByEmail(p.email);
  if (existing) {
    must(await admin.auth.admin.updateUserById(existing.id, { password }), `reset ${p.email}`);
    return existing.id;
  }
  const created = must(
    await admin.auth.admin.createUser({
      email: p.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: p.name, ...(p.guest ? { password_set: true } : {}) },
    }),
    `create ${p.email}`,
  );
  return created.user.id;
}

async function ensureRow(table, match, values) {
  let query = admin.from(table).select("*");
  for (const [k, v] of Object.entries(match)) query = query.eq(k, v);
  const found = must(await query.limit(1), `find ${table}`);
  if (found.length) return found[0];
  return must(await admin.from(table).insert({ ...match, ...values }).select("*").single(), `insert ${table}`);
}

async function main() {
  console.log("Creating demo companies…");
  const pearl = await ensureRow("companies", { name: "Pearl Valet Co." }, { contact_email: "admin@example.com" });
  const bravo = await ensureRow("companies", { name: "Bravo Valet" }, {});
  must(await admin.from("companies").update({ status: "active" }).in("id", [pearl.id, bravo.id]), "activate companies");
  for (const c of [pearl, bravo]) {
    must(
      await admin.from("company_terms").upsert({ company_id: c.id, commission_pct: 15, min_commission_qar: 2, subscription_fee_qar: 0 }),
      "terms",
    );
  }
  const hotel = await ensureRow("venues", { company_id: pearl.id, name: "Sharq Village Hotel" }, { name_ar: "فندق قرية الشرق" });
  const entrance = await ensureRow("locations", { venue_id: hotel.id, name: "Main entrance" }, { name_ar: "المدخل الرئيسي" });
  const cafe = await ensureRow("venues", { company_id: bravo.id, name: "Corniche Cafe" }, {});
  await ensureRow("locations", { venue_id: cafe.id, name: "Main entrance" }, {});
  for (const v of [hotel, cafe]) {
    await ensureRow(
      "price_plans",
      { venue_id: v.id, status: "approved" },
      { valet_fee_qar: 20, grace_minutes: 3, late_fee_qar: 10, reviewed_at: new Date().toISOString() },
    );
  }
  const companyOf = { pearl: pearl.id, bravo: bravo.id };

  console.log("Creating demo logins…");
  const ids = {};
  for (const p of PEOPLE) {
    ids[p.key] = await ensureUser(p);
    if (p.role !== "customer") {
      must(
        await admin
          .from("profiles")
          .update({
            role: p.role,
            full_name: p.name,
            company_id: p.company ? companyOf[p.company] : null,
            venue_id: p.venue ? hotel.id : null,
            location_id: p.location ? entrance.id : null,
            is_active: true,
            must_change_password: false,
          })
          .eq("id", ids[p.key]),
        `profile ${p.email}`,
      );
    }
    if (p.role === "driver") {
      must(await admin.from("driver_status").upsert({ driver_id: ids[p.key], state: "available" }), "driver status");
    }
  }

  // Guest's personal QR code (created on first sign-in, as in the app)
  const guest = await as("guest@example.com");
  const customer = must(await guest.rpc("ensure_customer"), "ensure customer")[0];
  must(await admin.from("customers").update({ full_name: "Demo Guest" }).eq("id", customer.id), "guest name");

  const existingTrips = must(await admin.from("tickets").select("id").eq("company_id", pearl.id).limit(1), "trips");
  if (existingTrips.length) {
    console.log("Demo trips already exist, skipping.");
  } else {
    console.log("Creating demo trips…");
    const driver = await as("driver@example.com");
    const checkIn = async (plate, make, model, color, withGuest) =>
      must(
        await driver.rpc("check_in_car", {
          p_plate: plate,
          p_make: make,
          p_model: model,
          p_color: color,
          p_key: String(Math.floor(Math.random() * 90) + 10),
          p_spot: `B${Math.floor(Math.random() * 40) + 1}`,
          p_customer_qr: withGuest ? customer.qr_token : null,
        }),
        `check in ${plate}`,
      )[0].ticket_id;
    const move = async (ticketId, ...statuses) => {
      for (const status of statuses) {
        must(await driver.from("tickets").update({ status }).eq("id", ticketId), `${status} ${ticketId}`);
      }
    };

    // 1. Past trip, paid cash, handed over (guest history, ledger, earnings)
    const t1 = await checkIn("123456", "Toyota", "Land Cruiser", "White", true);
    await move(t1, "requested", "accepted", "retrieving", "ready");
    must(await driver.rpc("record_cash_payment", { p_ticket_id: t1 }), "cash t1");
    await move(t1, "completed");

    // 2. Past trip, paid by DEMO card, handed over
    const t2 = await checkIn("654321", "Nissan", "Patrol", "Black", true);
    await move(t2, "requested", "accepted", "retrieving", "ready");
    must(
      await admin.rpc("record_card_payment", { p_ticket_id: t2, p_amount: 20, p_gateway_ref: `demo_seed_${t2}` }),
      "card t2",
    );
    await move(t2, "completed");

    // 3. Walk-in guest without the app, paid cash
    const t3 = await checkIn("777888", "Lexus", "LX", "Silver", false);
    await move(t3, "requested", "accepted", "retrieving", "ready");
    must(await driver.rpc("record_cash_payment", { p_ticket_id: t3 }), "cash t3");
    await move(t3, "completed");

    // 4. Waiting in the queue (shows on the live board and the driver app)
    const t4 = await checkIn("246810", "Mercedes", "G 63", "Grey", false);
    await move(t4, "requested");

    // 5. The guest's car, parked now: request it from the guest app
    await checkIn("112233", "Range Rover", "Sport", "Blue", true);

    // A problem report on the first trip, with a care reply
    const conv = must(await guest.rpc("report_problem", { p_ticket_id: t1, p_message: "I think my sunglasses were left in the car." }), "report");
    const care = await as("care@example.com");
    must(
      await care.from("messages").insert({ conversation_id: conv, sender_type: "agent", body: "Thanks for telling us. The team found them and will keep them at the valet desk." }),
      "care reply",
    );
  }

  console.log("\nDemo ready. Every login uses your DEMO_PASSWORD.\n");
  console.table([
    { role: "Platform owner (super admin)", email: "owner@example.com", where: "Dashboard /login" },
    { role: "Valet company admin", email: "admin@example.com", where: "Dashboard /login" },
    { role: "Venue manager", email: "manager@example.com", where: "Dashboard /login" },
    { role: "Customer care", email: "care@example.com", where: "Dashboard /login" },
    { role: "Driver", email: "driver@example.com", where: "Driver app" },
    { role: "Second driver", email: "driver2@example.com", where: "Driver app" },
    { role: "Other company admin", email: "bravo-admin@example.com", where: "Dashboard /login" },
    { role: "Guest", email: "guest@example.com", where: "Guest app" },
  ]);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
