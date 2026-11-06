import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, RefreshControl, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Header } from "../components/Header";
import { colors, s } from "../theme";
import { TICKET_FIELDS, carLine, type DriverProfile, type Ticket } from "../types";

const LABEL: Record<string, string> = {
  parked: "Parked",
  requested: "Requested",
  accepted: "Accepted",
  retrieving: "Retrieving",
  ready: "Ready",
};

export function Parked({ profile, onBack }: { profile: DriverProfile; onBack: () => void }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("tickets")
      .select(TICKET_FIELDS)
      .eq("location_id", profile.locationId)
      .not("status", "in", "(completed,cancelled)")
      .order("created_at", { ascending: false });
    setTickets((data ?? []) as Ticket[]);
  }, [profile.locationId]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const q = query.replace(/\s/g, "").toUpperCase();
    return q ? tickets.filter((t) => t.plate_number.replace(/\s/g, "").includes(q)) : tickets;
  }, [tickets, query]);

  return (
    <View style={s.screen}>
      <Header title="Parked cars" onBack={onBack} />
      <View style={{ paddingHorizontal: 16 }}>
        <TextInput style={s.input} value={query} onChangeText={setQuery} placeholder="Search by plate" autoCapitalize="characters" accessibilityLabel="Search by plate" />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={<Text style={[s.muted, { textAlign: "center", marginTop: 40 }]}>No cars at {profile.locationName}.</Text>}
        renderItem={({ item }) => (
          <View style={[s.card, { flexDirection: "row", alignItems: "center", padding: 14 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: colors.navy }}>{item.plate_number}</Text>
              <Text style={{ fontSize: 13, color: colors.muted }}>
                {carLine(item)} · {item.parking_spot ?? "—"} · Key {item.key_number ?? "—"}
              </Text>
            </View>
            <Text style={{ fontSize: 12, fontWeight: "800", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, overflow: "hidden", backgroundColor: item.status === "parked" ? "#F1F3F8" : colors.blueSoft, color: item.status === "parked" ? "#33405E" : colors.blueInk }}>
              {LABEL[item.status] ?? item.status}
            </Text>
          </View>
        )}
      />
    </View>
  );
}
