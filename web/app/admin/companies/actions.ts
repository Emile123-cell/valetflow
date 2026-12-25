"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deliverTempPassword, newTempPassword, type LoginDetails } from "@/lib/temp-password";

export type FormState = { error: string | null; ok?: string | null };

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function parseCommission(raw: string): number | null {
  const n = Number(raw);
  return raw !== "" && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

function parseMoney(raw: string): number | null {
  const n = Number(raw === "" ? "0" : raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ---------------------------------------------------------------------
// Onboard a new company (company + its commission and subscription)
// ---------------------------------------------------------------------
export async function onboardCompany(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSuperAdmin();

  const name = text(formData, "name");
  const nameAr = text(formData, "name_ar");
  const contactEmail = text(formData, "contact_email");
  const contactPhone = text(formData, "contact_phone");
  const commission = parseCommission(text(formData, "commission_pct"));
  const minCommission = parseMoney(text(formData, "min_commission_qar"));
  const subscription = parseMoney(text(formData, "subscription_fee_qar"));

  if (!name) return { error: "Enter the company name." };
  if (commission === null) return { error: "Commission must be between 0 and 100." };
  if (minCommission === null) return { error: "Minimum commission must be 0 or more." };
  if (subscription === null) return { error: "Subscription must be 0 or more." };

  const supabase = await createClient();
  const { data: company, error } = await supabase
    .from("companies")
    .insert({
      name,
      name_ar: nameAr || null,
      contact_email: contactEmail || null,
      contact_phone: contactPhone || null,
    })
    .select("id")
    .single();

  if (error || !company) return { error: "Could not create the company. Try again." };

  const { error: termsError } = await supabase.from("company_terms").insert({
    company_id: company.id,
    commission_pct: commission,
    min_commission_qar: minCommission,
    subscription_fee_qar: subscription,
  });
  if (termsError) {
    return { error: "Company created, but saving commission failed. Open it and save again." };
  }

  redirect(`/admin/companies/${company.id}`);
}

// ---------------------------------------------------------------------
// Update commission and subscription
// ---------------------------------------------------------------------
export async function saveTerms(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSuperAdmin();

  const companyId = text(formData, "company_id");
  const commission = parseCommission(text(formData, "commission_pct"));
  const minCommission = parseMoney(text(formData, "min_commission_qar"));
  const subscription = parseMoney(text(formData, "subscription_fee_qar"));
  if (commission === null) return { error: "Commission must be between 0 and 100." };
  if (minCommission === null) return { error: "Minimum commission must be 0 or more." };
  if (subscription === null) return { error: "Subscription must be 0 or more." };

  const supabase = await createClient();
  const { error } = await supabase.from("company_terms").upsert({
    company_id: companyId,
    commission_pct: commission,
    min_commission_qar: minCommission,
    subscription_fee_qar: subscription,
    updated_at: new Date().toISOString(),
  });
  if (error) return { error: "Could not save. Try again." };

  refresh();
  return { error: null, ok: "Saved." };
}

// ---------------------------------------------------------------------
// Suspend or reactivate a company
// ---------------------------------------------------------------------
export async function setCompanyStatus(formData: FormData) {
  await requireSuperAdmin();
  const companyId = text(formData, "company_id");
  const status = text(formData, "status") === "suspended" ? "suspended" : "active";

  const supabase = await createClient();
  await supabase.from("companies").update({ status }).eq("id", companyId);
  refresh();
}

// ---------------------------------------------------------------------
// Add a venue to a company
// ---------------------------------------------------------------------
export async function addVenue(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSuperAdmin();
  const companyId = text(formData, "company_id");
  const name = text(formData, "name");
  const nameAr = text(formData, "name_ar");
  const firstEntrance = text(formData, "first_entrance") || "Main entrance";
  if (!name) return { error: "Enter the venue name." };

  const supabase = await createClient();
  const { data: venue, error } = await supabase
    .from("venues")
    .insert({ company_id: companyId, name, name_ar: nameAr || null })
    .select("id")
    .single();
  if (error || !venue) return { error: "Could not add the venue. Try again." };

  // Every venue needs at least one entrance where cars are dropped off.
  await supabase
    .from("locations")
    .insert({ venue_id: venue.id, name: firstEntrance });

  refresh();
  return { error: null, ok: `${name} added.` };
}

// ---------------------------------------------------------------------
// Add an entrance (location) to a venue
// ---------------------------------------------------------------------
export async function addLocation(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSuperAdmin();
  const venueId = text(formData, "venue_id");
  const name = text(formData, "name");
  if (!name) return { error: "Enter the entrance name." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("locations")
    .insert({ venue_id: venueId, name });
  if (error) return { error: "Could not add the entrance. Try again." };

  refresh();
  return { error: null, ok: null };
}

// ---------------------------------------------------------------------
// Create a company admin login (temporary password emailed)
// ---------------------------------------------------------------------
export type AdminState = FormState & { login?: LoginDetails };

export async function createCompanyAdmin(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  await requireSuperAdmin();
  const companyId = text(formData, "company_id");
  const fullName = text(formData, "full_name");
  const email = text(formData, "email").toLowerCase();
  if (!fullName) return { error: "Enter the person's name." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email." };

  const tempPassword = newTempPassword();
  const admin = createAdminClient();

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !created.user) {
    const message = error?.message ?? "unknown error";
    console.error("createCompanyAdmin failed:", message);
    if (message.toLowerCase().includes("already")) {
      return { error: "An account with this email already exists." };
    }
    if (message.toLowerCase().includes("api key") || message.toLowerCase().includes("jwt")) {
      return { error: "The secret key in web/.env.local is wrong. It must start with sb_secret_." };
    }
    return { error: `Could not create the login: ${message}` };
  }

  // The new account starts as a customer; make it this company's admin.
  // Done as the signed-in super admin, which the database rules allow.
  const supabase = await createClient();
  const { error: roleError } = await supabase
    .from("profiles")
    .update({
      role: "company_admin",
      company_id: companyId,
      full_name: fullName,
      must_change_password: true,
    })
    .eq("id", created.user.id);
  if (roleError) {
    console.error("createCompanyAdmin role update failed:", roleError.message);
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Could not set up the account. Try again." };
  }

  const login = await deliverTempPassword({ email, name: fullName, role: "company_admin" }, tempPassword, "new");
  refresh();
  return { error: null, ok: "Login created.", login };
}

// ---------------------------------------------------------------------
// Reset a company admin's password (new temporary password emailed)
// ---------------------------------------------------------------------
export type ResetState = FormState & { login?: LoginDetails };

export async function resetCompanyAdminPassword(
  _prev: ResetState,
  formData: FormData,
): Promise<ResetState> {
  await requireSuperAdmin();
  const userId = text(formData, "user_id");

  const supabase = await createClient();
  const { data: target } = await supabase
    .from("profiles")
    .select("id, role, full_name")
    .eq("id", userId)
    .single();
  if (!target || target.role !== "company_admin") {
    return { error: "This account can't be reset here." };
  }

  const tempPassword = newTempPassword();
  const admin = createAdminClient();
  const { data: updated, error } = await admin.auth.admin.updateUserById(userId, {
    password: tempPassword,
  });
  if (error) return { error: `Could not reset: ${error.message}` };

  const { error: flagError } = await supabase
    .from("profiles")
    .update({ must_change_password: true })
    .eq("id", userId);
  if (flagError) return { error: "Could not finish the reset. Try again." };

  const login = await deliverTempPassword(
    { email: updated.user.email ?? "", name: target.full_name, role: target.role },
    tempPassword,
    "reset",
  );
  return { error: null, login };
}
