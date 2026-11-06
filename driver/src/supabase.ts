import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Keep the login fresh only while the app is open.
AppState.addEventListener("change", (state) => {
  if (state === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

// Turns a database error into a short message for the driver.
export function friendlyError(message: string | undefined): string {
  if (!message) return "Something went wrong. Try again.";
  const known = [
    "This ticket card is already on a parked car",
    "This ticket card belongs to another venue",
    "Customer code not recognised",
    "No approved price for this location yet",
    "This ticket is already paid",
    "Plate number is required",
  ];
  const hit = known.find((k) => message.includes(k));
  if (hit === "No approved price for this location yet") {
    return "This entrance has no approved price yet. Ask your manager.";
  }
  return hit ?? message;
}
