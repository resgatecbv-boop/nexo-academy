"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
}

const UNITS = ["Dia(s)", "Hora(s)", "Min.", "Seg."];

/** Contador regressivo da oferta. Some sozinho quando o prazo termina. */
export function Countdown({ end, label = "Finaliza em", size = "md" }: { end: string; label?: string; size?: "sm" | "md" }) {
  const target = new Date(end).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = target - (now ?? Date.now());
  if (left <= 0) return null;
  const values = parts(left);
  const box = size === "sm" ? "min-w-10 px-1.5 py-1 text-base" : "min-w-12 px-2 py-1.5 text-xl";
  return (
    <div className="inline-flex flex-col gap-1" role="timer" suppressHydrationWarning aria-label={`${label} ${values[0]} dias, ${values[1]} horas e ${values[2]} minutos`}>
      <span className={`w-fit rounded bg-white/95 px-1.5 text-[11px] font-semibold text-neutral-900 ${size === "sm" ? "" : "sm:text-xs"}`}>{label}:</span>
      <div className="flex gap-1.5">
        {values.map((v, i) => (
          <span key={UNITS[i]} className={`flex flex-col items-center rounded-md bg-white leading-none text-neutral-900 shadow ${box}`}>
            <b className="font-extrabold tabular-nums" suppressHydrationWarning>{String(v).padStart(2, "0")}</b>
            <span className="mt-0.5 text-[9px] font-medium text-neutral-500">{UNITS[i]}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
