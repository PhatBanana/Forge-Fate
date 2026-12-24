import { read, write } from './persist';

/**
 * §193: the marks this screen has already dealt with, by id. A phone says a
 * mark again until it is told it was heard, and a mark made twice is two
 * wounds. Kept through a reload, since that is when one is said twice.
 */
export interface HeardMarks {
  has(id: string): boolean;
  add(id: string): void;
}

const KEY = 'dnd-forge:heard-marks:v1';
/** Many times what a table can have on its way at once. */
const MOST = 500;

export function heardMarks(): HeardMarks {
  let ids: string[] = [];
  try {
    const was: unknown = JSON.parse(read(KEY) ?? '[]');
    if (Array.isArray(was)) ids = was.filter((id) => typeof id === 'string');
  } catch {
    // Unreadable is none.
  }
  return {
    has: (id) => ids.includes(id),
    add: (id) => {
      ids = [...ids, id].slice(-MOST);
      write(KEY, JSON.stringify(ids));
    },
  };
}
