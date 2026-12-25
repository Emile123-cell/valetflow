import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./src/supabase";
import { colors, s } from "./src/theme";
import { dir, strings, type Lang } from "./src/i18n";
import type { Account } from "./src/types";
import { Button } from "./src/components/Button";
import { SignIn } from "./src/screens/SignIn";
import { CreatePassword } from "./src/screens/CreatePassword";
import { CustomerApp } from "./src/CustomerApp";
import { DriverApp } from "./src/driver/DriverApp";

// One app for everyone (AUTH-08). After sign-in the role decides the
// screens: customers, drivers, or "use the web dashboard" for admin roles.
export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [account, setAccount] = useState<Account | null>(null);
  const [offline, setOffline] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [lang, setLangState] = useState<Lang>("en");
  const t = strings[lang];
  const { align } = dir(lang);
  const userId = session?.user.id;

  // Remember the chosen language on this phone
  useEffect(() => {
    AsyncStorage.getItem("lang").then((v) => {
      if (v === "en" || v === "ar") setLangState(v);
    });
  }, []);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem("lang", l);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const block = useCallback(async () => {
    setBlocked(true);
    await supabase.auth.signOut({ scope: "local" });
  }, []);

  const loadAccount = useCallback(async () => {
    if (!userId) return;
    setOffline(false);
    const { data: ok, error: accessError } = await supabase.rpc("my_access_ok");
    if (accessError) return setOffline(true);
    // Removed staff, or their company is suspended
    if (ok === false) return block();
    const { data, error } = await supabase
      .from("profiles")
      .select("id, role, full_name, company_id, location_id, must_change_password, locations(name, name_ar, venues(name, name_ar))")
      .eq("id", userId)
      .single();
    if (error) return setOffline(true);
    type Place = { name: string; name_ar: string | null };
    const place = data.locations as unknown as (Place & { venues: Place | null }) | null;
    setBlocked(false);
    setAccount({
      id: data.id,
      role: data.role,
      fullName: data.full_name,
      companyId: data.company_id,
      locationId: data.location_id,
      locationName: place?.name ?? "",
      locationNameAr: place?.name_ar ?? null,
      venueName: place?.venues?.name ?? "",
      venueNameAr: place?.venues?.name_ar ?? null,
      mustChangePassword: data.must_change_password,
    });
  }, [userId, block]);

  useEffect(() => {
    setAccount(null);
    loadAccount();
  }, [loadAccount]);

  // Staff who are removed or suspended are signed out while the app is open
  const isStaff = account !== null && account.role !== "customer";
  useEffect(() => {
    if (!isStaff) return;
    const timer = setInterval(async () => {
      if (AppState.currentState !== "active") return;
      const { data } = await supabase.rpc("my_access_ok");
      if (data === false) block();
    }, 10000);
    return () => clearInterval(timer);
  }, [isStaff, block]);

  if (session === undefined || (session && !account && !offline)) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white }}>
        <ActivityIndicator color={colors.navy} />
      </View>
    );
  }

  if (!session) {
    return (
      <>
        <StatusBar style="dark" />
        <SignIn lang={lang} setLang={setLang} notice={blocked ? t.blocked : null} />
      </>
    );
  }

  const message = (title: string, text: string, retry = false) => (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: colors.white }}>
      <StatusBar style="dark" />
      <Text style={[s.h1, align]}>{title}</Text>
      {!!text && <Text style={[s.muted, { fontSize: 15, lineHeight: 22 }, align]}>{text}</Text>}
      {retry && <Button title={t.retry} onPress={loadAccount} style={{ marginTop: 12 }} />}
      <Button title={t.signOut} variant="ghost" onPress={() => supabase.auth.signOut({ scope: "local" })} />
    </View>
  );

  if (!account) return message(t.offline, "", true);

  // A temporary password, a new account, or "Forgot password": choose a
  // password before seeing anything else (AUTH-01, AUTH-04, AUTH-06).
  const passwordSet = session.user.user_metadata?.password_set;
  const needsPassword =
    account.mustChangePassword || (account.role === "customer" ? passwordSet !== true : passwordSet === false);
  if (needsPassword) {
    return (
      <>
        <StatusBar style="dark" />
        <CreatePassword
          lang={lang}
          temporary={account.mustChangePassword}
          onDone={async () => {
            const { data } = await supabase.auth.refreshSession();
            if (data.session) setSession(data.session);
            await loadAccount();
          }}
        />
      </>
    );
  }

  if (account.role === "customer") return <CustomerApp lang={lang} setLang={setLang} />;
  if (account.role !== "driver") return message(t.webOnlyTitle, t.webOnly);
  if (!account.locationId || !account.companyId) return message(t.noLocationTitle, t.noLocation, true);
  return (
    <DriverApp
      lang={lang}
      setLang={setLang}
      profile={{ ...account, locationId: account.locationId, companyId: account.companyId }}
    />
  );
}
