import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { Header } from "../components/Header";
import { colors, s } from "../theme";
import { TICKET_FIELDS, carLine, minutesSince, type DriverProfile, type Screen, type Ticket } from "../types";

export function Queue({ profile, go, onBack }: { profile: DriverProfile; go: (screen: Screen) => void; onBack: () => void }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("tickets")
      .select(TICKET_FIELDS)
      .eq("location_id", profile.locationId)
      .eq("status", "requested")
      .order("requested_at", { ascending: true });
    setTickets((data ?? []) as Ticket[]);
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

  async function accept(ticket: Ticket) {
    setMessage(null);
    const { data: me } = await supabase.from("driver_status").select("state").eq("driver_id", profile.id).maybeSingle();
    if (!me || me.state === "off_shift") {
      setMessage("Turn on your shift on the home screen to accept requests.");
      return;
    }
    if (me.state === "busy") {
      setMessage("Finish your current job first.");
      return;
    }
    setAccepting(ticket.id);
    // Only succeeds if nobody else accepted it first.
    const { data, error } = await supabase
      .from("tickets")
      .update({ status: "accepted", assigned_driver_id: profile.id })
      .eq("id", ticket.id)
      .eq("status", "requested")
      .select("id");
    setAccepting(null);
    if (error || !data?.length) {
      setMessage("Another driver already took this car.");
      load();
      return;
    }
    await supabase.from("driver_status").update({ state: "busy", updated_at: new Date().toISOString() }).eq("driver_id", profile.id);
    go({ name: "job", ticketId: ticket.id });
  }

  return (
    <View style={s.screen}>
      <Header title="Request queue" onBack={onBack} />
      {message && <Text style={[s.error, { marginHorizontal: 16, marginBottom: 8 }]} accessibilityRole="alert">{message}</Text>}
      <FlatList
        data={tickets}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={<Text style={[s.muted, { textAlign: "center", marginTop: 40 }]}>No cars requested right now.</Text>}
        renderItem={({ item, index }) => (
          <View style={[s.card, index === 0 && { borderWidth: 2, borderColor: colors.blue }]}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>{index === 0 ? "NEXT" : `#${index + 1} IN QUEUE`}</Text>
                <Text style={{ fontSize: 26, fontWeight: "800", color: colors.navy, letterSpacing: 1 }}>{item.plate_number}</Text>
                <Text style={{ fontSize: 15, fontWeight: "600", color: "#33405E" }}>{carLine(item)}</Text>
              </View>
              <Text style={{ backgroundColor: colors.warnBg, color: colors.warn, fontWeight: "800", fontSize: 12, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, overflow: "hidden" }}>
                Waiting {minutesSince(item.requested_at)}
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
              <Info label="Spot" value={item.parking_spot ?? "—"} />
              <Info label="Key" value={item.key_number ? `#${item.key_number}` : "—"} />
            </View>
            <Button title="Accept" variant="blue" busy={accepting === item.id} onPress={() => accept(item)} style={{ marginTop: 14 }} />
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
