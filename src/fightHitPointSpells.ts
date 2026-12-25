import { noteDice } from './fightDice';
import { appendLog } from './encounter';
import type { Combatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { damageMonster } from './monsterInstance';
import { parseNotation, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import { applyDefences } from './engine/defences';
import type { SpellHold } from './engine/spellEffects';
import { combatantName } from './hitPoints';
import { conditionsOf, defencesOf, hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { afflict, landing, listed, now, sparedBy } from './fightAfflictions';
import { landDamage } from './fightDamage';
import { rollSave, saveOddsFor } from './fightSaves';
import type { Arrival } from './fightSpells';
import type { HitPointSpell } from './data/hitPointSpells';

type HitPointArrival = Omit<Arrival, 'effect'> & { effect: { rule: HitPointSpell } };

const say = (roster: Roster, line: string): Roster =>
  updateEncounter(roster, appendLog(activeEncounter(roster), line));

function kill(view: FightView, roster: Roster, c: Combatant): Roster {
  const hp = hpNowIn(view, roster, c);
  // Instant death never goes through damage, temp HP or Relentless Rage.
  const enc = activeEncounter(roster);
  if (c.kind === 'monster') return updateEncounter(roster, damageMonster(enc, c.id, hp));
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  if (!entry) return roster;
  return updatePlay(roster, entry.id, {
    ...entry.play, currentHp: 0, tempHp: 0, deathSaves: { successes: 0, failures: 3 }, concentratingOn: undefined,
  });
}

export function landHitPointSpell(
  view: FightView, roster: Roster, { by, label, effect: { rule }, tell }: HitPointArrival,
  targets: Combatant[], rng: Rng,
): Roster {
  const pool = 'dice' in rule;
  const dice = pool ? rollNotation(parseNotation(rule.dice)!, rng) : null;
  if (dice) noteDice(by.id, label, dice);
  let left = dice?.total ?? 0;
  const opening = `${by.name} — ${label}${pool ? `: ${left} hit points` : ''}.`;
  // The roll for a pool is one total, even when some targets are immune.
  tell?.(opening);
  let out = say(roster, opening);
  const picked = targets.map((c) => ({ c, hp: hpNowIn(view, roster, c) }));
  if (pool) picked.sort((a, b) => a.hp - b.hp);

  for (const { c, hp } of picked) {
    // A dead monster has nothing left to take. A character at 0 is only down.
    if (!pool && c.kind === 'monster' && hp <= 0) continue;
    const seen = now(view, out);
    const name = combatantName(c, out);
    // §201: the DM's log says why. A player is only told what happened.
    const note = (does: string, told = does, save = '') => {
      out = say(out, `${name} — ${save}${does}.`);
      tell?.(`${name} — ${told}.`, c.id);
    };
    const put = (hold: SpellHold, dc: number) => {
      const held = afflict(seen, out, c, { by: by.id, label, dc, spell: true, hold });
      out = held.roster;
      return held.landed.length ? listed(held.landed) : hold.rooted ? 'speed is 0' : 'unaffected';
    };

    if (pool) {
      const sleep = rule.word === 'sleep';
      const conditions = conditionsOf(seen, c);
      const hold: SpellHold = sleep
        ? { save: 'wis', conditions: ['unconscious'], onDamage: 'ends', rounds: 10,
            spares: ['undead'], ...(c.kind === 'character' ? { sleepless: true as const } : {}), concentration: false }
        : { save: 'con', conditions: ['blinded'], lasts: 'your next turn starts', concentration: false };
      const skipped = hp <= 0 || conditions.includes('unconscious') ||
        (sleep ? !landing(seen, c, { conditions: ['charmed'] }).length : conditions.includes('blinded'));
      // The drow's Fey Ancestry; 2014 Sleep has no rule of its own about it.
      const wakeful = sleep && c.kind === 'monster' &&
        seen.monsterById(c.monsterId)?.traits.some((t) => /magic can['’]t put .* to sleep/i.test(t.desc));
      const spared = skipped ? 'unaffected' : wakeful ? 'does not sleep' : sparedBy(seen, c, hold);
      if (spared || hp > left) {
        note(spared ?? 'more hit points than the pool has left', 'unaffected');
        continue;
      }
      left -= hp;
      note(put(hold, 0));
      continue;
    }

    if (rule.word === 'stun') {
      if (hp <= 150) {
        note(put({ save: 'con', conditions: ['stunned'], repeat: 'end', concentration: false }, rule.dc));
      } else if (rule.ruleset === '2024') {
        note(put({ save: 'con', conditions: [], rooted: true, lasts: 'your next turn starts', concentration: false }, rule.dc));
      } else note('unaffected');
    } else if (rule.word === 'kill') {
      if (hp <= 100) {
        out = kill(seen, out, c);
        note('dies');
      } else if (rule.ruleset === '2024') {
        const twelves = rollNotation(parseNotation('12d12')!, rng);
        noteDice(by.id, `${label} damage`, twelves);
        const rolled = twelves.total;
        const through = applyDefences(rolled, { type: 'psychic', spell: true, magical: true }, defencesOf(seen, c));
        const takes = `takes ${through.dealt} psychic`;
        note(`${takes}${through.notes.length ? ` (${through.notes.join('; ')})` : ''}`, takes);
        out = landDamage(seen, out, c, through.dealt, by.id, rng);
      } else note('unaffected');
    } else {
      if (rule.ruleset === '2014' && conditionsOf(seen, c).includes('deafened')) {
        note('cannot hear the word');
        continue;
      }
      const conditions = hp <= 30 ? ['blinded', 'deafened', 'stunned'] : hp <= 40 ? ['blinded', 'deafened'] : ['deafened'];
      const odds = saveOddsFor(seen, out, c, 'cha', { spell: true, against: hp > 20 && hp <= 50 ? conditions : [] });
      if (!odds) continue;
      const save = rollSave(odds, 'cha', rule.dc, rng);
      let does = 'unaffected';
      if (!save.pass && hp <= 20) {
        out = kill(seen, out, c);
        does = 'dies';
      } else if (!save.pass && hp <= 50) {
        does = put({ save: 'cha', conditions, rounds: hp <= 30 ? 600 : hp <= 40 ? 100 : 10, concentration: false }, rule.dc);
      }
      const told = does;
      const type = c.kind === 'monster' ? seen.monsterById(c.monsterId)?.type ?? '' : '';
      if (!save.pass && /\b(celestial|elemental|fey|fiend)\b/i.test(type) && does !== 'dies') {
        does = `${does === 'unaffected' ? '' : `${does}, `}banishment is for the DM to resolve`;
      }
      note(does, `${save.pass ? 'saves' : 'fails the save'}, ${told}`, `${save.text}, `);
    }
  }
  return out;
}
