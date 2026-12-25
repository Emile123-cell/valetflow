"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Keeps a dashboard page up to date without a manual refresh (VEN-01).
// The database announces every ticket and driver change, and the page
// reloads its data. If that connection drops, it checks every few seconds
// instead, so the board is never more than about 5 seconds behind (NFR-01).
const POLL_LIVE_MS = 30_000; // also keeps the waiting times moving
const POLL_FALLBACK_MS = 4_000;

export function LiveUpdates() {
  const router = useRouter();
  const [live, setLive] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Several changes at once (a busy entrance) cause one reload
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };

    let stopped = false;
    const channel = supabase
      .channel("venue-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets" }, changed)
      .on("postgres_changes", { event: "*", schema: "public", table: "driver_status" }, changed);

    // Join as the signed-in person. Joining before the login is loaded would
    // be anonymous: it connects, but the security rules then hide every change.
    async function connect() {
      const { data } = await supabase.auth.getSession();
      if (!data.session || stopped) return;
      await supabase.realtime.setAuth();
      if (stopped) return;
      channel.subscribe((status) => {
        setLive(status === "SUBSCRIBED");
        // Catch anything that changed before the connection was ready
        if (status === "SUBSCRIBED") changed();
      });
    }
    void connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [router]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const poll = setInterval(refreshIfVisible, live ? POLL_LIVE_MS : POLL_FALLBACK_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [live, router]);

  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted">
      <span aria-hidden className={`size-2 rounded-full ${live ? "bg-[#1A8F4C]" : "bg-warn"}`} />
      {live ? "Live" : "Connecting, checking every few seconds"}
    </span>
  );
}
