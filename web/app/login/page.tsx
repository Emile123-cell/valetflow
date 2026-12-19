import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · ValetFlow" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ground px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-[0_8px_24px_rgba(11,30,74,0.08)]">
        <div className="text-3xl font-extrabold tracking-tight text-navy">
          valet<span className="italic text-blue">flow</span>
        </div>
        <h1 className="mt-6 text-2xl font-extrabold">Dashboard sign in</h1>
        <p className="mt-1 text-sm text-muted">
          For platform, venue and customer care staff.
        </p>
        <div className="mt-6">
          <Suspense fallback={<LoginForm />}>
            <LoginWithNotice searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function LoginWithNotice({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const params = await searchParams;
  const notice =
    params.error === "no-access"
      ? "This account doesn't have access to that page."
      : params.error === "suspended"
        ? "This company's account is suspended. Contact ValetFlow."
        : undefined;
  return <LoginForm notice={notice} />;
}
