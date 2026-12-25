import { useCallback, useEffect, useState } from "react";
import { Alert, Image, ScrollView, Text, View } from "react-native";
import { supabase, friendlyError } from "../supabase";
import { Button } from "../components/Button";
import { Header } from "../components/Header";
import { colors, s } from "../theme";
import { TICKET_FIELDS, carLine, type DriverProfile, type Ticket } from "../types";

const STEPS: { status: Ticket["status"]; label: string }[] = [
  { status: "accepted", label: "Accepted" },
  { status: "retrieving", label: "Bringing the car" },
  { status: "ready", label: "Ready at pickup" },
  { status: "completed", label: "Handed over" },
];

export function Job({ profile, ticketId, onDone }: { profile: DriverProfile; ticketId: string; onDone: () => void }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [due, setDue] = useState<number | null>(null);
  const [paid, setPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("tickets").select(TICKET_FIELDS).eq("id", ticketId).single();
    const t = data as Ticket | null;
    setTicket(t);
    if (!t) return;
    const [{ data: amount }, { data: payments }] = await Promise.all([
      supabase.rpc("amount_due", { p_ticket_id: ticketId }),
      supabase.from("payments").select("id").eq("ticket_id", ticketId).eq("status", "paid").limit(1),
    ]);
    setDue(typeof amount === "number" ? amount : amount != null ? Number(amount) : null);
    setPaid(Boolean(payments?.length));
    if (t.car_photo_path && !photo) {
      const { data: signed } = await supabase.storage.from("car-photos").createSignedUrl(t.car_photo_path, 600);
      if (signed?.signedUrl) setPhoto(signed.signedUrl);
    }
  }, [ticketId, photo]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000); // keeps the late-fee amount current
    return () => clearInterval(timer);
  }, [load]);

  async function setStatus(status: Ticket["status"]) {
    setError(null);
    setBusy(true);
    const { error } = await supabase.from("tickets").update({ status }).eq("id", ticketId);
    setBusy(false);
    if (error) {
      setError(friendlyError(error.message));
      return false;
    }
    await load();
    return true;
  }

  async function setMyState(state: "available" | "busy") {
    await supabase.from("driver_status").update({ state, updated_at: new Date().toISOString() }).eq("driver_id", profile.id);
  }

  async function cashReceived() {
    setError(null);
    setBusy(true);
    const { data, error } = await supabase.rpc("record_cash_payment", { p_ticket_id: ticketId });
    setBusy(false);
    if (error) return setError(friendlyError(error.message));
    setPaid(true);
    Alert.alert("Cash recorded", `QAR ${Number(data).toFixed(2)}`);
  }

  async function handOver() {
    if (await setStatus("completed")) {
      await setMyState("available");
      Alert.alert("Done", "Car handed over.", [{ text: "OK", onPress: onDone }]);
    }
  }

  function release() {
    Alert.alert("Release this job?", "The car goes back to the top of the queue for another driver.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Release",
        style: "destructive",
        onPress: async () => {
          if (await setStatus("requested")) {
            await setMyState("available");
            onDone();
          }
        },
      },
    ]);
  }

  if (!ticket) {
    return (
      <View style={s.screen}>
        <Header title="Your job" onBack={onDone} />
        <Text style={[s.muted, { padding: 16 }]}>Loading…</Text>
      </View>
    );
  }

  const stepIndex = STEPS.findIndex((st) => st.status === ticket.status);

  return (
    <View style={s.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={{ backgroundColor: colors.navy, paddingTop: 56, paddingHorizontal: 20, paddingBottom: 22 }}>
          <Text style={{ color: "#B9C4DD", fontSize: 14, fontWeight: "700" }}>Your active job · {ticket.ticket_code}</Text>
          <Text style={{ color: colors.white, fontSize: 34, fontWeight: "800", letterSpacing: 1, marginTop: 8 }}>{ticket.plate_number}</Text>
          <Text style={{ color: "#DCE3F1", fontSize: 16, fontWeight: "600" }}>{carLine(ticket)}</Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
            <Big label="Spot" value={ticket.parking_spot ?? "—"} />
            <Big label="Key" value={ticket.key_number ? `#${ticket.key_number}` : "—"} />
          </View>
        </View>

        <View style={{ padding: 16, gap: 14 }}>
          {photo ? (
            <Image source={{ uri: photo }} style={{ height: 160, borderRadius: 16 }} accessibilityLabel="Check-in photo" />
          ) : null}

          <View style={[s.card, { gap: 10 }]}>
            {STEPS.map((st, i) => (
              <View key={st.status} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: i < stepIndex ? colors.navy : i === stepIndex ? colors.blue : "transparent", borderWidth: i > stepIndex ? 2 : 0, borderColor: "#C9D0DE" }} />
                <Text style={{ fontSize: 15, fontWeight: i === stepIndex ? "800" : "600", color: i === stepIndex ? colors.blueInk : i < stepIndex ? colors.navy : colors.muted }}>
                  {st.label}
                </Text>
              </View>
            ))}
          </View>

          {ticket.status === "ready" && (
            <View style={[s.card, { gap: 4 }]}>
              <Text style={s.muted}>Amount due</Text>
              <Text style={{ fontSize: 28, fontWeight: "800", color: colors.navy }}>
                {due != null ? `QAR ${due.toFixed(2)}` : "—"}
              </Text>
              <Text style={{ fontSize: 14, fontWeight: "700", color: paid ? colors.blueInk : colors.warn }}>
                {paid ? "Paid" : "Not paid yet"}
              </Text>
            </View>
          )}

          {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}

          {ticket.status === "accepted" && (
            <>
              <Button title="Start bringing the car" variant="blue" busy={busy} onPress={() => setStatus("retrieving")} />
              <Button title="Release job" variant="ghost" onPress={release} />
            </>
          )}
          {ticket.status === "retrieving" && (
            <Button title="Car is ready at pickup" variant="blue" busy={busy} onPress={() => setStatus("ready")} />
          )}
          {ticket.status === "ready" && (
            <>
              {!paid && <Button title="Cash received" variant="ghost" busy={busy} onPress={cashReceived} />}
              <Button title="Handed over to customer" variant="blue" busy={busy} disabled={!paid} onPress={handOver} />
              {!paid && <Text style={[s.muted, { textAlign: "center" }]}>Record the payment before handing over.</Text>}
            </>
          )}
          {(ticket.status === "completed" || ticket.status === "cancelled") && (
            <Button title="Back to home" onPress={onDone} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 12, padding: 10 }}>
      <Text style={{ fontSize: 12, color: "#B9C4DD" }}>{label}</Text>
      <Text style={{ fontSize: 20, fontWeight: "800", color: colors.white }}>{value}</Text>
    </View>
  );
}
