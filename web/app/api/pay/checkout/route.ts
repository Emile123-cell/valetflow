import { createClient } from "@supabase/supabase-js";
import { getGateway } from "@/lib/payments/gateway";

// The guest app asks for a card checkout for one of the guest's tickets.
// The guest's own sign-in token is sent with the request, and the amount is
// worked out by the database (amount due now), never sent by the phone.
export async function POST(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return Response.json({ error: "Not signed in" }, { status: 401 });

  let ticketId = "";
  try {
    const body = (await request.json()) as { ticketId?: unknown };
    ticketId = typeof body.ticketId === "string" ? body.ticketId : "";
  } catch {
    // handled below
  }
  if (!ticketId) return Response.json({ error: "Missing ticket" }, { status: 400 });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );

  const { data, error } = await supabase.rpc("my_ticket_due", { p_ticket_id: ticketId });
  const row = (Array.isArray(data) ? data[0] : null) as
    | { ticket_id: string; customer_id: string; status: string; amount_due: number; paid: boolean }
    | null;
  if (error || !row) return Response.json({ error: "Ticket not found" }, { status: 404 });
  if (row.paid) return Response.json({ error: "Already paid" }, { status: 409 });
  if (row.status === "cancelled" || row.status === "completed") {
    return Response.json({ error: "This ticket can't be paid" }, { status: 409 });
  }
  const amount = Number(row.amount_due);
  if (!(amount > 0)) return Response.json({ error: "Nothing to pay" }, { status: 409 });

  try {
    const checkout = await getGateway().createCheckout({
      ticketId: row.ticket_id,
      customerId: row.customer_id,
      amountQar: amount,
      description: "ValetFlow valet service",
      baseUrl: new URL(request.url).origin,
    });
    return Response.json({ url: checkout.paymentUrl, provider: getGateway().name });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Card payment is not available";
    return Response.json({ error: message }, { status: 503 });
  }
}
