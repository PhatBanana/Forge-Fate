import type { Zone } from './zones';

export const guardsAgainst = (zone: Zone, id: string): boolean =>
  !!zone.guardians && zone.guardians.by !== id && !zone.guardians.spared.includes(id);
