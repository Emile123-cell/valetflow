import { useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { colors, s } from "../theme";
import { strings, qar, type Lang } from "../i18n";
import type { MyTicket } from "../types";

export function HistoryScreen({
  lang,
  past,
  refresh,
  onReport,
}: {
  lang: Lang;
  past: MyTicket[];
  refresh: () => Promise<void>;
  onReport: (ticketId: string) => void;
}) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };
  const [refreshing, setRefreshing] = useState(false);

  return (
    <View style={s.screen}>
      <Text style={[s.h1, { paddingHorizontal: 20, paddingTop: 64, paddingBottom: 12 }, align]}>{t.tabHistory}</Text>
      <FlatList
        data={past}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refresh(); setRefreshing(false); }} />}
        ListEmptyComponent={<Text style={[s.muted, { textAlign: "center", marginTop: 40 }]}>{t.historyEmpty}</Text>}
        renderItem={({ item }) => {
          const venue = (rtl && item.venue_name_ar) || item.venue_name;
          const date = new Date(item.completed_at ?? item.created_at).toLocaleDateString(rtl ? "ar-QA" : "en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
          const method = item.complimentary ? t.complimentary : item.payment_method && t.methods[item.payment_method];
          return (
            <View style={[s.card, { padding: 16, flexDirection: rtl ? "row-reverse" : "row", alignItems: "center" }]}>
              <View style={{ flex: 1 }}>
                <Text style={[{ fontSize: 16, fontWeight: "800", color: colors.navy }, align]}>{venue}</Text>
                <Text style={[{ fontSize: 13, color: colors.muted, marginTop: 2 }, align]}>
                  {date} · {item.plate_number}
                </Text>
                <Pressable accessibilityRole="button" onPress={() => onReport(item.id)} style={{ paddingTop: 8 }}>
                  <Text style={[{ fontSize: 13, fontWeight: "700", color: colors.blue }, align]}>{t.reportThis}</Text>
                </Pressable>
              </View>
              <View style={{ alignItems: rtl ? "flex-start" : "flex-end" }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy }}>{item.status === "cancelled" ? "—" : qar(Number(item.amount_paid ?? 0), lang)}</Text>
                <Text style={{ fontSize: 12, color: item.status === "cancelled" ? colors.warn : colors.muted }}>{item.status === "cancelled" ? t.titles.cancelled : method || t.titles.completed}</Text>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}
