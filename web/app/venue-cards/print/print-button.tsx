"use client";

import { ui } from "@/components/ui";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={ui.primary}>
      Print
    </button>
  );
}
