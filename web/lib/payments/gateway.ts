import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// ---------------------------------------------------------------------
// Payment gateway: one interface, so the Qatar gateway can be chosen later
// (BRD section 15, open question) without touching the rest of the app.
//
// Flow for a card payment:
//   1. The server calls createCheckout() with the amount from the database
//      function amount_due() (never an amount sent by the phone).
//   2. The guest pays on the gateway's page.
//   3. The gateway calls our webhook. The server checks it with
//      verifyWebhook(), then calls the database function
//      record_card_payment(ticket, amount, gatewayRef) using the secret key.
//      That function rejects a wrong amount and ignores repeats.
//   4. A refund by customer care (refund_payment) is sent with refund().
//
// Until a gateway is chosen, getGateway() returns one that refuses every
// call, so nothing can look paid by accident.
// ---------------------------------------------------------------------

export type CheckoutRequest = {
  ticketId: string;
  customerId: string;
  amountQar: number;
  description: string;
  // Absolute address of this web app, used to build the checkout page link
  baseUrl: string;
};

export type CheckoutSession = {
  gatewayRef: string;
  paymentUrl: string;
};

export type VerifiedPayment = {
  ticketId: string;
  amountQar: number;
  gatewayRef: string;
  status: "paid" | "failed";
};

export interface PaymentGateway {
  readonly name: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>;
  // Returns null when the message isn't genuinely from the gateway.
  verifyWebhook(rawBody: string, headers: Headers): Promise<VerifiedPayment | null>;
  refund(gatewayRef: string, amountQar: number): Promise<void>;
}

class NotConfiguredGateway implements PaymentGateway {
  readonly name = "not-configured";

  async createCheckout(): Promise<CheckoutSession> {
    throw new Error("Card payments are not set up yet: no payment gateway is configured.");
  }

  async verifyWebhook(): Promise<VerifiedPayment | null> {
    return null;
  }

  async refund(): Promise<void> {
    throw new Error("Card refunds are not set up yet: no payment gateway is configured.");
  }
}

// DEMO gateway: no money moves and no card details are ever asked for.
// The checkout page offers two buttons, "Simulate successful payment" and
// "Simulate declined card", and a success records the payment exactly as a
// real gateway would (same ledger entries), with a gateway reference that
// starts with "demo_" so it can always be told apart.
class DemoGateway implements PaymentGateway {
  readonly name = "demo";

  async createCheckout(request: CheckoutRequest): Promise<CheckoutSession> {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("payment_sessions")
      .insert({
        ticket_id: request.ticketId,
        customer_id: request.customerId,
        provider: this.name,
        amount_qar: request.amountQar,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error("Could not open a demo checkout.");
    return {
      gatewayRef: `demo_${data.id}`,
      paymentUrl: `${request.baseUrl.replace(/\/$/, "")}/pay/demo/${data.id}`,
    };
  }

  async verifyWebhook(): Promise<VerifiedPayment | null> {
    // The demo page completes payments itself; there is no webhook.
    return null;
  }

  async refund(): Promise<void> {
    // Nothing to send back: no money moved. The ledger reversal is enough.
  }
}

// PAYMENT_GATEWAY names the provider once one is chosen and its adapter is
// added here. Its keys go in environment variables, never in the code.
// "demo" turns on the DEMO gateway for testing; never use it in production.
export function getGateway(): PaymentGateway {
  const provider = process.env.PAYMENT_GATEWAY ?? "";
  switch (provider) {
    case "":
      return new NotConfiguredGateway();
    case "demo":
      return new DemoGateway();
    default:
      throw new Error(`Unknown PAYMENT_GATEWAY "${provider}".`);
  }
}
