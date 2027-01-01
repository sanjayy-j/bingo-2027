import { MAX_TARGET } from "./card";

/** What a goal counts. "4 times a week for 13 weeks" has times 4, per week and target 13. */
export type Counter = { target: number | null; times: number | null; per: "week" | "month" | null };

export const NO_COUNTER: Counter = { target: null, times: null, per: null };
export const MAX_TIMES = 1000;
export const MAX_PERIODS = { week: 53, month: 12 };

const number = (n: number) => n.toLocaleString("en-IN");
const count = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? "" : "s"}`;

/** The counter in words, or nothing if there is none. */
export function describeCounter({ target, times, per }: Counter): string | null {
  if (!target) return null;
  return per && times ? `${count(times, "time")} a ${per} for ${count(target, per)}` : `target ${number(target)}`;
}

/** Reads the counter fields of a form. */
export function readCounter(form: FormData): Counter | { error: string } {
  const read = (name: string) => String(form.get(name) ?? "").trim();
  const whole = (value: string, max: number) => (/^\d{1,7}$/.test(value) && +value >= 1 && +value <= max ? +value : null);
  const kind = read("counter");
  if (!kind) return NO_COUNTER;
  if (kind !== "week" && kind !== "month") {
    const target = whole(read("target"), MAX_TARGET);
    return target ? { target, times: null, per: null } : { error: "Use a whole number to count to." };
  }
  const times = whole(read("times"), MAX_TIMES);
  const target = whole(read("target"), MAX_PERIODS[kind]);
  if (!times) return { error: `Use a whole number of times a ${kind}, from 1 to 1,000.` };
  return target ? { target, times, per: kind } : { error: `Use 1 to ${MAX_PERIODS[kind]} ${kind}s.` };
}
