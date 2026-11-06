"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Status = "parked" | "requested" | "accepted" | "retrieving" | "ready";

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
  grace_minutes: number;
  late_fee_qar: number;
  ready_at: string | null;
};

type Lang = "en" | "ar";

const T = {
  en: {
    getApp: "Get the ValetFlow app",
    getAppSub: "Faster requests, saved cards, Face ID",
    noDownload: "No download needed to use this page",
    plate: "Plate",
    parkedBadge: "Parked",
    ticket: "Ticket",
    fee: "Valet fee",
    freeWait: "Free wait",
    min: "min",
    bring: "Bring my car",
    requesting: "Sending…",
    payNote: "Pay by cash to the driver when you collect your car.",
    titles: {
      parked: "Your car is parked",
      requested: "Your request is in",
      accepted: "A driver is on it",
      retrieving: "Your car is on the way",
      ready: "Your car is ready",
    },
    subs: {
      requested: "Waiting for the next free driver.",
      accepted: "Your driver is heading to your car.",
      retrieving: "It will be at the pickup point shortly.",
      ready: "Please come to the pickup point.",
    },
    steps: ["Requested", "Driver assigned", "On the way", "Ready"],
    freeLeft: "free waiting left",
    lateNow: "Free waiting time is over. A late fee applies.",
    lateNote: (fee: string) => `After that, a late fee of ${fee} applies.`,
    due: "Amount due",
    missingTitle: "No car on this card",
    missingSub: "This card isn't linked to a parked car right now. If you just handed over your keys, ask the valet to scan your card.",
    error: "Couldn't reach the server. Check your connection.",
    help: "Need help?",
    other: "العربية",
  },
  ar: {
    getApp: "حمّل تطبيق ValetFlow",
    getAppSub: "طلب أسرع، بطاقات محفوظة، وبصمة الوجه",
    noDownload: "لا حاجة لتحميل التطبيق لاستخدام هذه الصفحة",
    plate: "رقم اللوحة",
    parkedBadge: "مركونة",
    ticket: "التذكرة",
    fee: "رسوم الخدمة",
    freeWait: "انتظار مجاني",
    min: "دقيقة",
    bring: "أحضر سيارتي",
    requesting: "جارٍ الإرسال…",
    payNote: "ادفع نقدًا للسائق عند استلام سيارتك.",
    titles: {
      parked: "سيارتك مركونة",
      requested: "تم استلام طلبك",
      accepted: "تم تعيين سائق",
      retrieving: "سيارتك في الطريق",
      ready: "سيارتك جاهزة",
    },
    subs: {
      requested: "بانتظار أول سائق متاح.",
      accepted: "السائق في طريقه إلى سيارتك.",
      retrieving: "ستصل إلى نقطة الاستلام قريبًا.",
      ready: "يرجى التوجه إلى نقطة الاستلام.",
    },
    steps: ["تم الطلب", "تم تعيين سائق", "في الطريق", "جاهزة"],
    freeLeft: "متبقٍ من الانتظار المجاني",
    lateNow: "انتهى وقت الانتظار المجاني. تُطبق رسوم التأخير.",
    lateNote: (fee: string) => `بعد ذلك تُطبق رسوم تأخير قدرها ${fee}.`,
    due: "المبلغ المستحق",
    missingTitle: "لا توجد سيارة على هذه البطاقة",
    missingSub: "هذه البطاقة غير مرتبطة بسيارة مركونة حاليًا. إذا سلّمت مفاتيحك للتو، اطلب من الموظف مسح البطاقة.",
    error: "تعذّر الاتصال بالخادم. تحقق من الاتصال.",
    help: "تحتاج مساعدة؟",
    other: "English",
  },
};

