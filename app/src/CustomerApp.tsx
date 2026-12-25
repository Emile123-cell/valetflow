import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";
import { colors, s } from "./theme";
import { strings, type Lang } from "./i18n";
import { isActive, type Customer, type MyTicket } from "./types";
import { Button } from "./components/Button";
import { TicketScreen } from "./screens/TicketScreen";
import { QrScreen } from "./screens/QrScreen";
import { HistoryScreen } from "./screens/HistoryScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { HelpScreen } from "./screens/HelpScreen";

type Tab = "ticket" | "history" | "qr" | "help" | "profile";

// The customer screens
export function CustomerApp({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [failed, setFailed] = useState(false);
  const [tickets, setTickets] = useState<MyTicket[]>([]);
  const [tab, setTab] = useState<Tab>("ticket");
  const [reportTicketId, setReportTicketId] = useState<string | null>(null);
  const clearReport = useCallback(() => setReportTicketId(null), []);
  const t = strings[lang];

  const loadCustomer = useCallback(async () => {
    const { data } = await supabase.rpc("ensure_customer");
    const row = (Array.isArray(data) ? data[0] : data) as Customer | undefined;
    setFailed(!row);
    if (!row) return;
    setCustomer(row);
    // First sign-in on this phone: use the language saved on the account
    if (!(await AsyncStorage.getItem("lang"))) setLang(row.language);
  }, [setLang]);

  const loadTickets = useCallback(async () => {
    const { data } = await supabase.rpc("my_tickets");
    if (Array.isArray(data)) setTickets(data as MyTicket[]);
  }, []);

  useEffect(() => {
    loadCustomer();
    loadTickets();
    // Keep the ticket live while the app is open
    const poll = setInterval(() => {
      if (AppState.currentState === "active") loadTickets();
    }, 4000);
    return () => clearInterval(poll);
  }, [loadCustomer, loadTickets]);

  // When a new ticket appears (driver scanned the QR), jump to it
  const active = tickets.filter(isActive);
  const past = tickets.filter((x) => !isActive(x));
  useEffect(() => {
    if (tab === "qr" && active.length > 0) setTab("ticket");
  }, [active.length]);

  if (!customer) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16, backgroundColor: colors.white }}>
        {failed ? (
          <>
            <Text style={[s.muted, { textAlign: "center" }]}>{t.offline}</Text>
            <Button title={t.retry} onPress={loadCustomer} />
          </>
        ) : (
          <ActivityIndicator color={colors.navy} />
        )}
      </View>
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
        {tab === "qr" && <QrScreen lang={lang} token={customer.qr_token} reload={loadCustomer} />}
        {tab === "profile" && <ProfileScreen lang={lang} setLang={setLang} customer={customer} hasOpenTicket={active.length > 0} reload={loadCustomer} />}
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
