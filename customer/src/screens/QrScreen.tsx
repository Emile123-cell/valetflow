import { useEffect } from "react";
import { Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import * as Brightness from "expo-brightness";
import { colors } from "../theme";
import { strings, type Lang } from "../i18n";

// The QR holds only a random private token ("VFC:<token>").
// The driver app turns it into a hidden customer id: no name, phone or email.
export function QrScreen({ lang, token }: { lang: Lang; token: string }) {
  const t = strings[lang];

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
    <View style={{ flex: 1, backgroundColor: colors.navy, alignItems: "center", paddingTop: 80, paddingHorizontal: 24 }}>
      <Text style={{ color: colors.white, fontSize: 26, fontWeight: "800", textAlign: "center" }}>{t.qrTitle}</Text>
      <Text style={{ color: "#B9C4DD", fontSize: 15, textAlign: "center", marginTop: 8, lineHeight: 22, maxWidth: 320 }}>{t.qrSub}</Text>
      <View style={{ backgroundColor: colors.white, borderRadius: 24, padding: 24, marginTop: 32 }} accessible accessibilityLabel={t.qrTitle}>
        <QRCode value={`VFC:${token}`} size={240} color={colors.navy} backgroundColor={colors.white} />
      </View>
      <Text style={{ color: "#DCE3F1", fontSize: 14, fontWeight: "600", textAlign: "center", marginTop: 20 }}>{t.qrPrivate}</Text>
      <View style={{ flex: 1 }} />
      <Text style={{ color: "#B9C4DD", fontSize: 13, textAlign: "center", marginBottom: 24 }}>{t.qrBright}</Text>
    </View>
  );
}
