import { useEffect, useRef, useState } from 'react';
import { miniKey, setFace, useFaces } from '../faces';
import { isPlain, paintMini, readMini, turnMini } from '../miniModel';

/**
 * §274: the miniature that a kind of monster, or one character, stands on the
 * 3D board as, from a file of the DM's own.
 */
export function MiniFile({ id, name, every }: { id: string; name: string; every?: boolean }) {
  const key = miniKey(id);
  const src = useFaces()(key);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [look, setLook] = useState<{ of: string; picture: string | null } | null>(null);

  // The 3D library is fetched for a file, or for a mini to look at. Not before.
  useEffect(() => {
    let gone = false;
    if (src) {
      import('../miniFile')
        .then(({ drawMini }) => {
          if (!gone) setLook({ of: src, picture: drawMini(src) });
        })
        .catch(() => {}); // no 3D here: the buttons still work
    }
    return () => {
      gone = true;
    };
  }, [src]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const { openMini } = await import('../miniFile');
      setFace(key, await openMini(file.name, await file.arrayBuffer()));
    } catch (why) {
      setError(why instanceof Error ? why.message : 'That file would not open.');
    }
    setBusy(false);
    // Cleared so choosing the same file twice fires a change both times.
    if (input.current) input.current.value = '';
  };

  const picture = src && look?.of === src ? look.picture : null;
  const shape = src ? readMini(src) : null;
  const paint =
    shape && isPlain(shape)
      ? `#${[...shape.rgb.subarray(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
      : null;

  return (
    <div className="mon-face mon-mini">
      {picture && <img src={picture} alt="" />}
      <div>
        <div className="btn-row">
          <input
            ref={input}
            type="file"
            accept=".glb,.stl"
            hidden
            aria-label={`Choose a mini for ${name}`}
            onChange={(e) => void choose(e.target.files?.[0])}
          />
          <button className="btn btn-sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Opening…' : src ? 'Replace mini' : 'Add a 3D mini'}
          </button>
          {src && (
            <>
              <button
                className="btn btn-sm"
                title="A quarter turn on the spot"
                onClick={() => setFace(key, turnMini(src, 'turn'))}
              >
                Turn
              </button>
              <button
                className="btn btn-sm"
                title="A quarter turn forward, for one that came in lying down"
                onClick={() => setFace(key, turnMini(src, 'tip'))}
              >
                Tip
              </button>
              {paint && (
                <input
                  key={paint}
                  type="color"
                  aria-label={`Colour of ${name}'s mini`}
                  title="This file has no colours of its own. Choose one."
                  defaultValue={paint}
                  // The browser's own `change`, which comes once, when the chooser closes. React's
                  // comes for every shade passed over, and each would be kept and sent to the phones.
                  ref={(chooser) => {
                    const done = () => {
                      if (chooser) setFace(key, paintMini(src, chooser.value));
                    };
                    chooser?.addEventListener('change', done);
                    return () => chooser?.removeEventListener('change', done);
                  }}
                />
              )}
              {every && picture && (
                <button
                  className="btn btn-sm"
                  title="Wear it on the flat map too"
                  onClick={() => setFace(id, picture)}
                >
                  Use as picture
                </button>
              )}
              <button className="btn btn-sm" onClick={() => setFace(key, null)}>
                Remove mini
              </button>
            </>
          )}
        </div>
        {error ? (
          <p className="is-down" role="alert">{error}</p>
        ) : (
          <p className="muted">
            A .glb or .stl file, for {every ? `every ${name}` : name} on the 3D board. A smaller copy is
            kept, not the file. Players see it once they can see {every ? 'one' : 'them'} on the map.
          </p>
        )}
      </div>
    </div>
  );
}
