"use server";

import { refresh } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { deliverTempPassword, newTempPassword, type LoginDetails } from "@/lib/temp-password";

export type CareState = { error: string | null; login?: LoginDetails };

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

// Add a customer care agent (FR-A6). The temporary password is emailed.
export async function createCareUser(_prev: CareState, formData: FormData): Promise<CareState> {
  await requireSuperAdmin();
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
    const msg = error?.message ?? "unknown error";
    console.error("createCareUser failed:", msg);
    return {
      error: msg.toLowerCase().includes("already")
        ? "An account with this email already exists."
        : `Could not create the login: ${msg}`,
    };
  }

  const { error: roleError } = await admin
    .from("profiles")
    .update({ role: "customer_care", full_name: fullName, must_change_password: true })
    .eq("id", created.user.id);
  if (roleError) {
    console.error("createCareUser role update failed:", roleError.message);
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Could not set up the account. Try again." };
  }

  const login = await deliverTempPassword({ email, name: fullName, role: "customer_care" }, tempPassword, "new");
  refresh();
  return { error: null, login };
}

// Give an agent a new temporary password (AUTH-07)
export async function resetCarePassword(_prev: CareState, formData: FormData): Promise<CareState> {
  await requireSuperAdmin();
  const userId = text(formData, "user_id");
  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("id, role, full_name").eq("id", userId).single();
  if (!target || target.role !== "customer_care") return { error: "This account can't be reset here." };

  const tempPassword = newTempPassword();
  const { data: updated, error } = await admin.auth.admin.updateUserById(userId, { password: tempPassword });
  if (error) return { error: `Could not reset: ${error.message}` };
  const { error: flagError } = await admin.from("profiles").update({ must_change_password: true }).eq("id", userId);
  if (flagError) return { error: "Could not finish the reset. Try again." };

  const login = await deliverTempPassword(
    { email: updated.user.email ?? "", name: target.full_name, role: target.role },
    tempPassword,
    "reset",
  );
  return { error: null, login };
}

// Deactivate or reactivate an agent. Deactivated agents can't sign in and
// their open session stops working (the database checks is_active).
export async function setCareUserActive(formData: FormData) {
  await requireSuperAdmin();
  const userId = text(formData, "user_id");
  const active = text(formData, "active") === "true";
  const admin = createAdminClient();

  const { data: target } = await admin.from("profiles").select("id, role").eq("id", userId).single();
  if (!target || target.role !== "customer_care") return;

  await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
  await admin.from("profiles").update({ is_active: active }).eq("id", userId);
  refresh();
}
