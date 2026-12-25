import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { LanguagePicker } from "../components/LanguagePicker";
import { passwordOk } from "../password";
import { colors, s } from "../theme";
import { dir, strings, type Lang } from "../i18n";
import type { Customer } from "../types";

type Props = {
  lang: Lang;
  setLang: (l: Lang) => void;
  customer: Customer;
  hasOpenTicket: boolean;
  reload: () => Promise<void>;
};

export function ProfileScreen({ lang, setLang, customer, hasOpenTicket, reload }: Props) {
  const t = strings[lang];
  const { align } = dir(lang);

  async function chooseLang(l: Lang) {
    setLang(l);
    await supabase.from("customers").update({ language: l }).eq("id", customer.id);
  }

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 64, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={[s.h1, align]}>{t.profile}</Text>
        <Text style={[s.muted, align]}>{customer.email}</Text>

        <Details lang={lang} customer={customer} reload={reload} />
        <View style={[s.card, { gap: 10 }]}>
          <Text style={[s.label, align]}>{t.language}</Text>
          <LanguagePicker lang={lang} onChange={chooseLang} />
        </View>
        <ChangeEmail lang={lang} email={customer.email ?? ""} reload={reload} />
        <ChangePassword lang={lang} email={customer.email ?? ""} />

        <Button title={t.signOut} variant="ghost" onPress={() => supabase.auth.signOut({ scope: "local" })} />
        <DeleteAccount lang={lang} hasOpenTicket={hasOpenTicket} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Notes({ lang, msg, error }: { lang: Lang; msg: string | null; error: string | null }) {
  const { align } = dir(lang);
  return (
    <>
      {msg && <Text style={[s.muted, align]}>{msg}</Text>}
      {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
    </>
  );
}

function Details({ lang, customer, reload }: { lang: Lang; customer: Customer; reload: () => Promise<void> }) {
  const t = strings[lang];
  const { align } = dir(lang);
  const [name, setName] = useState(customer.full_name ?? "");
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setMsg(null);
    setError(null);
    const cleanPhone = phone.replace(/[\s()-]/g, "");
    if (cleanPhone && !/^\+?[0-9]{8,15}$/.test(cleanPhone)) return setError(t.badPhone);
    setBusy(true);
    const { error } = await supabase
      .from("customers")
      .update({ full_name: name.trim() || null, phone: cleanPhone || null })
      .eq("id", customer.id);
    if (!error) await reload();
    setBusy(false);
    if (error) return setError(error.code === "23505" ? t.phoneTaken : t.error);
    setMsg(t.saved);
  }

  return (
    <View style={[s.card, { gap: 10 }]}>
      <Text style={[s.label, align]}>{t.name}</Text>
      <TextInput style={[s.input, align]} value={name} onChangeText={setName} autoComplete="name" accessibilityLabel={t.name} />
      <Text style={[s.label, align]}>{t.phone}</Text>
      <TextInput style={s.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="+974" accessibilityLabel={t.phone} />
      <Button title={t.save} variant="ghost" busy={busy} onPress={save} />
      <Notes lang={lang} msg={msg} error={error} />
    </View>
  );
}

// The new address is confirmed with an emailed code. If the project also
// asks the old address to confirm ("secure email change"), a second code
// follows; the email only changes after both.
function ChangeEmail({ lang, email, reload }: { lang: Lang; email: string; reload: () => Promise<void> }) {
  const t = strings[lang];
  const { align } = dir(lang);
  const [newEmail, setNewEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"idle" | "new" | "old">("idle");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    setMsg(null);
    const clean = newEmail.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) return setError(t.badEmail);
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ email: clean });
    setBusy(false);
    if (error) return setError(error.code === "email_exists" ? t.emailTaken : error.status === 429 ? t.tooMany : t.sendFailed);
    setNewEmail(clean);
    setStep("new");
    setMsg(t.emailCodeSent(clean));
  }

  async function confirm() {
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: step === "old" ? email : newEmail, token: code.trim(), type: "email_change" });
    if (error) {
      setBusy(false);
      return setError(error.status === 429 ? t.tooMany : t.badCode);
    }
    setCode("");
    const { data } = await supabase.auth.getUser();
    if (step === "new" && data.user?.email !== newEmail) {
      setBusy(false);
      setStep("old");
      return setMsg(t.emailCodeOld(email));
    }
    await reload(); // also copies the new email to the customer record
    setBusy(false);
    setStep("idle");
    setNewEmail("");
    setMsg(t.emailChanged);
  }

  return (
    <View style={[s.card, { gap: 10 }]}>
      <Text style={[s.label, align]}>{step === "idle" ? t.newEmail : t.code}</Text>
      {step === "idle" ? (
        <>
          <TextInput style={s.input} value={newEmail} onChangeText={setNewEmail} autoCapitalize="none" keyboardType="email-address" accessibilityLabel={t.newEmail} />
          <Button title={t.changeEmailBtn} variant="ghost" busy={busy} onPress={start} />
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
          <Button title={t.confirm} busy={busy} onPress={confirm} />
          <Button title={t.cancel} variant="ghost" onPress={() => { setStep("idle"); setCode(""); setMsg(null); setError(null); }} />
        </>
      )}
      <Notes lang={lang} msg={msg} error={error} />
    </View>
  );
}

