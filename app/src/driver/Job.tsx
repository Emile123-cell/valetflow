import { useCallback, useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { CarPhotos } from "../components/CarPhotos";
import { Header } from "../components/Header";
import { dir, qar } from "../i18n";
import { colors, s } from "../theme";
import { driverStrings, friendlyError } from "./i18n";
import { TICKET_FIELDS, carLine, type ScreenProps, type Ticket } from "./types";

const STEP_OF: Record<string, number> = { accepted: 0, retrieving: 0, ready: 1, completed: 2 };

export function Job({ profile, lang, home, ticketId }: ScreenProps & { ticketId: string }) {
  const t = driverStrings[lang];
  const { align, row } = dir(lang);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [due, setDue] = useState<number | null>(null);
  const [paid, setPaid] = useState(false);
  const [received, setReceived] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data }, { data: amount }, { data: payments }] = await Promise.all([
      supabase.from("tickets").select(TICKET_FIELDS).eq("id", ticketId).maybeSingle(),
      supabase.rpc("amount_due", { p_ticket_id: ticketId }),
      supabase.from("payments").select("id").eq("ticket_id", ticketId).eq("status", "paid").limit(1),
    ]);
    if (data) setTicket(data as Ticket);
    setDue(amount == null ? null : Number(amount));
    setPaid(Boolean(payments?.length));
  }, [ticketId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10000); // keeps the late fee and status current
    return () => clearInterval(timer);
  }, [load]);

  async function setStatus(status: Ticket["status"]) {
    setError(null);
    setBusy(true);
    const { data, error } = await supabase
      .from("tickets")
      .update({ status })
      .eq("id", ticketId)
      .eq("assigned_driver_id", profile.id)
      .select("id");
    setBusy(false);
    if (error || !data?.length) {
      setError(error ? friendlyError(error.message, lang) : t.notYours);
      return false;
    }
    await load();
    return true;
  }

  // The amount due comes from the database. The driver enters the cash the
  // customer handed over; left empty means exactly the amount due.
  async function recordCash() {
    setError(null);
    const typed = received.trim().replace(",", ".");
    const cash = typed ? Number(typed) : null;
    if (cash !== null && !(cash >= 0)) return setError(t.badAmount);
    setBusy(true);
    const { data, error } = await supabase.rpc("record_cash_payment", { p_ticket_id: ticketId, p_amount_received: cash });
    setBusy(false);
    if (error) return setError(friendlyError(error.message, lang));
    const charged = Number(data);
    setPaid(true);
    setDue(charged);
    const change = cash === null ? 0 : cash - charged;
    Alert.alert(t.cashRecorded, change > 0 ? `${qar(charged, lang)}\n${t.change(qar(change, lang))}` : qar(charged, lang));
  }

  async function handOver() {
    if (await setStatus("completed")) {
      Alert.alert(t.done);
      home();
    }
  }

  function release() {
    Alert.alert(t.releaseAsk, t.releaseInfo, [
      { text: t.keep, style: "cancel" },
      {
        text: t.releaseYes,
        style: "destructive",
        onPress: async () => {
          if (await setStatus("requested")) home();
        },
      },
    ]);
  }

  if (!ticket) {
    return (
      <View style={s.screen}>
        <Header title={t.yourJob} lang={lang} backLabel={t.back} onBack={home} />
        <Text style={[s.muted, { padding: 16 }, align]}>{t.loading}</Text>
      </View>
    );
  }

  const mine = ticket.assigned_driver_id === profile.id;
  const step = STEP_OF[ticket.status] ?? -1;
  const free = ticket.complimentary_at !== null;
  const canHandOver = paid || free;

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: colors.navy, paddingTop: 56, paddingHorizontal: 20, paddingBottom: 22 }}>
          <Text style={[{ color: "#B9C4DD", fontSize: 14, fontWeight: "700" }, align]}>{t.yourJob} · {ticket.ticket_code}</Text>
          <Text style={[{ color: colors.white, fontSize: 34, fontWeight: "800", letterSpacing: 1, marginTop: 8 }, align]}>{ticket.plate_number}</Text>
          <Text style={[{ color: "#DCE3F1", fontSize: 16, fontWeight: "600" }, align]}>{carLine(ticket, t)}</Text>
          <View style={{ ...row, gap: 10, marginTop: 16 }}>
            <Big label={t.spot} value={ticket.parking_spot ?? "—"} align={align} />
            <Big label={t.keyShort} value={ticket.key_number ? `#${ticket.key_number}` : "—"} align={align} />
          </View>
        </View>

        <View style={{ padding: 16, gap: 14 }}>
          <CarPhotos ticketId={ticketId} label={t.photo} />

          {mine && step >= 0 && (
            <View style={[s.card, { gap: 10 }]}>
              {t.steps.map((label, i) => (
                <View key={label} style={{ ...row, alignItems: "center", gap: 12 }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: i < step ? colors.navy : i === step ? colors.blue : "transparent", borderWidth: i > step ? 2 : 0, borderColor: "#C9D0DE" }} />
                  <Text style={{ fontSize: 15, fontWeight: i === step ? "800" : "600", color: i === step ? colors.blueInk : i < step ? colors.navy : colors.muted }}>{label}</Text>
                </View>
              ))}
            </View>
          )}

          {mine && ticket.status === "ready" && (
            <View style={[s.card, { gap: 4 }]}>
              <Text style={[s.muted, align]}>{t.due}</Text>
              <Text style={[{ fontSize: 28, fontWeight: "800", color: colors.navy }, align]}>{due != null ? qar(due, lang) : "—"}</Text>
              <Text style={[{ fontSize: 14, fontWeight: "700", color: canHandOver ? colors.blueInk : colors.warn }, align]}>
                {free ? t.complimentary : paid ? t.paid : t.notPaid}
              </Text>
            </View>
          )}

          {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}

          {!mine ? (
            <>
              <Text style={[s.muted, { fontSize: 15 }, align]}>{t.notYours}</Text>
              <Button title={t.home} onPress={home} />
            </>
          ) : ticket.status === "accepted" || ticket.status === "retrieving" ? (
            <>
              <Button title={t.ready} variant="blue" busy={busy} onPress={() => setStatus("ready")} />
              <Button title={t.release} variant="ghost" disabled={busy} onPress={release} />
            </>
          ) : ticket.status === "ready" ? (
            <>
              {!canHandOver && (
                <>
                  <View>
                    <Text style={[s.label, align]}>{t.received}</Text>
                    <TextInput style={s.input} value={received} onChangeText={setReceived} keyboardType="decimal-pad" placeholder={due != null ? due.toFixed(2) : ""} accessibilityLabel={t.received} />
                  </View>
                  <Button title={t.recordCash} variant="ghost" busy={busy} onPress={recordCash} />
                </>
              )}
              <Button title={t.handOver} variant="blue" busy={busy} disabled={!canHandOver} onPress={handOver} />
              {!canHandOver && <Text style={[s.muted, { textAlign: "center" }]}>{t.payFirst}</Text>}
            </>
          ) : (
            <Button title={t.home} onPress={home} />
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Big({ label, value, align }: { label: string; value: string; align: object }) {
  return (
    <View style={{ flex: 1, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 12, padding: 10 }}>
      <Text style={[{ fontSize: 12, color: "#B9C4DD" }, align]}>{label}</Text>
      <Text style={[{ fontSize: 20, fontWeight: "800", color: colors.white }, align]}>{value}</Text>
    </View>
  );
}
