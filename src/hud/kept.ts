import { doneIn, isoDay, recordDays, streak } from './tracker';
import { MAX_KEPT, parseVisual, type Card, type Drawn } from './visual';

const KEY = 'atlas.kept';

interface Packed {
  side: Card['side'];
  visual: Drawn;
}

/** The kept graphics in the shape they are saved in. */
export function packKept(cards: Card[]): Packed[] {
  return cards.filter((card) => card.kept).map((card) => ({ side: card.side, visual: card.visual }));
}

/**
 * Saved graphics back onto the board. Whatever was saved goes through the same
 * checks as a graphic from the brain, so damaged or edited storage is dropped, never drawn.
 */
export function unpackKept(raw: unknown, today: Date = new Date()): Card[] {
  if (!Array.isArray(raw)) return [];
  const cards: Card[] = [];
  for (const item of raw) {
    if (cards.length >= MAX_KEPT) break;
    const entry = item !== null && typeof item === 'object' ? (item as Record<string, unknown>) : null;
    if (!entry) continue;
    let visual: ReturnType<typeof parseVisual> = null;
    try {
      visual = parseVisual(JSON.stringify(entry.visual), today);
    } catch {
      visual = null;
    }
    if (!visual || visual.type === 'clear' || visual.type === 'keep') continue;
    const { keep: _keep, ...drawn } = visual;
    cards.push({ id: cards.length + 1, side: entry.side === 'left' ? 'left' : 'right', kept: true, visual: drawn as Drawn });
  }
  return cards;
}

/**
 * The board once his store has answered: its kept graphics take the place of
 * the ones kept on this device, and whatever the conversation has put up stays.
 * `lastId` is the highest id in use; the new cards are numbered after it.
 */
export function takeServerKept(cards: Card[], server: unknown, lastId: number, today: Date = new Date()): Card[] {
  const kept = unpackKept(server, today).map((card, i) => ({ ...card, id: lastId + i + 1 }));
  const titles = new Set(kept.map((card) => card.visual.title.toLowerCase()));
  return [...kept, ...cards.filter((card) => !card.kept && !titles.has(card.visual.title.toLowerCase()))];
}

export function loadKept(today: Date = new Date()): Card[] {
  try {
    return unpackKept(JSON.parse(localStorage.getItem(KEY) ?? '[]'), today);
  } catch {
    return [];
  }
}

export function saveKept(cards: Card[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(packKept(cards)));
  } catch {
    // Storage refused: kept graphics last for this page load only.
  }
}

/** What is kept on his screen, a line each, so the brain can name a graphic exactly and knows where a tracker stands. */
export function describeKept(cards: Card[], today: Date = new Date(), days: Record<string, string[]> = {}): string {
  return cards
    .filter((card) => card.kept)
    .map(({ visual }) => {
      if (visual.type !== 'tracker') return `${visual.type} "${visual.title}"`;
      // A tracker counts the days he marked by hand together with the ones his records show.
      const fromRecords = recordDays(visual, days);
      const all = [...new Set([...visual.done, ...fromRecords])];
      const month = doneIn(all, today.getFullYear(), today.getMonth());
      const marked = all.includes(isoDay(today)) ? 'today is marked' : 'today is not marked yet';
      return `tracker "${visual.title}": ${streak(all, today)} days in a row, ${month} marked this month, ${marked}${fromRecords.length ? ', filled from his records' : ''}`;
    })
    .join('\n');
}
