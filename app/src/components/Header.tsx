import { Pressable, Text, View } from "react-native";
import { colors } from "../theme";

export function Header({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12 }}>
      {onBack && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontSize: 22, fontWeight: "700", color: colors.navy }}>‹</Text>
        </Pressable>
      )}
      <Text style={{ fontSize: 22, fontWeight: "800", color: colors.navy }}>{title}</Text>
    </View>
  );
}
