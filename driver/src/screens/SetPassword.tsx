import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { colors, s } from "../theme";

export function SetPassword({ userId, onDone }: { userId: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    if (password.length < 10) return setError("Use at least 10 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      return setError(
        error.message.toLowerCase().includes("different")
          ? "Choose a password different from the temporary one."
          : "Could not update the password. Try again.",
      );
    }
    await supabase.from("profiles").update({ must_change_password: false }).eq("id", userId);
    setBusy(false);
    onDone();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.white }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 96, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View>
          <Text style={s.h1}>Set your password</Text>
          <Text style={[s.muted, { marginTop: 4 }]}>
            You signed in with a temporary password. Choose your own to continue.
          </Text>
        </View>
        <View>
          <Text style={s.label}>New password (at least 10 characters)</Text>
          <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry textContentType="newPassword" accessibilityLabel="New password" />
        </View>
        <View>
          <Text style={s.label}>Repeat new password</Text>
          <TextInput style={s.input} value={confirm} onChangeText={setConfirm} secureTextEntry textContentType="newPassword" accessibilityLabel="Repeat new password" />
        </View>
        {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
        <Button title="Save and continue" onPress={save} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
