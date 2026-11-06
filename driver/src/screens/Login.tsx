import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { colors, s } from "../theme";

export function Login({ notice }: { notice?: string | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) setError("Email or password is incorrect.");
  }

  const shown = error ?? notice ?? null;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.white }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 96, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 34, fontWeight: "800", color: colors.navy, letterSpacing: -0.5 }}>
          valet<Text style={{ color: colors.blue, fontStyle: "italic" }}>flow</Text>
        </Text>
        <View>
          <Text style={s.h1}>Driver sign in</Text>
          <Text style={[s.muted, { marginTop: 4 }]}>Use the email and password from your manager.</Text>
        </View>
        <View>
          <Text style={s.label}>Email</Text>
          <TextInput
            style={s.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
            accessibilityLabel="Email"
          />
        </View>
        <View>
          <Text style={s.label}>Password</Text>
          <TextInput
            style={s.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            textContentType="password"
            accessibilityLabel="Password"
            onSubmitEditing={signIn}
          />
        </View>
        {shown && <Text style={s.error} accessibilityRole="alert">{shown}</Text>}
        <Button title="Sign in" onPress={signIn} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
