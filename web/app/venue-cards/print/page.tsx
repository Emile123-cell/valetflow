import { Suspense } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { requireVenueStaff } from "@/lib/auth";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";
import { ui } from "@/components/ui";
import { PrintButton } from "./print-button";

export const metadata = { title: "Print ticket cards · ValetFlow" };

// VEN-06: A4 sheet of ticket cards with QR codes and cut lines.
// Outside /venue so the dashboard menu is not on the paper.
export default function PrintCardsPage({ searchParams }: PageProps<"/venue-cards/print">) {
  return (
    <main className="min-h-screen bg-white p-6 print:p-0">
      <style>{"@page { size: A4; margin: 10mm 15mm; }"}</style>
      <Suspense fallback={<p className="text-sm text-muted">Loading cards…</p>}>
        <Sheet searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Sheet({ searchParams }: { searchParams: PageProps<"/venue-cards/print">["searchParams"] }) {
  await requireVenueStaff();
  const { batch } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("ticket_cards")
    .select("code, venues(name, name_ar)")
    .eq("batch_id", String(batch ?? ""))
    .order("code");
  const cards = (data ?? []) as unknown as { code: string; venues: { name: string; name_ar: string | null } | null }[];
  if (cards.length === 0) return <p className="text-sm">These cards were not found.</p>;

  const site = await siteUrl();
  const withQr = await Promise.all(
    cards.map(async (c) => ({
      ...c,
      svg: await QRCode.toString(`${site.url}/t/${c.code}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" }),
    })),
  );

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3 print:hidden">
        <PrintButton />
        <Link href="/venue/cards" className="text-sm font-bold text-blue">Back to ticket cards</Link>
        <span className="text-sm text-muted">{cards.length} cards. Print at 100% size, then cut along the dashed lines.</span>
        {!site.configured && (
          <p role="alert" className={`${ui.error} w-full`}>
            For testing only: these codes open {site.url}. Set SITE_URL to the live web address before printing cards for customers.
          </p>
        )}
      </div>
      <ul className="grid w-[172mm] grid-cols-2 print:mx-auto">
        {withQr.map((c) => (
          <li
            key={c.code}
            className="flex h-[54mm] w-[86mm] break-inside-avoid items-center gap-[4mm] border border-dashed border-[#8A94A8] p-[5mm] text-navy"
          >
            <div className="h-[34mm] w-[34mm] flex-none [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: c.svg }} />
            <div className="min-w-0 flex-1 text-[10px] leading-snug">
              <div className="text-[15px] font-extrabold">
                valet<span className="italic text-blue">flow</span>
              </div>
              <div className="line-clamp-2 text-[12px] font-bold">{c.venues?.name}</div>
              <p className="mt-[2mm]">Scan to see your car and ask for it.</p>
              <p dir="rtl" lang="ar">امسح الرمز لمتابعة سيارتك وطلبها.</p>
              <div className="mt-[2mm] font-mono text-[12px] font-bold">{c.code}</div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
