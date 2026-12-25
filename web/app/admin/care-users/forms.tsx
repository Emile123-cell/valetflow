"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import { LoginDetailsBox } from "@/components/login-details";
import { createCareUser, resetCarePassword, type CareState } from "./actions";

const initial: CareState = { error: null };

export function AddCareUserForm() {
  const [state, action, pending] = useActionState(createCareUser, initial);
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <div>
        <label htmlFor="full_name" className={ui.label}>Name</label>
        <input id="full_name" name="full_name" required className={ui.input} />
      </div>
      <div>
        <label htmlFor="email" className={ui.label}>Work email</label>
        <input id="email" name="email" type="email" required className={ui.input} />
      </div>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.login && <LoginDetailsBox login={state.login} />}
      <button type="submit" disabled={pending} className={`${ui.dark} self-start`}>
        {pending ? "Creating…" : "Add agent"}
      </button>
    </form>
  );
}

export function ResetCarePasswordButton({ userId }: { userId: string }) {
  const [state, action, pending] = useActionState(resetCarePassword, initial);
  return (
    <div className="flex flex-col items-end gap-1">
      <form action={action}>
        <input type="hidden" name="user_id" value={userId} />
        <button type="submit" disabled={pending} className="text-[13px] font-bold text-blue disabled:opacity-60">
          {pending ? "Resetting…" : "Reset password"}
        </button>
      </form>
      {state.error && <p role="alert" className="text-xs font-semibold text-warn">{state.error}</p>}
      {state.login && <LoginDetailsBox login={state.login} />}
    </div>
  );
}
