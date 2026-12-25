import { Suspense } from "react";
import Link from "next/link";
import { signOut } from "@/app/login/actions";
import { getCurrentProfile } from "@/lib/auth";

const menu = [
  { label: "Overview", href: "/venue/overview", companyAdminOnly: true },
  { label: "Live board", href: "/venue" },
  { label: "Payments", href: "/venue/payments" },
  { label: "Venues", href: "/venue/venues", companyAdminOnly: true },
  { label: "Prices", href: "/venue/prices" },
  { label: "Staff", href: "/venue/staff" },
  { label: "Ticket cards", href: "/venue/cards" },
  { label: "Revenue", href: "/venue/earnings", companyAdminOnly: true },
  { label: "Billing", href: "/venue/billing", companyAdminOnly: true },
];

export default function VenueLayout({ children }: LayoutProps<"/venue">) {
  return (
    <div className="flex min-h-screen flex-wrap bg-ground">
      <nav
        aria-label="Main"
        className="flex max-w-full flex-[1_1_232px] flex-col gap-1 bg-navy px-4 py-6 text-white"
      >
        <div className="px-3 pb-5 text-[22px] font-extrabold tracking-tight">
          valet<span className="italic text-[#4D94FF]">flow</span>
        </div>
        <Suspense fallback={<MenuLinks companyAdmin={false} />}>
          <Menu />
        </Suspense>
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

async function Menu() {
  const profile = await getCurrentProfile();
  return <MenuLinks companyAdmin={profile.role === "company_admin"} />;
}

function MenuLinks({ companyAdmin }: { companyAdmin: boolean }) {
  return menu
    .filter((item) => companyAdmin || !item.companyAdminOnly)
    .map((item) => (
      <Link
        key={item.href}
        href={item.href}
        className="flex h-11 items-center rounded-[10px] px-3 text-sm font-bold text-white hover:bg-white/12"
      >
        {item.label}
      </Link>
    ));
}
