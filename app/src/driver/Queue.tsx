import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { Header } from "../components/Header";
import { colors, s } from "../theme";
import { dir } from "../i18n";
import { driverStrings, friendlyError } from "./i18n";
import { TICKET_FIELDS, carLine, since, type ScreenProps, type Ticket } from "./types";

export function Queue({ profile, lang, go, home }: ScreenProps) {
  const t = driverStrings[lang];
  const { align, row } = dir(lang);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("tickets")
      .select(TICKET_FIELDS)
      .eq("location_id", profile.locationId)
      // Requests, and cars at the entrance whose driver was removed
      .or("status.eq.requested,and(status.eq.ready,assigned_driver_id.is.null)")
      .order("requested_at", { ascending: true });
    const rows = (data ?? []) as Ticket[];
    setTickets([...rows.filter((x) => x.status === "ready"), ...rows.filter((x) => x.status === "requested")]);
  }, [profile.locationId]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`queue-${profile.locationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets", filter: `location_id=eq.${profile.locationId}` }, load)
      .subscribe();
    const timer = setInterval(load, 10000);
    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [load, profile.locationId]);

  // The database decides: on shift, free, and only the first to tap gets it
  async function take(ticket: Ticket) {
    setMessage(null);
    setAccepting(ticket.id);
    const claim = supabase.from("tickets").update({
      assigned_driver_id: profile.id,
      ...(ticket.status === "requested" && { status: "accepted" }),
    });
    const { data, error } = await claim.eq("id", ticket.id).eq("status", ticket.status).is("assigned_driver_id", null).select("id");
    setAccepting(null);
    if (error || !data?.length) {
      setMessage(error ? friendlyError(error.message, lang) : t.taken);
      load();
      return;
    }
    go({ name: "job", ticketId: ticket.id });
  }

  const waitingCount = tickets.filter((x) => x.status === "ready").length;

  return (
    <View style={s.screen}>
      <Header title={t.queue} lang={lang} backLabel={t.back} onBack={home} />
      {message && <Text style={[s.error, { marginHorizontal: 16, marginBottom: 8 }, align]} accessibilityRole="alert">{message}</Text>}
      <FlatList
        data={tickets}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={<Text style={[s.muted, { textAlign: "center", marginTop: 40 }]}>{t.emptyQueue}</Text>}
        renderItem={({ item, index }) => (
          <View style={[s.card, index === 0 && { borderWidth: 2, borderColor: colors.blue }]}>
            <View style={{ ...row, justifyContent: "space-between", alignItems: "flex-start" }}>
              <View style={{ flex: 1 }}>
                <Text style={[{ fontSize: 12, fontWeight: "700", color: colors.muted }, align]}>
                  {item.status === "ready" ? t.waitingHandover : index === waitingCount ? t.next : t.inQueue(index - waitingCount + 1)}
                </Text>
                <Text style={[{ fontSize: 26, fontWeight: "800", color: colors.navy, letterSpacing: 1 }, align]}>{item.plate_number}</Text>
                <Text style={[{ fontSize: 15, fontWeight: "600", color: "#33405E" }, align]}>{carLine(item, t)}</Text>
              </View>
              <Text style={{ backgroundColor: colors.warnBg, color: colors.warn, fontWeight: "800", fontSize: 12, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, overflow: "hidden" }}>
                {t.waiting(since(item.status === "ready" ? item.ready_at : item.requested_at, t))}
              </Text>
            </View>
            <View style={{ ...row, gap: 10, marginTop: 14 }}>
              <Info label={t.spot} value={item.parking_spot ?? "—"} />
              <Info label={t.keyShort} value={item.key_number ? `#${item.key_number}` : "—"} />
            </View>
            <Button title={item.status === "ready" ? t.takeOver : t.accept} variant="blue" busy={accepting === item.id} onPress={() => take(item)} style={{ marginTop: 14 }} />
          </View>
        )}
      />
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.ground, borderRadius: 12, padding: 10 }}>
      <Text style={{ fontSize: 12, color: colors.muted }}>{label}</Text>
      <Text style={{ fontSize: 18, fontWeight: "800", color: colors.navy }}>{value}</Text>
    </View>
  );
}
