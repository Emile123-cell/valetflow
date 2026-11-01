// Shared Tailwind class names so every dashboard form looks the same.
export const ui = {
  label: "block text-[13px] font-bold mb-1.5",
  input:
    "w-full h-11 rounded-[10px] border-[1.5px] border-line bg-white px-3 text-[15px] font-semibold text-navy outline-none focus:border-navy",
  primary:
    "h-11 rounded-[10px] bg-blue px-[18px] text-sm font-extrabold text-white disabled:opacity-60",
  dark:
    "h-11 rounded-[10px] bg-navy px-[18px] text-sm font-extrabold text-white disabled:opacity-60",
  secondary:
    "h-11 rounded-[10px] border-[1.5px] border-line bg-white px-4 text-sm font-bold text-navy disabled:opacity-60",
  card: "rounded-2xl bg-white",
  error: "rounded-[10px] bg-warn-bg px-3 py-2 text-sm font-semibold text-warn",
  ok: "rounded-[10px] bg-blue-soft px-3 py-2 text-sm font-semibold text-blue-ink",
  badgeActive:
    "rounded-xl bg-blue-soft px-2.5 py-1 text-xs font-extrabold text-blue-ink",
  badgeMuted:
    "rounded-xl bg-[#F1F3F8] px-2.5 py-1 text-xs font-extrabold text-[#33405E]",
};

export function qar(amount: number): string {
  return `QAR ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
