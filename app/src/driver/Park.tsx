import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { Header } from "../components/Header";
import { dir } from "../i18n";
import { colors, s } from "../theme";
import { driverStrings, friendlyError } from "./i18n";
import { TICKET_FIELDS, carLine, type ScreenProps, type Ticket } from "./types";

// DRV-05: mark the car Parked, with a bay or zone note
export function Park({ lang, home, ticketId }: ScreenProps & { ticketId: string }) {
  const t = driverStrings[lang];
  const { align } = dir(lang);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [bay, setBay] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from("tickets")
      .select(TICKET_FIELDS)
      .eq("id", ticketId)
      .single()
      .then(({ data, error }) => {
        if (error) setError(friendlyError(error.message, lang));
        else setTicket(data as Ticket);
      });
  }, [ticketId, lang]);

  async function save() {
    setError(null);
    setBusy(true);
    const { error } = await supabase
      .from("tickets")
      .update({ status: "parked", parking_spot: bay.trim() || null })
      .eq("id", ticketId)
      .eq("status", "checked_in"); // already parked by someone else: nothing to do
    setBusy(false);
    if (error) return setError(friendlyError(error.message, lang));
    home();
  }

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Header title={t.parkTitle} lang={lang} backLabel={t.back} onBack={home} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        {ticket && (
          <View style={s.card}>
            <Text style={[s.muted, align]}>{t.ticket} {ticket.ticket_code}</Text>
            <Text style={[{ fontSize: 26, fontWeight: "800", color: colors.navy, letterSpacing: 1 }, align]}>{ticket.plate_number}</Text>
            <Text style={[s.muted, align]}>{carLine(ticket, t)}</Text>
          </View>
        )}
        <Text style={[s.muted, { fontSize: 15 }, align]}>{t.parkSub}</Text>
        <View>
          <Text style={[s.label, align]}>{t.bay}</Text>
          <TextInput style={s.input} value={bay} onChangeText={setBay} autoCapitalize="characters" placeholder="B2-17" accessibilityLabel={t.bay} onSubmitEditing={save} />
        </View>
        {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
        <Button title={t.markParked} variant="blue" busy={busy} disabled={!ticket} onPress={save} />
        <Button title={t.parkLater} variant="ghost" onPress={home} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
