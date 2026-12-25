"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import { PASSWORD_RULE } from "@/lib/password";
import { setNewPassword, type SetPasswordState } from "./actions";

const initial: SetPasswordState = { error: null };

export function PasswordForm() {
  const [state, action, pending] = useActionState(setNewPassword, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <div>
        <label htmlFor="password" className={ui.label}>New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className={ui.input} />
        <p className="mt-1 text-xs text-muted">{PASSWORD_RULE}</p>
      </div>
      <div>
        <label htmlFor="confirm" className={ui.label}>Repeat new password</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required className={ui.input} />
      </div>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      <button type="submit" disabled={pending} className={`${ui.dark} h-12 text-base`}>
        {pending ? "Saving…" : "Save and continue"}
      </button>
    </form>
  );
}
