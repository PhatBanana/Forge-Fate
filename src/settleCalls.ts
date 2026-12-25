import type { Called } from './called';
import { hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { restoreResource } from './play';
import { resourcesOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';

/**
 * After anything that could have dropped somebody. Collect gives the Reckoning back.
 *
 * Apart from `fightCalls.ts` because `fightMarks.ts` is in the first load, and
 * naming somebody needs the sight rules, which are not.
 */
export function settleCalls(view: FightView, roster: Roster): Roster {
  const encounter = activeEncounter(roster);
  const called = encounter.called;
  if (!called?.length) return roster;
  let out = roster;
  const next = called.flatMap((call): Called[] => {
    const by = encounter.combatants.find((c) => c.id === call.by);
    if (by?.kind !== 'character') return [];
    if (call.dropped) return [call];
    const target = encounter.combatants.find((c) => c.id === call.on);
    if (target && hpNowIn(view, roster, target) > 0) return [call];
    if (call.kind === 'quarry') return [{ ...call, dropped: true }];
    const ctx = view.buildOf(by.rosterId);
    const play = out.entries.find((e) => e.id === by.rosterId)?.play;
    const pool = ctx && resourcesOf(ctx).find((r) => r.resource.id === 'reckonings');
    // Somebody taken off the board has not dropped.
    if (target && play && pool && ctx.features.some((f) => f.name === 'Collect')) {
      out = updatePlay(out, by.rosterId, restoreResource(play, pool.key));
    }
    return [];
  });
  return next.length === called.length && next.every((c, i) => c === called[i])
    ? roster
    : updateEncounter(out, { ...encounter, called: next });
}
