export type DriverProfile = {
  id: string;
  fullName: string | null;
  companyId: string;
  locationId: string;
  locationName: string;
  venueName: string;
  mustChangePassword: boolean;
};

export type Ticket = {
  id: string;
  ticket_code: string;
  plate_number: string;
  car_make: string | null;
  car_model: string | null;
  car_color: string | null;
  parking_spot: string | null;
  key_number: string | null;
  car_photo_path: string | null;
  status: "parked" | "requested" | "accepted" | "retrieving" | "ready" | "completed" | "cancelled";
  assigned_driver_id: string | null;
  created_at: string;
  requested_at: string | null;
  ready_at: string | null;
  grace_minutes: number;
};

export const TICKET_FIELDS =
  "id, ticket_code, plate_number, car_make, car_model, car_color, parking_spot, key_number, car_photo_path, status, assigned_driver_id, created_at, requested_at, ready_at, grace_minutes";

export function carLine(t: Pick<Ticket, "car_color" | "car_make" | "car_model">): string {
  return [t.car_color, t.car_make, t.car_model].filter(Boolean).join(" · ") || "Car details not added";
}

export function minutesSince(iso: string | null): string {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export type Screen =
  | { name: "home" }
  | { name: "checkin" }
  | { name: "queue" }
  | { name: "job"; ticketId: string }
  | { name: "parked" };
