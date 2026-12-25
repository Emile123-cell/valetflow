import type { Lang } from "../i18n";
import type { Account } from "../types";
import type { DriverStrings } from "./i18n";

export type DriverProfile = Account & { companyId: string; locationId: string };

export type Ticket = {
  id: string;
  ticket_code: string;
  plate_number: string;
  car_make: string | null;
  car_model: string | null;
  car_color: string | null;
  parking_spot: string | null;
  key_number: string | null;
  status: "checked_in" | "parked" | "requested" | "accepted" | "retrieving" | "ready" | "completed" | "cancelled";
  assigned_driver_id: string | null;
  complimentary_at: string | null;
  created_at: string;
  requested_at: string | null;
  ready_at: string | null;
};

// Car details only: nothing here leads to the customer (BR-05)
export const TICKET_FIELDS =
  "id, ticket_code, plate_number, car_make, car_model, car_color, parking_spot, key_number, status, assigned_driver_id, complimentary_at, created_at, requested_at, ready_at";

export function carLine(c: Pick<Ticket, "car_color" | "car_make" | "car_model">, t: DriverStrings): string {
  return [c.car_color, c.car_make, c.car_model].filter(Boolean).join(" · ") || t.noDetails;
}

export function since(iso: string | null, t: DriverStrings): string {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 1) return t.justNow;
  return m < 60 ? t.min(m) : t.hours(Math.floor(m / 60), m % 60);
}

export type Screen =
  | { name: "home" }
  | { name: "checkin" }
  | { name: "park"; ticketId: string }
  | { name: "queue" }
  | { name: "job"; ticketId: string }
  | { name: "cars" };

export type ScreenProps = {
  profile: DriverProfile;
  lang: Lang;
  go: (screen: Screen) => void;
  home: () => void;
};
