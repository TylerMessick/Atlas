import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { Panel } from './charts';

interface Playing {
  title: string;
  artist: string;
  album: string;
  /** Address of the cover picture, or '' when Spotify has none. */
  art?: string;
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
  device: string;
}

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

/** What Spotify is playing, with the basic controls. Shows nothing until Spotify is connected and something is on. */
export function Music({ active, refreshKey, onError }: { active: boolean; refreshKey: number; onError(message: string): void }) {
  const [playing, setPlaying] = useState<Playing | null>(null);

  const load = useCallback(() => {
    if (!active || document.hidden) return;
    apiFetch('/api/spotify')
      .then((response) => response.json())
      .then((data: { playing?: Playing | null }) => setPlaying(data.playing ?? null))
      .catch(() => {
        // A failed check leaves the last known track on screen; the next check tries again.
      });
  }, [active]);

  useEffect(() => {
    if (!active) return setPlaying(null);
    load();
    const id = window.setInterval(load, 8000);
    return () => window.clearInterval(id);
  }, [active, load, refreshKey]);

  // Move the progress on between checks so the bar does not jump.
  const moving = Boolean(playing?.isPlaying);
  useEffect(() => {
    if (!moving) return;
    const id = window.setInterval(
      () => setPlaying((now) => (now && now.isPlaying ? { ...now, progressMs: Math.min(now.durationMs, now.progressMs + 1000) } : now)),
      1000,
    );
    return () => window.clearInterval(id);
  }, [moving]);

  if (!playing) return null;
  const act = (action: string) =>
    apiFetch('/api/spotify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) })
      .then(() => window.setTimeout(load, 600))
      .catch((error) => onError(error instanceof Error ? error.message : String(error)));

  return (
    <Panel title="Now playing" className="card music">
      <div className="now">
        {playing.art && <img className="cover" src={playing.art} alt={playing.album ? `Cover of ${playing.album}` : ''} width={64} height={64} referrerPolicy="no-referrer" />}
        <div>
          <p className="g-note">{playing.title}</p>
          <p className="artist">{playing.artist}</p>
        </div>
      </div>
      <span className="track">
        <span className="fill" style={{ width: `${playing.durationMs ? (playing.progressMs / playing.durationMs) * 100 : 0}%` }} />
      </span>
      <p className="times">
        <span>
          {clock(playing.progressMs)} of {clock(playing.durationMs)}
        </span>
        <span>{playing.device}</span>
      </p>
      <div className="row">
        <button type="button" onClick={() => act('previous')}>
          Back
        </button>
        <button type="button" onClick={() => act(playing.isPlaying ? 'pause' : 'play')}>
          {playing.isPlaying ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={() => act('next')}>
          Skip
        </button>
      </div>
    </Panel>
  );
}
