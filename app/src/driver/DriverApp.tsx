import { useCallback, useState } from "react";
import { StatusBar } from "expo-status-bar";
import type { Lang } from "../i18n";
import type { DriverProfile, Screen } from "./types";
import { Home } from "./Home";
import { CheckIn } from "./CheckIn";
import { Park } from "./Park";
import { Queue } from "./Queue";
import { Job } from "./Job";
import { Cars } from "./Cars";

// The driver screens
export function DriverApp({ lang, setLang, profile }: { lang: Lang; setLang: (l: Lang) => void; profile: DriverProfile }) {
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const home = useCallback(() => setScreen({ name: "home" }), []);
  const props = { profile, lang, go: setScreen, home };

  return (
    <>
      <StatusBar style={screen.name === "home" || screen.name === "job" ? "light" : "dark"} />
      {screen.name === "home" && <Home {...props} setLang={setLang} />}
      {screen.name === "checkin" && <CheckIn {...props} />}
      {screen.name === "park" && <Park {...props} ticketId={screen.ticketId} />}
      {screen.name === "queue" && <Queue {...props} />}
      {screen.name === "job" && <Job {...props} ticketId={screen.ticketId} />}
      {screen.name === "cars" && <Cars {...props} />}
    </>
  );
}
