import { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { colors, s } from "../theme";

const two = (n: number) => String(n).padStart(2, "0");

// Time left until the late fee applies
export function Countdown({ until, leftLabel, overLabel, onEnd }: { until: string; leftLabel: string; overLabel: string; onEnd: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, []);

  const left = Math.ceil((Date.parse(until) - now) / 1000);
  const over = left <= 0;
  const wasOver = useRef(over);
  useEffect(() => {
    if (over && !wasOver.current) onEnd(); // fetch the new amount due
    wasOver.current = over;
  }, [over, onEnd]);

  if (over) return <Text style={{ color: colors.warn, fontWeight: "700", textAlign: "center" }}>{overLabel}</Text>;
  const h = Math.floor(left / 3600);
  return (
    <>
      <Text style={{ fontSize: 40, fontWeight: "800", color: colors.navy, fontVariant: ["tabular-nums"] }}>
        {h > 0 ? `${h}:` : ""}
        {two(Math.floor((left % 3600) / 60))}:{two(left % 60)}
      </Text>
      <Text style={[s.muted, { marginBottom: 8 }]}>{leftLabel}</Text>
    </>
  );
}
