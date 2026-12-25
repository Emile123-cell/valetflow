import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Switch, Text, View } from "react-native";
import { supabase } from "../supabase";
import { colors, s } from "../theme";
import type { DriverProfile, Screen } from "../types";

type DriverState = "off_shift" | "available" | "busy";

export function Home({ profile, go }: { profile: DriverProfile; go: (screen: Screen) => void }) {
  const [state, setState] = useState<DriverState>("off_shift");
  const [counts, setCounts] = useState({ parked: 0, queue: 0, free: 0 });
  const [activeJob, setActiveJob] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [{ data: me }, { data: tickets }, { data: drivers }, { data: mine }] = await Promise.all([
      supabase.from("driver_status").select("state").eq("driver_id", profile.id).maybeSingle(),
      supabase
        .from("tickets")
        .select("status")
        .eq("location_id", profile.locationId)
        .in("status", ["parked", "requested"]),
      supabase.rpc("drivers_free_here"),
      supabase
        .from("tickets")
        .select("id")
        .eq("assigned_driver_id", profile.id)
        .in("status", ["accepted", "retrieving", "ready"])
        .limit(1),
    ]);
    setState(((me?.state as DriverState) ?? "off_shift"));
    setCounts({
      parked: (tickets ?? []).filter((t) => t.status === "parked").length,
      queue: (tickets ?? []).filter((t) => t.status === "requested").length,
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
    const next: DriverState = on ? "available" : "off_shift";
    setState(next);
    await supabase
      .from("driver_status")
      .upsert({ driver_id: profile.id, state: next, updated_at: new Date().toISOString() });
  }

  const onShift = state !== "off_shift";

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    >
      <View style={{ backgroundColor: colors.navy, paddingTop: 60, paddingHorizontal: 20, paddingBottom: 24 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: "#B9C4DD", fontSize: 13, fontWeight: "600" }}>Driver · {profile.fullName ?? ""}</Text>
            <Text style={{ color: colors.white, fontSize: 20, fontWeight: "800", marginTop: 2 }}>{profile.venueName}</Text>
            <Text style={{ color: "#B9C4DD", fontSize: 14, marginTop: 2 }}>{profile.locationName}</Text>
          </View>
          <Text style={{ color: colors.white, fontSize: 18, fontWeight: "800" }}>
            valet<Text style={{ color: "#4D94FF", fontStyle: "italic" }}>flow</Text>
          </Text>
        </View>
        <View style={{ marginTop: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 16, padding: 16 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.white, fontSize: 17, fontWeight: "800" }}>{onShift ? "On shift" : "Off shift"}</Text>
            <Text style={{ color: "#B9C4DD", fontSize: 13 }}>
              {onShift ? (state === "busy" ? "On a job" : "You're receiving requests") : "Turn on to receive requests"}
            </Text>
          </View>
          <Switch
            value={onShift}
            onValueChange={toggleShift}
            trackColor={{ true: colors.blue, false: "#56607A" }}
            thumbColor={colors.white}
            accessibilityLabel="On shift"
          />
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 10, padding: 16 }}>
        <Stat label="Parked" value={counts.parked} />
        <Stat label="In queue" value={counts.queue} highlight={counts.queue > 0} />
        <Stat label="Drivers free" value={counts.free} />
      </View>

      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        {activeJob && (
          <Tile title="Continue your job" subtitle="You have a car in progress" onPress={() => go({ name: "job", ticketId: activeJob })} primary />
        )}
        <Tile title="Check in a car" subtitle="Scan the QR, add plate and photo" onPress={() => go({ name: "checkin" })} primary={!activeJob} />
        <Tile title="Request queue" subtitle="Cars customers asked for" badge={counts.queue} onPress={() => go({ name: "queue" })} />
        <Tile title="Parked cars" subtitle="All cars at this entrance" onPress={() => go({ name: "parked" })} />
      </View>

      <Pressable accessibilityRole="button" onPress={() => supabase.auth.signOut()} style={{ alignSelf: "center", padding: 16, marginTop: 16 }}>
        <Text style={{ color: colors.blue, fontWeight: "700", fontSize: 14 }}>Sign out</Text>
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

function Tile({ title, subtitle, onPress, primary, badge }: { title: string; subtitle: string; onPress: () => void; primary?: boolean; badge?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: primary ? colors.blue : colors.white, borderRadius: 20, padding: 20, flexDirection: "row", alignItems: "center", opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 19, fontWeight: "800", color: primary ? colors.white : colors.navy }}>{title}</Text>
        <Text style={{ fontSize: 13, color: primary ? "#DCE8FF" : colors.muted, marginTop: 2 }}>{subtitle}</Text>
      </View>
      {!!badge && (
        <View style={{ minWidth: 28, height: 28, borderRadius: 14, backgroundColor: colors.navy, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ color: colors.white, fontWeight: "800" }}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}
