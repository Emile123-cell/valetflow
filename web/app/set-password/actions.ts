"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, homeFor } from "@/lib/auth";

export type SetPasswordState = { error: string | null };

export async function setNewPassword(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const profile = await getCurrentProfile();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (password.length < 10) {
    return { error: "Use at least 10 characters." };
  }
  if (password !== confirm) {
    return { error: "The two passwords don't match." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const same = error.message.toLowerCase().includes("different");
    return {
      error: same
        ? "Choose a password different from the temporary one."
        : "Could not update the password. Try again.",
    };
  }

  await supabase
    .from("profiles")
    .update({ must_change_password: false })
    .eq("id", profile.id);

  redirect(homeFor(profile.role) ?? "/login");
}
