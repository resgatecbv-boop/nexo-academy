"use client";

import { useEffect, useState } from "react";
import { THEME_COOKIE } from "@/lib/theme";

type Mode = "LIGHT" | "DARK" | "SYSTEM";
const LABEL: Record<Mode, string> = { LIGHT: "Tema claro", DARK: "Tema escuro", SYSTEM: "Tema do sistema" };
const ICON: Record<Mode, string> = { LIGHT: "☀", DARK: "☾", SYSTEM: "◐" };

function apply(mode: Mode) {
  const dark = mode === "DARK" || (mode === "SYSTEM" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function ThemeToggle({ className }: { className?: string }) {
  const [mode, setMode] = useState<Mode>("SYSTEM");
  useEffect(() => {
    const m = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]+)`));
    setMode(((m?.[1] as Mode) ?? (document.documentElement.dataset.default as Mode)) || "SYSTEM");
  }, []);
  const next = () => {
    const order: Mode[] = ["LIGHT", "DARK", "SYSTEM"];
    const n = order[(order.indexOf(mode) + 1) % 3];
    document.cookie = `${THEME_COOKIE}=${n}; path=/; max-age=31536000; samesite=lax`;
    setMode(n);
    apply(n);
  };
  return (
    <button type="button" onClick={next} className={className ?? "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-lg hover:bg-surface-2"} aria-label={`${LABEL[mode]}. Clique para alternar.`} title={LABEL[mode]}>
      <span aria-hidden>{ICON[mode]}</span>
    </button>
  );
}
