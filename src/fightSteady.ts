import { noteDice } from './fightDice';
import { appendLog, distanceBetween } from './encounter';
import type { Combatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { hpNow, isStable, setTurnSlot } from './play';
import type { PlayState } from './play';
import { blocksOn, payForCast, spellsFor } from './casting';
import type { Spell } from './data/spells';
import { defaultRng, rollD20 } from './engine/dice';
import type { Rng } from './engine/dice';
import { cannotAct } from './engine/advantage';
import { exhaustionEffect } from './engine/exhaustion';
import { modeOf } from './engine/shove';
import { shutSides, wallOnLine } from './engine/edges';
import { clearLine } from './engine/sight';
import type { SightContext } from './engine/sight';
import { conditionsOf, exhaustionOf, rulesetOf, skillFor } from './fightFacts';
import type { FightView } from './fightFacts';
import { badCheckOn, leaning } from './fightGrapple';
import { silencedAt } from './fightSight';
import { combatantName } from './hitPoints';

/**
 * §231: stopping somebody from dying.
 *
 * An action, from a character beside them. Spare the Dying and a healer's kit
 * need no roll, and without either it is Wisdom (Medicine) against DC 10. The
 * surest one they have is the one used, so nobody is asked which.
 */
export interface Steady {
  held: Combatant & { kind: 'character' };
  way: 'spell' | 'kit' | 'check';
}

const DC = 10;

const sparing = (view: FightView, c: Combatant & { kind: 'character' }, play: PlayState): Spell | undefined => {
  const ctx = view.buildOf(c.rosterId);
  const spell = ctx && spellsFor(ctx, 'action').find((s) => s.id === 'spare-the-dying');
  const silenced = !!c.at && silencedAt(view.encounter, c.at);
  return spell && !blocksOn(ctx, play, spell, silenced).length ? spell : undefined;
};

/** Touch in 2014. 2024 starts at 15 feet and doubles as cantrips grow. */
const spellReach = (view: FightView, c: Combatant & { kind: 'character' }): number => {
  const ctx = view.buildOf(c.rosterId);
  if (ctx?.build.ruleset !== '2024') return 5;
  return 15 * 2 ** [5, 11, 17].filter((level) => ctx.totalLevel >= level).length;
};

/** Everybody down and not yet stable they could see to from here. */
export function steadiesFor(view: FightView, c: Combatant, sight: SightContext): Steady[] {
  if (c.kind !== 'character' || !c.at || cannotAct(conditionsOf(view, c))) return [];
  const at = c.at;
  const playOf = (id: string) => view.roster.entries.find((e) => e.id === id)?.play;
  const hpOf = (id: string, play: PlayState) => hpNow(play, view.buildOf(id)?.hp.total ?? 0);
  const mine = playOf(c.rosterId);
  if (!mine || hpOf(c.rosterId, mine) <= 0) return [];
  const spell = sparing(view, c, mine);
  const kit = view.buildOf(c.rosterId)?.build.gear.some((g) => g.gearId === 'healers-kit' && g.quantity > 0);
  return view.encounter.combatants.flatMap((held): Steady[] => {
    if (held.kind !== 'character' || held.id === c.id || !held.at) return [];
    const play = playOf(held.rosterId);
    if (!play || hpOf(held.rosterId, play) > 0 || isStable(play) || play.deathSaves.failures >= 3) return [];
    const feet = distanceBetween(at, held.at);
    if (!clearLine(sight, at, held.at) || wallOnLine(shutSides(sight.dungeon), at, held.at)) return [];
    if (spell && feet <= spellReach(view, c)) return [{ held, way: 'spell' }];
    return feet <= 5 ? [{ held, way: kit ? 'kit' : 'check' }] : [];
  });
}

/** The action goes whether or not the roll is good enough. */
export function steady(view: FightView, roster: Roster, c: Combatant, { held, way }: Steady, rng: Rng = defaultRng): Roster {
  const entry = c.kind === 'character' && roster.entries.find((e) => e.id === c.rosterId);
  const theirs = roster.entries.find((e) => e.id === held.rosterId);
  if (!entry || !theirs || c.kind !== 'character') return roster;
  const name = combatantName(c, roster);
  const whom = combatantName(held, roster);
  let play = setTurnSlot(entry.play, 'action', true);
  let said = `${name} steadies ${whom} with a healer's kit: stable.`;
  let done = true;
  if (way === 'spell') {
    const ctx = view.buildOf(c.rosterId);
    const spell = sparing(view, c, entry.play);
    if (!ctx || !spell) return roster;
    play = payForCast(ctx, entry.play, spell, null).play;
    said = `${name} casts ${spell.name} on ${whom}: stable.`;
  } else if (way === 'check') {
    const { bonus, up } = skillFor(view, c, 'medicine', 'wis');
    const mode = modeOf(leaning(up, badCheckOn(view, c, 'wis')));
    const tired = exhaustionEffect(exhaustionOf(view, c), rulesetOf(view, c));
    const d20 = rollD20(bonus - tired.d20Penalty, mode, rng);
    noteDice(c.id, 'Medicine check', d20);
    done = d20.total >= DC;
    said = `${name} tends ${whom} — Medicine ${d20.total} vs DC ${DC}${mode === 'normal' ? '' : ` (${mode})`}: ${done ? 'stable' : 'still dying'}.`;
  }
  let out = updatePlay(roster, c.rosterId, play);
  if (done) out = updatePlay(out, held.rosterId, { ...theirs.play, deathSaves: { successes: 3, failures: 0 } });
  return updateEncounter(out, appendLog(activeEncounter(out), said));
}
