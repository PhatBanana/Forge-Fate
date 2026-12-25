import { hydrateCampaigns, loadCampaigns, saveCampaigns } from './campaign';
import type { Campaign, CampaignFile } from './campaign';
import { hydrateDungeons, loadDungeons, saveDungeons } from './dungeons';
import type { SavedDungeon } from './dungeons';
import { hydrateEncounters, loadEncounters, saveEncounters } from './encounters';
import type { SavedEncounter } from './encounters';
import { hydrateFaces, loadFaces, saveFaces } from './faces';
import type { Faces } from './faces';
import { hydrateHouseRules, loadHouseRules, saveHouseRules } from './houseRules';
import type { HouseRules } from './houseRules';

/**
 * §177: what a DM keeps beside the table - campaigns, prepared places and
 * fights, and how this table plays.
 *
 * Picking one up adds to the drawers already on this device. A roster is one
 * table's and is replaced; a drawer may hold another table's dungeons too, and
 * nobody picking up one table means to throw those away.
 */
export interface Shelf {
  campaigns: CampaignFile;
  dungeons: SavedDungeon[];
  encounters: SavedEncounter[];
  houseRules: HouseRules;
  /** §216: which picture each kind of monster wears. */
  faces: Faces;
}

export const takeShelf = (): Shelf => ({
  campaigns: loadCampaigns(),
  dungeons: loadDungeons(),
  encounters: loadEncounters(),
  houseRules: loadHouseRules(),
  faces: loadFaces(),
});

/** Off the wire, or undefined for a copy kept before there was a shelf. */
export function readShelf(raw: unknown): Shelf | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { campaigns, dungeons, encounters, houseRules, faces } = raw as Record<string, unknown>;
  return {
    campaigns: hydrateCampaigns(campaigns),
    dungeons: hydrateDungeons({ dungeons }),
    encounters: hydrateEncounters({ encounters }),
    houseRules: hydrateHouseRules(houseRules),
    faces: hydrateFaces(faces),
  };
}

/** Both lists, and of two with one id the later. A tie goes to the kept one. */
function merged<T extends { id: string }>(mine: T[], kept: T[], when: (one: T) => number): T[] {
  const out = new Map(mine.map((one) => [one.id, one]));
  for (const one of kept) {
    const own = out.get(one.id);
    if (!own || when(one) >= when(own)) out.set(one.id, one);
  }
  return [...out.values()];
}

/** A campaign has no "last changed", but it has a dated chronicle and journal. */
const lastWritten = ({ createdAt, chronicle, fallen = [], journal = [] }: Campaign): number =>
  Math.max(createdAt, ...[...chronicle, ...fallen, ...journal].map((one) => one.at));

export function addShelf({ campaigns, dungeons, encounters, houseRules, faces }: Shelf): void {
  const mine = loadCampaigns();
  const activeId = campaigns.activeId ?? mine.activeId;
  saveCampaigns({
    campaigns: merged(mine.campaigns, campaigns.campaigns, lastWritten),
    ...(activeId ? { activeId } : {}),
  });
  saveDungeons(merged(loadDungeons(), dungeons, (d) => d.savedAt));
  saveEncounters(merged(loadEncounters(), encounters, (e) => e.savedAt));
  saveHouseRules(houseRules);
  saveFaces({ ...loadFaces(), ...faces });
}
