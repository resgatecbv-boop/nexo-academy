/** Utilitários de fuso horário (sem dependências), usados na agenda de mentorias. */

export const DEFAULT_TZ = "America/Sao_Paulo";

type Parts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Data/hora local de um instante no fuso informado. */
export function zonedParts(date: Date, tz = DEFAULT_TZ): Parts {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { year: +o.year, month: +o.month, day: +o.day, hour: +o.hour % 24, minute: +o.minute, weekday: WD[o.weekday] };
}

/** Diferença (ms) entre a hora local do fuso e UTC no instante informado. */
function offsetMs(date: Date, tz: string) {
  const p = zonedParts(date, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(date.getTime() / 60_000) * 60_000;
}

/** Converte "dia local + minutos desde a meia-noite" no fuso para um instante UTC. */
export function zonedToUtc(year: number, month: number, day: number, minutes: number, tz = DEFAULT_TZ): Date {
  const guess = Date.UTC(year, month - 1, day, 0, minutes);
  let t = guess - offsetMs(new Date(guess), tz);
  t = guess - offsetMs(new Date(t), tz); // segunda passada cobre mudanças de horário de verão
  return new Date(t);
}

export const WEEKDAYS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

export function minutesToHHMM(m: number) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function hhmmToMinutes(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 24 || mi > 59 || (h === 24 && mi > 0)) return null;
  return h * 60 + mi;
}

/** Lê o valor de um campo datetime-local ("2026-12-10T19:00") como hora do fuso informado; ISO com fuso passa direto. */
export function parseLocalDateTime(v: unknown, tz = DEFAULT_TZ): Date {
  const s = String(v ?? "").trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (m) return zonedToUtc(+m[1], +m[2], +m[3], +m[4] * 60 + +m[5], tz);
  return new Date(s);
}
