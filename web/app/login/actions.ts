"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { homeFor, type Role } from "@/lib/auth";

export type LoginState = { error: string | null };

export async function signIn(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Enter your email and password." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    return { error: "Email or password is incorrect." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active, must_change_password")
    .eq("id", data.user.id)
    .single();

  if (!profile?.is_active) {
    await supabase.auth.signOut();
    return { error: "This account is not active." };
  }

  const { data: accessOk } = await supabase.rpc("my_access_ok");
  if (accessOk !== true) {
    await supabase.auth.signOut();
    return { error: "This company's account is suspended. Contact ValetFlow." };
  }

  const home = homeFor(profile.role as Role);
  if (!home) {
    await supabase.auth.signOut();
    return { error: "This account doesn't have dashboard access. Drivers use the mobile app." };
  }

  if (profile.must_change_password) redirect("/set-password");
  redirect(home);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
