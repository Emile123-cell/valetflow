import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { colors, s } from "../theme";
import { strings, type Lang } from "../i18n";

export function SignIn({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const t = strings[lang];
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rtl = lang === "ar";

  async function sendCode() {
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) return setError(t.badEmail);
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: clean,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (error) {
      setError(error.status === 429 ? t.tooMany : `${t.sendFailed}\n(${error.message})`);
      return;
    }
    setEmail(clean);
    setCode("");
    setStep("code");
  }

  async function verify() {
    setError(null);
    if (code.trim().length < 6) return setError(t.badCode);
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setError(error.status === 429 ? t.tooMany : t.badCode);
    // On success the app switches to the signed-in screens automatically.
  }

  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.white }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 88, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 36, fontWeight: "800", color: colors.navy, letterSpacing: -0.5, textAlign: "center" }}>
          valet<Text style={{ color: colors.blue, fontStyle: "italic" }}>flow</Text>
        </Text>
        <View style={{ marginTop: 12 }}>
          <Text style={[s.h1, { fontSize: 30 }, align]}>{t.welcome}</Text>
          <Text style={[s.muted, { marginTop: 6, fontSize: 15 }, align]}>
            {step === "email" ? t.welcomeSub : t.codeSent(email)}
          </Text>
        </View>

        {step === "email" ? (
          <>
            <View>
              <Text style={[s.label, align]}>{t.email}</Text>
              <TextInput
                style={s.input}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                accessibilityLabel={t.email}
                onSubmitEditing={sendCode}
              />
            </View>
            {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
            <Button title={t.sendCode} onPress={sendCode} busy={busy} />
          </>
        ) : (
          <>
            <View>
              <Text style={[s.label, align]}>{t.code}</Text>
              <TextInput
                style={[s.input, { fontSize: 26, letterSpacing: 8, textAlign: "center" }]}
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 8))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                accessibilityLabel={t.code}
                onSubmitEditing={verify}
              />
            </View>
            {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
            <Button title={t.verify} onPress={verify} busy={busy} />
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Pressable accessibilityRole="button" onPress={() => { setStep("email"); setError(null); }} style={{ padding: 8 }}>
                <Text style={{ color: colors.blue, fontWeight: "700" }}>{t.changeEmail}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={sendCode} style={{ padding: 8 }}>
                <Text style={{ color: colors.blue, fontWeight: "700" }}>{t.resend}</Text>
              </Pressable>
            </View>
          </>
        )}

        <Pressable accessibilityRole="button" onPress={() => setLang(rtl ? "en" : "ar")} style={{ alignSelf: "center", padding: 12, marginTop: 12 }}>
          <Text style={{ color: colors.blue, fontWeight: "800", fontSize: 15 }}>{rtl ? "English" : "العربية"}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
