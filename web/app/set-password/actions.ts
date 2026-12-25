"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PASSWORD_RULE, passwordOk } from "@/lib/password";
import { getCurrentProfile, homeFor } from "@/lib/auth";

export type SetPasswordState = { error: string | null };

export async function setNewPassword(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const profile = await getCurrentProfile();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!passwordOk(password)) {
    return { error: PASSWORD_RULE };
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

  // Saving the password also clears must_change_password in the database.

  redirect(homeFor(profile.role) ?? "/login");
}
