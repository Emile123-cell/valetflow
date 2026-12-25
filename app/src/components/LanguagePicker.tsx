import { Pressable, Text, View } from "react-native";
import { colors } from "../theme";
import type { Lang } from "../i18n";

export function LanguagePicker({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {(["en", "ar"] as const).map((l) => (
        <Pressable
          key={l}
          accessibilityRole="button"
          accessibilityState={{ selected: lang === l }}
          onPress={() => onChange(l)}
          style={{ flex: 1, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: lang === l ? colors.navy : colors.white, borderWidth: 1.5, borderColor: lang === l ? colors.navy : colors.line }}
        >
          <Text style={{ fontWeight: "800", color: lang === l ? colors.white : colors.navy }}>{l === "en" ? "English" : "العربية"}</Text>
        </Pressable>
      ))}
    </View>
  );
}
