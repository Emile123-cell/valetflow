import { StyleSheet } from "react-native";

export const colors = {
  navy: "#0B1E4A",
  blue: "#0066FF",
  blueInk: "#0052CC",
  blueSoft: "#E6F0FF",
  ground: "#F4F6FA",
  line: "#E3E7EF",
  muted: "#5A6782",
  white: "#FFFFFF",
  warn: "#9A3D00",
  warnBg: "#FFF1E6",
};

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground },
  pad: { paddingHorizontal: 16 },
  h1: { fontSize: 24, fontWeight: "800", color: colors.navy },
  muted: { fontSize: 14, color: colors.muted },
  label: { fontSize: 13, fontWeight: "700", color: colors.navy, marginBottom: 6 },
  input: {
    height: 52,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: "600",
    color: colors.navy,
    backgroundColor: colors.white,
  },
  card: { backgroundColor: colors.white, borderRadius: 20, padding: 18 },
  btn: {
    height: 58,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.navy,
  },
  btnBlue: { backgroundColor: colors.blue },
  btnGhost: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.line },
  btnText: { color: colors.white, fontSize: 17, fontWeight: "800" },
  btnGhostText: { color: colors.navy, fontSize: 15, fontWeight: "700" },
  error: {
    backgroundColor: colors.warnBg,
    color: colors.warn,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    fontWeight: "600",
    overflow: "hidden",
  },
});
