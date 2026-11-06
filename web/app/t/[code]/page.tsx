import { Suspense } from "react";
import { TicketView } from "./ticket-view";

export const metadata = {
  title: "Your car · ValetFlow",
  description: "Track your car and request it from your phone.",
};

// Public page: opened by scanning the QR on a printed valet ticket card.
// No login. It only ever shows the car and venue, never personal data.
export default function TicketPage({ params }: PageProps<"/t/[code]">) {
  return (
    <Suspense fallback={<Loading />}>
      <TicketForCode params={params} />
    </Suspense>
  );
}

async function TicketForCode({ params }: { params: PageProps<"/t/[code]">["params"] }) {
  const { code } = await params;
  return <TicketView code={decodeURIComponent(code).toUpperCase()} />;
}

function Loading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ground">
      <p className="text-sm font-semibold text-muted">Loading your ticket…</p>
    </main>
  );
}