function qar(n: number, lang: Lang) {
  const v = n.toFixed(2);
  return lang === "ar" ? `${v} ر.ق` : `QAR ${v}`;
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

  // Free-waiting countdown once the car is ready
  let secondsLeft: number | null = null;
  if (ticket?.status === "ready" && ticket.ready_at && now > 0) {
    secondsLeft = Math.round((Date.parse(ticket.ready_at) + ticket.grace_minutes * 60000 - now) / 1000);
  }
  const late = secondsLeft !== null && secondsLeft < 0;
  const amountDue = ticket ? Number(ticket.valet_fee_qar) + (late ? Number(ticket.late_fee_qar) : 0) : 0;
  const stepIndex = ticket ? ["requested", "accepted", "retrieving", "ready"].indexOf(ticket.status) : -1;
  const graceTotal = ticket ? ticket.grace_minutes * 60 : 1;
  const ringPct = secondsLeft !== null && graceTotal > 0 ? Math.max(0, Math.min(100, (secondsLeft / graceTotal) * 100)) : 0;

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
          <a href="#" className="flex h-11 items-center justify-center rounded-xl bg-white text-[13px] font-extrabold text-navy">App Store</a>
          <a href="#" className="flex h-11 items-center justify-center rounded-xl bg-white text-[13px] font-extrabold text-navy">Google Play</a>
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
            {ticket.status !== "parked" && (
              <p className="mt-1 text-[15px] font-semibold text-[#33405E]">{t.subs[ticket.status]}</p>
            )}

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
                  {ticket.status === "parked" ? t.parkedBadge : t.steps[Math.max(stepIndex, 0)]}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4">
                <div><div className="text-xs text-muted">{t.ticket}</div><div className="mt-0.5 text-[15px] font-bold" dir="ltr">{ticket.ticket_code}</div></div>
                <div><div className="text-xs text-muted">{t.fee}</div><div className="mt-0.5 text-[15px] font-bold">{qar(Number(ticket.valet_fee_qar), lang)}</div></div>
                <div><div className="text-xs text-muted">{t.freeWait}</div><div className="mt-0.5 text-[15px] font-bold">{ticket.grace_minutes} {t.min}</div></div>
              </div>
            </div>

            {/* Progress once requested */}
            {stepIndex >= 0 && (
              <ol className="mt-4 flex flex-col gap-2.5 rounded-[20px] bg-white px-5 py-4">
                {t.steps.map((label, i) => (
                  <li key={label} className="flex items-center gap-3">
                    <span
                      className={`h-5 w-5 flex-none rounded-full ${
                        i < stepIndex ? "bg-navy" : i === stepIndex ? "bg-blue shadow-[0_0_0_5px_#E6F0FF]" : "border-2 border-[#C9D0DE]"
                      }`}
                    />
                    <span className={`text-[15px] ${i === stepIndex ? "font-extrabold text-blue-ink" : i < stepIndex ? "font-bold" : "font-semibold text-muted"}`}>
                      {label}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            {/* Countdown when ready */}
            {secondsLeft !== null && (
              <div className="mt-4 flex flex-col items-center rounded-[20px] bg-white px-5 py-5">
                {!late ? (
                  <>
                    <div
                      className="flex h-40 w-40 items-center justify-center rounded-full"
                      style={{ background: `conic-gradient(#0066FF 0 ${ringPct}%, #E6F0FF ${ringPct}% 100%)` }}
                    >
                      <div className="flex h-[132px] w-[132px] flex-col items-center justify-center rounded-full bg-white">
                        <span className="text-[34px] font-extrabold tabular-nums" dir="ltr">
                          {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")}
                        </span>
                        <span className="text-xs font-semibold text-muted">{t.freeLeft}</span>
                      </div>
                    </div>
                    {Number(ticket.late_fee_qar) > 0 && (
                      <p className="mt-3 text-center text-[13px] text-muted">{t.lateNote(qar(Number(ticket.late_fee_qar), lang))}</p>
                    )}
                  </>
                ) : (
                  <p className="text-center text-sm font-bold text-warn">{t.lateNow}</p>
                )}
                <div className="mt-4 w-full border-t border-line pt-3 text-center">
                  <div className="text-xs text-muted">{t.due}</div>
                  <div className="text-2xl font-extrabold">{qar(amountDue, lang)}</div>
                </div>
              </div>
            )}

            <div className="flex-1" />

            {ticket.status === "parked" && (
              <button
                type="button"
                onClick={bringMyCar}
                disabled={busy}
                className="mt-6 h-[60px] w-full rounded-2xl bg-blue text-[17px] font-extrabold text-white disabled:opacity-60"
              >
                {busy ? t.requesting : t.bring}
              </button>
            )}
            <p className="mt-2.5 text-center text-[13px] text-muted">{t.payNote}</p>
            {error && <p role="alert" className="mt-3 rounded-xl bg-warn-bg p-3 text-center text-sm font-semibold text-warn">{t.error}</p>}
          </>
        )}

        <div className="mt-4 flex justify-center gap-5 text-[13px]">
          <a href="#" className="font-bold text-blue">{t.help}</a>
          <button type="button" onClick={() => setLang(lang === "en" ? "ar" : "en")} className="font-bold text-blue">
            {t.other}
          </button>
        </div>
      </div>
    </main>
  );
}
