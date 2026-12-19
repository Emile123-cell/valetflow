"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import { completeDemoPayment, type DemoPayState } from "./actions";

const initial: DemoPayState = { error: null };

export function DemoButtons({ sessionId }: { sessionId: string }) {
  const [state, action, pending] = useActionState(completeDemoPayment, initial);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="session_id" value={sessionId} />
      <button type="submit" name="outcome" value="pay" disabled={pending} className={ui.primary}>
        {pending ? "Processing…" : "Simulate successful payment"}
      </button>
      <button type="submit" name="outcome" value="decline" disabled={pending} className={ui.secondary}>
        Simulate declined card
      </button>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
    </form>
  );
}
