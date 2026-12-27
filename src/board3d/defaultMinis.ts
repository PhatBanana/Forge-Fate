import { creatureOf } from '../data/monsters';

export interface DefaultMini {
  url: string;
  /** Seconds into the first clip when the source bundles its poses in one take. */
  pose?: number;
}

const urls = import.meta.glob<string>('./assets/mini-*.glb', { eager: true, import: 'default', query: '?url' });

const model = (name: string, pose?: number): DefaultMini => ({ url: urls['./assets/mini-' + name + '.glb'], pose });

const goblin = model('goblin');
const veteran = model('veteran');
const defaults: Readonly<Record<string, DefaultMini>> = {
  cultist: model('cultist', 0.5),
  ghoul: model('ghoul', 0.5),
  goblin,
  'goblin-minion': goblin,
  'goblin-warrior': goblin,
  knight: model('knight'),
  lizardfolk: model('lizardfolk'),
  ogre: model('ogre'),
  skeleton: model('skeleton'),
  treant: model('treant', 0.5),
  troll: model('troll', 0.5),
  veteran,
  'warrior-veteran': veteran,
  wolf: model('wolf'),
  zombie: model('zombie'),
};

/** The same SRD creature uses the same asset in either ruleset. */
export function defaultMiniOf(monsterId: string | undefined): DefaultMini | undefined {
  if (!monsterId) return;
  const id = creatureOf(monsterId);
  if (Object.hasOwn(defaults, id)) return defaults[id];
}