function ChangePassword({ lang, email }: { lang: Lang; email: string }) {
  const t = strings[lang];
  const { align } = dir(lang);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setMsg(null);
    setError(null);
    if (!passwordOk(password)) return setError(t.pwRule);
    setBusy(true);
    // Check it's really them, not just someone holding an unlocked phone
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: current });
    if (signInError) {
      setBusy(false);
      return setError(signInError.status === 429 ? t.tooMany : signInError.code === "invalid_credentials" ? t.wrongPw : t.error);
    }
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(error.code === "same_password" ? t.pwSame : error.code === "weak_password" ? t.pwRule : t.error);
    setCurrent("");
    setPassword("");
    setMsg(t.pwChanged);
  }

  return (
    <View style={[s.card, { gap: 10 }]}>
      <Text style={[s.label, align]}>{t.currentPw}</Text>
      <TextInput style={s.input} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="password" textContentType="password" accessibilityLabel={t.currentPw} />
      <Text style={[s.label, align]}>{t.newPw}</Text>
      <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" accessibilityLabel={t.newPw} />
      <Text style={[s.muted, { fontSize: 13 }, align]}>{t.pwRule}</Text>
      <Button title={t.changePw} variant="ghost" busy={busy} onPress={save} />
      <Notes lang={lang} msg={msg} error={error} />
    </View>
  );
}

function DeleteAccount({ lang, hasOpenTicket }: { lang: Lang; hasOpenTicket: boolean }) {
  const t = strings[lang];
  const { align } = dir(lang);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function ask() {
    setError(null);
    if (hasOpenTicket) return setError(t.deleteOpen);
    Alert.alert(t.deleteAsk, t.deleteInfo, [
      { text: t.cancel, style: "cancel" },
      { text: t.deleteConfirm, style: "destructive", onPress: erase },
    ]);
  }

  async function erase() {
    setBusy(true);
    const done = await deleteAccount();
    setBusy(false);
    if (!done) setError(t.error);
  }

  return (
    <View style={{ gap: 10 }}>
      <Pressable accessibilityRole="button" disabled={busy} onPress={ask} style={{ alignSelf: "center", padding: 14, opacity: busy ? 0.6 : 1 }}>
        <Text style={{ color: colors.warn, fontWeight: "800", fontSize: 15 }}>{t.deleteAccount}</Text>
      </Pressable>
      {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

// SEC-08: photos first (only the storage service can remove files), then
// everything else in one database step. If a step fails, trying again
// picks up where it stopped.
async function deleteAccount(): Promise<boolean> {
  const { data: photos, error } = await supabase.rpc("start_account_deletion");
  if (error) return false;
  if (photos?.length) {
    const { error: photoError } = await supabase.storage.from("car-photos").remove(photos as string[]);
    if (photoError) return false;
  }
  const { error: deleteError } = await supabase.rpc("delete_my_account");
  if (deleteError) return false;
  await supabase.auth.signOut({ scope: "local" });
  return true;
}
