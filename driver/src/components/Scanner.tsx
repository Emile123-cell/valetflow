import { useRef } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Button } from "./Button";
import { colors } from "../theme";

export type ScanResult =
  | { kind: "customer"; token: string }
  | { kind: "card"; code: string };

// Customer app QR codes look like "VFC:<token>".
// Ticket cards can hold a plain code or a link ending in the code.
export function parseScan(raw: string): ScanResult | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.toUpperCase().startsWith("VFC:")) {
    return { kind: "customer", token: text.slice(4).trim() };
  }
  const last = text.split(/[/?#=]/).filter(Boolean).pop() ?? text;
  const code = last.replace(/[^A-Za-z0-9-]/g, "").toUpperCase();
  return code.length >= 4 ? { kind: "card", code } : null;
}

export function Scanner({
  visible,
  onClose,
  onScanned,
}: {
  visible: boolean;
  onClose: () => void;
  onScanned: (result: ScanResult) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  return (
    <Modal visible={visible} animationType="slide" onShow={() => {
      handled.current = false;
    }} onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {!permission?.granted ? (
          <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16, backgroundColor: colors.navy }}>
            <Text style={{ color: colors.white, fontSize: 20, fontWeight: "800" }}>Camera access needed</Text>
            <Text style={{ color: "#DCE3F1", fontSize: 15 }}>
              ValetFlow uses the camera to scan ticket cards and customer QR codes.
            </Text>
            <Button title="Allow camera" variant="blue" onPress={requestPermission} />
            <Button title="Cancel" variant="ghost" onPress={onClose} />
          </View>
        ) : (
          <>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={({ data }) => {
                if (handled.current) return;
                const result = parseScan(data);
                if (!result) return;
                handled.current = true;
                onScanned(result);
              }}
            />
            <View style={{ position: "absolute", top: 64, left: 0, right: 0, alignItems: "center" }}>
              <Text style={{ color: colors.white, fontSize: 17, fontWeight: "800", backgroundColor: "rgba(11,30,74,0.7)", paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, overflow: "hidden" }}>
                Point at the ticket card or customer QR
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={{ position: "absolute", bottom: 48, alignSelf: "center", backgroundColor: colors.white, paddingHorizontal: 28, height: 52, borderRadius: 26, justifyContent: "center" }}
            >
              <Text style={{ color: colors.navy, fontSize: 16, fontWeight: "800" }}>Cancel</Text>
            </Pressable>
          </>
        )}
      </View>
    </Modal>
  );
}
