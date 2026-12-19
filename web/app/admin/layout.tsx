import Link from "next/link";
import { signOut } from "@/app/login/actions";

const menu = [
  { label: "Overview", href: "/admin", ready: true },
  { label: "Companies", href: "/admin/companies", ready: true },
  { label: "Price approvals", href: "/admin/approvals", ready: true },
  { label: "Transactions", href: "/admin/transactions", ready: true },
  { label: "Payouts", href: "/admin/payouts", ready: true },
  { label: "Customer care", href: "/care", ready: true },
  { label: "Customer care users", href: "/admin/care-users", ready: true },
  { label: "Settlements and invoices", href: "/admin/settlements", ready: false },
  { label: "Chatbot knowledge base", href: "/admin/knowledge-base", ready: false },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-screen flex-wrap bg-ground">
      <nav
        aria-label="Main"
        className="flex max-w-full flex-[1_1_232px] flex-col gap-1 bg-navy-deep px-4 py-6 text-white"
      >
        <div className="px-3 pb-1.5 text-[22px] font-extrabold tracking-tight">
          valet<span className="italic text-[#4D94FF]">flow</span>
        </div>
        <div className="mx-3 mb-5 self-start rounded-md bg-blue px-2 py-0.5 text-[11px] font-extrabold tracking-wider">
          SUPER ADMIN
        </div>

        {menu.map((item) =>
          item.ready ? (
            <Link
              key={item.href}
              href={item.href}
              className="flex h-11 items-center rounded-[10px] px-3 text-sm font-bold text-white hover:bg-white/12"
            >
              {item.label}
            </Link>
          ) : (
            <span
              key={item.href}
              className="flex h-11 items-center justify-between rounded-[10px] px-3 text-sm font-semibold text-[#8A98B8]"
            >
              {item.label}
              <span className="text-[11px] font-bold">Soon</span>
            </span>
          ),
        )}

        <div className="flex-1" />
        <form action={signOut}>
          <button
            type="submit"
            className="flex h-11 w-full items-center rounded-[10px] px-3 text-sm font-semibold text-[#DCE3F1] hover:bg-white/10"
          >
            Sign out
          </button>
        </form>
      </nav>

      <main className="min-w-0 flex-[999_1_560px] px-8 py-7">{children}</main>
    </div>
  );
}
