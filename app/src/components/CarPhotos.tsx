import { useEffect, useState } from "react";
import { Image, ScrollView } from "react-native";
import { supabase } from "../supabase";

// Photos taken at check-in. The bucket is private: the database only hands
// out links for cars this person may see, and each link lasts an hour.
export function CarPhotos({ ticketId, label }: { ticketId: string; label: (n: number) => string }) {
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    let current = true;
    setUrls([]);
    (async () => {
      const { data } = await supabase.from("tickets").select("car_photo_paths").eq("id", ticketId).maybeSingle();
      const paths = (data?.car_photo_paths ?? []) as string[];
      if (!paths.length) return;
      const { data: signed } = await supabase.storage.from("car-photos").createSignedUrls(paths, 3600);
      if (current) setUrls((signed ?? []).flatMap((x) => (x.signedUrl ? [x.signedUrl] : [])));
    })();
    return () => {
      current = false;
    };
  }, [ticketId]);

  if (!urls.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {urls.map((uri, i) => (
        <Image key={uri} source={{ uri }} style={{ width: urls.length === 1 ? 300 : 200, height: 150, borderRadius: 16, backgroundColor: "#E3E7EF" }} accessibilityLabel={label(i + 1)} />
      ))}
    </ScrollView>
  );
}
