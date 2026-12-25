import { Pressable, Text, View } from "react-native";
import { dir, type Lang } from "../i18n";
import { colors } from "../theme";

export function Header({ title, lang, backLabel, onBack }: { title: string; lang: Lang; backLabel: string; onBack: () => void }) {
  const { rtl, row } = dir(lang);
  return (
    <View style={{ ...row, alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        onPress={onBack}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" }}
      >
        <Text style={{ fontSize: 22, fontWeight: "700", color: colors.navy }}>{rtl ? "›" : "‹"}</Text>
      </Pressable>
      <Text style={{ fontSize: 22, fontWeight: "800", color: colors.navy }}>{title}</Text>
    </View>
  );
}
