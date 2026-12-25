import { useRef, useState } from 'react';
import type { SlabMap } from '../slab';

/**
 * §222: a TaleSpire build, pasted in.
 *
 * `onLay` puts it on the floor that was open when the button was pressed, and
 * answers how many of its floors went in.
 */
export function SlabPanel({ floor, onLay }: { floor: number; onLay: (map: SlabMap, floor: number) => Promise<number> }) {
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);

  const during = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      setNote(await work());
    } catch {
      setNote('That could not be read. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  const bringIn = () =>
    during(async () => {
      if (/^\s*talespire:\/\//i.test(text)) {
        return 'That is a link to a board, and only TaleSpire can open one. Open it there, copy the build as a slab, and paste that.';
      }
      const [{ buildOf, slabSaid }, { loadCatalogue, readSlab }] = await Promise.all([import('../slab'), import('../slabText')]);
      const pieces = await readSlab(text);
      if (!pieces) return 'That is not a TaleSpire slab. Copy the whole text, from the first letter to the last.';
      const map = buildOf(pieces, loadCatalogue());
      if (!map) return 'There is no floor to stand on in that slab.';
      const floors = await onLay(map, floor);
      setText('');
      return slabSaid(map, floors);
    });

  const learn = (files: File[]) =>
    during(async () => {
      const { addCatalogue, readIndex } = await import('../slabText');
      const found = (await Promise.all(files.map((file) => file.text()))).map(readIndex);
      if (!found.some(Boolean)) return "That is not one of TaleSpire's index.json files.";
      const known = addCatalogue(Object.assign({}, ...found));
      return `${known} TaleSpire pieces known on this device. Paste a slab and bring it in.`;
    });

  return (
    <section className="dgn-panel">
      <h2>TaleSpire slab</h2>
      <p className="dgn-note">Paste a slab somebody shared. It takes the place of what is on this floor. Undo brings that back.</p>
      <p className="dgn-note">
        People share them on{' '}
        <a href="https://talestavern.com" target="_blank" rel="noreferrer">
          Tales Tavern
        </a>
        . Each build there has a licence, so read it before you pass the map on.
      </p>
      <textarea
        className="dgn-slab"
        aria-label="TaleSpire slab text"
        placeholder="H4sIAAAAAAAA…"
        rows={3}
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn btn-sm dgn-wide" disabled={busy || !text.trim()} onClick={() => void bringIn()}>
        Bring it in
      </button>
      <details>
        <summary>Doors, furniture and upper floors</summary>
        <p className="dgn-note">
          A slab does not say what its pieces are. TaleSpire keeps that in a file named index.json, one in each folder
          inside Taleweaver, where the game is installed. Choose them once and this device remembers.
        </p>
        <input
          ref={chooser}
          type="file"
          accept=".json,application/json"
          multiple
          hidden
          aria-label="Choose TaleSpire index files"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) void learn(files);
          }}
        />
        <button className="btn btn-sm dgn-wide" disabled={busy} onClick={() => chooser.current?.click()}>
          Choose index.json
        </button>
      </details>
      {note && (
        <p className="dgn-note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}
