"use server";

import { refresh } from "next/cache";
import { requireVenueStaff, type Profile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { venuesInScope } from "@/lib/venue-scope";
import { deliverTempPassword, newTempPassword, type LoginDetails } from "@/lib/temp-password";

export type StaffState = {
  error: string | null;
  login?: LoginDetails;
};

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

// Works out the company / venue / entrance for the new staff member and
// checks the signed-in person is allowed to add staff there.
async function resolvePlacement(
  profile: Profile,
  role: "driver" | "venue_manager",
  venueId: string,
  locationId: string,
): Promise<{ venueId: string; locationId: string | null } | { error: string }> {
  if (role === "venue_manager" && profile.role !== "company_admin") {
    return { error: "Only a company admin can add venue managers." };
  }
  const venues = await venuesInScope(profile);
  const venue = venues.find((v) => v.id === venueId);
  if (!venue) return { error: "Choose one of your venues." };

  if (role === "driver") {
    if (!venue.locations.some((l) => l.id === locationId)) {
      return { error: "Choose the entrance this driver works at." };
    }
    return { venueId, locationId };
  }
  return { venueId, locationId: null };
}

export async function createStaff(
  _prev: StaffState,
  formData: FormData,
): Promise<StaffState> {
  const profile = await requireVenueStaff();
  const role = text(formData, "role") === "venue_manager" ? "venue_manager" : "driver";
  const fullName = text(formData, "full_name");
  const email = text(formData, "email").toLowerCase();
  const phone = text(formData, "phone");

  if (!fullName) return { error: "Enter the person's name." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email." };

  const placement = await resolvePlacement(
    profile,
    role,
    text(formData, "venue_id"),
    text(formData, "location_id"),
  );
  if ("error" in placement) return { error: placement.error };

  const tempPassword = newTempPassword();
  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName, phone: phone || undefined },
  });
  if (error || !created.user) {
    const msg = error?.message ?? "unknown error";
    console.error("createStaff failed:", msg);
    return {
      error: msg.toLowerCase().includes("already")
        ? "An account with this email already exists."
        : `Could not create the login: ${msg}`,
    };
  }

  const { error: roleError } = await admin
    .from("profiles")
    .update({
      role,
      full_name: fullName,
      phone: phone || null,
      company_id: profile.companyId,
      venue_id: placement.venueId,
      location_id: placement.locationId,
      must_change_password: true,
    })
    .eq("id", created.user.id);

  if (roleError) {
    console.error("createStaff role update failed:", roleError.message);
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Could not set up the account. Try again." };
  }

  if (role === "driver") {
    await admin.from("driver_status").insert({ driver_id: created.user.id, state: "off_shift" });
  }

  const login = await deliverTempPassword({ email, name: fullName, role }, tempPassword, "new");
  refresh();
  return { error: null, login };
}

export async function resetStaffPassword(
  _prev: StaffState,
  formData: FormData,
): Promise<StaffState> {
  const profile = await requireVenueStaff();
  const userId = text(formData, "user_id");
  const admin = createAdminClient();

  const { data: target } = await admin
    .from("profiles")
    .select("id, role, full_name, company_id, venue_id")
    .eq("id", userId)
    .single();

  const allowed =
    target &&
    target.company_id === profile.companyId &&
    (target.role === "driver" || target.role === "venue_manager") &&
    (profile.role === "company_admin" ||
      (target.role === "driver" && target.venue_id === profile.venueId));
  if (!allowed) return { error: "You can't reset this account." };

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

// Remove a staff member: they can no longer sign in, and drop off the list.
// Their past tickets stay in the history.
export async function removeStaff(
  _prev: StaffState,
  formData: FormData,
): Promise<StaffState> {
  const profile = await requireVenueStaff();
  const userId = text(formData, "user_id");
  if (userId === profile.id) return { error: "You can't remove yourself." };
  const admin = createAdminClient();

  const { data: target } = await admin
    .from("profiles")
    .select("id, role, full_name, company_id, venue_id")
    .eq("id", userId)
    .single();

  const allowed =
    target &&
    target.company_id === profile.companyId &&
    (target.role === "driver" || target.role === "venue_manager") &&
    (profile.role === "company_admin" ||
      (target.role === "driver" && target.venue_id === profile.venueId));
  if (!allowed) return { error: "You can't remove this person." };

  // Block sign-in at the login level and mark the profile inactive
  const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
  if (error) return { error: `Could not remove: ${error.message}` };
  // The database then sends their accepted job back to the queue (BR-13)
  const { error: profileError } = await admin.from("profiles").update({ is_active: false }).eq("id", userId);
  if (profileError) return { error: "Sign-in is blocked, but removing them did not finish. Try again." };

  refresh();
  return { error: null };
}
