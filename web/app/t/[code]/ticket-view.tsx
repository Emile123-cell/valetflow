"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Status = "checked_in" | "parked" | "requested" | "accepted" | "retrieving" | "ready";

type Ticket = {
  ticket_code: string;
  plate_number: string;
  car_make: string | null;
  car_model: string | null;
  car_color: string | null;
  status: Status;
  venue_name: string;
  venue_name_ar: string | null;
  location_name: string;
  location_name_ar: string | null;
  valet_fee_qar: number;
  included_hours: number | null;
  late_fee_at: string | null;
  amount_due: number;
  paid: boolean;
  complimentary: boolean;
};

type Lang = "en" | "ar";

const T = {
  en: {
    getApp: "Get the ValetFlow app",
    getAppSub: "Request your car and see past visits",
    soon: "coming soon",
    noDownload: "No download needed to use this page",
    plate: "Plate",
    badges: { checked_in: "With the valet", parked: "Parked", requested: "Requested", accepted: "Accepted", retrieving: "Accepted", ready: "Ready" },
    ticket: "Ticket",
    fee: "Valet fee",
    included: "Included time",
    hours: (n: number) => (n === 1 ? "1 hour" : `${n} hours`),
    bring: "Bring my car",
    requesting: "Sending…",
    payNote: "Pay by cash to the driver when you collect your car.",
    titles: {
      checked_in: "Your car is with the valet",
      parked: "Your car is parked",
      requested: "Your request is in",
      accepted: "A driver accepted your request",
      retrieving: "Your car is on the way",
      ready: "Your car is at the entrance",
    },
    subs: {
      checked_in: "The driver is parking it. You can request it once it's parked.",
      parked: "Request your car about 10 minutes before you leave.",
      requested: "Waiting for the next free driver.",
      accepted: "Your driver is bringing your car.",
      retrieving: "It will be at the entrance shortly.",
      ready: "Please come to the entrance.",
    },
    steps: ["Requested", "Accepted", "Ready at entrance"],
    freeLeft: "left before the late fee",
    lateNow: "The included time is over. The late fee is in the amount due.",
    due: "Amount due",
    paid: "Paid",
    complimentary: "Complimentary",
    missingTitle: "This card is not in use",
    missingSub: "If you just handed over your keys, ask the valet to scan your card.",
    error: "Couldn't reach the server. Check your connection.",
    other: "العربية",
  },
  ar: {
    getApp: "حمّل تطبيق ValetFlow",
    getAppSub: "اطلب سيارتك وتابع زياراتك السابقة",
    soon: "قريبًا",
    noDownload: "لا حاجة لتحميل التطبيق لاستخدام هذه الصفحة",
    plate: "رقم اللوحة",
    badges: { checked_in: "لدى الموظف", parked: "مركونة", requested: "مطلوبة", accepted: "مقبولة", retrieving: "مقبولة", ready: "جاهزة" },
    ticket: "التذكرة",
    fee: "رسوم الخدمة",
    included: "المدة المشمولة",
    hours: (n: number) => `${n} ساعة`,
    bring: "أحضر سيارتي",
    requesting: "جارٍ الإرسال…",
    payNote: "ادفع نقدًا للسائق عند استلام سيارتك.",
    titles: {
      checked_in: "سيارتك لدى خدمة صف السيارات",
      parked: "سيارتك مركونة",
      requested: "تم استلام طلبك",
      accepted: "قبِل سائق طلبك",
      retrieving: "سيارتك في الطريق",
      ready: "سيارتك عند المدخل",
    },
    subs: {
      checked_in: "السائق يركنها الآن. يمكنك طلبها بعد ركنها.",
      parked: "اطلب سيارتك قبل مغادرتك بحوالي 10 دقائق.",
      requested: "بانتظار أول سائق متاح.",
      accepted: "السائق يحضر سيارتك.",
      retrieving: "ستصل إلى المدخل قريبًا.",
      ready: "يرجى التوجه إلى المدخل.",
    },
    steps: ["تم الطلب", "تم القبول", "جاهزة عند المدخل"],
    freeLeft: "متبقٍ قبل رسوم التأخير",
    lateNow: "انتهت المدة المشمولة. رسوم التأخير مضافة إلى المبلغ المستحق.",
    due: "المبلغ المستحق",
    paid: "مدفوع",
    complimentary: "مجانية",
    missingTitle: "هذه البطاقة غير مستخدمة",
    missingSub: "إذا سلّمت مفاتيحك للتو، اطلب من الموظف مسح البطاقة.",
    error: "تعذّر الاتصال بالخادم. تحقق من الاتصال.",
    other: "English",
  },
};

