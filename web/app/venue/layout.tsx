import Link from "next/link";
import { signOut } from "@/app/login/actions";

const menu = [
  { label: "Live board", href: "/venue" },
  { label: "Prices", href: "/venue/prices" },
  { label: "Staff", href: "/venue/staff" },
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
        {menu.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex h-11 items-center rounded-[10px] px-3 text-sm font-bold text-white hover:bg-white/12"
          >
            {item.label}
          </Link>
        ))}
        <span className="flex h-11 items-center justify-between rounded-[10px] px-3 text-sm font-semibold text-[#8A98B8]">
          Earnings and reports <span className="text-[11px] font-bold">Soon</span>
        </span>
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
