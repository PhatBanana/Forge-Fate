import { loadDungeons } from './dungeons';
import { addCorridorPath } from './engine/dungeon';
import type { DungeonLayout, Room } from './engine/dungeon';
import type { SavedDungeon } from './dungeons';

function layout(rooms: Omit<Room, 'id'>[], passages: [number, number][]): DungeonLayout {
  const plan: DungeonLayout = {
    rooms: rooms.map((room, index) => ({ ...room, id: index + 1 })),
    corridors: [],
    doors: [],
  };
  const center = ({ x, y, w, h }: Room) => ({ x: x + Math.floor(w / 2), y: y + Math.floor(h / 2) });
  return passages.reduce(
    (current, [from, to]) => addCorridorPath(current, center(plan.rooms[from]), center(plan.rooms[to])),
    plan,
  );
}

export const STARTER_DUNGEONS: SavedDungeon[] = [
  {
    id: 'starter:lantern-inn', name: 'Lantern Inn', savedAt: 0,
    map: {
      mapSeed: 'lantern-inn', mapSize: 'small', mapRooms: 3,
      layout: layout([
        { x: 2, y: 4, w: 8, h: 8 },
        { x: 13, y: 4, w: 6, h: 5 },
        { x: 13, y: 12, w: 6, h: 4 },
      ], [[0, 1], [1, 2]]),
      terrain: { '4,6': 'table', '4,7': 'bench', '7,5': 'table', '8,5': 'bench', '14,5': 'barrel', '17,5': 'crates', '17,14': 'bed' },
      lights: [{ at: { x: 5, y: 5 }, label: 'Hearth', bright: 20, dim: 20 }],
    },
  },
  {
    id: 'starter:sunken-vault', name: 'Sunken Vault', savedAt: 0,
    map: {
      mapSeed: 'sunken-vault', mapSize: 'medium', mapRooms: 4,
      layout: layout([
        { x: 2, y: 8, w: 5, h: 6 },
        { x: 10, y: 7, w: 8, h: 8 },
        { x: 21, y: 3, w: 6, h: 5 },
        { x: 21, y: 14, w: 6, h: 6 },
      ], [[0, 1], [1, 2], [1, 3]]),
      terrain: { '12,9': 'water', '13,9': 'water', '12,10': 'water', '13,10': 'water', '16,12': 'rubble', '24,4': 'altar', '25,18': 'chest' },
      lights: [{ at: { x: 23, y: 4 }, label: 'Votive brazier', bright: 10, dim: 15 }],
    },
  },
  {
    id: 'starter:ashgate-ruins', name: 'Ashgate Ruins', savedAt: 0,
    map: {
      mapSeed: 'ashgate-ruins', mapSize: 'medium', mapRooms: 3,
      layout: layout([
        { x: 2, y: 10, w: 5, h: 5 },
        { x: 10, y: 6, w: 11, h: 11 },
        { x: 24, y: 9, w: 6, h: 7 },
      ], [[0, 1], [1, 2]]),
      terrain: { '3,11': 'cart', '11,7': 'tree', '13,8': 'grass', '14,8': 'grass', '14,12': 'well', '18,10': 'pillar', '19,14': 'rubble', '27,14': 'statue' },
    },
  },
];

export function availableDungeons(): SavedDungeon[] {
  return [...loadDungeons(), ...STARTER_DUNGEONS];
}
