import type { Token } from './DungeonMap';

/**
 * §79: what a canvas cannot say, said beside it: who stands where and who is
 * down, from the same tokens the pixels are drawn from.
 */
export const boardSummary = (tokens: Token[]): string =>
  tokens.length === 0
    ? 'Nobody on the map yet.'
    : tokens
        .map((t) => `${t.title ?? t.label} at column ${t.at.x + 1}, row ${t.at.y + 1}${t.down ? ', down' : ''}`)
        .join('; ');