function qar(n: number, lang: Lang) {
  const v = n.toFixed(2);
  return lang === "ar" ? `${v} ر.ق` : `QAR ${v}`;
}

const STEP_OF: Record<Status, number> = { checked_in: -1, parked: -1, requested: 0, accepted: 1, retrieving: 1, ready: 2 };

const STORES = [
  { name: "App Store", url: process.env.NEXT_PUBLIC_APP_STORE_URL },
  { name: "Google Play", url: process.env.NEXT_PUBLIC_GOOGLE_PLAY_URL },
];

function clock(seconds: number) {
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  return `${h > 0 ? `${h}:` : ""}${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`;
}

export function TicketView({ code }: { code: string }) {
  const [lang, setLang] = useState<Lang>("en");
  const [ticket, setTicket] = useState<Ticket | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0); // set after load, so the server never reads the clock
  const t = T[lang];

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("ticket_by_card", { p_code: code });
    if (error) {
      setError(true);
      return;
    }
    setError(false);
    const row = (Array.isArray(data) ? data[0] : data) as Ticket | undefined;
    setTicket(row ?? null);
  }, [code]);

  useEffect(() => {
    setNow(Date.now());
    load();
    const poll = setInterval(load, 4000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [load]);

  async function bringMyCar() {
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.rpc("request_car_by_card", { p_code: code });
    setBusy(false);
    if (error) setError(true);
    load();
  }

  const venue = ticket ? (lang === "ar" && ticket.venue_name_ar) || ticket.venue_name : "";
  const location = ticket ? (lang === "ar" && ticket.location_name_ar) || ticket.location_name : "";
  const car = ticket ? [ticket.car_color, ticket.car_make, ticket.car_model].filter(Boolean).join(" ") : "";

  // Time left until the late fee, once the car is requested. The amount
  // itself always comes from the database.
  const step = ticket ? STEP_OF[ticket.status] : -1;
  const secondsLeft =
    ticket?.late_fee_at && step >= 0 && !ticket.paid && !ticket.complimentary && now > 0
      ? Math.ceil((Date.parse(ticket.late_fee_at) - now) / 1000)
      : null;

  return (
    <main dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} className="mx-auto flex min-h-screen max-w-md flex-col bg-ground">
      {/* Download banner */}
      <div className="bg-navy px-4 pb-4 pt-4 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-white text-[13px] font-extrabold text-navy">
            V<span className="italic text-blue">f</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold">{t.getApp}</div>
            <div className="text-xs text-[#B9C4DD]">{t.getAppSub}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {STORES.map((store) =>
            store.url ? (
              <a key={store.name} href={store.url} className="flex h-11 items-center justify-center rounded-xl bg-white text-[13px] font-extrabold text-navy">
                {store.name}
              </a>
            ) : (
              <span key={store.name} className="flex h-11 items-center justify-center rounded-xl border border-white/30 text-[13px] font-bold text-[#DCE3F1]">
                {store.name} · {t.soon}
              </span>
            ),
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col px-4 pb-6 pt-5">
        {ticket === undefined && !error && (
          <p className="mt-10 text-center text-sm font-semibold text-muted">…</p>
        )}

        {error && ticket === undefined && (
          <p role="alert" className="mt-6 rounded-xl bg-warn-bg p-4 text-sm font-semibold text-warn">{t.error}</p>
        )}

        {ticket === null && (
          <div className="mt-6 rounded-2xl bg-white p-6">
            <h1 className="text-xl font-extrabold">{t.missingTitle}</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.missingSub}</p>
            <p className="mt-4 text-xs font-semibold text-muted">{t.ticket}: {code}</p>
          </div>
        )}

        {ticket && (
          <>
            <p className="text-[13px] font-semibold text-muted">{t.noDownload}</p>
            <h1 className="mt-1.5 text-[26px] font-extrabold tracking-tight">{t.titles[ticket.status]}</h1>
            <p className="mt-1 text-[15px] text-muted">
              {venue} · {location}
            </p>
            <p className="mt-1 text-[15px] font-semibold text-[#33405E]">{t.subs[ticket.status]}</p>

            {/* Car card */}
            <div className="mt-4 rounded-[20px] bg-white px-5 py-[18px] shadow-[0_4px_16px_rgba(11,30,74,0.06)]">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t.plate}</div>
                  <div className="text-2xl font-extrabold" dir="ltr">{ticket.plate_number}</div>
                  {car && <div className="text-sm text-muted">{car}</div>}
                </div>
                <span className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-blue-soft px-3 text-[13px] font-bold text-blue-ink">
                  <span className="h-2 w-2 rounded-full bg-blue" />
                  {t.badges[ticket.status]}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4">
                <div><div className="text-xs text-muted">{t.ticket}</div><div className="mt-0.5 text-[15px] font-bold" dir="ltr">{ticket.ticket_code}</div></div>
                <div><div className="text-xs text-muted">{t.fee}</div><div className="mt-0.5 text-[15px] font-bold">{qar(Number(ticket.valet_fee_qar), lang)}</div></div>
                {ticket.included_hours !== null && (
                  <div><div className="text-xs text-muted">{t.included}</div><div className="mt-0.5 text-[15px] font-bold">{t.hours(ticket.included_hours)}</div></div>
                )}
              </div>
            </div>

            {/* Progress once requested */}
            {step >= 0 && (
              <ol className="mt-4 flex flex-col gap-2.5 rounded-[20px] bg-white px-5 py-4">
                {t.steps.map((label, i) => (
                  <li key={label} className="flex items-center gap-3">
                    <span
                      className={`h-5 w-5 flex-none rounded-full ${
                        i < step ? "bg-navy" : i === step ? "bg-blue shadow-[0_0_0_5px_#E6F0FF]" : "border-2 border-[#C9D0DE]"
                      }`}
                    />
                    <span className={`text-[15px] ${i === step ? "font-extrabold text-blue-ink" : i < step ? "font-bold" : "font-semibold text-muted"}`}>
                      {label}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <div className="mt-4 rounded-[20px] bg-white px-5 py-5 text-center">
              {secondsLeft !== null &&
                (secondsLeft > 0 ? (
                  <div className="mb-3 border-b border-line pb-3">
                    <div className="text-[34px] font-extrabold tabular-nums" dir="ltr">{clock(secondsLeft)}</div>
                    <div className="text-xs font-semibold text-muted">{t.freeLeft}</div>
                  </div>
                ) : (
                  <p className="mb-3 text-sm font-bold text-warn">{t.lateNow}</p>
                ))}
              <div className="text-xs text-muted">{t.due}</div>
              <div className="text-2xl font-extrabold">
                {ticket.complimentary ? t.complimentary : ticket.paid ? t.paid : qar(Number(ticket.amount_due), lang)}
              </div>
            </div>

            <div className="flex-1" />

            {step < 0 && (
              <button
                type="button"
                onClick={bringMyCar}
                disabled={busy || ticket.status !== "parked"}
                className="mt-6 h-[60px] w-full rounded-2xl bg-blue text-[17px] font-extrabold text-white disabled:opacity-60"
              >
                {busy ? t.requesting : t.bring}
              </button>
            )}
            {!ticket.paid && !ticket.complimentary && <p className="mt-2.5 text-center text-[13px] text-muted">{t.payNote}</p>}
            {error && <p role="alert" className="mt-3 rounded-xl bg-warn-bg p-3 text-center text-sm font-semibold text-warn">{t.error}</p>}
          </>
        )}

        <div className="mt-4 flex justify-center gap-5 text-[13px]">
          <button type="button" onClick={() => setLang(lang === "en" ? "ar" : "en")} className="min-h-11 px-4 font-bold text-blue">
            {t.other}
          </button>
        </div>
      </div>
    </main>
  );
}
