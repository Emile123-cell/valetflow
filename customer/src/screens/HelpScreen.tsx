import { useCallback, useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { colors, s } from "../theme";
import { strings, qar, type Lang } from "../i18n";
import { isActive, type MyConversation, type MyTicket } from "../types";

type Message = { id: number; body: string; sender_type: "bot" | "customer" | "agent"; created_at: string };

// "Help" tab: report a problem on a visit and follow care's replies (FR-U3).
// The database keeps one open conversation per visit, so sending again about
// the same visit continues the same conversation.
export function HelpScreen({
  lang,
  tickets,
  startTicketId,
  clearStart,
}: {
  lang: Lang;
  tickets: MyTicket[];
  startTicketId: string | null;
  clearStart: () => void;
}) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };

  const [conversations, setConversations] = useState<MyConversation[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc("my_conversations");
    if (Array.isArray(data)) setConversations(data as MyConversation[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Opened from "Report a problem" on a visit in History
  useEffect(() => {
    if (startTicketId) {
      setTicketId(startTicketId);
      setComposing(true);
      setOpenId(null);
      clearStart();
    }
  }, [startTicketId, clearStart]);

  const statusLabel = (c: MyConversation) =>
    c.status === "closed" ? t.statusResolved : c.status === "with_agent" ? t.statusReplied : t.statusOpen;

  if (openId) {
    const c = conversations.find((x) => x.id === openId);
    return (
      <Thread
        lang={lang}
        conversationId={openId}
        ticketId={c?.ticket_id ?? null}
        title={c?.ticket_code ? `${t.ticket} ${c.ticket_code}` : t.helpTitle}
        onBack={() => {
          setOpenId(null);
          load();
        }}
      />
    );
  }

  if (composing) {
    return (
      <Compose
        lang={lang}
        tickets={tickets}
        ticketId={ticketId}
        setTicketId={setTicketId}
        onCancel={() => setComposing(false)}
        onSent={async (conversationId) => {
          setComposing(false);
          await load();
          setOpenId(conversationId);
        }}
      />
    );
  }

  const header = (
    <View style={{ paddingHorizontal: 4, paddingTop: 48, paddingBottom: 4, gap: 6 }}>
        <Text style={[s.h1, align]}>{t.helpTitle}</Text>
        <Text style={[s.muted, align]}>{t.helpSub}</Text>
        <Button
          title={t.reportBtn}
          variant="blue"
          onPress={() => {
            setTicketId(tickets[0]?.id ?? null);
            setComposing(true);
          }}
          style={{ marginTop: 10 }}
        />
        <Assistant
          lang={lang}
          tickets={tickets}
          onReport={() => {
            setTicketId(tickets.find(isActive)?.id ?? tickets[0]?.id ?? null);
            setComposing(true);
          }}
        />
      </View>
  );

  return (
    <View style={s.screen}>
      <FlatList
        data={conversations}
        keyExtractor={(x) => x.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={<Text style={[s.muted, { textAlign: "center", marginTop: 24 }]}>{t.noConversations}</Text>}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" onPress={() => setOpenId(item.id)} style={[s.card, { padding: 16, gap: 4 }]}>
            <Text style={[{ fontSize: 15, fontWeight: "800", color: colors.navy }, align]}>
              {item.ticket_code ? `${t.ticket} ${item.ticket_code}` : t.otherIssue}
            </Text>
            <Text numberOfLines={2} style={[{ fontSize: 14, color: colors.muted }, align]}>
              {item.last_sender === "agent" ? `${t.care}: ` : ""}
              {item.last_message ?? ""}
            </Text>
            <Text style={[{ fontSize: 12, fontWeight: "700", color: item.status === "with_agent" ? colors.blueInk : colors.muted }, align]}>
              {statusLabel(item)}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

function Compose({
  lang,
  tickets,
  ticketId,
  setTicketId,
  onCancel,
  onSent,
}: {
  lang: Lang;
  tickets: MyTicket[];
  ticketId: string | null;
  setTicketId: (id: string | null) => void;
  onCancel: () => void;
  onSent: (conversationId: string) => void;
}) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!body.trim()) return setError(t.emptyMessage);
    setError(null);
    setBusy(true);
    const { data, error } = await supabase.rpc("report_problem", { p_ticket_id: ticketId, p_message: body.trim() });
    setBusy(false);
    if (error || !data) return setError(t.error);
    onSent(String(data));
  }

  const choices: { id: string | null; label: string }[] = [
    ...tickets.slice(0, 6).map((x) => ({
      id: x.id,
      label: `${(rtl && x.venue_name_ar) || x.venue_name} · ${x.plate_number}`,
    })),
    { id: null, label: t.otherIssue },
  ];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView style={s.screen} contentContainerStyle={{ padding: 20, paddingTop: 64, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Text style={[s.h1, align]}>{t.reportTitle}</Text>
        <Text style={[s.label, align]}>{t.whichVisit}</Text>
        <View style={{ gap: 8 }}>
          {choices.map((c) => {
            const selected = c.id === ticketId;
            return (
              <Pressable
                key={c.id ?? "other"}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setTicketId(c.id)}
                style={[s.card, { padding: 14, borderWidth: 2, borderColor: selected ? colors.blue : "transparent" }]}
              >
                <Text style={[{ fontSize: 15, fontWeight: selected ? "800" : "600", color: colors.navy }, align]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[s.label, align]}>{t.yourMessage}</Text>
        <TextInput
          style={[s.input, { height: 120, paddingTop: 12, textAlignVertical: "top" }, align]}
          multiline
          maxLength={2000}
          value={body}
          onChangeText={setBody}
          accessibilityLabel={t.yourMessage}
        />
        {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
        <Button title={busy ? t.sending : t.send} variant="blue" onPress={send} busy={busy} />
        <Button title={t.backToHelp} variant="ghost" onPress={onCancel} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Thread({
  lang,
  conversationId,
  ticketId,
  title,
  onBack,
}: {
  lang: Lang;
  conversationId: string;
  ticketId: string | null;
  title: string;
  onBack: () => void;
}) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };
  const [messages, setMessages] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState(conversationId);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("messages")
      .select("id, body, sender_type, created_at")
      .eq("conversation_id", current)
      .order("created_at", { ascending: true });
    if (Array.isArray(data)) setMessages(data as Message[]);
  }, [current]);

  useEffect(() => {
    load();
    const poll = setInterval(load, 10000); // picks up care's replies
    return () => clearInterval(poll);
  }, [load]);

  async function send() {
    if (!body.trim()) return setError(t.emptyMessage);
    setError(null);
    setBusy(true);
    // Same visit: continues this conversation, or opens a new one if care resolved it
    const { data, error } = await supabase.rpc("report_problem", { p_ticket_id: ticketId, p_message: body.trim() });
    setBusy(false);
    if (error || !data) return setError(t.error);
    setBody("");
    if (String(data) !== current) setCurrent(String(data));
    else load();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[s.screen, { paddingTop: 56 }]}>
        <View style={{ flexDirection: rtl ? "row-reverse" : "row", alignItems: "center", paddingHorizontal: 16, gap: 12 }}>
          <Pressable accessibilityRole="button" onPress={onBack} style={{ paddingVertical: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.blue }}>{t.backToHelp}</Text>
          </Pressable>
          <Text style={[s.h1, { fontSize: 20, flex: 1 }, align]}>{title}</Text>
        </View>
        <FlatList
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 16, gap: 8 }}
          renderItem={({ item }) => {
            const mine = item.sender_type === "customer";
            return (
              <View
                style={{
                  alignSelf: mine === !rtl ? "flex-end" : "flex-start",
                  maxWidth: "85%",
                  backgroundColor: mine ? colors.blue : colors.white,
                  borderRadius: 16,
                  padding: 12,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "700", color: mine ? colors.blueSoft : colors.muted }}>
                  {mine ? t.you : t.care}
                </Text>
                <Text style={[{ fontSize: 15, color: mine ? colors.white : colors.navy, marginTop: 2 }, align]}>{item.body}</Text>
              </View>
            );
          }}
        />
        <View style={{ padding: 16, gap: 8, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line }}>
          {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
          <TextInput
            style={[s.input, align]}
            value={body}
            onChangeText={setBody}
            placeholder={t.writeReply}
            maxLength={2000}
            accessibilityLabel={t.writeReply}
          />
          <Button title={busy ? t.sending : t.send} variant="blue" onPress={send} busy={busy} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

// Words that point to a question about the guest's own car or fees.
const STATUS_WORDS = ["where", "status", "ready", "car", "waiting", "أين", "حالة", "جاهزة", "سيارتي", "متى"];
const FEE_WORDS = ["fee", "cost", "price", "pay", "much", "late", "charge", "رسوم", "سعر", "كم", "تكلفة", "دفع", "تأخير"];

type Answer = { title: string; body: string };

// The guest assistant (BR-12): answers about the guest's own car and fees
// from their ticket, then from the help articles; otherwise points to care.
function Assistant({ lang, tickets, onReport }: { lang: Lang; tickets: MyTicket[]; onReport: () => void }) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<Answer[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask() {
    const q = question.trim();
    if (!q) return;
    setBusy(true);
    const lower = q.toLowerCase();
    const has = (words: string[]) => words.some((w) => lower.includes(w));
    const active = tickets.find(isActive);
    const found: Answer[] = [];

    if (has(STATUS_WORDS)) {
      found.push(
        active
          ? { title: t.yourCar, body: [t.titles[active.status], t.subs[active.status]].filter(Boolean).join(". ") }
          : { title: t.yourCar, body: t.noActiveCar },
      );
    }
    if (has(FEE_WORDS) && active) {
      found.push({
        title: t.yourFees,
        body: `${t.feeLine(qar(Number(active.valet_fee_qar), lang), active.grace_minutes, qar(Number(active.late_fee_qar), lang))} ${t.dueNow(qar(Number(active.amount_due), lang))}`,
      });
    }

    const { data } = await supabase.rpc("search_help", { p_query: q, p_lang: lang });
    if (Array.isArray(data)) {
      for (const a of data as { title: string; body: string }[]) found.push({ title: a.title, body: a.body });
    }
    setAnswers(found);
    setBusy(false);
  }

  return (
    <View style={[s.card, { marginTop: 12, gap: 10 }]}>
      <Text style={[{ fontSize: 16, fontWeight: "800", color: colors.navy }, align]}>{t.askTitle}</Text>
      <TextInput
        style={[s.input, align]}
        value={question}
        onChangeText={setQuestion}
        placeholder={t.askPlaceholder}
        onSubmitEditing={ask}
        returnKeyType="search"
        maxLength={300}
        accessibilityLabel={t.askTitle}
      />
      <Button title={busy ? t.asking : t.ask} onPress={ask} busy={busy} />
      {answers !== null &&
        (answers.length === 0 ? (
          <View style={{ gap: 8 }}>
            <Text style={[s.muted, align]}>{t.noAnswer}</Text>
            <Button title={t.reportBtn} variant="ghost" onPress={onReport} />
          </View>
        ) : (
          answers.map((a, i) => (
            <View key={`${i}-${a.title}`} style={{ gap: 2 }}>
              <Text style={[{ fontSize: 14, fontWeight: "800", color: colors.navy }, align]}>{a.title}</Text>
              <Text style={[{ fontSize: 14, color: colors.navy, lineHeight: 20 }, align]}>{a.body}</Text>
            </View>
          ))
        ))}
    </View>
  );
}
