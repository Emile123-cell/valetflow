// The signed-in person, whatever their role
export type Account = {
  id: string;
  role: "super_admin" | "company_admin" | "venue_manager" | "driver" | "customer_care" | "customer";
  fullName: string | null;
  companyId: string | null;
  locationId: string | null;
  locationName: string;
  locationNameAr: string | null;
  venueName: string;
  venueNameAr: string | null;
  mustChangePassword: boolean;
};

export type Customer = {
  id: string;
  qr_token: string;
  email: string | null;
  phone: string | null;
  full_name: string | null;
  language: "en" | "ar";
};

export type MyTicket = {
  id: string;
  ticket_code: string;
  plate_number: string;
  car_make: string | null;
  car_model: string | null;
  car_color: string | null;
  status: "checked_in" | "parked" | "requested" | "accepted" | "retrieving" | "ready" | "completed" | "cancelled";
  venue_name: string;
  venue_name_ar: string | null;
  location_name: string;
  location_name_ar: string | null;
  valet_fee_qar: number;
  included_hours: number | null;
  late_fee_at: string | null;
  late_fee_qar: number;
  late_fee_applied_qar: number;
  amount_due: number;
  paid: boolean;
  complimentary: boolean;
  amount_paid: number | null;
  payment_method: "cash" | "card" | null;
  created_at: string;
  requested_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
};

export function isActive(t: MyTicket): boolean {
  return t.status !== "completed" && t.status !== "cancelled";
}

export type MyConversation = {
  id: string;
  ticket_id: string | null;
  ticket_code: string | null;
  status: "bot" | "waiting_agent" | "with_agent" | "closed";
  last_message_at: string;
  last_message: string | null;
  last_sender: "bot" | "customer" | "agent" | null;
};
