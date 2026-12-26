import { Panel } from './shared';
import type { Tool } from './TableTab';
import type { Combatant, EncounterState } from '../encounter';
import { describeObjective } from '../engine/objective';
import type { Objective } from '../engine/objective';

/**
 * §89: what this fight is for. One objective, three kinds beyond the
 * implicit rout, each a single parameter - X-COM's mission variety without
 * a word of licensed content, because every objective is the DM's own.
 * Authoring writes the encounter through the ordinary path: it saves with
 * a prepped fight, clears with the table, and undoes like everything else.
 *
 * §268: its own file, fetched when the Prep drawer opens.
 */
export function ObjectivePanel({
  encounter,
  setEncounter,
  nameOf,
  objectiveWard,
  tool,
  putDownTools,
  setPlacingMark,
}: {
  encounter: EncounterState;
  setEncounter: (next: EncounterState) => void;
  nameOf: (c: Combatant) => string;
  objectiveWard: Combatant | undefined;
  tool: Tool | null;
  putDownTools: () => void;
  setPlacingMark: (on: boolean) => void;
}) {
  const objective = encounter.objective;
  const setObjective = (next: Objective | undefined) => {
    if (!next || next.kind !== 'reach') setPlacingMark(false);
    setEncounter({ ...encounter, objective: next });
  };
  const kindBtn = (
    label: string,
    pressed: boolean,
    make: () => Objective | undefined,
    title: string,
  ) => (
    <button
      className={`btn btn-sm ${pressed ? 'btn-primary' : ''}`}
      aria-pressed={pressed}
      title={title}
      onClick={() => setObjective(pressed ? undefined : make())}
    >
      {label}
    </button>
  );
  return (
    <Panel
      title="The objective"
      subtitle="What this fight is for. The app notices when it is met; ending the fight stays yours."
    >
      <div className="btn-row" role="group" aria-label="Objective">
        {kindBtn(
          'Rout',
          !objective,
          () => undefined,
          'The unwritten default: the fight ends when one side is done',
        )}
        {kindBtn(
          'Hold the line',
          objective?.kind === 'hold',
          () => ({ kind: 'hold', rounds: 5 }),
          'Survive a set number of full rounds',
        )}
        {kindBtn(
          'Reach the mark',
          objective?.kind === 'reach',
          () => ({ kind: 'reach', squares: [] }),
          'Get somebody onto squares you paint on the board',
        )}
        {kindBtn(
          'Protect',
          objective?.kind === 'protect',
          () => ({
            kind: 'protect',
            combatantId:
              encounter.combatants.find((c) => c.kind === 'character')?.id ??
              encounter.combatants[0]?.id ??
              '',
          }),
          'A named combatant must still be standing when the dust settles',
        )}
      </div>

      {objective?.kind === 'hold' && (
        <label className="field" style={{ maxWidth: 120 }}>
          <span>Rounds</span>
          <input
            type="number"
            min={1}
            max={20}
            value={objective.rounds}
            onChange={(e) =>
              setObjective({
                ...objective,
                rounds: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
              })
            }
          />
        </label>
      )}

      {objective?.kind === 'reach' && (
        <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            className={`btn btn-sm ${tool?.kind === 'mark' ? 'btn-primary' : ''}`}
            aria-pressed={tool?.kind === 'mark'}
            onClick={() => {
              const was = tool?.kind === 'mark';
              putDownTools();
              if (!was) setPlacingMark(true);
            }}
          >
            {tool?.kind === 'mark' ? 'Painting — click squares' : 'Paint the mark'}
          </button>
          <span className="muted">
            {objective.squares.length
              ? `${objective.squares.length} ${objective.squares.length === 1 ? 'square' : 'squares'} marked`
              : 'nothing marked yet'}
          </span>
        </div>
      )}

      {objective?.kind === 'protect' && (
        <label className="field">
          <span>Who must stand</span>
          <select
            value={objective.combatantId}
            onChange={(e) => setObjective({ ...objective, combatantId: e.target.value })}
          >
            {encounter.combatants.map((c) => (
              <option key={c.id} value={c.id}>
                {nameOf(c)}
              </option>
            ))}
          </select>
        </label>
      )}

      {objective && (
        <p className="hint">
          {describeObjective(objective, objectiveWard ? nameOf(objectiveWard) : undefined)}.
          {objective.wonAt !== undefined ? ` Met in round ${objective.wonAt}.` : ''}
        </p>
      )}
    </Panel>
  );
}
