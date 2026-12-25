import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Header } from "../components/Header";
import { colors, s } from "../theme";
import { dir } from "../i18n";
import { driverStrings } from "./i18n";
import { TICKET_FIELDS, carLine, type ScreenProps, type Ticket } from "./types";

// Every open car at this entrance. Tap a car waiting to be parked to park it.
export function Cars({ profile, lang, go, home }: ScreenProps) {
  const t = driverStrings[lang];
  const { align, row } = dir(lang);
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
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  const shown = useMemo(() => {
    const q = query.replace(/\s/g, "").toUpperCase();
    return q ? tickets.filter((x) => x.plate_number.replace(/\s/g, "").includes(q)) : tickets;
  }, [tickets, query]);

  return (
    <View style={s.screen}>
      <Header title={t.cars} lang={lang} backLabel={t.back} onBack={home} />
      <View style={{ paddingHorizontal: 16 }}>
        <TextInput style={s.input} value={query} onChangeText={setQuery} placeholder={t.search} autoCapitalize="characters" accessibilityLabel={t.search} />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={<Text style={[s.muted, { textAlign: "center", marginTop: 40 }]}>{t.noCars}</Text>}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            disabled={item.status !== "checked_in"}
            onPress={() => go({ name: "park", ticketId: item.id })}
            style={[s.card, row, { alignItems: "center", padding: 14 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[{ fontSize: 17, fontWeight: "800", color: colors.navy }, align]}>{item.plate_number}</Text>
              <Text style={[{ fontSize: 13, color: colors.muted }, align]}>
                {carLine(item, t)} · {t.spot} {item.parking_spot ?? "—"} · {t.keyShort} {item.key_number ?? "—"}
              </Text>
            </View>
            <Text style={{ fontSize: 12, fontWeight: "800", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, overflow: "hidden", backgroundColor: item.status === "parked" ? "#F1F3F8" : colors.blueSoft, color: item.status === "parked" ? "#33405E" : colors.blueInk }}>
              {t.status[item.status]}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}
