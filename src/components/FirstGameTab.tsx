import { useMemo, useState } from 'react';
import { loadCampaigns, saveCampaigns } from '../campaign';
import { CLASSES_BY_ID } from '../data/classes';
import { ADVENTURE, ROAD, RUNNING, TITLE, pregens, setTable } from '../firstGame';
import { activeBuild, isPristine } from '../storage';
import type { Roster } from '../storage';
import type { Ruleset } from '../types';
import { ConfirmButton, Panel } from './shared';
import { useMonsters } from './useMonsters';

/**
 * §221: a first game. How to run one, the adventure to run, and one button that
 * puts the whole of it on the table.
 */
export function FirstGameTab({ roster, onSet }: { roster: Roster; onSet: (next: Roster) => void }) {
  const [ruleset, setRuleset] = useState<Ruleset>(activeBuild(roster).ruleset);
  const [own, setOwn] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const { monsters, loading } = useMonsters(ruleset);
  const ready = useMemo(() => pregens(ruleset), [ruleset]);
  const [again] = useState(() => loadCampaigns().campaigns.some((c) => c.name === TITLE));

  // The table plays one set of rules, so only the characters made for it.
  const mine = isPristine(roster) ? [] : roster.entries.filter((e) => e.build.ruleset === ruleset);
  const party = mine.filter((e) => picked.includes(e.id)).map((e) => e.id);
  const why = loading ? 'One moment.' : own && !party.length ? 'Pick who is playing first.' : null;

  const set = () => {
    const next = setTable(roster, loadCampaigns(), ruleset, own ? party : [], (id) => monsters.find((m) => m.id === id));
    // The battle screen reads the campaigns once, as it opens.
    saveCampaigns(next.campaigns);
    onSet(next.roster);
  };

  return (
    <div className="stack first-game">
      <Panel
        title={TITLE}
        subtitle="One evening for a DM who has never run a game and up to eight players who have never played one. Three fights, and two of them can be talked out of."
      >
        <div className="stack first-game-set">
          <div className="row">
            <div className="seg" role="group" aria-label="Rules">
              {(['2014', '2024'] as const).map((r) => (
                <button key={r} aria-pressed={ruleset === r} className={ruleset === r ? 'is-on' : ''} onClick={() => setRuleset(r)}>
                  {r} rules
                </button>
              ))}
            </div>
            <div className="seg" role="group" aria-label="Characters">
              <button aria-pressed={!own} className={own ? '' : 'is-on'} onClick={() => setOwn(false)}>
                Ready-made
              </button>
              <button aria-pressed={own} className={own ? 'is-on' : ''} onClick={() => setOwn(true)}>
                Our own
              </button>
            </div>
          </div>
          {own ? (
            mine.length ? (
              <div className="first-game-who" role="group" aria-label="Who is playing">
                {mine.map((e) => (
                  <label className="checkbox" key={e.id}>
                    <input
                      type="checkbox"
                      checked={picked.includes(e.id)}
                      disabled={!picked.includes(e.id) && party.length >= ROAD.length}
                      onChange={() => setPicked((was) => (was.includes(e.id) ? was.filter((id) => id !== e.id) : [...was, e.id]))}
                    />
                    <span>{e.build.name || 'Unnamed character'}</span>
                  </label>
                ))}
                <p className="hint">The adventure is for four characters of 1st level. More of them, or higher ones, will find the fights easy.</p>
              </div>
            ) : (
              <p className="hint">You have no characters for the {ruleset} rules yet.</p>
            )
          ) : (
            <ul className="first-game-cast">
              {ready.map(({ build, blurb }) => (
                <li key={build.name}>
                  <strong>{build.name}</strong> {blurb}
                </li>
              ))}
            </ul>
          )}
          {again && (
            <p className="hint">You have set this table before. Setting it again adds a second copy and leaves the first alone.</p>
          )}
          <div className="row">
            {again ? (
              <ConfirmButton label="Set it again" confirmLabel="Yes, set a second one" className="btn-primary" disabled={!!why} onConfirm={set} />
            ) : (
              <button className="btn btn-primary" disabled={!!why} onClick={set}>
                Set the table
              </button>
            )}
            <button className="btn" onClick={() => window.print()}>
              Print the adventure
            </button>
            {why && <span className="hint">{why}</span>}
          </div>
        </div>
      </Panel>

      <Panel title="How to run it">
        <ol className="first-game-steps">
          {RUNNING.map(({ title, text }) => (
            <li key={title}>
              <strong>{title}</strong> {text}
            </li>
          ))}
        </ol>
      </Panel>

      <Panel title="The adventure" subtitle="For the DM. The boxes are for reading out loud.">
        {ADVENTURE.map(({ title, read, notes }) => (
          <section className="first-game-part" key={title}>
            <h3>{title}</h3>
            {read && <blockquote>{read}</blockquote>}
            {notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </section>
        ))}
      </Panel>

      <Panel title="The characters">
        {ready.map(({ build, blurb }) => (
          <section className="first-game-part" key={build.name}>
            <h3>
              {build.name}, {CLASSES_BY_ID[build.classes[0].classId].name}
            </h3>
            <p>{build.notes}</p>
            <p className="hint">{blurb}</p>
          </section>
        ))}
      </Panel>
    </div>
  );
}
