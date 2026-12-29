import { useRef, useState } from 'react';
import type { DungeonMapFields } from '../dungeons';
import type { SlabMap, SlabPart } from '../slab';
import type { SlabOut } from '../slabWrite';

/**
 * §222: a TaleSpire build, pasted in.
 *
 * `onLay` puts it on the floor that was open when the button was pressed, and
 * answers how many of its floors went in.
 *
 * §271: a build too big for one slab is shared as several. They are listed
 * here, each is told where it goes, and they are laid as one build. The list
 * stays afterwards, so a part in the wrong place is one Undo and one number.
 *
 * §272: and the map the other way, out of `map`, as slabs to paste there.
 */
type Part = SlabPart & { across: number; down: number };

/** Slabs pasted together. The text of every one starts with the same four letters. */
const apart = (text: string): string[] =>
  text.split(/(?<![\w+/=])(?=H4sI)/).filter((one) => /[^\s`]/.test(one));

const PLACE = [['x', 'Across'], ['y', 'Down'], ['up', 'Up']] as const;

interface Props {
  map: DungeonMapFields;
  floor: number;
  onLay: (map: SlabMap, floor: number) => Promise<number>;
}

export function SlabPanel({ map: draft, floor, onLay }: Props) {
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [parts, setParts] = useState<Part[]>([]);
  const [sent, setSent] = useState<{ of: DungeonMapFields; slabs: SlabOut[] } | null>(null);
  // A brush stroke later they are slabs of a map that is no longer there.
  const made = sent?.of === draft ? sent.slabs : [];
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

  /** What is listed, and what is pasted after it. Or what is wrong with that. */
  const withPasted = async (): Promise<Part[] | string> => {
    const [{ sizesOf }, { loadCatalogue, readSlab }] = await Promise.all([import('../slab'), import('../slabText')]);
    if (/^\s*talespire:\/\//i.test(text)) {
      return 'That is a link to a board, and only TaleSpire can open one. Open it there, copy the build as a slab, and paste that.';
    }
    const read = await Promise.all(apart(text).map(readSlab));
    const bad = read.indexOf(null);
    if (bad >= 0) {
      return `${read.length > 1 ? `Slab ${bad + 1} of those` : 'That'} is not a TaleSpire slab. Copy the whole text, from the first letter to the last.`;
    }
    const fresh = read as Exclude<(typeof read)[number], null>[];
    const sizes = sizesOf([...parts.map((part) => part.pieces), ...fresh], loadCatalogue());
    // An index.json chosen since the first of them can change what they measure.
    const all = parts.map((part, i) => ({ ...part, ...sizes[i] }));
    fresh.forEach((pieces, i) => {
      const last = all.at(-1);
      all.push({ pieces, ...sizes[parts.length + i], x: last ? last.x + last.across : 0, y: last?.y ?? 0, up: last?.up ?? 0 });
    });
    return all;
  };

  const addPart = () =>
    during(async () => {
      const all = await withPasted();
      if (typeof all === 'string') return all;
      setParts(all);
      setText('');
      return 'Paste the next part, or say where each one goes and bring them in.';
    });

  const bringIn = () =>
    during(async () => {
      const all = await withPasted();
      if (typeof all === 'string') return all;
      const [{ joined, slabSaid }, { loadCatalogue }] = await Promise.all([import('../slab'), import('../slabText')]);
      const map = joined(all, loadCatalogue());
      if (!map) return `There is no floor to stand on in ${all.length > 1 ? 'those slabs' : 'that slab'}.`;
      const floors = await onLay(map, floor);
      setText('');
      if (all.length === 1) {
        setParts([]);
        return slabSaid(map, floors);
      }
      setParts(all);
      return `${slabSaid(map, floors)} If a part is in the wrong place, press Undo, change its numbers and bring them in again.`;
    });

  const move = (at: number, by: Partial<Part>) =>
    setParts((all) => all.map((part, i) => (i === at ? { ...part, ...by } : part)));
  const whole = {
    across: Math.max(1, ...parts.map((part) => part.x + part.across)),
    down: Math.max(1, ...parts.map((part) => part.y + part.down)),
  };

  /** Puts one on the clipboard, or says to do it by hand. */
  const copy = async (one: SlabOut, name: string): Promise<string> => {
    try {
      await navigator.clipboard.writeText(one.text);
      return `${name} is copied. In TaleSpire, press Ctrl and V while building.`;
    } catch {
      return `This browser would not copy it. Select the text of ${name.toLowerCase()} below and copy that.`;
    }
  };

  const sendOut = () =>
    during(async () => {
      const [{ slabsOf, slabsSaid }, { loadCatalogue }] = await Promise.all([import('../slabWrite'), import('../slabText')]);
      const known = loadCatalogue();
      if (!Object.keys(known).length) return "Choose TaleSpire's index.json first, further down. It says which pieces there are to build with.";
      const out = await slabsOf(draft, known);
      if (!out?.slabs.length) return 'Those index.json files have no floor to build with. Choose the ones of the other folders too.';
      const slabs = out.slabs.map((one) => ({ ...one, text: `\`\`\`${one.text}\`\`\`` }));
      setSent({ of: draft, slabs });
      const said = slabsSaid(out, draft);
      return slabs.length === 1 ? `${said} ${await copy(slabs[0], 'The slab')}` : said;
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
        A big build is shared as several slabs. Add them one by one, or paste them all together with a new line between.
      </p>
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
      {parts.length > 0 && (
        <>
          <svg
            className="dgn-parts"
            role="img"
            aria-label={`${parts.length} parts, ${whole.across} by ${whole.down} squares in all`}
            viewBox={`-1 -1 ${whole.across + 2} ${whole.down + 2}`}
          >
            {parts.map((part, i) => (
              <g key={i}>
                <rect x={part.x} y={part.y} width={part.across} height={part.down} />
                <text x={part.x + part.across / 2} y={part.y + part.down / 2} fontSize={Math.max(whole.across, whole.down) / 10}>
                  {i + 1}
                </text>
              </g>
            ))}
          </svg>
          <ol className="dgn-part-list">
            {parts.map((part, i) => (
              <li key={i}>
                <span>
                  Part {i + 1}, {part.across} by {part.down}
                </span>
                {PLACE.map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      min={0}
                      step={key === 'up' ? 0.5 : 1}
                      aria-label={`Part ${i + 1}, squares ${label.toLowerCase()}`}
                      value={part[key]}
                      onChange={(e) => move(i, { [key]: Math.max(0, key === 'up' ? Number(e.target.value) : Math.round(Number(e.target.value))) })}
                    />
                  </label>
                ))}
                <button className="btn btn-sm" aria-label={`Take out part ${i + 1}`} onClick={() => setParts((all) => all.filter((_, n) => n !== i))}>
                  ✕
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      <button className="btn btn-sm dgn-wide" disabled={busy || !(text.trim() || parts.length)} onClick={() => void bringIn()}>
        {parts.length ? 'Bring them in' : 'Bring it in'}
      </button>
      <button className="btn btn-sm dgn-wide" disabled={busy || !text.trim()} onClick={() => void addPart()}>
        Add as one part of a bigger build
      </button>
      <h3>This map in TaleSpire</h3>
      <p className="dgn-note">
        Makes a slab of the whole map, every floor of it, out of the pieces in your own TaleSpire. It needs the
        index.json files below.
      </p>
      <button className="btn btn-sm dgn-wide" disabled={busy} onClick={() => void sendOut()}>
        Copy this map as a slab
      </button>
      {made.length > 0 && (
        <ol className="dgn-part-list" aria-label="Slabs to paste into TaleSpire">
          {made.map((one, i) => {
            const name = made.length > 1 ? `Slab ${i + 1}` : 'The slab';
            return (
              <li key={i}>
                <span>
                  {name}, {one.across} by {one.down} squares
                  {made.length > 1 && `. Its far left corner goes ${one.x} across, ${one.y} down and ${one.up} up`}
                </span>
                <textarea className="dgn-slab" aria-label={`Text of ${name.toLowerCase()}`} rows={1} readOnly value={one.text} onFocus={(e) => e.target.select()} />
                <button className="btn btn-sm" disabled={busy} aria-label={`Copy ${name.toLowerCase()}`} onClick={() => void during(() => copy(one, name))}>
                  Copy
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <details>
        <summary>Doors, furniture and upper floors</summary>
        <p className="dgn-note">
          A slab does not say what its pieces are. TaleSpire keeps that in a file named index.json, one in each folder
          inside Taleweaver, where the game is installed. Choose them once to identify furniture, traps, webbing,
          and other pieces.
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
