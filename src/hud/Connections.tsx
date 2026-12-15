import { useState, type FormEvent } from 'react';
import { SUGGESTED, type Connection } from '../connections';
import { Panel } from './charts';

/** Which built-in services have a key set on the server. Null until the server has answered. */
export interface Status {
  claude: boolean;
  elevenlabs: boolean;
  fish: boolean;
  library: boolean;
  spotify: boolean;
}

const BUILT_IN: Array<[keyof Status, string, string]> = [
  ['claude', 'Claude', 'Thinking'],
  ['elevenlabs', 'ElevenLabs', 'Hearing and voice'],
  ['fish', 'Fish Audio', 'Second voice, optional'],
  ['library', 'Your records', 'Fitness sheet, synced by Claude'],
];

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

export function Connections({
  demo,
  status,
  list,
  spotifyConnected,
  onConnectSpotify,
  onAdd,
  onRemove,
}: {
  demo: boolean;
  status: Status | null;
  list: Connection[];
  /** True once he has signed in to Spotify, false when he has not, null while unknown. */
  spotifyConnected: boolean | null;
  onConnectSpotify(): void;
  /** Returns what is wrong, or null once the connection is added. */
  onAdd(input: { name: string; url: string; token?: string }): string | null;
  onRemove(name: string): void;
}) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = onAdd({ name, url, token });
    setError(problem ?? '');
    if (problem) return;
    setName('');
    setUrl('');
    setToken('');
  };

  return (
    <>
      <Panel title="Built in" className="fit">
        <ul className="conn-list">
          {BUILT_IN.map(([key, label, role]) => {
            const on = status?.[key];
            return (
              <li key={key}>
                <div>
                  <b>{label}</b>
                  <span>{role}</span>
                </div>
                <em className={on ? 'ok' : on === false ? 'warn' : ''}>
                  {on === undefined ? (demo ? 'Not checked in demo' : 'Checking') : on ? 'Connected' : 'Needs its key'}
                </em>
              </li>
            );
          })}
          <li>
            <div>
              <b>Spotify</b>
              <span>Music: what is playing, play, pause and skip</span>
            </div>
            {spotifyConnected ? (
              <em className="ok">Connected</em>
            ) : status?.spotify ? (
              <button type="button" onClick={onConnectSpotify}>
                Connect
              </button>
            ) : (
              <em className={status ? 'warn' : ''}>{status ? 'Needs its keys' : demo ? 'Not checked in demo' : 'Checking'}</em>
            )}
          </li>
        </ul>
        <p className="hint">Keys for these are set on the server, never in this page.</p>
      </Panel>

      <Panel title="Yours" className="grow">
        {list.length === 0 ? (
          <p className="hint">Nothing added yet.</p>
        ) : (
          <ul className="conn-list">
            {list.map((connection) => (
              <li key={connection.name}>
                <div>
                  <b>{connection.name}</b>
                  <span>{host(connection.url)}</span>
                </div>
                <button type="button" onClick={() => onRemove(connection.name)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="kv gap">Add a connection</p>
        <div className="chips">
          {SUGGESTED.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className={name === suggestion ? 'on' : ''}
              disabled={list.some((c) => c.name.toLowerCase() === suggestion.toLowerCase())}
              onClick={() => setName(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>
        <form className="conn-form" onSubmit={submit}>
          <label className="field">
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Strava" spellCheck={false} />
          </label>
          <label className="field">
            Server address
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" spellCheck={false} />
          </label>
          <label className="field">
            Access token, if it needs one
            <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          {error && <p className="hint warn">{error}</p>}
          <button type="submit">Add</button>
        </form>
        <p className="hint">
          Atlas reaches each one through its MCP server and can use it while it answers. A token stays in this browser and is sent only with your questions.
        </p>
      </Panel>
    </>
  );
}
