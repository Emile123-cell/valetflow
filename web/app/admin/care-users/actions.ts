"use server";

import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export type CareState = { error: string | null; tempPassword?: string; email?: string };

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

// Add a customer care agent (FR-A6). The temporary password is shown once.
export async function createCareUser(_prev: CareState, formData: FormData): Promise<CareState> {
  await requireSuperAdmin();
  const fullName = text(formData, "full_name");
  const email = text(formData, "email").toLowerCase();
  if (!fullName) return { error: "Enter the person's name." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email." };

  const tempPassword = randomBytes(9).toString("base64url");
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

  refresh();
  return { error: null, tempPassword, email };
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
