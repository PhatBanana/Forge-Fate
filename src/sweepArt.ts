import { ART_KEY } from './mapArt';
import { FILE, SOURCE } from './miniSource';
import { exportAll, remove } from './persist';

/**
 * Throw away unused map art, portraits, and imported models. Run once at start-up, when no
 * undo is holding on to one: a picture is in use if its id is written
 * anywhere else in the store.
 */
export async function sweepArt(): Promise<void> {
  const { data } = await exportAll();
  const pictures = Object.keys(data).filter((key) => key.startsWith(ART_KEY) || key.startsWith(SOURCE));
  const references = Object.entries(data).filter(([key]) =>
    !key.startsWith(ART_KEY) && !key.startsWith(SOURCE) && !key.startsWith(FILE),
  );
  const files = new Set<string>();
  for (const key of pictures) {
    const id = key.slice(key.startsWith(SOURCE) ? SOURCE.length : ART_KEY.length);
    if (!references.some(([, value]) => value.includes(id))) remove(key);
    else if (key.startsWith(SOURCE)) {
      const file = data[key].slice(0, 20);
      if (/^[0-9a-f]{20}$/.test(file)) files.add(FILE + file);
    }
  }
  for (const key of Object.keys(data)) {
    if (key.startsWith(FILE) && !files.has(key)) remove(key);
  }
}
