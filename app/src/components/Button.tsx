import { ActivityIndicator, Pressable, Text, type ViewStyle } from "react-native";
import { colors, s } from "../theme";

type Props = {
  title: string;
  onPress: () => void;
  variant?: "navy" | "blue" | "ghost";
  busy?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
};

export function Button({ title, onPress, variant = "navy", busy, disabled, style }: Props) {
  const ghost = variant === "ghost";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.btn,
        variant === "blue" && s.btnBlue,
        ghost && s.btnGhost,
        { opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ghost ? colors.navy : colors.white} />
      ) : (
        <Text style={ghost ? s.btnGhostText : s.btnText}>{title}</Text>
      )}
    </Pressable>
  );
}
