export function Stat({
  label,
  value,
  highlight = false,
  small = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  small?: boolean;
}) {
  return (
    <div
      className={`rounded-[14px] bg-white px-[18px] py-4 ${
        highlight ? "shadow-[inset_0_0_0_2px_#0066FF]" : ""
      }`}
    >
      <div className="text-[13px] font-semibold text-muted">{label}</div>
      <div className={`mt-1 font-extrabold ${small ? "text-[22px]" : "text-[30px]"}`}>{value}</div>
    </div>
  );
}
