"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import { createCareUser, type CareState } from "./actions";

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
      {state.tempPassword && (
        <div role="status" className={ui.ok}>
          Login created for {state.email}. Temporary password (shown once):{" "}
          <span className="font-mono font-extrabold">{state.tempPassword}</span>
          <div className="mt-1 text-xs font-medium">They choose their own password when they first sign in.</div>
        </div>
      )}
      <button type="submit" disabled={pending} className={`${ui.dark} self-start`}>
        {pending ? "Creating…" : "Add agent"}
      </button>
    </form>
  );
}
