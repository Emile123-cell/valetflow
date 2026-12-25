import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { colors, s } from "../theme";
import { strings, type Lang } from "../i18n";

// Shown right after the email code is confirmed, until a password is saved.
// "password_set" is stored on the login account so this only appears once
// (and again after "Forgot password").
export function CreatePassword({ lang, onDone }: { lang: Lang; onDone: () => void }) {
  const t = strings[lang];
  const rtl = lang === "ar";
  const align = { textAlign: rtl ? ("right" as const) : ("left" as const), writingDirection: rtl ? ("rtl" as const) : ("ltr" as const) };
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    if (password.length < 8) return setError(t.pwShort);
    if (password !== confirm) return setError(t.pwMismatch);
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password, data: { password_set: true } });
    setBusy(false);
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("different")) {
        // Same as the old password (forgot-password case) — it's still valid, so just continue.
        await supabase.auth.updateUser({ data: { password_set: true } });
        onDone();
        return;
      }
      setError(msg.includes("weak") || msg.includes("short") ? t.pwShort : t.error);
      return;
    }
    onDone();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.white }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 96, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View>
          <Text style={[s.h1, { fontSize: 28 }, align]}>{t.setPwTitle}</Text>
          <Text style={[s.muted, { marginTop: 6, fontSize: 15 }, align]}>{t.setPwSub}</Text>
        </View>
        <View>
          <Text style={[s.label, align]}>{t.newPw}</Text>
          <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry textContentType="newPassword" autoComplete="new-password" accessibilityLabel={t.newPw} />
        </View>
        <View>
          <Text style={[s.label, align]}>{t.repeatPw}</Text>
          <TextInput style={s.input} value={confirm} onChangeText={setConfirm} secureTextEntry textContentType="newPassword" accessibilityLabel={t.repeatPw} onSubmitEditing={save} />
        </View>
        {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
        <Button title={t.savePw} onPress={save} busy={busy} />
        <Pressable accessibilityRole="button" onPress={() => supabase.auth.signOut()} style={{ alignSelf: "center", padding: 12 }}>
          <Text style={{ color: colors.blue, fontWeight: "700" }}>{t.signOut}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
