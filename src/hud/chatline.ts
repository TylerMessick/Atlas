import { parseVisual } from './visual';

/**
 * What the typed chat shows for one answer. Atlas sometimes answers with a
 * graphic and no words; that is an answer, and the chat says what went up
 * instead of claiming nothing came back. A failure gives its reason here too,
 * because on a phone the alert at the top of the page is out of sight.
 */
export function answerLine(turn: { reply: string; visuals?: string[]; error?: string }): string {
  if (turn.reply) return turn.reply;
  if (turn.error) return `Could not answer: ${turn.error}`;
  const shown: string[] = [];
  for (const json of turn.visuals ?? []) {
    const visual = parseVisual(json);
    if (!visual) continue;
    if (visual.type === 'clear') return 'Screen cleared.';
    if (visual.type === 'keep') return visual.on ? `Keeping ${visual.title} on screen.` : `${visual.title} is no longer kept.`;
    shown.push(visual.title);
  }
  return shown.length ? `On your screen: ${shown.join(', ')}.` : 'No answer came back. Try again.';
}
