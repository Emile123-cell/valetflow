import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./src/supabase";
import { colors } from "./src/theme";
import { strings, type Lang } from "./src/i18n";
import { isActive, type Customer, type MyTicket } from "./src/types";
import { SignIn } from "./src/screens/SignIn";
import { CreatePassword } from "./src/screens/CreatePassword";
import { TicketScreen } from "./src/screens/TicketScreen";
import { QrScreen } from "./src/screens/QrScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { HelpScreen } from "./src/screens/HelpScreen";

type Tab = "ticket" | "history" | "qr" | "help" | "profile";

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [tickets, setTickets] = useState<MyTicket[]>([]);
  const [tab, setTab] = useState<Tab>("ticket");
  const [lang, setLangState] = useState<Lang>("en");
  const [reportTicketId, setReportTicketId] = useState<string | null>(null);
  const clearReport = useCallback(() => setReportTicketId(null), []);
  const t = strings[lang];

  // Remember the chosen language on this phone
  useEffect(() => {
    AsyncStorage.getItem("lang").then((v) => {
      if (v === "en" || v === "ar") setLangState(v);
    });
  }, []);
  const setLang = (l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem("lang", l);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadCustomer = useCallback(async () => {
    const { data } = await supabase.rpc("ensure_customer");
    const row = (Array.isArray(data) ? data[0] : data) as Customer | undefined;
    if (row) setCustomer(row);
  }, []);

  const loadTickets = useCallback(async () => {
    const { data } = await supabase.rpc("my_tickets");
    if (Array.isArray(data)) setTickets(data as MyTicket[]);
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setCustomer(null);
      setTickets([]);
      setTab("ticket");
      return;
    }
    loadCustomer();
    loadTickets();
    // Keep the ticket live while the app is open
    const poll = setInterval(() => {
      if (AppState.currentState === "active") loadTickets();
    }, 5000);
    return () => clearInterval(poll);
  }, [session?.user?.id, loadCustomer, loadTickets]);

  // When a new ticket appears (driver scanned the QR), jump to it
  const active = tickets.filter(isActive);
  const past = tickets.filter((x) => !isActive(x));
  useEffect(() => {
    if (tab === "qr" && active.length > 0) setTab("ticket");
  }, [active.length]);

  if (session === undefined || (session && !customer)) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white }}>
        <ActivityIndicator color={colors.navy} />
      </View>
    );
  }

  if (!session || !customer) {
    return (
      <>
        <StatusBar style="dark" />
        <SignIn lang={lang} setLang={setLang} />
      </>
    );
  }

  // Signed in with an email code but no password saved yet (new account or
  // forgot password): ask for one before opening the app.
  if (session.user.user_metadata?.password_set !== true) {
    return (
      <>
        <StatusBar style="dark" />
        <CreatePassword
          lang={lang}
          onDone={async () => {
            const { data } = await supabase.auth.refreshSession();
            if (data.session) setSession(data.session);
          }}
        />
      </>
    );
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: "ticket", label: t.tabTicket },
    { key: "history", label: t.tabHistory },
    { key: "qr", label: t.tabQr },
    { key: "help", label: t.tabHelp },
    { key: "profile", label: t.tabProfile },
  ];
  if (lang === "ar") tabs.reverse();

  const darkTop = tab === "qr" || (tab === "ticket" && active.length > 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.ground }}>
      <StatusBar style={darkTop ? "light" : "dark"} />
      <View style={{ flex: 1 }}>
        {tab === "ticket" && <TicketScreen lang={lang} active={active} refresh={loadTickets} goQr={() => setTab("qr")} />}
        {tab === "history" && (
          <HistoryScreen
            lang={lang}
            past={past}
            refresh={loadTickets}
            onReport={(id) => {
              setReportTicketId(id);
              setTab("help");
            }}
          />
        )}
        {tab === "help" && (
          <HelpScreen lang={lang} tickets={tickets} startTicketId={reportTicketId} clearStart={clearReport} />
        )}
        {tab === "qr" && <QrScreen lang={lang} token={customer.qr_token} />}
        {tab === "profile" && <ProfileScreen lang={lang} setLang={setLang} customer={customer} reload={loadCustomer} />}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, paddingBottom: 24, paddingTop: 8 }}>
        {tabs.map((x) => {
          const selected = tab === x.key;
          return (
            <Pressable
              key={x.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setTab(x.key)}
              style={{ flex: 1, alignItems: "center", paddingVertical: 8 }}
            >
              <View style={{ width: 28, height: 4, borderRadius: 2, backgroundColor: selected ? colors.blue : "transparent", marginBottom: 6 }} />
              <Text style={{ fontSize: 13, fontWeight: selected ? "800" : "600", color: selected ? colors.navy : colors.muted }}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
