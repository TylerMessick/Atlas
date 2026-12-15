import type { Msg } from './brain';
import type { Ears, EarsHandlers } from './ears';
import { SILENCE_SECS } from './timing';

/**
 * Demo mode (?demo in the address): a scripted conversation with no network,
 * no microphone and no sound, so the dashboard can be seen moving before any
 * keys are set. Everything here is simulated and the page says so.
 */
const SCRIPT: Array<[string, string]> = [
  [
    'Atlas, what should I hit first tonight?',
    'The reading. It is due first and it is the shortest. Problem set second, then the essay outline. <visual>{"type":"timeline","title":"Tonight","steps":[{"time":"7:30","label":"Reading"},{"time":"8:15","label":"Problem set"},{"time":"9:15","label":"Essay outline"},{"time":"9:45","label":"Lights out"}]}</visual>',
  ],
  [
    'Teach me containment, then quiz me.',
    'Containment was the plan to stop Soviet influence from spreading, not to roll it back. <visual>{"type":"quiz","title":"Containment","questions":[{"question":"Who laid out containment in the 1946 Long Telegram?","options":["Dean Acheson","George Kennan","George Marshall"],"answer":1,"why":"Kennan sent it from Moscow in February 1946."},{"question":"What did containment aim to do to Soviet influence?","options":["Roll it back","Stop it spreading","Ignore it"],"answer":1,"why":"It meant holding the line, not rolling it back."},{"question":"Which 1947 doctrine pledged aid to countries resisting communism?","options":["Truman Doctrine","Monroe Doctrine","Nixon Doctrine"],"answer":0,"why":"Truman announced it in March 1947, for Greece and Turkey."}]}</visual>',
  ],
  [
    'Give me fifty minutes for the problem set.',
    'Fifty minutes, starting now. <visual>{"type":"timer","title":"Problem set","minutes":50}</visual>',
  ],
  [
    'Drill me on a few French verbs.',
    'Three to start. Tap to turn each one over. <visual>{"type":"flashcards","title":"French verbs","cards":[{"front":"aller","back":"to go"},{"front":"venir","back":"to come"},{"front":"pouvoir","back":"to be able to"}]}</visual>',
  ],
  [
    'I am twelve days into a thirty day push-up streak.',
    'Eighteen to go. You are two fifths of the way. <visual>{"type":"progress","title":"Push-up streak","value":12,"target":30,"unit":"days"}</visual>',
  ],
  [
    'Should I lift or run tomorrow morning?',
    'Your call. Both fit before class. <visual>{"type":"choices","title":"Tomorrow morning","prompt":"Which one?","options":["Lift","Run","Both, short"]}</visual>',
  ],
  [
    'Compare running before class against after dinner.',
    'Before class wins if you are asleep by ten. After dinner is easier to keep. <visual>{"type":"compare","title":"When to run","columns":["Before class","After dinner"],"rows":[{"label":"Energy","values":["Fresh","Spent"]},{"label":"Risk","values":["Needs an early night","Gets bumped"]},{"label":"Recovery","values":["All day","Overnight"]}]}</visual>',
  ],
  [
    'My five K is twenty four ten and I want twenty two flat.',
    'Two minutes ten to find. That is about twenty six seconds a kilometer. <visual>{"type":"stats","title":"Five K","stats":[{"value":"24:10","label":"now"},{"value":"22:00","label":"goal"},{"value":"2:10","label":"to cut"}]}</visual>',
  ],
  [
    'What is the French for a meeting?',
    'Un rendez-vous. It also covers an appointment. <visual>{"type":"note","title":"le rendez-vous","body":"A meeting or an appointment.","example":"J\'ai un rendez-vous à neuf heures."}</visual>',
  ],
  [
    'Hold three app ideas for me. Trail app, habit tracker, drone builder.',
    'Held. Which one gets the first weekend? <visual>{"type":"list","title":"App ideas","items":["Trail app","Habit tracker","Drone builder"]}</visual>',
  ],
];

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const id = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(id);
      resolve();
    });
  });

/** Synthetic levels (0 to 1) so the waveforms and the globe have something to draw. */
export const demoLevels = { mic: 0, voice: 0 };

export function demoEars(handlers: EarsHandlers, isBusy: () => boolean): Ears {
  const stop = new AbortController();
  void (async () => {
    for (let i = 0; !stop.signal.aborted; i += 1) {
      const said = SCRIPT[i % SCRIPT.length][0];
      await wait(1400, stop.signal);
      const words = said.split(' ');
      for (let w = 1; w <= words.length && !stop.signal.aborted; w += 1) {
        demoLevels.mic = 0.35 + Math.random() * 0.5;
        handlers.onPartial(words.slice(0, w).join(' '));
        await wait(170, stop.signal);
      }
      demoLevels.mic = 0;
      await wait(SILENCE_SECS * 1000, stop.signal);
      if (stop.signal.aborted) break;
      handlers.onCommitted(said);
      await wait(400, stop.signal);
      while (isBusy() && !stop.signal.aborted) await wait(200, stop.signal);
    }
  })();
  return { close: () => stop.abort(), track: () => null };
}

export async function demoReply(messages: Msg[], onDelta: (t: string) => void, signal: AbortSignal): Promise<string> {
  const asked = messages[messages.length - 1]?.content ?? '';
  // A tap on a card arrives as a turn that starts with (screen); the demo has one stock answer for those.
  const reply = asked.startsWith('(screen)') ? 'Great job. Say the word for a harder set.' : (SCRIPT.find(([q]) => q === asked)?.[1] ?? 'This is the demo, so I only replay a script. With your keys in, I answer for real.');
  await wait(90 + Math.random() * 100, signal);
  let full = '';
  for (const word of reply.split(' ')) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    full += `${word} `;
    onDelta(`${word} `);
    await wait(10, signal);
  }
  return full;
}

export async function demoAudio(text: string, signal: AbortSignal): Promise<Blob> {
  await wait(60 + Math.random() * 200, signal);
  return new Blob([text]);
}

/** "Plays" a clip by waiting as long as the words would take to say, moving the voice level meanwhile. */
export async function demoPlay(blob: Blob, signal: AbortSignal): Promise<void> {
  const text = await blob.text();
  const until = performance.now() + text.length * 58;
  while (performance.now() < until && !signal.aborted) {
    demoLevels.voice = 0.3 + Math.random() * 0.6;
    await wait(70, signal);
  }
  demoLevels.voice = 0;
}
