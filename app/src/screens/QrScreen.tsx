import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import * as Brightness from "expo-brightness";
import { supabase } from "../supabase";
import { colors } from "../theme";
import { strings, type Lang } from "../i18n";

// The QR holds only a random private token ("VFC:<token>").
// The driver app turns it into a hidden customer id: no name, phone or email.
export function QrScreen({ lang, token, reload }: { lang: Lang; token: string; reload: () => Promise<void> }) {
  const t = strings[lang];
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // SEC-03: replace the code, for example if someone took a picture of it
  async function newCode() {
    setBusy(true);
    const { error } = await supabase.rpc("my_new_qr");
    if (!error) await reload();
    setBusy(false);
    setMsg(error ? t.error : t.newQrDone);
  }

  useEffect(() => {
    let previous: number | null = null;
    (async () => {
      try {
        previous = await Brightness.getBrightnessAsync();
        await Brightness.setBrightnessAsync(1);
      } catch {
        // Brightness is a nice-to-have; ignore if the phone doesn't allow it.
      }
    })();
    return () => {
      if (previous !== null) Brightness.setBrightnessAsync(previous).catch(() => {});
    };
  }, []);

  return (
    <ScrollView style={{ backgroundColor: colors.navy }} contentContainerStyle={{ flexGrow: 1, alignItems: "center", paddingTop: 80, paddingHorizontal: 24 }}>
      <Text style={{ color: colors.white, fontSize: 26, fontWeight: "800", textAlign: "center" }}>{t.qrTitle}</Text>
      <Text style={{ color: "#B9C4DD", fontSize: 15, textAlign: "center", marginTop: 8, lineHeight: 22, maxWidth: 320 }}>{t.qrSub}</Text>
      <View style={{ backgroundColor: colors.white, borderRadius: 24, padding: 24, marginTop: 32 }} accessible accessibilityLabel={t.qrTitle}>
        <QRCode value={`VFC:${token}`} size={240} color={colors.navy} backgroundColor={colors.white} />
      </View>
      <Text style={{ color: "#DCE3F1", fontSize: 14, fontWeight: "600", textAlign: "center", marginTop: 20 }}>{t.qrPrivate}</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={newCode} style={{ padding: 14, marginTop: 8, opacity: busy ? 0.6 : 1 }}>
        <Text style={{ color: "#8DB8FF", fontSize: 15, fontWeight: "800" }}>{t.newQr}</Text>
      </Pressable>
      {msg && <Text accessibilityRole="alert" style={{ color: colors.white, fontSize: 14, textAlign: "center" }}>{msg}</Text>}
      <View style={{ flex: 1 }} />
      <Text style={{ color: "#B9C4DD", fontSize: 13, textAlign: "center", marginBottom: 24 }}>{t.qrBright}</Text>
    </ScrollView>
  );
}
