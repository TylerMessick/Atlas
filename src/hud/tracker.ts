/** Day arithmetic for the consistency tracker. Days are kept as YYYY-MM-DD in his own time zone. */

const pad = (n: number) => String(n).padStart(2, '0');
// A tracker is about now and the recent past; anything older than this is a slip, not a day he means.
const OLDEST_DAYS = 800;

export function isoDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const shift = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);

/** "today", "yesterday" or a written date becomes a stored day; a day that cannot be, or has not come yet, is null. */
export function dayFrom(token: unknown, today: Date): string | null {
  if (typeof token !== 'string') return null;
  const word = token.trim().toLowerCase();
  if (word === 'today') return isoDay(today);
  if (word === 'yesterday') return isoDay(shift(today, -1));
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(word);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day, 12);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  const iso = isoDay(date);
  if (iso > isoDay(today) || iso < isoDay(shift(today, -OLDEST_DAYS))) return null;
  return iso;
}

/** Days in a row ending today, or ending yesterday while today is still open. */
export function streak(done: readonly string[], today: Date): number {
  const marked = new Set(done);
  let day = marked.has(isoDay(today)) ? today : shift(today, -1);
  let run = 0;
  while (marked.has(isoDay(day))) {
    run += 1;
    day = shift(day, -1);
  }
  return run;
}

/**
 * The days in his records that a tracker draws on: the list it names, or
 * failing that one whose name matches its title ("Runs" finds "run").
 * `days` is the synced list of training days by kind.
 */
export function recordDays(tracker: { title: string; from?: string }, days: Record<string, string[]>): string[] {
  const named = tracker.from?.trim().toLowerCase();
  if (named && days[named]) return days[named];
  const title = tracker.title.trim().toLowerCase();
  return days[title] ?? days[title.replace(/s$/, '')] ?? [];
}

/** One month as calendar cells, weeks starting on Sunday: blanks first, then the day numbers. `month` is 0 for January. */
export function monthGrid(year: number, month: number): Array<number | null> {
  const blanks = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  return [...Array.from({ length: blanks }, () => null), ...Array.from({ length: days }, (_, i) => i + 1)];
}

export function doneIn(done: readonly string[], year: number, month: number): number {
  const prefix = `${year}-${pad(month + 1)}-`;
  return done.filter((day) => day.startsWith(prefix)).length;
}
