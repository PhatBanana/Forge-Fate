import { useEffect, useRef, useState } from 'react';
import { miniKey, setFace, useFaces } from '../faces';
import { isPlain, paintMini, readMini, turnMini } from '../miniModel';
import { miniSource, saveMini, turnSource } from '../miniSource';

/**
 * §274: the miniature that a kind of monster, or one character, stands on the
 * 3D board as, from a file of the DM's own.
 */
export function MiniFile({ id, name, every }: { id: string; name: string; every?: boolean }) {
  const key = miniKey(id);
  const faceOf = useFaces();
  const faceId = faceOf.idOf(key);
  const src = faceOf(key);
  const source = miniSource(faceId);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [compactOnly, setCompactOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [look, setLook] = useState<{ of: string | undefined; picture: string | null } | null>(null);

  // The 3D library is fetched for a file, or for a mini to look at. Not before.
  useEffect(() => {
    let gone = false;
    if (src) {
      import('../miniFile')
        .then(async ({ drawSourceModel, drawMini }) => {
          if (gone) return;
          const full = faceId && await drawSourceModel(faceId).catch(() => null);
          if (!gone) setLook({ of: faceId, picture: full || drawMini(src) });
        })
        .catch(() => {}); // no 3D here: the buttons still work
    }
    return () => {
      gone = true;
    };
  }, [faceId, src]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const { importMini } = await import('../miniFile');
      const { compact, source } = await importMini(file.name, await file.arrayBuffer());
      saveMini(key, compact, source);
      setCompactOnly(!source);
    } catch (why) {
      setError(why instanceof Error ? why.message : 'That file would not open.');
    }
    setBusy(false);
    // Cleared so choosing the same file twice fires a change both times.
    if (input.current) input.current.value = '';
  };

  const picture = src && look && look.of === faceId ? look.picture : null;
  const shape = src ? readMini(src) : null;
  const paint =
    shape && (source?.bare ?? isPlain(shape))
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
            accept=".glb,.gltf,.stl,.obj,.ply"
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
                disabled={busy}
                onClick={() => saveMini(key, turnMini(src, 'turn'), source && turnSource(source, 'turn'))}
              >
                Turn
              </button>
              <button
                className="btn btn-sm"
                title="A quarter turn forward, for one that came in lying down"
                disabled={busy}
                onClick={() => saveMini(key, turnMini(src, 'tip'), source && turnSource(source, 'tip'))}
              >
                Tip
              </button>
              {paint && (
                <input
                  key={paint}
                  type="color"
                  disabled={busy}
                  aria-label={`Colour of ${name}'s mini`}
                  title="This file has no colours of its own. Choose one."
                  defaultValue={paint}
                  // The browser's own `change`, which comes once, when the chooser closes. React's
                  // comes for every shade passed over, and each would be kept and sent to the phones.
                  ref={(chooser) => {
                    const done = () => {
                      if (!chooser) return;
                      const colour = chooser.value;
                      saveMini(key, paintMini(src, colour), source && { ...source, colour });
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
              <button className="btn btn-sm" disabled={busy} onClick={() => {
                setFace(key, null);
                setCompactOnly(false);
              }}>
                Remove mini
              </button>
            </>
          )}
        </div>
        {error ? (
          <p className="is-down" role="alert">{error}</p>
        ) : (
          <p className="muted">
            {src
              ? source
                ? 'Original model on this device. Players see a compact copy.'
                : compactOnly
                  ? 'This model exceeds the full-detail limit. Using the compact copy.'
                  : 'Compact model.'
              : 'Choose a GLB, STL, OBJ, PLY or self-contained glTF. Use GLB for textures.'}
          </p>
        )}
      </div>
    </div>
  );
}
