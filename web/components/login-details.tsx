import type { LoginDetails } from "@/lib/temp-password";

// Shown after a login is created or a password is reset
export function LoginDetailsBox({ login }: { login: LoginDetails }) {
  return (
    <div role="status" className="rounded-xl border-2 border-blue bg-blue-soft p-4 text-left text-sm">
      {login.emailed ? (
        <p className="font-bold">A temporary password was emailed to {login.email}.</p>
      ) : (
        <>
          <p className="font-extrabold">The email could not be sent. Share these details privately:</p>
          <p className="mt-2">Email: <span className="font-bold">{login.email}</span></p>
          <p>
            Temporary password:{" "}
            <span className="select-all rounded bg-white px-2 py-0.5 font-mono text-base font-bold">{login.tempPassword}</span>
          </p>
        </>
      )}
      <p className="mt-2 text-xs text-muted">
        {login.emailed ? "" : "Shown only once. "}They choose their own password when they sign in.
      </p>
    </div>
  );
}
