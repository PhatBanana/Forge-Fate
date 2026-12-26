import type { ReactNode } from 'react';
import { ENVIRONMENT } from '../encounter';
import type { Combatant, EncounterState } from '../encounter';
import { Panel } from './shared';

/** Who did what in the fight that just ended. §266: fetched when the After drawer opens. */
export function Debrief({ encounter, nameOf, lines, children }: {
  encounter: EncounterState;
  nameOf: (c: Combatant) => string;
  /** How the objective and the delve went, already in words. */
  lines: string[];
  /** The payout, which is the battle screen's to work out. */
  children?: ReactNode;
}) {
  const rows = encounter.combatants
    .map((c) => ({ id: c.id, name: nameOf(c), kind: c.kind, ...(encounter.tally![c.id] ?? {
      dealt: 0, taken: 0, kills: 0, drops: 0,
    }) }))
    .filter((r) => r.dealt || r.taken || r.kills || r.drops)
    .sort((a, b) => b.dealt - a.dealt);
  /*
    §133: the room's own damage, which has no combatant to hang off and so
    would otherwise be tallied and never seen. It sits at the bottom rather
    than in the ranking, and it is never the MVP - "the dungeon did the most
    damage" is true more often than a table would like, and is not the
    compliment that line is for.
  */
  const environment = encounter.tally![ENVIRONMENT];
  const mvp = rows[0];
  if (!rows.length && !environment) return null;
  return (
    <Panel
      title="The debrief"
      subtitle={
        !mvp
          ? 'Nobody swung; the room did the damage.'
          : encounter.endedAfter
            ? `${encounter.endedAfter} round${encounter.endedAfter === 1 ? '' : 's'}. MVP: ${mvp.name} — ${mvp.dealt} damage${mvp.kills ? `, ${mvp.kills} down` : ''}.`
            : `MVP: ${mvp.name} — ${mvp.dealt} damage.`
      }
    >
      {/* §89: how the mission went, above who hit hardest - X-COM's own
          ordering, because the objective is what the fight was for. §90: and
          the run, said whole where the fight is settled. */}
      {lines.map((line) => <p key={line} className="hint" style={{ marginTop: 0 }}>{line}</p>)}
      <table className="debrief">
        <thead>
          <tr>
            <th>Who</th>
            <th>Dealt</th>
            <th>Took</th>
            <th>Downed</th>
            <th>Dropped</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={row.kind === 'monster' ? 'is-monster' : ''}>
              <td>{row.name}</td>
              <td>{row.dealt}</td>
              <td>{row.taken}</td>
              <td>{row.kills || ''}</td>
              <td>{row.drops || ''}</td>
            </tr>
          ))}
          {environment && (
            <tr className="is-environment">
              <td>The room</td>
              <td>{environment.dealt}</td>
              <td>{environment.taken || ''}</td>
              <td>{environment.kills || ''}</td>
              <td>{environment.drops || ''}</td>
            </tr>
          )}
        </tbody>
      </table>
      {children}
    </Panel>
  );
}
