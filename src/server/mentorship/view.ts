import type { Slot } from "./mentors";
import type { SlotView } from "@/components/mentorship-forms";

/** Formatadores de data no fuso da empresa (a agenda é sempre exibida no fuso dela). */
export function tzFormat(tz: string) {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, ...o });
  const full = f({ weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const day = f({ weekday: "short", day: "2-digit", month: "2-digit" });
  const time = f({ hour: "2-digit", minute: "2-digit" });
  const date = f({ dateStyle: "short" });
  return {
    dt: (d: Date) => full.format(d),
    day: (d: Date) => day.format(d),
    time: (d: Date) => time.format(d),
    date: (d: Date) => date.format(d),
  };
}

export function slotViews(slots: Slot[], tz: string): SlotView[] {
  const t = tzFormat(tz);
  return slots.map((s) => ({ iso: s.start.toISOString(), day: t.day(s.start), time: t.time(s.start) }));
}

/** Horas que faltam até um instante (para regras de prazo exibidas na tela). */
export function hoursUntil(d: Date, now = Date.now()) {
  return (d.getTime() - now) / 3600_000;
}
