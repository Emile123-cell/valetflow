import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { colors, s } from "../theme";
import { strings, type Lang } from "../i18n";
import type { Customer } from "../types";

export function ProfileScreen({
  lang,
  setLang,
  customer,
  reload,
}: {
  lang: Lang;
  setLang: (l: Lang) => void;
  customer: Customer;
  reload: () => Promise<void>;
}) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };

  const [name, setName] = useState(customer.full_name ?? "");
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [code, setCode] = useState("");
  const [emailStep, setEmailStep] = useState<"idle" | "code">("idle");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveName() {
    setNameMsg(null);
    const { error } = await supabase.from("customers").update({ full_name: name.trim() || null }).eq("id", customer.id);
    setNameMsg(error ? t.error : t.saved);
  }

  async function chooseLang(l: Lang) {
    setLang(l);
    await supabase.from("customers").update({ language: l }).eq("id", customer.id);
  }

  async function startEmailChange() {
    setError(null);
    setMsg(null);
    const clean = newEmail.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) return setError(t.badEmail);
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ email: clean });
    setBusy(false);
    if (error) return setError(error.status === 429 ? t.tooMany : t.sendFailed);
    setNewEmail(clean);
    setEmailStep("code");
    setMsg(t.emailCodeSent(clean));
  }

  async function confirmEmailChange() {
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: newEmail, token: code.trim(), type: "email_change" });
    if (error) {
      setBusy(false);
      return setError(t.badCode);
    }
    await supabase.rpc("ensure_customer"); // copies the new email to the customer record
    await reload();
    setBusy(false);
    setEmailStep("idle");
    setCode("");
    setNewEmail("");
    setMsg(t.emailChanged);
  }

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 64, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={[s.h1, align]}>{t.profile}</Text>
        <Text style={[s.muted, align]}>{customer.email ?? customer.phone}</Text>

        <View style={[s.card, { gap: 10 }]}>
          <Text style={[s.label, align]}>{t.name}</Text>
          <TextInput style={[s.input, align]} value={name} onChangeText={setName} accessibilityLabel={t.name} />
          <Button title={t.save} variant="ghost" onPress={saveName} />
          {nameMsg && <Text style={[s.muted, align]}>{nameMsg}</Text>}
        </View>

        <View style={[s.card, { gap: 10 }]}>
          <Text style={[s.label, align]}>{t.language}</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {(["en", "ar"] as const).map((l) => (
              <Pressable
                key={l}
                accessibilityRole="button"
                accessibilityState={{ selected: lang === l }}
                onPress={() => chooseLang(l)}
                style={{ flex: 1, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: lang === l ? colors.navy : colors.white, borderWidth: 1.5, borderColor: lang === l ? colors.navy : colors.line }}
              >
                <Text style={{ fontWeight: "800", color: lang === l ? colors.white : colors.navy }}>{l === "en" ? "English" : "العربية"}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[s.card, { gap: 10 }]}>
          <Text style={[s.label, align]}>{emailStep === "idle" ? t.newEmail : t.code}</Text>
          {emailStep === "idle" ? (
            <>
              <TextInput style={s.input} value={newEmail} onChangeText={setNewEmail} autoCapitalize="none" keyboardType="email-address" accessibilityLabel={t.newEmail} />
              <Button title={t.changeEmailBtn} variant="ghost" busy={busy} onPress={startEmailChange} />
            </>
          ) : (
            <>
              <TextInput
                style={[s.input, { fontSize: 24, letterSpacing: 6, textAlign: "center" }]}
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 8))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                accessibilityLabel={t.code}
              />
              <Button title={t.confirm} busy={busy} onPress={confirmEmailChange} />
            </>
          )}
          {msg && <Text style={[s.muted, align]}>{msg}</Text>}
          {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
        </View>

        <Pressable accessibilityRole="button" onPress={() => supabase.auth.signOut()} style={{ alignSelf: "center", padding: 14 }}>
          <Text style={{ color: colors.blue, fontWeight: "800", fontSize: 15 }}>{t.signOut}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
