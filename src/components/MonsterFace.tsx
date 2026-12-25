import { useRef, useState } from 'react';
import type { Monster } from '../data/monsters';
import { preparePortrait } from '../engine/portrait';
import { setFace, useFaces } from '../faces';

/** §216: the picture a kind of monster wears, and the buttons to change it. */
export function MonsterFace({ monster }: { monster: Monster }) {
  const src = useFaces()(monster.id);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const made = await preparePortrait(file);
    setBusy(false);
    setError(made.ok ? null : made.error);
    if (made.ok) setFace(monster.id, made.dataUrl);
    // Cleared so choosing the same file twice fires a change both times.
    if (input.current) input.current.value = '';
  };

  return (
    <div className="mon-face">
      {src && <img src={src} alt="" />}
      <div>
        <div className="btn-row">
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            aria-label={`Choose a picture for ${monster.name}`}
            onChange={(e) => void choose(e.target.files?.[0])}
          />
          <button className="btn btn-sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Resizing…' : src ? 'Replace picture' : 'Add a picture'}
          </button>
          {src && (
            <button className="btn btn-sm" onClick={() => setFace(monster.id, null)}>
              Remove
            </button>
          )}
        </div>
        {error ? (
          <p className="is-down" role="alert">{error}</p>
        ) : (
          <p className="muted">
            For every {monster.name}. Players see it once they can see one on the map.
          </p>
        )}
      </div>
    </div>
  );
}
