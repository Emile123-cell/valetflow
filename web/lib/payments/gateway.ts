import "server-only";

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
  amountQar: number;
  description: string;
  returnUrl: string;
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

// PAYMENT_GATEWAY names the provider once one is chosen and its adapter is
// added here. Its keys go in environment variables, never in the code.
export function getGateway(): PaymentGateway {
  const provider = process.env.PAYMENT_GATEWAY ?? "";
  switch (provider) {
    case "":
      return new NotConfiguredGateway();
    default:
      throw new Error(`Unknown PAYMENT_GATEWAY "${provider}".`);
  }
}
