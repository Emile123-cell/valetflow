import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./src/supabase";
import { colors } from "./src/theme";
import type { DriverProfile, Screen } from "./src/types";
import { Login } from "./src/screens/Login";
import { SetPassword } from "./src/screens/SetPassword";
import { Home } from "./src/screens/Home";
import { CheckIn } from "./src/screens/CheckIn";
import { Queue } from "./src/screens/Queue";
import { Job } from "./src/screens/Job";
import { Parked } from "./src/screens/Parked";

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [profile, setProfile] = useState<DriverProfile | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: "home" });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(async (userId: string) => {
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, role, is_active, company_id, location_id, must_change_password, locations(name, venues(name))")
      .eq("id", userId)
      .single();

    const row = data as unknown as {
      id: string;
      full_name: string | null;
      role: string;
      is_active: boolean;
      company_id: string | null;
      location_id: string | null;
      must_change_password: boolean;
      locations: { name: string; venues: { name: string } | null } | null;
    } | null;

    if (!row || row.role !== "driver" || !row.is_active || !row.location_id || !row.company_id) {
      setNotice(
        row && row.role !== "driver"
          ? "This app is for valet drivers. Managers use the web dashboard."
          : "Your account isn't set up for an entrance yet. Ask your manager.",
      );
      setProfile(null);
      await supabase.auth.signOut();
      return;
    }

    setNotice(null);
    setProfile({
      id: row.id,
      fullName: row.full_name,
      companyId: row.company_id,
      locationId: row.location_id,
      locationName: row.locations?.name ?? "",
      venueName: row.locations?.venues?.name ?? "",
      mustChangePassword: row.must_change_password,
    });
  }, []);

  useEffect(() => {
    if (session?.user) loadProfile(session.user.id);
    else {
      setProfile(null);
      setScreen({ name: "home" });
    }
  }, [session?.user?.id, loadProfile]);

  const home = () => setScreen({ name: "home" });

  let content: React.ReactNode;
  if (session === undefined || (session && !profile && !notice)) {
    content = (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white }}>
        <ActivityIndicator color={colors.navy} />
      </View>
    );
  } else if (!session || !profile) {
    content = <Login notice={notice} />;
  } else if (profile.mustChangePassword) {
    content = <SetPassword userId={profile.id} onDone={() => loadProfile(profile.id)} />;
  } else if (screen.name === "checkin") {
    content = <CheckIn profile={profile} onBack={home} />;
  } else if (screen.name === "queue") {
    content = <Queue profile={profile} go={setScreen} onBack={home} />;
  } else if (screen.name === "job") {
    content = <Job profile={profile} ticketId={screen.ticketId} onDone={home} />;
  } else if (screen.name === "parked") {
    content = <Parked profile={profile} onBack={home} />;
  } else {
    content = <Home profile={profile} go={setScreen} />;
  }

  const dark = profile && !profile.mustChangePassword && (screen.name === "home" || screen.name === "job");
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      {content}
    </>
  );
}
