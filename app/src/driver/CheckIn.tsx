import { useRef, useState } from "react";
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../supabase";
import { Button } from "../components/Button";
import { Header } from "../components/Header";
import { Scanner, parseScan, type ScanResult } from "../components/Scanner";
import { dir } from "../i18n";
import { colors, s } from "../theme";
import { driverStrings, friendlyError } from "./i18n";
import type { ScreenProps } from "./types";

const MAX_PHOTOS = 4;

export function CheckIn({ profile, lang, go, home }: ScreenProps) {
  const t = driverStrings[lang];
  const { align, row } = dir(lang);
  const [scanning, setScanning] = useState(false);
  const [link, setLink] = useState<ScanResult | null>(null);
  const [manualCard, setManualCard] = useState("");
  const [plate, setPlate] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [color, setColor] = useState("");
  const [keyNo, setKeyNo] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploaded = useRef(new Map<string, string>()); // photo on the phone -> path in storage

  async function takePhoto() {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return setError(t.needCamera);
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.3 });
    const uri = result.canceled ? null : result.assets[0]?.uri;
    if (uri) setPhotos((p) => [...p, uri].slice(0, MAX_PHOTOS));
  }

  // Photos already uploaded aren't sent again when the driver retries
  async function uploadPhoto(uri: string): Promise<string> {
    const done = uploaded.current.get(uri);
    if (done) return done;
    const path = `${profile.companyId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
    try {
      const body = await (await fetch(uri)).arrayBuffer();
      const { error } = await supabase.storage.from("car-photos").upload(path, body, { contentType: "image/jpeg" });
      if (error) throw error;
    } catch {
      throw new Error(t.photoFailed);
    }
    uploaded.current.set(uri, path);
    return path;
  }

  function useManualCard() {
    const parsed = parseScan(manualCard);
    if (parsed?.kind !== "card") return setError(t.badCard);
    setLink(parsed);
    setManualCard("");
    setError(null);
  }

  function confirm() {
    setError(null);
    if (!plate.trim()) return setError(t.needPlate);
    if (link) return submit();
    Alert.alert(t.noLinkTitle, t.noLinkText, [
      { text: t.goBack, style: "cancel" },
      { text: t.checkInAnyway, onPress: submit },
    ]);
  }

  async function submit() {
    setBusy(true);
    try {
      const paths = await Promise.all(photos.map(uploadPhoto));
      const { data, error } = await supabase.rpc("check_in_car", {
        p_plate: plate,
        p_make: make || null,
        p_model: model || null,
        p_color: color || null,
        p_key: keyNo || null,
        p_photo_paths: paths,
        p_card_code: link?.kind === "card" ? link.code : null,
        p_customer_qr: link?.kind === "customer" ? link.token : null,
      });
      if (error) throw new Error(friendlyError(error.message, lang));
      go({ name: "park", ticketId: data[0].ticket_id });
    } catch (e) {
      setError(e instanceof Error ? e.message : t.error);
      setBusy(false);
    }
  }

  const field = (label: string, value: string, set: (v: string) => void, placeholder?: string) => (
    <View style={{ flex: 1 }}>
      <Text style={[s.label, align]}>{label}</Text>
      <TextInput style={[s.input, align]} value={value} onChangeText={set} placeholder={placeholder} accessibilityLabel={label} />
    </View>
  );

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Header title={t.checkIn} lang={lang} backLabel={t.back} onBack={home} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {link ? (
          <View style={{ ...row, backgroundColor: colors.blueSoft, borderRadius: 16, padding: 14, alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={[{ fontSize: 15, fontWeight: "800", color: colors.navy }, align]}>
                {link.kind === "customer" ? t.customerLinked : t.card(link.code)}
              </Text>
              <Text style={[{ fontSize: 13, color: "#33405E" }, align]}>{link.kind === "customer" ? t.customerLinkedSub : t.cardSub}</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => setScanning(true)} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: colors.blueInk, fontWeight: "700" }}>{t.rescan}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <Button title={t.scan} variant="blue" onPress={() => setScanning(true)} />
            <View style={{ ...row, gap: 8 }}>
              <TextInput
                style={[s.input, { flex: 1, height: 48 }]}
                placeholder={t.typeCode}
                value={manualCard}
                onChangeText={setManualCard}
                autoCapitalize="characters"
                autoCorrect={false}
                accessibilityLabel={t.typeCode}
              />
              <Button title={t.useCode} variant="ghost" onPress={useManualCard} style={{ height: 48, paddingHorizontal: 18 }} />
            </View>
          </View>
        )}

        <View>
          <Text style={[s.label, align]}>{t.plate}</Text>
          <TextInput style={[s.input, { fontSize: 20, fontWeight: "800", letterSpacing: 1 }]} value={plate} onChangeText={setPlate} autoCapitalize="characters" autoCorrect={false} accessibilityLabel={t.plate} />
        </View>
        <View style={{ ...row, gap: 10 }}>
          {field(t.make, make, setMake, "Toyota")}
          {field(t.model, model, setModel, "Land Cruiser")}
        </View>
        <View style={{ ...row, gap: 10 }}>
          {field(t.colour, color, setColor)}
          {field(t.key, keyNo, setKeyNo, "42")}
        </View>

        <View>
          <Text style={[s.label, align]}>{t.photos(photos.length)}</Text>
          <View style={{ ...row, flexWrap: "wrap", gap: 10 }}>
            {photos.map((uri, i) => (
              <View key={uri} style={{ width: "47%", height: 110 }}>
                <Image source={{ uri }} style={{ width: "100%", height: "100%", borderRadius: 14 }} accessibilityLabel={t.photo(i + 1)} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.removePhoto(i + 1)}
                  onPress={() => setPhotos((p) => p.filter((x) => x !== uri))}
                  style={{ position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                >
                  <Text style={{ width: 28, height: 28, lineHeight: 27, borderRadius: 14, overflow: "hidden", textAlign: "center", fontSize: 18, fontWeight: "800", color: colors.white, backgroundColor: "rgba(11,30,74,0.8)" }}>×</Text>
                </Pressable>
              </View>
            ))}
            {photos.length < MAX_PHOTOS && (
              <Pressable
                accessibilityRole="button"
                onPress={takePhoto}
                style={{ width: photos.length ? "47%" : "100%", height: 110, borderRadius: 14, borderWidth: 2, borderStyle: "dashed", borderColor: "#C9D0DE", backgroundColor: "#F8F9FC", alignItems: "center", justifyContent: "center" }}
              >
                <Text style={{ fontSize: 15, fontWeight: "700", color: colors.navy }}>{t.addPhoto}</Text>
              </Pressable>
            )}
          </View>
        </View>

        {error && <Text style={[s.error, align]} accessibilityRole="alert">{error}</Text>}
        <Button title={t.confirmCheckIn} onPress={confirm} busy={busy} />
      </ScrollView>

      <Scanner
        lang={lang}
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
