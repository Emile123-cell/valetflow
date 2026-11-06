import { useState } from "react";
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { supabase, friendlyError } from "../supabase";
import { Button } from "../components/Button";
import { Header } from "../components/Header";
import { Scanner, parseScan, type ScanResult } from "../components/Scanner";
import { colors, s } from "../theme";
import type { DriverProfile } from "../types";

export function CheckIn({ profile, onBack }: { profile: DriverProfile; onBack: () => void }) {
  const [scanning, setScanning] = useState(false);
  const [link, setLink] = useState<ScanResult | null>(null);
  const [manualCard, setManualCard] = useState("");
  const [plate, setPlate] = useState("");
  const [make, setMake] = useState("");
  const [color, setColor] = useState("");
  const [keyNo, setKeyNo] = useState("");
  const [spot, setSpot] = useState("");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function takePhoto() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError("Camera access is needed to take the car photo.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.5 });
    if (!result.canceled && result.assets[0]) setPhotoUri(result.assets[0].uri);
  }

  async function uploadPhoto(uri: string): Promise<string> {
    const path = `${profile.companyId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
    const body = await (await fetch(uri)).arrayBuffer();
    const { error } = await supabase.storage.from("car-photos").upload(path, body, {
      contentType: "image/jpeg",
    });
    if (error) throw new Error("Photo upload failed. Check the connection and try again.");
    return path;
  }

  function useManualCard() {
    const parsed = parseScan(manualCard);
    if (parsed?.kind === "card") {
      setLink(parsed);
      setManualCard("");
      setError(null);
    } else {
      setError("Enter the code printed on the ticket card (at least 4 letters or numbers).");
    }
  }

  async function confirm() {
    setError(null);
    if (!plate.trim()) return setError("Enter the plate number.");
    if (!link) {
      return Alert.alert(
        "No ticket card or customer code",
        "Without a card or the customer's QR, the customer can't request their car from their phone. Check in anyway?",
        [{ text: "Go back", style: "cancel" }, { text: "Check in", onPress: () => submit() }],
      );
    }
    submit();
  }

  async function submit() {
    setBusy(true);
    try {
      const photoPath = photoUri ? await uploadPhoto(photoUri) : null;
      const [makeName, ...modelParts] = make.trim().split(" ");
      const { data, error } = await supabase.rpc("check_in_car", {
        p_plate: plate,
        p_make: makeName || null,
        p_model: modelParts.join(" ") || null,
        p_color: color || null,
        p_key: keyNo || null,
        p_spot: spot || null,
        p_photo_path: photoPath,
        p_card_code: link?.kind === "card" ? link.code : null,
        p_customer_qr: link?.kind === "customer" ? link.token : null,
      });
      if (error) throw new Error(friendlyError(error.message));
      const code = Array.isArray(data) ? data[0]?.ticket_code : undefined;
      Alert.alert("Car checked in", code ? `Ticket ${code}` : "Done", [{ text: "OK", onPress: onBack }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Header title="Check in a car" onBack={onBack} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {link ? (
          <View style={{ backgroundColor: colors.blueSoft, borderRadius: 16, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy }}>
                {link.kind === "customer" ? "Customer linked" : `Ticket card ${link.code}`}
              </Text>
              <Text style={{ fontSize: 13, color: "#33405E" }}>
                {link.kind === "customer" ? "QR scanned from app · details private" : "Hand this card to the customer"}
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => setScanning(true)}>
              <Text style={{ color: colors.blue, fontWeight: "700" }}>Rescan</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <Button title="Scan ticket card or customer QR" variant="blue" onPress={() => setScanning(true)} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                style={[s.input, { flex: 1, height: 48 }]}
                placeholder="Or type the card code"
                value={manualCard}
                onChangeText={setManualCard}
                autoCapitalize="characters"
                accessibilityLabel="Ticket card code"
              />
              <Button title="Use" variant="ghost" onPress={useManualCard} style={{ height: 48, paddingHorizontal: 18 }} />
            </View>
          </View>
        )}

        <View>
          <Text style={s.label}>Plate number</Text>
          <TextInput style={[s.input, { fontSize: 20, fontWeight: "800", letterSpacing: 1 }]} value={plate} onChangeText={setPlate} autoCapitalize="characters" accessibilityLabel="Plate number" />
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Make and model</Text>
            <TextInput style={s.input} value={make} onChangeText={setMake} placeholder="Toyota Land Cruiser" accessibilityLabel="Make and model" />
          </View>
          <View style={{ width: 120 }}>
            <Text style={s.label}>Colour</Text>
            <TextInput style={s.input} value={color} onChangeText={setColor} placeholder="White" accessibilityLabel="Colour" />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Key number</Text>
            <TextInput style={s.input} value={keyNo} onChangeText={setKeyNo} placeholder="42" accessibilityLabel="Key number" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Parking spot</Text>
            <TextInput style={s.input} value={spot} onChangeText={setSpot} autoCapitalize="characters" placeholder="B2-17" accessibilityLabel="Parking spot" />
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={takePhoto}
          style={{ height: photoUri ? 180 : 96, borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: "#C9D0DE", backgroundColor: "#F8F9FC", alignItems: "center", justifyContent: "center", overflow: "hidden" }}
        >
          {photoUri ? (
            <Image source={{ uri: photoUri }} style={{ width: "100%", height: "100%" }} accessibilityLabel="Car photo" />
          ) : (
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.navy }}>Take car photo</Text>
          )}
        </Pressable>

        {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
        <Button title="Confirm check-in" onPress={confirm} busy={busy} />
      </ScrollView>

      <Scanner
        visible={scanning}
        onClose={() => setScanning(false)}
        onScanned={(result) => {
          setScanning(false);
          setLink(result);
          setError(null);
        }}
      />
    </KeyboardAvoidingView>
  );
}
