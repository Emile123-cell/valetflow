import { useEffect, useState } from "react";
import { Linking, RefreshControl, ScrollView, Text, View } from "react-native";
import { supabase } from "../supabase";
import { WEB_URL } from "../config";
import { Button } from "../components/Button";
import { colors, s } from "../theme";
import { strings, qar, type Lang } from "../i18n";
import type { MyTicket } from "../types";

const STEP_OF: Record<string, number> = { requested: 0, accepted: 1, retrieving: 2, ready: 3 };

export function TicketScreen({
  lang,
  active,
  refresh,
  goQr,
}: {
  lang: Lang;
  active: MyTicket[];
  refresh: () => Promise<void>;
  goQr: () => void;
}) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, []);

  const ticket = active[0];
  const [paying, setPaying] = useState(false);
  const [payNote, setPayNote] = useState<string | null>(null);

  // Card checkout: the web server works out the amount and opens the
  // gateway's page (the DEMO page while testing) in the phone's browser.
  async function payByCard() {
    if (!ticket || !WEB_URL) return;
    setError(null);
    setPaying(true);
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch(`${WEB_URL.replace(/\/$/, "")}/api/pay/checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ ticketId: ticket.id }),
      });
      const body = (await res.json()) as { url?: string; provider?: string };
      if (!res.ok || !body.url) {
        setError(t.payUnavailable);
      } else {
        setPayNote(t.payBack);
        await Linking.openURL(body.url);
      }
    } catch {
      setError(t.payUnavailable);
    }
    setPaying(false);
  }

  async function bring() {
    if (!ticket) return;
    setError(null);
    setBusy(true);
    const { error } = await supabase.rpc("request_my_car", { p_ticket_id: ticket.id });
    setBusy(false);
    if (error) setError(t.error);
    refresh();
  }

  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refresh(); setRefreshing(false); }} />
  );

  if (!ticket) {
    return (
      <ScrollView style={s.screen} contentContainerStyle={{ padding: 20, paddingTop: 80, gap: 16 }} refreshControl={refreshControl}>
        <Text style={[s.h1, { fontSize: 28 }, align]}>{t.noCarTitle}</Text>
        <Text style={[s.muted, { fontSize: 15, lineHeight: 22 }, align]}>{t.noCarSub}</Text>
        <Button title={t.showQr} variant="blue" onPress={goQr} style={{ marginTop: 8 }} />
      </ScrollView>
    );
  }

  const venue = (rtl && ticket.venue_name_ar) || ticket.venue_name;
  const location = (rtl && ticket.location_name_ar) || ticket.location_name;
  const car = [ticket.car_color, ticket.car_make, ticket.car_model].filter(Boolean).join(" ");
  const step = STEP_OF[ticket.status] ?? -1;

  let secondsLeft: number | null = null;
  if (ticket.status === "ready" && ticket.ready_at) {
    secondsLeft = Math.round((Date.parse(ticket.ready_at) + ticket.grace_minutes * 60000 - now) / 1000);
  }
  const late = secondsLeft !== null && secondsLeft < 0;
  const due = Number(ticket.valet_fee_qar) + (late ? Number(ticket.late_fee_qar) : 0);

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 32 }} refreshControl={refreshControl}>
      <View style={{ backgroundColor: colors.navy, paddingTop: 64, paddingHorizontal: 22, paddingBottom: 70 }}>
        <Text style={[{ color: "#B9C4DD", fontSize: 14, fontWeight: "600" }, align]}>
          {t.ticket} {ticket.ticket_code}
        </Text>
        <Text style={[{ color: colors.white, fontSize: 28, fontWeight: "800", marginTop: 10 }, align]}>
          {t.titles[ticket.status]}
        </Text>
        <Text style={[{ color: "#B9C4DD", fontSize: 15, marginTop: 4 }, align]}>
          {venue} · {location}
        </Text>
      </View>

      <View style={{ marginTop: -46, marginHorizontal: 16, backgroundColor: colors.white, borderRadius: 20, padding: 20, shadowColor: colors.navy, shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 4 }}>
        <Text style={[{ fontSize: 12, fontWeight: "600", color: colors.muted, letterSpacing: 0.6 }, align]}>{t.plate.toUpperCase()}</Text>
        <Text style={[{ fontSize: 26, fontWeight: "800", color: colors.navy, letterSpacing: 1 }, align]}>{ticket.plate_number}</Text>
        {!!car && <Text style={[{ fontSize: 14, color: colors.muted }, align]}>{car}</Text>}
        <View style={{ flexDirection: rtl ? "row-reverse" : "row", marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.line }}>
          <Info label={t.fee} value={qar(Number(ticket.valet_fee_qar), lang)} align={align} />
          <Info label={t.freeWait} value={`${ticket.grace_minutes} ${t.min}`} align={align} />
        </View>
      </View>

      <View style={{ padding: 16, gap: 14 }}>
        {ticket.status !== "parked" && (
          <Text style={[{ fontSize: 15, fontWeight: "600", color: "#33405E" }, align]}>{t.subs[ticket.status]}</Text>
        )}

        {step >= 0 && (
          <View style={[s.card, { gap: 10 }]}>
            {t.steps.map((label, i) => (
              <View key={label} style={{ flexDirection: rtl ? "row-reverse" : "row", alignItems: "center", gap: 12 }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: i < step ? colors.navy : i === step ? colors.blue : "transparent", borderWidth: i > step ? 2 : 0, borderColor: "#C9D0DE" }} />
                <Text style={{ fontSize: 15, fontWeight: i === step ? "800" : "600", color: i === step ? colors.blueInk : i < step ? colors.navy : colors.muted }}>{label}</Text>
              </View>
            ))}
          </View>
        )}

        {secondsLeft !== null && (
          <View style={[s.card, { alignItems: "center", gap: 6 }]}>
            {!late ? (
              <>
                <Text style={{ fontSize: 44, fontWeight: "800", color: colors.navy, fontVariant: ["tabular-nums"] }}>
                  {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")}
                </Text>
                <Text style={s.muted}>{t.freeLeft}</Text>
                {Number(ticket.late_fee_qar) > 0 && (
                  <Text style={[s.muted, { fontSize: 13, textAlign: "center" }]}>{t.lateNote(qar(Number(ticket.late_fee_qar), lang))}</Text>
                )}
              </>
            ) : (
              <Text style={{ color: colors.warn, fontWeight: "700", textAlign: "center" }}>{t.lateNow}</Text>
            )}
            <View style={{ alignSelf: "stretch", borderTopWidth: 1, borderTopColor: colors.line, marginTop: 10, paddingTop: 10, alignItems: "center" }}>
              <Text style={s.muted}>{t.due}</Text>
              <Text style={{ fontSize: 24, fontWeight: "800", color: colors.navy }}>
                {ticket.paid ? t.paid : qar(due, lang)}
              </Text>
            </View>
          </View>
        )}

        {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}

        {ticket.status === "parked" && (
          <>
            <Text style={[s.muted, align]}>{t.subs.parked}</Text>
            <Button title={busy ? t.requesting : t.bring} variant="blue" busy={busy} onPress={bring} />
          </>
        )}
        {!!WEB_URL && !ticket.paid && ticket.status !== "parked" && (
          <Button title={paying ? t.payOpening : t.payCardDemo} variant="navy" busy={paying} onPress={payByCard} />
        )}
        {payNote && !ticket.paid && <Text style={[s.muted, { fontSize: 13, textAlign: "center" }]}>{payNote}</Text>}
        <Text style={[s.muted, { fontSize: 13, textAlign: "center" }]}>{t.payCash}</Text>
      </View>
    </ScrollView>
  );
}

function Info({ label, value, align }: { label: string; value: string; align: object }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[{ fontSize: 12, color: colors.muted }, align]}>{label}</Text>
      <Text style={[{ fontSize: 16, fontWeight: "700", color: colors.navy, marginTop: 2 }, align]}>{value}</Text>
    </View>
  );
}
