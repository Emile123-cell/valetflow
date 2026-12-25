import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { colors, s } from "../theme";
import { strings, type Lang } from "../i18n";

// Three ways in:
//  - "signin": email + password (returning customers)
//  - "signup": email -> 6-digit code -> then the app asks for a new password
//  - "forgot": same as signup, for customers who lost their password
type Mode = "signin" | "signup" | "forgot";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function SignIn({ lang, setLang, notice: initialNotice }: { lang: Lang; setLang: (l: Lang) => void; notice?: string | null }) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };

  const [mode, setMode] = useState<Mode>("signin");
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);

  function switchMode(next: Mode) {
    setNotice(null);
    setMode(next);
    setStep("email");
    setCode("");
    setPassword("");
    setError(null);
  }

  async function signInWithPassword() {
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) return setError(t.badEmail);
    if (!password) return setError(t.wrongLogin);
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: clean, password });
    setBusy(false);
    if (error) setError(error.status === 429 ? t.tooMany : t.wrongLogin);
    // On success the app moves on automatically.
  }

  async function sendCode() {
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) return setError(t.badEmail);
    setBusy(true);
    if (mode === "signup") {
      // One account per email: send returning customers to "Sign in".
      const { data: exists } = await supabase.rpc("email_has_account", { p_email: clean });
      if (exists === true) {
        setBusy(false);
        setMode("signin");
        setStep("email");
        setEmail(clean);
        setPassword("");
        setNotice(t.alreadyHave);
        return;
      }
    }
    const { error } = await supabase.auth.signInWithOtp({
      email: clean,
      options: { shouldCreateUser: mode === "signup" },
    });
    setBusy(false);
    if (error) {
      setError(error.status === 429 ? t.tooMany : t.sendFailed);
      return;
    }
    setEmail(clean);
    setCode("");
    setStep("code");
  }

  async function verifyCode() {
    setError(null);
    if (code.trim().length < 6) return setError(t.badCode);
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "email" });
    if (!error && mode === "forgot") {
      // Ask for a new password next, even if this account had one before.
      await supabase.auth.updateUser({ data: { password_set: false } });
    }
    setBusy(false);
    if (error) setError(error.status === 429 ? t.tooMany : t.badCode);
    // On success the app shows "Create your password" (new accounts and forgot-password).
  }

  const subtitle =
    step === "code" ? t.codeSent(email) : mode === "signup" ? t.signUpSub : mode === "forgot" ? t.forgotSub : t.welcomeSub;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.white }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 80, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 36, fontWeight: "800", color: colors.navy, letterSpacing: -0.5, textAlign: "center" }}>
          valet<Text style={{ color: colors.blue, fontStyle: "italic" }}>flow</Text>
        </Text>

        {mode !== "forgot" && step === "email" && (
          <View style={{ flexDirection: rtl ? "row-reverse" : "row", backgroundColor: "#F1F3F8", borderRadius: 14, padding: 4, marginTop: 8 }}>
            {(["signin", "signup"] as const).map((m) => (
              <Pressable
                key={m}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                onPress={() => switchMode(m)}
                style={{ flex: 1, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: mode === m ? colors.white : "transparent" }}
              >
                <Text style={{ fontWeight: mode === m ? "800" : "600", color: mode === m ? colors.navy : colors.muted, fontSize: 15 }}>
                  {m === "signin" ? t.tabSignIn : t.tabSignUp}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        <View>
          <Text style={[s.h1, { fontSize: 28 }, align]}>
            {mode === "forgot" ? t.forgot.replace("?", "").replace("؟", "") : mode === "signup" ? t.tabSignUp : t.welcome}
          </Text>
          <Text style={[s.muted, { marginTop: 6, fontSize: 15 }, align]}>{subtitle}</Text>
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
                textContentType={mode === "signin" ? "username" : "emailAddress"}
                accessibilityLabel={t.email}
              />
            </View>

            {mode === "signin" && (
              <View>
                <Text style={[s.label, align]}>{t.password}</Text>
                <TextInput
                  style={s.input}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="password"
                  textContentType="password"
                  accessibilityLabel={t.password}
                  onSubmitEditing={signInWithPassword}
                />
              </View>
            )}

            {notice && (
              <Text style={[{ backgroundColor: colors.blueSoft, color: colors.blueInk, borderRadius: 12, padding: 12, fontSize: 14, fontWeight: "600", overflow: "hidden" }, align]} accessibilityRole="alert">
                {notice}
              </Text>
            )}
            {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}

            {mode === "signin" ? (
              <>
                <Button title={t.signInBtn} onPress={signInWithPassword} busy={busy} />
                <Pressable accessibilityRole="button" onPress={() => switchMode("forgot")} style={{ alignSelf: "center", padding: 8 }}>
                  <Text style={{ color: colors.blue, fontWeight: "700" }}>{t.forgot}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Button title={t.sendCode} onPress={sendCode} busy={busy} />
                {mode === "forgot" && (
                  <Pressable accessibilityRole="button" onPress={() => switchMode("signin")} style={{ alignSelf: "center", padding: 8 }}>
                    <Text style={{ color: colors.blue, fontWeight: "700" }}>{t.back}</Text>
                  </Pressable>
                )}
              </>
            )}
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
                onSubmitEditing={verifyCode}
              />
            </View>
            {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
            <Button title={t.confirm} onPress={verifyCode} busy={busy} />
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

        <Pressable accessibilityRole="button" onPress={() => setLang(rtl ? "en" : "ar")} style={{ alignSelf: "center", padding: 12, marginTop: 8 }}>
          <Text style={{ color: colors.blue, fontWeight: "800", fontSize: 15 }}>{rtl ? "English" : "العربية"}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
