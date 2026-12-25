import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Switch, Text, View } from "react-native";
import { supabase } from "../supabase";
import { colors, s } from "../theme";
import { dir, type Lang } from "../i18n";
import { LanguagePicker } from "../components/LanguagePicker";
import { driverStrings, friendlyError } from "./i18n";
import type { ScreenProps } from "./types";

type DriverState = "off_shift" | "available" | "busy";

export function Home({ profile, lang, setLang, go }: ScreenProps & { setLang: (l: Lang) => void }) {
  const t = driverStrings[lang];
  const { rtl, align, row } = dir(lang);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<DriverState>("off_shift");
  const [counts, setCounts] = useState({ toPark: 0, parked: 0, queue: 0, free: 0 });
  const [activeJob, setActiveJob] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [{ data: me }, { data: tickets }, { data: drivers }, { data: mine }] = await Promise.all([
      supabase.from("driver_status").select("state").eq("driver_id", profile.id).maybeSingle(),
      supabase
        .from("tickets")
        .select("status")
        .eq("location_id", profile.locationId)
        .or("status.in.(checked_in,parked,requested),and(status.eq.ready,assigned_driver_id.is.null)"),
      supabase.rpc("drivers_free_here"),
      supabase
        .from("tickets")
        .select("id")
        .eq("assigned_driver_id", profile.id)
        .in("status", ["accepted", "retrieving", "ready"])
        .limit(1),
    ]);
    setState(((me?.state as DriverState) ?? "off_shift"));
    const count = (...statuses: string[]) => (tickets ?? []).filter((x) => statuses.includes(x.status)).length;
    setCounts({
      toPark: count("checked_in"),
      parked: count("parked"),
      queue: count("requested", "ready"),
      free: typeof drivers === "number" ? drivers : 0,
    });
    setActiveJob(mine?.[0]?.id ?? null);
  }, [profile.id, profile.locationId]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`home-${profile.locationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets", filter: `location_id=eq.${profile.locationId}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "driver_status" }, load)
      .subscribe();
    const timer = setInterval(load, 15000);
    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [load, profile.locationId]);

  async function toggleShift(on: boolean) {
    setError(null);
    setState(on ? "available" : "off_shift");
    const { error } = await supabase
      .from("driver_status")
      .upsert({ driver_id: profile.id, state: on ? "available" : "off_shift", updated_at: new Date().toISOString() });
    if (error) setError(friendlyError(error.message, lang));
    load();
  }

  const venue = (rtl && profile.venueNameAr) || profile.venueName;
  const location = (rtl && profile.locationNameAr) || profile.locationName;
  const onShift = state !== "off_shift";

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    >
      <View style={{ backgroundColor: colors.navy, paddingTop: 60, paddingHorizontal: 20, paddingBottom: 24 }}>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={[{ color: "#B9C4DD", fontSize: 13, fontWeight: "600" }, align]}>{t.driver} · {profile.fullName ?? ""}</Text>
            <Text style={[{ color: colors.white, fontSize: 20, fontWeight: "800", marginTop: 2 }, align]}>{venue}</Text>
            <Text style={[{ color: "#B9C4DD", fontSize: 14, marginTop: 2 }, align]}>{location}</Text>
          </View>
          <Text style={{ color: colors.white, fontSize: 18, fontWeight: "800" }}>
            valet<Text style={{ color: "#4D94FF", fontStyle: "italic" }}>flow</Text>
          </Text>
        </View>
        <View style={{ marginTop: 20, ...row, alignItems: "center", justifyContent: "space-between", backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 16, padding: 16 }}>
          <View style={{ flex: 1 }}>
            <Text style={[{ color: colors.white, fontSize: 17, fontWeight: "800" }, align]}>{onShift ? t.onShift : t.offShift}</Text>
            <Text style={[{ color: "#B9C4DD", fontSize: 13 }, align]}>
              {onShift ? (state === "busy" ? t.onJob : t.receiving) : t.turnOn}
            </Text>
          </View>
          <Switch
            value={onShift}
            onValueChange={toggleShift}
            trackColor={{ true: colors.blue, false: "#56607A" }}
            thumbColor={colors.white}
            accessibilityLabel={t.onShift}
          />
        </View>
      </View>

      <View style={{ ...row, gap: 10, padding: 16 }}>
        <Stat label={t.parkedCount} value={counts.parked} />
        <Stat label={t.queueCount} value={counts.queue} highlight={counts.queue > 0} />
        <Stat label={t.freeCount} value={counts.free} />
      </View>

      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
        {activeJob && (
          <Tile lang={lang} title={t.continueJob} subtitle={t.continueJobSub} onPress={() => go({ name: "job", ticketId: activeJob })} primary />
        )}
        <Tile lang={lang} title={t.checkIn} subtitle={t.checkInSub} onPress={() => go({ name: "checkin" })} primary={!activeJob} />
        <Tile lang={lang} title={t.queue} subtitle={t.queueSub} badge={counts.queue} onPress={() => go({ name: "queue" })} />
        <Tile lang={lang} title={t.cars} subtitle={counts.toPark ? t.toPark(counts.toPark) : t.carsSub} badge={counts.toPark} onPress={() => go({ name: "cars" })} />
      </View>

      <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
        <Text style={[s.label, align]}>{t.language}</Text>
        <LanguagePicker lang={lang} onChange={setLang} />
      </View>
      <Pressable accessibilityRole="button" onPress={() => supabase.auth.signOut({ scope: "local" })} style={{ alignSelf: "center", padding: 16, marginTop: 16 }}>
        <Text style={{ color: colors.blue, fontWeight: "700", fontSize: 14 }}>{t.signOut}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Stat({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.white, borderRadius: 16, padding: 14, borderWidth: highlight ? 2 : 0, borderColor: colors.blue }}>
      <Text style={{ fontSize: 26, fontWeight: "800", color: highlight ? colors.blueInk : colors.navy }}>{value}</Text>
      <Text style={{ fontSize: 12, fontWeight: "600", color: colors.muted }}>{label}</Text>
    </View>
  );
}

function Tile({ lang, title, subtitle, onPress, primary, badge }: { lang: Lang; title: string; subtitle: string; onPress: () => void; primary?: boolean; badge?: number }) {
  const { align, row } = dir(lang);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: primary ? colors.blue : colors.white, borderRadius: 20, padding: 20, ...row, alignItems: "center", opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ flex: 1 }}>
        <Text style={[{ fontSize: 19, fontWeight: "800", color: primary ? colors.white : colors.navy }, align]}>{title}</Text>
        <Text style={[{ fontSize: 13, color: primary ? "#DCE8FF" : colors.muted, marginTop: 2 }, align]}>{subtitle}</Text>
      </View>
      {!!badge && (
        <View style={{ minWidth: 28, height: 28, borderRadius: 14, backgroundColor: colors.navy, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ color: colors.white, fontWeight: "800" }}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}
