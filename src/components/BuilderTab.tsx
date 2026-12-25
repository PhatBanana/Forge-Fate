import { AGONIZING_BLAST, agonizingChoices, warlockDamageCantrip } from '../engine/agonizingBlast';
import { LANDS_2014, land2014Of, landName } from '../data/landSpells';
import { useRovingTabs } from './useRovingTabs';
import { signed } from '../format';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ABILITIES, ABILITY_NAMES, RULESETS, RULESET_LABELS } from '../types';
import type { Ability, Build, ClassEntry, ClassId, Loadout, Ruleset, WeaponStyle } from '../types';
import { CLASSES_BY_ID, classesFor, subclassLevelFor, subclassName, subclassSource, subclassesFor } from '../data/classes';
import { featById, featsFor } from '../data/feats';
import { RACES_BY_ID, raceLineages } from '../data/races';
import { BACKGROUNDS_BY_ID, backgroundsFor } from '../data/backgrounds';
import { SECTION_LABEL, SECTIONS, fieldFor, openChoicesBySection, rowFor, sectionSummary, waitingChoices } from './sections';
import { PendingBand } from './PendingBand';
import { GuidedFlow, LevelUpReport, RankedOption, ReviewFindings } from './GuidedFlow';
import { guidedStepsFor } from './flowSteps';
import { formStepHint, rankedStepFor } from './guidedPicks';
import { ScreenSheet } from './ScreenSheet';
import type { Section } from './sections';
import { LEVEL_CAP, abilityMod, racialAsi } from '../engine/character';
import { RUN_UP_FEET, describeJump, jumpDistances, movementFor } from '../engine/movement';
import { suggestName } from '../engine/names';
import { Portrait } from './Portrait';
import { ARMOR, ARMOR_CATEGORY_LABEL } from '../data/armor';
import { armorProficiencies, isProficientWith, weaponProficiencies } from '../engine/defense';
import { damageDice, isLight, isTwoHanded, weaponsFor } from '../data/weapons';
import type { Weapon } from '../data/weapons';
import { pactBladeOf } from '../engine/pactBlade';
import { masterySlots, recommendMasteries } from '../engine/attacks';
import { legalPicks, reconcileSkillPicks } from '../engine/proficiency';
import { fillSkillPicks, recommendExpertise, recommendSkills } from '../engine/skillValue';
import { skillName } from '../data/skills';
import type { SkillId } from '../data/skills';
import type { Line } from '../engine/defense';
import type { BuildContext } from '../engine/character';
import type { PlayState } from '../play';

/*
  §154: the species × class explorer, now the flow's first card. Lazy for the
  same reason App kept it lazy as a tab - the ratings engine and its verdicts
  belong to the moment someone is choosing, not to first paint.
*/
const RacesTab = lazy(async () => ({
  default: (await import('./RacesTab')).RacesTab,
}));
// §231: 50 kB of kits that only a brand new character is ever offered.
const Kits = lazy(async () => ({
  default: (await import('./StartingEquipmentPanel')).StartingEquipmentPanel,
}));
import {
  POINT_BUY_BUDGET,
  POINT_BUY_MAX,
  POINT_BUY_MIN,
  assignStandardArray,
  optimalPointBuy,
  pointsSpent,
  rollAbilityScores,
} from '../engine/pointBuy';
import { defaultRng, rollDie } from '../engine/dice';
import { analyze, problemsOnly } from '../engine/analyze';
import { recommendNext } from '../engine/recommend';
import type { Suggestion } from '../engine/recommend';
import { ChoiceRow } from './ChoiceRow';
import { PrintSummary } from './PrintSummary';
import { dprByLevel } from '../engine/scaling';
import type { LevelPoint } from '../engine/scaling';
import { FlowFoot } from './FlowFoot';
import { ProgressionPanel } from './ProgressionPanel';
import { rowState } from './picker';
import type { PickerProps } from './picker';
import { optionGroups, reconcileClassOptions } from '../engine/classOptions';
import type { OptionSuggestion } from '../engine/classOptions';
import { describeSpell, recommendSpells, spellGroups } from '../engine/spellRecommend';
import { reconcileSpells } from '../engine/spellcasting';
import type { CastingSource } from '../engine/spellcasting';
import type { SpellSuggestion } from '../engine/spellRecommend';
import { CASTING_TIME_LABELS } from '../data/spells';
import { spellById } from '../data/spells2024';
import { RulesDisclosure } from './RulesText';
import { classFeaturesAtExactly } from '../data/classFeatures';
import { deriveBuild } from '../engine/character';
import { describeDamage, describeHealing } from '../engine/spellEffects';
import { cellFor } from '../engine/raceMatrix';
import { Delta, FitBar, Panel, RatingTag, ReasonList, Select, SourceTag, SuggestionCard } from './shared';
import { ItemsPanel } from './ItemsPanel';
import { InventoryPanel } from './InventoryPanel';
import { LevelUpPanel } from './LevelUpPanel';
import { levelUpSummary, recordHitDieRoll } from '../engine/levelUp';
import type { LevelUpSummary } from '../engine/levelUp';
import { ToolsPanel } from './ToolsPanel';
import { CountersPanel } from './CountersPanel';

/** The panel hides itself from anybody past 1st level, so they do not fetch it. */
function StartingKit({ build, patch }: { build: Build; patch: (partial: Partial<Build>) => void }) {
  if (build.classes.length !== 1 || build.classes[0].level !== 1) return null;
  return (
    <Suspense
      fallback={
        <Panel title="Starting equipment" subtitle="What the book hands a 1st-level character.">
          <p className="muted">Fetching the kits…</p>
        </Panel>
      }
    >
      <Kits build={build} patch={patch} />
    </Suspense>
  );
}

const WEAPON_STYLE_LABELS: Record<WeaponStyle, string> = {
  'str-melee': 'Strength melee',
  'dex-melee': 'Dexterity melee',
  'dex-ranged': 'Ranged weapons',
  unarmed: 'Unarmed',
  spell: 'Spells',
};

const LOADOUT_LABELS: Record<Loadout, string> = {
  'two-handed': 'Two-handed',
  polearm: 'Polearm',
  'sword-and-board': 'Weapon and shield',
  'dual-wield': 'Two weapons',
  ranged: 'Ranged',
  none: 'One hand free',
};

/**
 * Where a character is built, and nothing else.
 *
 * Hit points spent, slots burnt and rests taken used to sit in a panel here,
 * which put "I took Sharpshooter" and "I am on 12 hit points" on the same
 * screen. They are different activities: building happens between sessions and
 * playing happens during one. Play tracking lives on the Sheet tab now, in the
 * boxes a paper sheet already has for it.
 */
export function BuilderTab({
  build,
  ctx,
  view,
  onView,
  play,
  onChange,
  onPlayChange,
  onPairing,
  onFinished,
}: {
  build: Build;
  ctx: BuildContext;
  /*
    §138: which of the Builder's two readings is showing. `flow` is the guided
    card on the sheet; `page` is this screen's long-standing one page with
    every section on it.
  */
  view: 'flow' | 'page';
  /*
    §138: a form-shaped step is answered on the dense page, so the flow needs
    a way to send you there. It goes up to `App` rather than being held here,
    because the reading and the tab are one decision (see `VIEW_TAB`).
  */
  onView: (view: 'flow' | 'page') => void;
  /*
    §138: the guided view renders the character sheet under the step card, so
    the Builder needs what the sheet needs. Building and playing are still
    different activities - §33's header above says so and it is still true -
    but the *sheet* is one component and it takes its play state, so passing
    it through is cheaper than a second sheet that cannot show hit points.
  */
  play: PlayState;
  onChange: (build: Build) => void;
  onPlayChange: (play: PlayState) => void;
  /*
    §154: load a species × class pairing - scores, weapons and armor reset
    around it. Owned by App (it is the same hand the old separate screen
    used), passed down so the flow's first card can offer it.
  */
  onPairing: (raceId: string, classId: ClassId) => void;
  /*
    §155: the done step's doors - read the finished sheet, or carry the
    character to the table. Navigation is App's, so the destinations go up.
  */
  onFinished: (dest: 'sheet' | 'table') => void;
}) {
  const patch = (partial: Partial<Build>) => onChange({ ...build, ...partial });

  /*
    Where you are on the page.

    §33.4 kept this as state so the pinned rail could keep showing the readouts
    belonging to wherever you were, and set it from a rail click. §33.7 gives
    it its real input: scroll position. The claim §31.4 made - that each
    section carries "the readouts its own edits move" - is the same claim, and
    scroll-spy delivers it without the sections having to be separate places.

    A rail click still sets it directly. That is not redundancy: the anchor
    jump and the observer race, the click is the more certain of the two, and
    it is the seam that makes the contextual column testable under jsdom.
  */
  const [section, setSection] = useState<Section>('identity');
  useSectionSpy(setSection);

  /*
    §82: the last roll's six dice, shown under the scores.

    Component state rather than part of the build: the *scores* are the
    character and are saved; what the dice said on the way to them is a fact
    about the minute they were rolled in. Storing it would put a number on
    every saved sheet that nothing reads and that a hand-edit would make a
    lie - the same reasoning that keeps the AC curve's toggle out of a build.
  */
  const [rolled, setRolled] = useState<number[] | null>(null);

  /*
    Which catalogue is open. One, for the whole Builder.

    This single piece of state *is* §33's height bound. Each `ChoiceRow` is
    closed by default and shows only what you have taken; opening one closes
    whatever was open before, so the page is the sum of the closed rows plus
    one picker however many catalogues there are. Per-row state would be more
    convenient and would quietly bring back the five-screen page this whole
    section exists to avoid - which is why `ChoiceRow` has no uncontrolled
    mode to fall into.
  */
  const [picker, setPicker] = useState<string | null>(null);

  /*
    Noticing a level-up.

    The build arrives as a prop, so "what changed" needs the previous one. The
    cheap check comes first: `levelUpSummary` derives two whole builds, which
    is far too much to do on every keystroke in the name field, so the total
    level is compared before anything else and almost every edit stops there.
  */
  const lastBuild = useRef(build);
  const [levelUp, setLevelUp] = useState<LevelUpSummary | null>(null);
  if (lastBuild.current !== build) {
    const previous = lastBuild.current;
    lastBuild.current = build;
    const was = previous.classes.reduce((sum: number, entry) => sum + entry.level, 0);
    if (ctx.totalLevel === was + 1) {
      const summary = levelUpSummary(previous, build);
      if (summary) setLevelUp(summary);
    }
  }
  const [changes, setChanges] = useState<string[]>([]);
  /*
    §138: which step the guided flow is on, and which breakdowns are open.

    Both are view state and neither is the character. `stepIx` indexes a list
    that is *derived* every render from what is still waiting, which is what
    makes applying a choice advance the flow without anything advancing it:
    answer the step at index 2 and the list is one shorter, so index 2 is now
    the next question. A stored step id would have needed a rule for what
    happens when the step it names stops existing.

    `openWhy` is keyed by step and pick together, so opening one card's
    working and moving on does not leave a trail of open cards behind you.
  */
  const [stepIx, setStepIx] = useState(0);
  /* §186: where "Next choice" last went, and a count that says it went again. */
  const lastPlace = useRef<string | null>(null);
  const [jump, setJump] = useState(0);
  useEffect(() => {
    if (!jump) return;
    const at = lastPlace.current;
    const to =
      view === 'flow'
        ? document.querySelector('.flow-step')
        : (document.querySelector(`[data-choice="${at}"], [data-field="${at}"]`) ??
          document.getElementById(`section-${at}`));
    to?.scrollIntoView?.({ block: 'start' });
    to?.querySelector<HTMLElement>(at && fieldFor(at) ? 'input, select, button' : '.crow-toggle, h2')?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);
  const [openWhy, setOpenWhy] = useState<Record<string, boolean>>({});
  /* This level's hit die face, once rolled - the same state `LevelUpPanel`
     holds for its own copy of the report, and for the same reason. */
  const [rolledHitDie, setRolledHitDie] = useState<number | null>(null);
  /*
    §139: twenty whole builds derived, so it is computed once here and handed
    to both readers. `FlowFoot` wants the shape of the curve and `DamagePanel`
    wants the chart; memoising in each of them would mean the dense page paid
    for the same twenty derivations twice.
  */
  const byLevel = useMemo(
    () => dprByLevel(build, ctx.dpr.targetAc, Math.max(20, ctx.totalLevel)),
    [build, ctx.dpr.targetAc, ctx.totalLevel],
  );
  const openChoices = openChoicesBySection(ctx);
  /* §138: the same facts at the grain the flow asks them at. Derived rather
     than held - see `stepIx` above for why that is what advances the flow. */
  const steps = guidedStepsFor(waitingChoices(ctx), levelUp, build.name);

  /*
    §155: the name step's scratch. Local rather than bound to the build,
    because a controlled input writing `build.name` per keystroke would
    close the step on the first letter - the list is derived, so the card
    would jump mid-word. Typed here, christened on the button.
  */
  const [nameDraft, setNameDraft] = useState('');
  // Counted from the badges rather than from the findings, so the sentence in
  // the review and the numbers in the nav cannot disagree.
  const stillOpen = Object.values(openChoices).reduce((sum, n) => sum + n, 0);
  const findings = analyze(ctx);
  // Only the mistakes. Unmade choices are counted on the section badges and a
  // lineage verdict is stated by the fit panel, so repeating either here was
  // what made the review nine entries long on a character nobody had touched.
  const problems = problemsOnly(findings);
  const racial = racialAsi(build, ctx.race);
  const spent = pointsSpent(build.baseScores);

  const raceOptions = raceLineages(build.ruleset).flatMap(({ parent, races }) =>
    races.map((r) => ({ value: r.id, label: r.name, group: parent })),
  );

  const setClass = (index: number, partial: Partial<ClassEntry>) => {
    const classes = build.classes.map((c, i) => (i === index ? { ...c, ...partial } : c));
    // A different class has a different skill list, so picks may no longer be
    // legal. Say what was dropped rather than leaving a stale proficiency.
    const reconciled = reconcileSkillPicks({ ...build, classes });
    // The same is true of spells, and more sharply: a spell that is no longer
    // on any list this character can draw from has no card in the Spells panel,
    // so leaving it on the build would strand it where nobody can remove it.
    const spells = reconcileSpells(reconciled.build, deriveBuild(reconciled.build).spellcasting);
    setChanges([...reconciled.changes, ...spells.changes]);
    onChange(spells.build);
  };

  const featAsiPick = (featId: string, ability: Ability) =>
    patch({ featAsiChoices: { ...build.featAsiChoices, [featId]: ability } });

  const backgrounds = backgroundsFor(build.ruleset);
  // 2014 has no feat categories, so any feat can fill a Variant Human's free
  // pick; 2024 restricts origin feats to the Origin category.
  const originFeatOptions = featsFor(build.ruleset).filter(
    (f) => build.ruleset === '2014' || f.category === 'origin',
  );
  const background = build.backgroundId ? BACKGROUNDS_BY_ID[build.backgroundId] : undefined;

  /**
   * Switching ruleset invalidates the species and background, since neither
   * list overlaps. Clear them rather than leaving a character pointing at an
   * entry that no longer exists in their rules.
   */
  const switchRuleset = (ruleset: Ruleset) => {
    if (ruleset === build.ruleset) return;
    const changes: string[] = [];

    const speciesValid = raceLineages(ruleset).some((g) =>
      g.races.some((r) => r.id === build.raceId),
    );
    const raceId = speciesValid ? build.raceId : raceLineages(ruleset)[0].races[0].id;
    if (!speciesValid) {
      changes.push(
        `${ctx.race.name} is not in the ${RULESET_LABELS[ruleset]}; this character is now ${
          RACES_BY_ID[raceId]?.name ?? raceId
        }.`,
      );
    }

    // Artificer only exists in 2014, so a switch has to move that character.
    const available = classesFor(ruleset);
    const fallback = available[0].id;
    const classes = build.classes.map((entry) => {
      if (!available.some((c) => c.id === entry.classId)) {
        changes.push(
          `${CLASSES_BY_ID[entry.classId].name} is not in the ${RULESET_LABELS[ruleset]}; this character has been moved to ${CLASSES_BY_ID[fallback].name}. Pick a different class if that is wrong.`,
        );
        return { ...entry, classId: fallback, subclassId: undefined };
      }
      const klass = CLASSES_BY_ID[entry.classId];

      // Most subclasses exist in only one book. The ones that carry over keep
      // their id, so a rename is not a loss.
      if (entry.subclassId) {
        const offered = subclassesFor(klass, ruleset);
        const kept = offered.find((sub) => sub.id === entry.subclassId);
        if (!kept) {
          const previous = klass.subclasses.find((sub) => sub.id === entry.subclassId);
          changes.push(
            `${previous?.name ?? 'That subclass'} is not in the ${RULESET_LABELS[ruleset]}, so it was cleared. Pick one of the ${offered.length} that book offers.`,
          );
          return { ...entry, subclassId: undefined };
        }
        if (kept.nameIn2024 && ruleset === '2024') {
          changes.push(`${kept.name} is called ${kept.nameIn2024} in the 2024 rules. Same subclass, kept as-is.`);
        }
      }

      // 2024 moves every subclass to level 3, so a level 1 or 2 pick is no
      // longer legal and would otherwise linger behind a hidden picker.
      const needed = subclassLevelFor(klass, ruleset);
      if (entry.subclassId && entry.level < needed) {
        changes.push(
          `${klass.name} chooses a subclass at level ${needed} in the ${RULESET_LABELS[ruleset]}, so your level ${entry.level} pick was cleared.`,
        );
        return { ...entry, subclassId: undefined };
      }
      return entry;
    });

    if (build.backgroundId) changes.push('Backgrounds differ between the two books, so yours was cleared.');
    if (build.originFeatIds.length) changes.push('Origin feats were cleared, since the feat lists differ.');

    const reconciled = reconcileSkillPicks({
      ...build,
      ruleset,
      raceId,
      classes,
      backgroundId: undefined,
    });
    setChanges([...changes, ...reconciled.changes]);
    patch({
      skillIds: reconciled.build.skillIds,
      expertiseIds: reconciled.build.expertiseIds,
      ruleset,
      raceId,
      classes,
      backgroundId: undefined,
      backgroundAsi: { mode: '2+1', picks: [] },
      flexibleAsiPicks: [],
      originFeatIds: [],
      customOrigin: false,
    });
  };

  /*
    §138. The guided flow, and the sheet it runs on.

    One column: the band, one step card, and the character sheet underneath.
    The sheet is not a preview of the flow's work and not a link to somewhere
    the work will show up later - it is the same screen, and the step card
    above it names which of its boxes the current question fills.

    Everything here is derived. The step list comes from what is still
    waiting, the ranked options come from the engine that already scores them,
    and applying one returns a whole new build rather than mutating a draft -
    so the sheet below redraws from the same `deriveBuild` every other reader
    of this character uses. There is no second model of the character in the
    flow, which is the only way the two halves of one screen can agree.
  */
  /** §186: on to the next one, round again from the last. */
  const nextStep = () => {
    const at = Math.min(stepIx, steps.length - 1);
    const next = [...steps.keys()].map((i) => (at + 1 + i) % steps.length).find((i) => steps[i].kind === 'choice');
    if (next === undefined) return;
    setStepIx(next);
    setJump((n) => n + 1);
  };
  const nextRow = () => {
    // By place rather than by choice: skills and expertise are one row.
    const places = waitingChoices(ctx).map((c) => ({ section: c.section, row: rowFor(c.id), field: fieldFor(c.id) }));
    const name = (p: (typeof places)[number]) => p.row ?? p.field ?? p.section;
    const names = [...new Set(places.map(name))];
    if (!names.length) return;
    const next = names[(names.indexOf(lastPlace.current ?? '') + 1) % names.length];
    lastPlace.current = next;
    const place = places.find((p) => name(p) === next)!;
    setSection(place.section);
    if (place.row) setPicker(place.row);
    setJump((n) => n + 1);
  };

  if (view === 'flow') {
    const step = steps[Math.min(stepIx, steps.length - 1)];
    const ranked =
      step?.kind === 'choice' ? rankedStepFor(step.choice, ctx, build) : null;

    return (
      <div className="flow-main">
        <PendingBand ctx={ctx} current={section} onGoTo={setSection} onNext={nextStep} />

        <GuidedFlow
          steps={steps}
          index={Math.min(stepIx, steps.length - 1)}
          onIndex={setStepIx}
          waitingCount={stillOpen}
          footNote={ranked?.foot}
        >
          {step?.kind === 'report' && levelUp && (
            <LevelUpReport
              summary={levelUp}
              hpTotal={ctx.hp.total}
              rolling={build.defenses.hpMode === 'rolled'}
              rolled={rolledHitDie}
              onRoll={() => {
                const face = rollDie(levelUp.hitDie, defaultRng);
                setRolledHitDie(face);
                patch(recordHitDieRoll(build, face));
              }}
            />
          )}

          {step?.kind === 'review' && <ReviewFindings findings={problems} />}

          {/*
            §155: the curtain call. A summary a game's confirm screen would
            show, and two doors - the sheet to read, the table to play at.
            The review stays one step back: notes do not stop a christening,
            but they are said rather than hidden.
          */}
          {step?.kind === 'done' && (
            <div className="flow-done">
              {/* §157: the face, where the character is announced. The same
                  Portrait the sheet prints - a photo of nobody yet is an
                  empty frame with the buttons to fill it, which is exactly
                  the invitation a curtain call should make. */}
              <Portrait
                details={build.details}
                onChange={(partial) => patch({ details: { ...build.details, ...partial } })}
              />
              <p className="flow-done-line">
                {ctx.race.name} ·{' '}
                {ctx.slices
                  .map((slice) => `${slice.klass.name} ${slice.entry.level}`)
                  .join(' / ')}{' '}
                · AC {ctx.ac.total} · {ctx.hp.total} hit points
              </p>
              {problems.length > 0 && (
                <p className="muted">
                  The review one step back holds {problems.length}{' '}
                  {problems.length === 1 ? 'note' : 'notes'} — a ready character can still
                  carry notes.
                </p>
              )}
              {/* §158: the story, acknowledged where the character is born.
                  The boxes have existed and printed all along; the flow
                  finally says so instead of leaving them orphaned. */}
              <p className="muted">
                Their story — personality, ideals, bonds and flaws — has its boxes on the
                sheet, blank until you fill them.
              </p>
              <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onFinished('sheet')}
                >
                  Read the sheet
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onFinished('table')}>
                  To the table →
                </button>
              </span>
            </div>
          )}

          {/*
            §155: the naming, as a beat rather than a field. Committed on the
            button, not per keystroke - the step list is derived, and a step
            that vanished on the first letter would yank the card mid-word.
          */}
          {step?.kind === 'choice' && step.choice.id === 'name' && (
            <div className="flow-name">
              <input
                type="text"
                aria-label="Character name"
                placeholder="the name the table will call them"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && nameDraft.trim()) patch({ name: nameDraft.trim() });
                }}
              />
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!nameDraft.trim()}
                onClick={() => patch({ name: nameDraft.trim() })}
              >
                Name them
              </button>
              {/* §157: the dice button every creator keeps by the name
                  field. It fills the draft, never the sheet - re-roll until
                  one lands, or type over it. Flavoured by lineage,
                  generated rather than listed. */}
              <button
                type="button"
                className="btn btn-sm"
                title="Suggest a name in this lineage's sound — re-roll as often as you like"
                onClick={() => setNameDraft(suggestName(build.raceId, defaultRng))}
              >
                🎲 Suggest one
              </button>
            </div>
          )}

          {/*
            §154: the first question, in full. The species × class explorer
            was a separate screen you had to know to visit; on an untouched
            sheet it IS the opening step. Loading a pairing brings its own
            point-buy, which is what closes this step and the abilities one -
            the flow advances because the sheet moved, §138's own rule. The
            dense page's own selects still answer it by hand.
          */}
          {step?.kind === 'choice' && step.choice.id === 'who' ? (
            <div className="flow-who">
              <Suspense fallback={<p className="muted">Loading the ratings…</p>}>
                <RacesTab
                  raceId={build.raceId}
                  classId={ctx.primary.klass.id}
                  ruleset={build.ruleset}
                  onPick={onPairing}
                />
              </Suspense>
              <p className="muted">
                Or set species and class yourself:{' '}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setSection('identity');
                    onView('page');
                  }}
                >
                  Answer it under {SECTION_LABEL.identity} →
                </button>{' '}
                {/* §158: the dice button every creator opens with. A random
                    class, one of its best-rated lineages, scores and gear in
                    tow - and every choice stays yours to redo. The ratings
                    engine loads on click, staying off first paint (§154). */}
                <button
                  type="button"
                  className="btn btn-sm"
                  title="A random class with one of its best-rated lineages — everything stays editable"
                  onClick={async () => {
                    const { bestRacesFor } = await import('../engine/raceMatrix');
                    const classes = classesFor(build.ruleset);
                    const klass = classes[Math.floor(Math.random() * classes.length)];
                    const top = bestRacesFor(klass.id, 5, build.ruleset);
                    const cell = top[Math.floor(Math.random() * top.length)];
                    if (cell) onPairing(cell.originId, klass.id);
                  }}
                >
                  🎲 Surprise me
                </button>
              </p>
            </div>
          ) : null}

          {/*
            §158: the class kit, inside the step that asks about it. The
            panel already limits itself to a fresh 1st-level single class -
            exactly who is standing at this step - and renders nothing for
            anyone else, leaving the dense-page door below as their answer.
            The biggest remaining detour becomes a beat.
          */}
          {step?.kind === 'choice' && step.choice.id === 'loadout' && (
            <StartingKit build={build} patch={patch} />
          )}

          {step?.kind === 'choice' &&
            step.choice.id !== 'who' &&
            step.choice.id !== 'name' &&
            (ranked ? (
              <div className="flow-opts">
                {ranked.picks.map((pick, index) => {
                  const key = `${step.id}:${pick.id}`;
                  return (
                    <RankedOption
                      key={pick.id}
                      pick={pick}
                      rank={index + 1}
                      open={!!openWhy[key]}
                      onToggle={() => setOpenWhy((was) => ({ ...was, [key]: !was[key] }))}
                      /*
                        No `setStepIx` here on purpose. The step list is derived
                        from what is waiting, so answering this step removes it
                        and the same index lands on the next question. Advancing
                        as well would skip one.
                      */
                      onApply={() => {
                        const next = ranked.apply(pick.id);
                        if (next) onChange(next);
                      }}
                    />
                  );
                })}
              </div>
            ) : (
              /*
                A choice the engine holds no opinion about. Saying so and
                stopping would be a dead end in the middle of a flow, so the
                step carries the way through: the dense page, on the section
                that answers it, which is where that picker already lives and
                works. Reimplementing it here is what §31.4's wizard did.
              */
              <div className="flow-form">
                <p className="muted">{formStepHint(step.choice)}</p>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    setSection(step.choice.section);
                    onView('page');
                  }}
                >
                  Answer it under {SECTION_LABEL[step.choice.section]} →
                </button>
              </div>
            ))}
        </GuidedFlow>

        {/*
          §138: the screen reading, not the paper one. The step card above is
          on the app's palette and says which box it fills; a cream sheet
          underneath could not answer in the same accent, which is the whole
          reason the two readings were split (see `SheetTab`).
        */}
        <ScreenSheet
          ctx={ctx}
          play={play}
          highlight={step?.target}
          onPlayChange={onPlayChange}
          onBuildChange={onChange}
        />

        {/* §139: what the build hits for and what is wrong with it, under
            every reading - see `FlowFoot`. Answering a step moves both. */}
        <FlowFoot ctx={ctx} byLevel={byLevel} findings={problems} onGoTo={setSection} />
      </div>
    );
  }

  /*
        §33.4. One page, and a rail of anchors down its side.

        §31.4 made the five sections a numbered route with Back and Next, on
        the reasoning that they were already the steps of making a character.
        They still are - the order is unchanged and it was the good idea in
        that design - but they are no longer five *places*. The ask that
        overturned it, verbatim: "it should be just one big window with your
        character, race, class, all that, and suggestions and the scaling",
        rather than "having to go to a different tab for the lineages and then
        another tab for the abilities or feats".

        Anchors, not buttons that swap what is rendered. A real `href` gives
        keyboard behaviour, the back button, and a link you can share, none of
        which a tab does - and it needs no `scrollIntoView`, which jsdom does
        not implement. The click also sets `section`, because the right-hand
        column still shows the readouts belonging to wherever you are; §33.7
        will drive that from scroll position, and the handler is the seam that
        makes it testable without a polyfill.

        The badge is still the point of having a rail: it says where a choice
        is unmade without making you scroll the page to find out.

        ## §138: the rail became a band

        Everything above still holds - same five sections, same anchors, same
        badge doing the same job - but it is one line across the top of the
        column rather than a rail down its side, and it is `PendingBand` now
        because the sheet needs the same line and neither screen should own
        it. The numbered route went with the rail: the numbers said "first,
        then, then" about an order you have never been obliged to follow, and
        the count of what is unmade was always the part people read.

        ## §139: and the band moved inside the measure

        The page is one measure now rather than a form column beside a pinned
        rail, so the band sits inside it with everything else instead of
        spanning a grid it is no longer above.
  */
  return (
    <div className="flow-main">
      <PendingBand ctx={ctx} current={section} onGoTo={setSection} onNext={nextRow} />
      {/*
        §138's contract, stated where the reader is standing. Two readings of
        one character rather than two modes is a claim the screen has to make
        out loud, because every wizard that ever shipped beside a form made
        the opposite one silently.
      */}
      <p className="flow-contract">
        The guided view and this page are two readings of one character, not two modes.
        Anything the flow asks you is a row here; anything you answer here is a step the
        flow stops asking.
      </p>

        {/* Above the section, and in every section: a level changes things
            across all of them, so it would be odd to only mention it on the
            one that happened to be open. */}
        {levelUp && (
          <LevelUpPanel
            summary={levelUp}
            build={build}
            hpTotal={ctx.hp.total}
            patch={patch}
            onGoTo={setSection}
            onDismiss={() => setLevelUp(null)}
          />
        )}

        <SectionRow id="identity" ctx={ctx} open={openChoices["identity"]}>
        {/*
          §87 audited converting this panel to ChoiceRow and ruled it out, on
          ChoiceRow's own header rule: "Your character is always visible. The
          catalogue of things you have not taken is not." Name, rules,
          species, background and class ARE the character - the always-visible
          half of that rule - and every choice here is made through a Select,
          which is already a closed catalogue costing one field of height.
          Wrapping these in collapsible rows would add a click to reach the
          fields the rule says must stay on screen, and converting the Selects
          to ranked-card catalogues would be a redesign wearing a refactor's
          name. §33 measured this panel at 754px and called it "deliberately
          the one thing never compacted"; that stands, and now says so here
          rather than only in HISTORY.
        */}
        <Panel title="Character">
          <label className="field" data-field="name">
            <span>Name</span>
            <input
              type="text"
              value={build.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </label>

          {build.importedFrom && (
            <p className="muted" style={{ marginTop: -6, marginBottom: 12 }}>
              Imported from {build.importedFrom}.
            </p>
          )}

          <div className="field" role="group" aria-label="Rules">
            <span className="field-label">Rules</span>
            <div className="btn-row">
              {RULESETS.map((ruleset) => (
                <button
                  key={ruleset}
                  className={`btn btn-sm ${build.ruleset === ruleset ? 'btn-primary' : ''}`}
                  aria-pressed={build.ruleset === ruleset}
                  onClick={() => switchRuleset(ruleset)}
                >
                  {RULESET_LABELS[ruleset]}
                </button>
              ))}
            </div>
          </div>
          {build.ruleset === '2024' && (
            <p className="note">
              Under 2024 rules your species grants no ability score increases — those come from your
              background, along with a free Origin feat.
            </p>
          )}
          {changes.length > 0 && (
            <div className="callout warn" style={{ marginBottom: 12 }}>
              <strong>This change updated the character:</strong>
              <ul>
                {changes.map((change, i) => (
                  <li key={i}>{change}</li>
                ))}
              </ul>
              <button
                className="btn btn-sm"
                style={{ marginTop: 8 }}
                onClick={() => setChanges([])}
              >
                Dismiss
              </button>
            </div>
          )}

          <Select
            label={build.ruleset === '2024' ? 'Species' : 'Lineage'}
            value={build.raceId}
            onChange={(raceId) => patch({ raceId, flexibleAsiPicks: [] })}
            options={raceOptions}
          />
          {ctx.race && (
            <p className="pick-source">
              <SourceTag source={ctx.race.source} />
            </p>
          )}

          {build.ruleset === '2014' && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={build.customOrigin}
                onChange={(e) => patch({ customOrigin: e.target.checked, flexibleAsiPicks: [] })}
              />
              <span>
                Tasha's custom origin - move the lineage's ability increases wherever you like (+2
                and +1). Turn this on if your table uses the optional rule; it makes every lineage
                viable for every class.
              </span>
            </label>
          )}

          {build.ruleset === '2014' && <FlexibleAsiPickers build={build} ctx={ctx} onChange={patch} />}

          <div data-field="background">
          <Select
            label="Background"
            value={build.backgroundId ?? ''}
            onChange={(backgroundId) => {
              // A background grants skills outright, which can make a pick you
              // already made redundant.
              const reconciled = reconcileSkillPicks({
                ...build,
                backgroundId: backgroundId || undefined,
                backgroundAsi: { mode: build.backgroundAsi.mode, picks: [] },
                originFeatIds: [],
              });
              setChanges(reconciled.changes);
              onChange(reconciled.build);
            }}
            options={[
              { value: '', label: '— none selected —' },
              ...backgrounds.map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
          </div>
          {background && (
            <p className="note">
              <SourceTag source={background.source} />
              {background.note}
            </p>
          )}
          {build.ruleset === '2024' && background?.abilities && (
            <div data-field="background-asi">
              <BackgroundAsiPickers build={build} background={background} onChange={patch} />
            </div>
          )}

          <p className="note">{ctx.race.note}</p>

          {build.classes.map((entry, index) => {
            const klass = CLASSES_BY_ID[entry.classId];
            const subclass = klass.subclasses.find((s) => s.id === entry.subclassId);
            /*
              §72: the character caps at LEVEL_CAP (30), not each class at
              20 - so each class's ceiling is whatever the others have left.
              Past a class's 20th there are no new printed rows: features,
              slots and ASIs hold at 20 while proficiency, hit points and
              hit dice keep climbing.
            */
            const levelCeiling =
              LEVEL_CAP - build.classes.reduce((sum, c, i) => (i === index ? sum : sum + c.level), 0);
            return (
              <div key={index}>
                <div className="row">
                  <Select
                    label={index === 0 ? 'Class' : `Class ${index + 1}`}
                    value={entry.classId}
                    onChange={(classId) =>
                      setClass(index, { classId: classId as ClassId, subclassId: undefined })
                    }
                    options={classesFor(build.ruleset).map((c) => ({ value: c.id, label: c.name }))}
                  />
                  <label className="field" style={{ flex: '0 1 90px' }}>
                    <span>Level</span>
                    <input
                      type="number"
                      min={1}
                      max={levelCeiling}
                      value={entry.level}
                      onChange={(e) =>
                        setClass(index, {
                          level: Math.max(1, Math.min(levelCeiling, Number(e.target.value) || 1)),
                        })
                      }
                    />
                  </label>
                </div>
                {entry.level >= subclassLevelFor(klass, build.ruleset) && (
                  <div data-field={`subclass:${klass.id}`}>
                  <Select
                    label="Subclass"
                    value={entry.subclassId ?? ''}
                    onChange={(subclassId) => setClass(index, { subclassId: subclassId || undefined })}
                    options={[
                      { value: '', label: '— none selected —' },
                      ...subclassesFor(klass, build.ruleset).map((s) => ({
                        value: s.id,
                        label: `${subclassName(s, build.ruleset)} (${subclassSource(s, build.ruleset)})`,
                      })),
                    ]}
                  />
                  </div>
                )}
                {build.ruleset === '2014' && klass.id === 'druid' && subclass?.id === 'land'
                  && entry.level >= subclassLevelFor(klass, build.ruleset) && (
                  <Select
                    label="Circle land"
                    value={build.landCircle ?? ''}
                    onChange={(land) => patch({ landCircle: land2014Of(land) })}
                    options={[
                      { value: '', label: 'Choose a land' },
                      ...LANDS_2014.map((land) => ({ value: land, label: landName(land) })),
                    ]}
                  />
                )}
                {subclass && (
                  <p className="subclass-note">
                    <SourceTag source={subclassSource(subclass, build.ruleset)} />
                    {subclass.note}
                  </p>
                )}
                {build.classes.length > 1 && (
                  <button
                    className="btn btn-sm"
                    onClick={() => patch({ classes: build.classes.filter((_, i) => i !== index) })}
                  >
                    Remove {klass.name}
                  </button>
                )}
              </div>
            );
          })}

          {build.classes.length < 3 && (
            <button
              className="btn btn-sm"
              onClick={() =>
                patch({ classes: [...build.classes, { classId: 'fighter', level: 1 }] })
              }
            >
              + Multiclass
            </button>
          )}
        </Panel>

        <Panel title={build.ruleset === '2024' ? 'Species fit' : 'Lineage fit'}>
          {(() => {
            const cell = cellFor(ctx.race.id, ctx.primary.klass.id, build.ruleset);
            if (!cell) return null;
            return (
              <>
                <p style={{ margin: '0 0 8px' }}>
                  <strong>
                    {ctx.race.name} {ctx.primary.klass.name}
                  </strong>{' '}
                  <RatingTag rating={cell.rating} />
                </p>
                {cell.note && <p className="note">{cell.note}</p>}
                <ul className="reasons">
                  {cell.reasons.map((reason, i) => (
                    <li key={i}>
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </>
            );
          })()}
        </Panel>

        <Panel title={build.ruleset === '2024' ? 'Species traits' : 'Lineage traits'}>
          <dl className="detail-list">
            {ctx.race.traits.map((trait) => (
              <div key={trait.name}>
                <dt>{trait.name}</dt>
                <dd>{trait.text}</dd>
              </div>
            ))}
          </dl>
          <p className="muted" style={{ marginTop: 12 }}>
            {ctx.race.size} · {ctx.race.speed} ft. speed · {ctx.race.source}
          </p>
        </Panel>
          
        </SectionRow>

        <SectionRow id="abilities" ctx={ctx} open={openChoices["abilities"]}>
        <Panel
          title="Ability scores"
          subtitle="Set your base scores here. Lineage increases, half-feats and spent ASIs are added on top and shown underneath each score."
        >
          <div className="abilities">
            {ABILITIES.map((ability) => {
              const base = build.baseScores[ability];
              const total = ctx.scores[ability];
              const extra = total - base;
              const isPrimary = ctx.abilityPriority[ability] === 3;
              return (
                <div key={ability} className={`ability ${isPrimary ? 'is-primary' : ''}`}>
                  <div className="name">{ability}</div>
                  <div className="total">{total}</div>
                  <div className="mod">
                    {abilityMod(total) >= 0 ? '+' : ''}
                    {abilityMod(total)}
                  </div>
                  <div className="breakdown">
                    {base}
                    {extra > 0 ? ` +${extra}` : ''}
                  </div>
                  <div className="stepper">
                    <button
                      disabled={base <= 3}
                      onClick={() =>
                        patch({ baseScores: { ...build.baseScores, [ability]: base - 1 } })
                      }
                      aria-label={`Decrease base ${ABILITY_NAMES[ability]}`}
                    >
                      −
                    </button>
                    <button
                      disabled={base >= 20}
                      onClick={() =>
                        patch({ baseScores: { ...build.baseScores, [ability]: base + 1 } })
                      }
                      aria-label={`Increase base ${ABILITY_NAMES[ability]}`}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className={`budget ${spent > POINT_BUY_BUDGET ? 'over' : ''}`}>
            <span>
              Point buy: {spent} / {POINT_BUY_BUDGET}
              {ABILITIES.some(
                (a) => build.baseScores[a] < POINT_BUY_MIN || build.baseScores[a] > POINT_BUY_MAX,
              ) && ' (some scores are outside the 8-15 range)'}
            </span>
            <span className="btn-row">
              <button
                className="btn btn-sm"
                onClick={() => patch({ baseScores: optimalPointBuy(ctx.abilityPriority) })}
              >
                Optimise point buy
              </button>
              <button
                className="btn btn-sm"
                onClick={() => patch({ baseScores: assignStandardArray(ctx.abilityPriority) })}
              >
                Standard array
              </button>
              {/*
                §82: the oldest way, and the last one this app was missing.
                It seats the rolls by what the class wants, the courtesy the
                standard array already does - a player who rolls a 17 and a 9
                knows which the Fighter wants, and dragging numbers to say so
                is a chore rather than a choice. The scores stay editable
                afterwards, so a table that rolls in order can move them.
              */}
              <button
                className="btn btn-sm"
                title="Roll 4d6 and drop the lowest, six times — the rolls are shown below"
                onClick={() => {
                  const { scores, rolled } = rollAbilityScores(ctx.abilityPriority, defaultRng);
                  setRolled(rolled);
                  patch({ baseScores: scores });
                }}
              >
                Roll 4d6
              </button>
            </span>
          </div>

          {/*
            What the dice actually said, in the order they were said - the
            question a table asks straight after "roll for stats", and one the
            seated scores cannot answer once they are sorted.
          */}
          {rolled && (
            <p className="muted rolled-line" role="status">
              Rolled {rolled.join(', ')} — seated by what a{' '}
              {ctx.primary.klass.name} wants. Point buy does not apply to rolled
              scores; edit any of them by hand.
            </p>
          )}

          <p className="muted" style={{ marginTop: 10 }}>
            {build.ruleset === '2024' ? 'Your background grants' : 'Lineage grants'}{' '}
            {ABILITIES.filter((a) => racial[a]).length
              ? ABILITIES.filter((a) => racial[a])
                  .map((a) => `+${racial[a]} ${ABILITY_NAMES[a]}`)
                  .join(', ')
              : 'no ability increases'}
            {build.ruleset === '2024' && ' — a 2024 species grants none'}.
          </p>
        </Panel>

          <Panel
            title={`What a ${ctx.primary.klass.name} wants`}
            subtitle="The class's priority order — where an increase pays off first."
          >
            <ul className="reasons">
              {[...ABILITIES]
                .sort((a, b) => (ctx.abilityPriority[b] ?? 0) - (ctx.abilityPriority[a] ?? 0))
                .map((ability) => (
                  <li key={ability}>
                    <Delta value={ctx.mods[ability]} />
                    <span>
                      <b>{ABILITY_NAMES[ability]}</b> — {ctx.scores[ability]} now
                      {(ctx.abilityPriority[ability] ?? 0) >= 3
                        ? ' · primary'
                        : (ctx.abilityPriority[ability] ?? 0) >= 2
                          ? ' · secondary'
                          : ''}
                    </span>
                  </li>
                ))}
            </ul>
          </Panel>
        
        </SectionRow>

        <SectionRow id="equipment" ctx={ctx} open={openChoices["equipment"]}>

        {/* First in the section, because "what do I start with" comes before
            "what am I holding" for anyone who has not answered it yet. It
            hides itself above 1st level. */}
        <StartingKit build={build} patch={patch} />

        <Panel
          title="Equipment"
          subtitle="What you are holding. The attack style and loadout every combat feat is rated against are worked out from this, rather than asserted."
        >
          <WeaponPickers build={build} ctx={ctx} patch={patch} />
          <label className="field" style={{ marginBottom: 0 }}>
            <span>Notes</span>
            <textarea
              rows={3}
              placeholder="Table rules, magic items, anything the optimizer cannot see…"
              value={build.notes}
              onChange={(e) => patch({ notes: e.target.value })}
            />
          </label>
        </Panel>

        <DefensesPanel build={build} ctx={ctx} patch={patch} picker={picker} onPicker={setPicker} />

        <ItemsPanel build={build} ctx={ctx} patch={patch} picker={picker} onPicker={setPicker} />

        <InventoryPanel build={build} ctx={ctx} patch={patch} picker={picker} onPicker={setPicker} />


        <AttacksPanel ctx={ctx} />

        <HealingPanel ctx={ctx} />

          
        </SectionRow>

        <SectionRow id="options" ctx={ctx} open={openChoices["options"]}>

        <ProficienciesPanel build={build} ctx={ctx} patch={patch} picker={picker} onPicker={setPicker} />

        <ToolsPanel build={build} ctx={ctx} patch={patch} picker={picker} onPicker={setPicker} />

        <ClassOptionsPanel build={build} ctx={ctx} patch={patch} picker={picker} onPicker={setPicker} />

        <CountersPanel build={build} patch={patch} picker={picker} onPicker={setPicker} />

        <SpellsPanel build={build} ctx={ctx} patch={patch} picker={picker} onPicker={setPicker} />


<ClassFeaturesPanel ctx={ctx} />
        </SectionRow>

        <SectionRow id="feats" ctx={ctx} open={openChoices["feats"]}>
        <Panel
          title="Feats and ability score improvements"
          subtitle={`Level ${ctx.totalLevel} unlocks ${ctx.asiSlotsReached} ability score improvement ${ctx.asiSlotsReached === 1 ? 'slot' : 'slots'}, ${ctx.asiSlotsSpent} assigned${ctx.originFeatSlots ? `, plus ${ctx.originFeatSlots} free origin ${ctx.originFeatSlots === 1 ? 'feat' : 'feats'}` : ''}.`}
        >
          {ctx.originFeatSlots > 0 && (
            <>
              <p className="muted" style={{ marginBottom: 8 }}>
                Origin {ctx.originFeatSlots === 1 ? 'feat' : 'feats'} — granted free, and never
                counted against an ability score improvement.
              </p>
              <div className="row" style={{ marginBottom: 14 }}>
                {Array.from({ length: ctx.originFeatSlots }).map((_, index) => (
                  <Select
                    key={index}
                    label={`Origin feat ${ctx.originFeatSlots > 1 ? index + 1 : ''}`.trim()}
                    value={build.originFeatIds[index] ?? ''}
                    onChange={(featId) => {
                      const next = [...build.originFeatIds];
                      if (featId) next[index] = featId;
                      else next.splice(index, 1);
                      patch({ originFeatIds: next.filter(Boolean) });
                    }}
                    options={[
                      { value: '', label: '— choose —' },
                      ...originFeatOptions.map((f) => ({ value: f.id, label: f.name })),
                    ]}
                  />
                ))}
              </div>
            </>
          )}

          {build.featIds.length === 0 && build.asiPicks.length === 0 && (
            <p className="muted">Nothing spent yet.</p>
          )}

          <div className="chips">
            {build.featIds.map((featId) => {
              const feat = featById(featId, build.ruleset);
              if (!feat) return null;
              return (
                <span className="chip" key={featId}>
                  {feat.name}
                  {feat.asi && (
                    <select
                      value={build.featAsiChoices[featId] ?? feat.asi.abilities[0]}
                      onChange={(e) => featAsiPick(featId, e.target.value as Ability)}
                      style={{ width: 'auto', padding: '1px 4px', fontSize: 12 }}
                      aria-label={`${feat.name} ability increase`}
                    >
                      {feat.asi.abilities.map((a) => (
                        <option key={a} value={a}>
                          +1 {a.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() =>
                      patch({ featIds: build.featIds.filter((id) => id !== featId) })
                    }
                    aria-label={`Remove ${feat.name}`}
                  >
                    ×
                  </button>
                </span>
              );
            })}
            {build.asiPicks.map((pick, index) => (
              <span className="chip" key={`asi-${index}`}>
                {pick[0] === pick[1]
                  ? `+2 ${ABILITY_NAMES[pick[0]]}`
                  : pick.map((a) => `+1 ${ABILITY_NAMES[a]}`).join(' / ')}
                <button
                  onClick={() => patch({ asiPicks: build.asiPicks.filter((_, i) => i !== index) })}
                  aria-label="Remove ability score improvement"
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <NextPicks ctx={ctx} build={build} onChange={onChange} picker={picker} onPicker={setPicker} />

          {build.ruleset === '2024' && ctx.totalLevel >= 20 && (
            <AwardedBoons build={build} patch={patch} onAsiPick={featAsiPick} />
          )}
        </Panel>

          <Panel
            title="Room to grow"
            subtitle="Odd scores are half-feat bait — a +1 there buys a whole modifier. Even scores need +2 or a different feat."
          >
            <ul className="reasons">
              {[...ABILITIES]
                .sort((a, b) => (ctx.abilityPriority[b] ?? 0) - (ctx.abilityPriority[a] ?? 0))
                .map((ability) => {
                  const score = ctx.scores[ability];
                  return (
                    <li key={ability}>
                      <span>
                        <b>{ABILITY_NAMES[ability]}</b> — {score}
                        {score >= 20
                          ? ' · at the cap'
                          : score % 2 === 1
                            ? ' · odd: a half-feat +1 rounds it up'
                            : ''}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </Panel>
        
        </SectionRow>

        {/*
          §138. The build summary, rehoused.

          It lived on the Sheet tab behind a toggle reading "Character sheet /
          Build summary", which put a question about *which document* inside a
          control about which sheet. It is not a sheet: it is the Builder's own
          output on paper - where the character is going, what the damage model
          says, what a knowledgeable reader would flag - and every one of those
          three is already on this page in its live form. So it belongs at the
          foot of the page that produced it, as the thing you print when you
          want to take the plan away with you.

          Behind a row, because it is a page of paper and a page of paper
          unfolded at the bottom of a page this long is a second page nobody
          asked for. Same one-at-a-time picker state as every other row here.
        */}
        <ChoiceRow
          {...rowState('build-summary', { picker, onPicker: setPicker })}
          title="Build summary"
          summary="the plan, the damage model and the review, on one printable page"
        >
          <div className="btn-row" style={{ marginBottom: 12 }}>
            <button className="btn btn-sm btn-primary" onClick={() => window.print()}>
              Print the summary
            </button>
            <span className="muted">
              The character sheet prints from its own paper reading; this is the planning
              page, and the two are different documents.
            </span>
          </div>
          <PrintSummary ctx={ctx} />
        </ChoiceRow>

      {/*
        §139. The analysis half of the page, and it is not a sixth section.

        These four are readouts rather than choices - §123's five are the
        things a character is *made of*, and nothing here is one of them. They
        were the pinned rail, and the rail was right that they belong to every
        section rather than to one: a feat, an ability score and a weapon all
        move damage, and "where is this build going" is a question you ask
        while making any part of a character.

        What §138 took away was the *pinning*, not the argument. There is one
        measure now, so they sit at the end of it - which is also the order
        you use them in: you make the choices, then you read what they came
        to. The compact pair from `FlowFoot` rides the other three readings,
        where the panel would be more than a glance wants.
      */}
      <div className="flow-analysis">
        <GlancePanel ctx={ctx} />

        <ProgressionPanel build={build} ctx={ctx} onChange={onChange} />

        <DamagePanel build={build} ctx={ctx} byLevel={byLevel} patch={patch} />

        {/* The review is the one readout that belongs to every section: a
            choice made here is often flagged by something over there. */}
        <Panel
          title="Build review"
          subtitle="Mistakes, not unfinished business — what a knowledgeable player would flag reading this sheet."
        >
          {problems.length === 0 && (
            <p className="muted">
              {stillOpen > 0
                ? 'Nothing wrong with what is here.'
                : 'Nothing to flag.'}
            </p>
          )}
          {problems.map((finding, i) => (
            <div key={i} className={`finding ${finding.severity}`}>
              <h3>{finding.title}</h3>
              <p>{finding.detail}</p>
              {finding.fix && <p className="fix">{finding.fix}</p>}
            </div>
          ))}
          {stillOpen > 0 && (
            <p className="muted" style={{ marginTop: problems.length ? 12 : 0 }}>
              {stillOpen} {stillOpen === 1 ? 'choice is' : 'choices are'} still unmade. The numbers
              on the sections above say where.
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}

/**
 * §139. One section of the dense page, as a row.
 *
 * ## What changed, and what did not
 *
 * §33.4 put every section on one page and hung the readouts in a pinned rail
 * beside them, keyed to whichever section you had scrolled to. That rail is
 * gone - §138 gave the page one measure - and the readouts came *into* the
 * sections they were keyed to. Which is a better answer to §33's own rule
 * ("the readouts its own edits move, beside the edit"), because "beside" is
 * now inside rather than in a column that happened to be showing the right
 * thing: Attacks is in Equipment because it is about what you are holding,
 * not because you scrolled somewhere.
 *
 * ## The header, and why the state is on the edge
 *
 * A label, what the section currently holds, and a count of what it is still
 * waiting on. The left edge carries the waiting state - accent when something
 * is unmade, the quiet inner rule when it is not - which is the same signal
 * the band's pills use at the top of the page, in the same colour, for the
 * same fact. Two ways of saying it would be two things to keep in step; this
 * is one fact drawn twice.
 */
/**
 * §163: Epic Boons the DM awards after 20th level.
 *
 * The 2024 rules stop class levels at 20 and treat further advancement as
 * boons handed out as rewards, so a "level 25" table is a level 20 character
 * with extra boons. They cost no improvement slot, which is why they sit here
 * rather than among the slot picks above, and their +1 can go past 20.
 */
function AwardedBoons({
  build,
  patch,
  onAsiPick,
}: {
  build: Build;
  patch: (partial: Partial<Build>) => void;
  onAsiPick: (featId: string, ability: Ability) => void;
}) {
  const awarded = build.awardedBoonIds ?? [];
  const taken = new Set([...build.featIds, ...awarded]);
  const available = featsFor(build.ruleset).filter(
    (feat) => feat.category === 'epic-boon' && !taken.has(feat.id),
  );

  return (
    <div style={{ marginTop: 16 }}>
      <h4 style={{ margin: '0 0 4px' }}>Epic Boons awarded past level 20</h4>
      <p className="muted" style={{ marginBottom: 8 }}>
        Rewards from your DM, beyond the level 19 boon. They cost no slot, and their +1 can
        raise a score past 20, up to 30.
      </p>
      {awarded.length > 0 && (
        <div className="chips" style={{ marginBottom: 8 }}>
          {awarded.map((featId) => {
            const feat = featById(featId, build.ruleset);
            if (!feat) return null;
            return (
              <span className="chip" key={featId}>
                {feat.name}
                {feat.asi && (
                  <select
                    value={build.featAsiChoices[featId] ?? feat.asi.abilities[0]}
                    onChange={(e) => onAsiPick(featId, e.target.value as Ability)}
                    style={{ width: 'auto', padding: '1px 4px', fontSize: 12 }}
                    aria-label={`${feat.name} ability increase`}
                  >
                    {feat.asi.abilities.map((a) => (
                      <option key={a} value={a}>
                        +1 {a.toUpperCase()}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  onClick={() => patch({ awardedBoonIds: awarded.filter((id) => id !== featId) })}
                  aria-label={`Remove ${feat.name}`}
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      )}
      {available.length > 0 && (
        <label style={{ display: 'inline-flex', flexDirection: 'column', gap: 4 }}>
          <span className="muted">Add an awarded boon</span>
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) patch({ awardedBoonIds: [...awarded, e.target.value] });
            }}
            style={{ width: 'auto' }}
          >
            <option value="">— choose —</option>
            {available.map((feat) => (
              <option key={feat.id} value={feat.id}>
                {feat.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function SectionRow({
  id,
  ctx,
  open,
  children,
}: {
  id: Section;
  ctx: BuildContext;
  /** How many choices this section is still waiting on. */
  open: number;
  children: ReactNode;
}) {
  const summary = sectionSummary(ctx)[id];
  return (
    <section id={`section-${id}`} className={`bsec ${open > 0 ? 'is-waiting' : ''}`}>
      <header className="bsec-head">
        <h2>{SECTION_LABEL[id]}</h2>
        <p>{summary}</p>
        {open > 0 && (
          <span className="bsec-waiting">
            {open} waiting <span aria-hidden="true">→</span>
          </span>
        )}
      </header>
      {children}
    </section>
  );
}

function FlexibleAsiPickers({
  build,
  ctx,
  onChange,
}: {
  build: Build;
  ctx: BuildContext;
  onChange: (partial: Partial<Build>) => void;
}) {
  const amounts = build.customOrigin ? [2, 1] : (ctx.race.flexibleAsi?.amounts ?? []);
  const exclude = build.customOrigin ? [] : (ctx.race.flexibleAsi?.exclude ?? []);
  if (!amounts.length) return null;

  const setPick = (index: number, ability: Ability) => {
    const picks = [...build.flexibleAsiPicks];
    picks[index] = ability;
    onChange({ flexibleAsiPicks: picks });
  };

  const available = ABILITIES.filter((a) => !exclude.includes(a));

  return (
    <div className="row">
      {amounts.map((amount, index) => (
        <Select
          key={index}
          label={`+${amount} to`}
          value={build.flexibleAsiPicks[index] ?? ''}
          onChange={(ability) => setPick(index, ability as Ability)}
          options={[
            { value: '', label: '— choose —' },
            ...available.map((a) => ({ value: a, label: ABILITY_NAMES[a] })),
          ]}
        />
      ))}
    </div>
  );
}

/** An itemised AC or HP calculation, so the total is never just asserted. */
/**
 * The running total, and where each number came from.
 *
 * Armor class and hit points used to have panels of their own, one section
 * away from the strip that showed the same two figures - so the number and its
 * arithmetic were never on screen together, and two of the nine right-hand
 * panels existed only to explain two of the eight figures above them. Clicking
 * a figure opens its own breakdown under the strip instead.
 *
 * One at a time, deliberately: the value of this panel is that it stays short
 * enough to sit above everything else on every section.
 */
/**
 * Which section you are looking at, from where the page is scrolled.
 *
 * An `IntersectionObserver` over the five `<section id>` landmarks, taking
 * whichever is nearest the top of the viewport among those on screen. Cheaper
 * than a scroll handler measuring five boxes on every frame, and it is the
 * only thing here that touches the browser at all.
 *
 * ## Guarded, and what happens without it
 *
 * jsdom implements neither `IntersectionObserver` nor `scrollIntoView`, and
 * `test/setup.ts` stubs neither. So this does nothing there, `section` keeps
 * whatever the rail last set - which is exactly the behaviour §33.4 shipped -
 * and the contextual column stays testable through the click rather than
 * through a polyfill nobody would trust.
 */
function useSectionSpy(onSection: (section: Section) => void) {
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const seen = new Set<Section>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id.replace('section-', '') as Section;
          if (entry.isIntersecting) seen.add(id);
          else seen.delete(id);
        }
        if (!seen.size) return;
        /*
          Whichever of the visible sections starts nearest the band, measured
          now rather than from the entry - a rect captured when a section
          crossed the band is stale by the time another one does, and taking
          the declared order instead reports the section *above* the one being
          read the moment two are in view at once.
        */
        const band = window.innerHeight * 0.1;
        let best: Section | null = null;
        let closest = Infinity;
        for (const entry of SECTIONS) {
          if (!seen.has(entry.id)) continue;
          const node = document.getElementById(`section-${entry.id}`);
          if (!node) continue;
          const distance = Math.abs(node.getBoundingClientRect().top - band);
          if (distance < closest) {
            closest = distance;
            best = entry.id;
          }
        }
        if (best) onSection(best);
      },
      // A band across the upper part of the viewport: "what am I reading",
      // not "what is anywhere on screen", which on a tall panel is both.
      { rootMargin: '-10% 0px -70% 0px', threshold: 0 },
    );
    for (const entry of SECTIONS) {
      const node = document.getElementById(`section-${entry.id}`);
      if (node) observer.observe(node);
    }
    return () => observer.disconnect();
    // `onSection` is a setState function, stable for the component's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/**
 * What is still unchosen, named and linked.
 *
 * The same counts the rail badges show - `openChoicesBySection`, unchanged -
 * with a different consumer. A badge answers "how many"; this answers "which,
 * and where", which is the question you actually have. It is pinned, so it
 * keeps answering it from the middle of the page, where a badge scrolled off
 * the top does not.
 *
 * Nothing here is a *mistake*. Unmade choices are counted; the build review
 * beneath reports what is wrong. Keeping those apart is what stopped the
 * review crying wolf with nine findings on an untouched sheet.
 */
function GlancePanel({ ctx }: { ctx: BuildContext }) {
  const [open, setOpen] = useState<string | null>(null);
  const { build } = ctx;

  const speed = ctx.speed.total;
  const hpMode =
    build.defenses.hpMode === 'average'
      ? 'Fixed average per level, the default in most games.'
      : build.defenses.hpMode === 'rolled'
        ? 'One die per level, rolled at level-up. Any level not yet rolled counts as the average.'
        : build.defenses.hpMode === 'max'
          ? 'Maximum per level.'
        : 'Your own rolled total.';

  const stats: {
    id: string;
    label: string;
    value: string;
    /** Absent for a figure with nothing to explain. */
    detail?: ReactNode;
    /** A rules problem with this number, which must not hide behind a click. */
    flagged?: boolean;
  }[] = [
    { id: 'level', label: 'Level', value: String(ctx.totalLevel) },
    {
      id: 'prof',
      label: 'Prof',
      value: signed(ctx.proficiency),
      detail: (
        <p className="muted" style={{ margin: 0 }}>
          +2 at 1st level and one more at 5th, 9th, 13th and 17th. It follows your character level,
          so a multiclass build never falls behind on it.
        </p>
      ),
    },
    {
      id: 'hp',
      label: 'Hit points',
      value: String(ctx.hp.total),
      detail: (
        <>
          <p className="muted" style={{ marginTop: 0 }}>{hpMode}</p>
          <Breakdown lines={ctx.hp.lines} total={ctx.hp.total} />
          {build.defenses.hpMode !== 'average' && ctx.hp.total !== ctx.hp.averageTotal && (
            <p className="muted" style={{ marginTop: 10 }}>
              The fixed-average total would be {ctx.hp.averageTotal}.
            </p>
          )}
          {ctx.hp.notes.map((note, i) => (
            <p className="note" key={i} style={{ marginTop: 10, marginBottom: 0 }}>
              {note}
            </p>
          ))}
        </>
      ),
    },
    {
      id: 'ac',
      label: 'Armor class',
      value: String(ctx.ac.total),
      flagged: ctx.ac.problems.length > 0,
      detail: (
        <>
          <p className="muted" style={{ marginTop: 0 }}>{ctx.ac.source}</p>
          <Breakdown lines={ctx.ac.lines} total={ctx.ac.total} />
          {ctx.ac.problems.map((problem, i) => (
            <div className="callout error" key={i} style={{ marginTop: 10 }}>
              {problem}
            </div>
          ))}
          {ctx.ac.notes.map((note, i) => (
            <p className="note" key={i} style={{ marginTop: 10, marginBottom: 0 }}>
              {note}
            </p>
          ))}
          {ctx.ac.stealthDisadvantage && (
            <p className="note" style={{ marginTop: 10, marginBottom: 0 }}>
              This armor imposes disadvantage on Stealth checks.
            </p>
          )}
        </>
      ),
    },
  ];

  // Both spell numbers are the same three parts, and neither was explained
  // anywhere before this - they arrived as bare figures on the strip.
  const casting = ctx.spellcasting;
  if (ctx.spellSaveDc !== null && casting.ability) {
    const ability = casting.ability;
    stats.push({
      id: 'dc',
      label: 'Spell DC',
      value: String(ctx.spellSaveDc),
      detail: (
        <Breakdown
          lines={[
            { label: 'Base', value: 8 },
            { label: 'Proficiency bonus', value: ctx.proficiency },
            { label: `${ABILITY_NAMES[ability]} modifier`, value: ctx.mods[ability] },
            ...(ctx.itemEffects.spellBonus
              ? [{ label: 'Magic focus', value: ctx.itemEffects.spellBonus }]
              : []),
          ]}
          total={ctx.spellSaveDc}
        />
      ),
    });
  }
  if (ctx.spellAttack !== null && casting.ability) {
    const ability = casting.ability;
    stats.push({
      id: 'spell-atk',
      label: 'Spell atk',
      value: signed(ctx.spellAttack),
      detail: (
        <Breakdown
          lines={[
            { label: 'Proficiency bonus', value: ctx.proficiency },
            { label: `${ABILITY_NAMES[ability]} modifier`, value: ctx.mods[ability] },
            ...(ctx.itemEffects.spellAttackBonus
              ? [{ label: 'Magic focus', value: ctx.itemEffects.spellAttackBonus }]
              : []),
          ]}
          total={ctx.spellAttack}
        />
      ),
    });
  }

  /*
    §65. The other speeds, and the jumps.

    Folded into the Speed figure's breakdown rather than given figures of
    their own: most characters have neither a climb speed nor a swim one, and
    four more chips on every statline to serve the few who do would cost the
    many. The jump distances go here too because they are the same question -
    how far can this character get - and because the long jump being your
    Strength *score* surprises people every time.
  */
  const movement = movementFor(ctx);
  const jump = jumpDistances(ctx.scores, ctx.mods, movement);
  const otherWays: string[] = [
    ...(movement.climb ? [`Climb ${movement.climb} ft.`] : []),
    ...(movement.swim ? [`Swim ${movement.swim} ft.`] : []),
    ...(movement.climbFree && !movement.climb ? ['Climbing costs no extra movement'] : []),
    ...(movement.swimFree && !movement.swim ? ['Swimming costs no extra movement'] : []),
  ];

  stats.push(
    {
      id: 'speed',
      label: 'Speed',
      value: String(speed),
      detail: (
        <>
          {/* A speed that is just your species' is not worth a breakdown. */}
          {ctx.speed.lines.length > 1 && <Breakdown lines={ctx.speed.lines} total={speed} />}
          <p className="hint">
            Long jump {describeJump(jump.longRunning, jump.longStanding)}. High jump{' '}
            {describeJump(jump.highRunning, jump.highStanding)}. A running jump wants{' '}
            {RUN_UP_FEET} ft. of run-up, and every foot you clear costs a foot of movement.
          </p>
          {otherWays.length > 0 && <p className="hint">{otherWays.join(' · ')}.</p>}
          {!movement.climbFree && !movement.swimFree && (
            <p className="hint">
              Climbing and swimming cost you double — a foot of each costs two feet of movement.
            </p>
          )}
        </>
      ),
    },
    {
      id: 'initiative',
      label: 'Initiative',
      value: signed(ctx.mods.dex),
    },
  );

  const showing = stats.find((stat) => stat.id === open && stat.detail);

  return (
    <Panel title="At a glance" subtitle="Tap a figure to see where it comes from.">
      <div className="statline">
        {stats.map((stat) =>
          stat.detail ? (
            <button
              key={stat.id}
              className={`stat ${open === stat.id ? 'is-open' : ''} ${stat.flagged ? 'is-flagged' : ''}`}
              aria-expanded={open === stat.id}
              onClick={() => setOpen(open === stat.id ? null : stat.id)}
            >
              <div className="k">{stat.label}</div>
              <div className="v">{stat.value}</div>
            </button>
          ) : (
            <div className="stat" key={stat.id}>
              <div className="k">{stat.label}</div>
              <div className="v">{stat.value}</div>
            </div>
          ),
        )}
      </div>

      {showing && (
        <div className="glance-detail">
          <div className="field-label">{showing.label}</div>
          {showing.detail}
        </div>
      )}
    </Panel>
  );
}

function Breakdown({ lines, total }: { lines: Line[]; total: number }) {
  return (
    <ul className="reasons">
      {lines.map((line, i) => (
        <li key={i}>
          <span className={`delta ${line.value >= 0 ? 'pos' : 'neg'}`}>
            {line.value >= 0 ? '+' : ''}
            {line.value}
          </span>
          <span>{line.label}</span>
        </li>
      ))}
      <li style={{ borderTop: '1px solid var(--border)', fontWeight: 600 }}>
        <span className="delta">{total}</span>
        <span>Total</span>
      </li>
    </ul>
  );
}

function DefensesPanel({
  build,
  ctx,
  patch,
  picker,
  onPicker,
}: {
  build: Build;
  ctx: BuildContext;
  patch: (partial: Partial<Build>) => void;
} & PickerProps) {
  const defenses = build.defenses;
  const setDefenses = (partial: Partial<Build['defenses']>) =>
    patch({ defenses: { ...defenses, ...partial } });

  const proficiencies = armorProficiencies(ctx.slices, ctx.race, ctx.featIds, build);

  // Show what each option would actually give, and mark the ones this
  // character is not trained in rather than hiding them.
  const armorOptions = ARMOR.map((armor) => {
    const dex =
      armor.dexCap === null
        ? ctx.mods.dex
        : Math.min(ctx.mods.dex, armor.category === 'medium' && ctx.featIds.has('medium-armor-master') ? 3 : armor.dexCap);
    const ac = armor.category === 'none' ? null : armor.baseAc + dex;
    const proficient = armor.category === 'none' || proficiencies.has(armor.category);
    return {
      value: armor.id,
      label: `${armor.name}${ac !== null ? ` — AC ${ac}` : ''}${proficient ? '' : ' (not proficient)'}`,
      group: ARMOR_CATEGORY_LABEL[armor.category],
    };
  });

  const bonusOptions = [0, 1, 2, 3].map((n) => ({ value: String(n), label: n ? `+${n}` : 'None' }));

  return (
    <ChoiceRow
      {...rowState('defenses', { picker, onPicker })}
      title="Defenses"
      summary={`AC ${ctx.ac.total} · ${ctx.hp.total} hit points`}
      /*
        Not removable: armour is a choice from a list, not a thing you add and
        drop, so there is nothing for an ✕ to do. The chips are here to say
        what you are wearing without opening anything.
      */
      taken={[
        { id: 'armor', label: ARMOR.find((a) => a.id === defenses.armorId)?.name ?? 'No armor' },
        ...(defenses.shield ? [{ id: 'shield', label: 'Shield' }] : []),
      ]}
    >
      <Select
        label="Armor"
        value={defenses.armorId}
        onChange={(armorId) => setDefenses({ armorId })}
        options={armorOptions}
      />

      <label className="checkbox">
        <input
          type="checkbox"
          checked={defenses.shield}
          onChange={(e) => setDefenses({ shield: e.target.checked })}
        />
        <span>
          Shield (+2 AC)
          {!proficiencies.has('shield') && ' — this character is not proficient with shields'}
        </span>
      </label>

      <div className="row">
        <Select
          label="Magic armor"
          value={String(defenses.armorMagicBonus)}
          onChange={(v) => setDefenses({ armorMagicBonus: Number(v) })}
          options={bonusOptions}
        />
        <Select
          label="Magic shield"
          value={String(defenses.shieldMagicBonus)}
          onChange={(v) => setDefenses({ shieldMagicBonus: Number(v) })}
          options={bonusOptions}
        />
        <label className="field">
          <span>Other AC</span>
          <input
            type="number"
            value={defenses.miscAcBonus}
            onChange={(e) => setDefenses({ miscAcBonus: Number(e.target.value) || 0 })}
          />
        </label>
      </div>
      <p className="muted" style={{ marginTop: -4, marginBottom: 14 }}>
        "Other AC" covers a Ring or Cloak of Protection, cover, or anything else flat.
      </p>

      <div className="row">
        <Select
          label="Hit points per level"
          value={defenses.hpMode}
          onChange={(hpMode) => setDefenses({ hpMode: hpMode as Build['defenses']['hpMode'] })}
          options={[
            { value: 'average', label: 'Fixed average (default)' },
            { value: 'max', label: 'Maximum (house rule)' },
            { value: 'rolled', label: 'Rolled, one die per level' },
            { value: 'manual', label: 'I rolled — enter my total' },
          ]}
        />
        {defenses.hpMode === 'manual' && (
          <label className="field">
            <span>Hit dice total</span>
            <input
              type="number"
              value={defenses.manualHitDiceTotal ?? ctx.hp.averageTotal}
              onChange={(e) => setDefenses({ manualHitDiceTotal: Number(e.target.value) || 0 })}
            />
          </label>
        )}
        <label className="field">
          <span>Other HP</span>
          <input
            type="number"
            value={defenses.miscHpBonus}
            onChange={(e) => setDefenses({ miscHpBonus: Number(e.target.value) || 0 })}
          />
        </label>
      </div>
    </ChoiceRow>
  );
}

/**
 * 2024 backgrounds offer three abilities; you take +2/+1 across two of them, or
 * +1 to all three.
 */
function BackgroundAsiPickers({
  build,
  background,
  onChange,
}: {
  build: Build;
  background: { abilities?: Ability[]; name: string };
  onChange: (partial: Partial<Build>) => void;
}) {
  const abilities = background.abilities ?? [];
  const { mode, picks } = build.backgroundAsi;

  const setPick = (index: number, ability: Ability) => {
    const next = [...picks];
    next[index] = ability;
    // The +2 and the +1 must land on different abilities.
    if (next[0] && next[1] && next[0] === next[1]) {
      next[index === 0 ? 1 : 0] = abilities.find((a) => a !== ability) ?? next[index === 0 ? 1 : 0];
    }
    onChange({ backgroundAsi: { mode, picks: next } });
  };

  return (
    <>
      <div className="field" role="group" aria-label={`Ability increases from ${background.name}`}>
        <span className="field-label">Ability increases from {background.name}</span>
        <div className="btn-row">
          <button
            className={`btn btn-sm ${mode === '2+1' ? 'btn-primary' : ''}`}
            aria-pressed={mode === '2+1'}
            onClick={() => onChange({ backgroundAsi: { mode: '2+1', picks } })}
          >
            +2 and +1
          </button>
          <button
            className={`btn btn-sm ${mode === '1+1+1' ? 'btn-primary' : ''}`}
            aria-pressed={mode === '1+1+1'}
            onClick={() => onChange({ backgroundAsi: { mode: '1+1+1', picks: [] } })}
          >
            +1 to all three
          </button>
        </div>
      </div>

      {mode === '2+1' ? (
        <div className="row">
          {[2, 1].map((amount, index) => (
            <Select
              key={index}
              label={`+${amount} to`}
              value={picks[index] ?? ''}
              onChange={(ability) => setPick(index, ability as Ability)}
              options={[
                { value: '', label: '— choose —' },
                ...abilities.map((a) => ({ value: a, label: ABILITY_NAMES[a] })),
              ]}
            />
          ))}
        </div>
      ) : (
        <p className="muted" style={{ marginTop: -4, marginBottom: 12 }}>
          +1 to {abilities.map((a) => ABILITY_NAMES[a]).join(', ')}.
        </p>
      )}
    </>
  );
}

/**
 * Skills, expertise and the two passive scores. Grouped by governing ability,
 * because that is how you read a character sheet and because it makes the
 * dumped-stat skills obvious at a glance.
 */
function ProficienciesPanel({
  build,
  ctx,
  patch,
  picker,
  onPicker,
}: {
  build: Build;
  ctx: BuildContext;
  patch: (partial: Partial<Build>) => void;
} & PickerProps) {
  const p = ctx.proficiencies;
  const legal = legalPicks({ build, race: ctx.race, slices: ctx.slices, featIds: ctx.featIds });

  const ranked = new Map(recommendSkills(ctx).map((s, i) => [s.skill, { rank: i, ...s }]));
  /*
    §159: the doubling has its own ranker - worth most where you already roll
    well - which was written and never called, so the 2× buttons stood with
    no guidance at all. Its top picks, while any expertise is still open.
  */
  const doubleThese = new Map(
    (p.openExpertisePicks > 0 ? recommendExpertise(ctx, Math.max(2, p.openExpertisePicks)) : []).map(
      (s) => [s.skill, s],
    ),
  );

  const togglePick = (skill: SkillId) => {
    const picked = build.skillIds.includes(skill);
    patch({
      skillIds: picked
        ? build.skillIds.filter((s) => s !== skill)
        : [...build.skillIds, skill],
      // Dropping a proficiency drops any expertise resting on it.
      expertiseIds: picked ? build.expertiseIds.filter((s) => s !== skill) : build.expertiseIds,
    });
  };

  const toggleExpertise = (skill: SkillId) =>
    patch({
      expertiseIds: build.expertiseIds.includes(skill)
        ? build.expertiseIds.filter((s) => s !== skill)
        : [...build.expertiseIds, skill],
    });

  const fill = () => patch({ skillIds: [...build.skillIds, ...fillSkillPicks(ctx, legal)] });

  const subtitle = [
    p.openSkillPicks
      ? `${p.openSkillPicks} skill ${p.openSkillPicks === 1 ? 'pick' : 'picks'} still open`
      : `${p.skillPicks} ${p.skillPicks === 1 ? 'pick' : 'picks'}, all assigned`,
    p.expertisePicks
      ? `${p.expertisePicks - p.openExpertisePicks}/${p.expertisePicks} expertise assigned`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ChoiceRow
      {...rowState('proficiencies', { picker, onPicker })}
      title="Proficiencies"
      summary={subtitle}
      emptyLabel="no skills chosen yet"
      /* The picks, not the grants: a class's fixed proficiency is not
         something an ✕ can take away, and offering one would lie. */
      taken={build.skillIds.map((skill) => ({
        id: skill,
        label: `${skillName(skill)}${build.expertiseIds.includes(skill) ? ' · expertise' : ''}`,
        onRemove: () => togglePick(skill),
      }))}
    >
      <div className="statline" style={{ marginBottom: 14 }}>
        <div>
          <div className="k">Passive Perception</div>
          <div className="v">{p.passivePerception}</div>
        </div>
        <div>
          <div className="k">Passive Investigation</div>
          <div className="v">{p.passiveInvestigation}</div>
        </div>
      </div>

      {p.openSkillPicks > 0 && (
        <button className="btn btn-primary btn-sm" style={{ marginBottom: 14 }} onClick={fill}>
          Fill {p.openSkillPicks} open {p.openSkillPicks === 1 ? 'pick' : 'picks'} with
          recommendations
        </button>
      )}

      {ABILITIES.map((ability) => {
        const lines = p.skills.filter((line) => line.ability === ability);
        // Nothing keys off Constitution, so it gets no heading.
        if (lines.length === 0) return null;
        return (
          <div key={ability} style={{ marginBottom: 12 }}>
            <div className="field-label" style={{ marginBottom: 4 }}>
              {ABILITY_NAMES[ability]}
            </div>
            {lines.map((line) => {
              const pickable = legal.has(line.skill);
              const isPick = build.skillIds.includes(line.skill);
              const canExpertise = line.proficient && (p.expertisePicks > 0 || line.expertise);
              const suggestion = ranked.get(line.skill);
              const recommended =
                !line.proficient && pickable && p.openSkillPicks > 0 && (suggestion?.rank ?? 99) < 4;

              return (
                <div className="skill-row" key={line.skill}>
                  <label className="skill-name">
                    <input
                      type="checkbox"
                      checked={isPick}
                      disabled={!pickable || (line.proficient && !isPick)}
                      onChange={() => togglePick(line.skill)}
                      aria-label={`${line.name} proficiency`}
                    />
                    <span className={line.proficient ? 'is-proficient' : ''}>{line.name}</span>
                    {line.expertise && <span className="tag">expertise</span>}
                    {line.halfProficiency && <span className="tag">half</span>}
                    {recommended && <span className="tag rec">recommended</span>}
                    {doubleThese.has(line.skill) && !line.expertise && (
                      <span className="tag rec" title={doubleThese.get(line.skill)!.headline}>
                        double this
                      </span>
                    )}
                  </label>
                  <span className="skill-mod">
                    {line.modifier >= 0 ? '+' : ''}
                    {line.modifier}
                  </span>
                  {canExpertise && (
                    <button
                      className={`btn btn-sm ${line.expertise ? 'btn-primary' : ''}`}
                      onClick={() => toggleExpertise(line.skill)}
                      aria-pressed={line.expertise}
                      aria-label={`${line.name} expertise`}
                    >
                      2×
                    </button>
                  )}
                  {line.sources.length > 0 && !isPick && (
                    <span className="src">{line.sources.join(', ')}</span>
                  )}
                  {recommended && suggestion && <span className="src">{suggestion.headline}</span>}
                </div>
              );
            })}
          </div>
        );
      })}

      {p.notes.map((note, i) => (
        <p className="note" key={i}>
          {note}
        </p>
      ))}

      {p.tools.length > 0 && (
        <p className="muted" style={{ marginTop: 10 }}>
          <strong>Tools:</strong> {p.tools.join(', ')}
        </p>
      )}
      {p.languages.open > 0 && (
        <p className="muted">
          {p.languages.open} extra {p.languages.open === 1 ? 'language' : 'languages'} to choose —
          in <strong>Tools and languages</strong>, further down this section. Languages are tracked
          but not scored: which ones matter is a question for your DM.
        </p>
      )}
    </ChoiceRow>
  );
}

/**
 * The choices a class feature hands you: a Fighting Style, a Pact Boon,
 * invocations, metamagic, maneuvers. Only kinds this character actually has
 * slots in appear, so a Wizard is never shown an empty invocation list.
 */
function ClassOptionsPanel({
  build,
  ctx,
  patch,
  picker,
  onPicker,
}: {
  build: Build;
  ctx: BuildContext;
  patch: (partial: Partial<Build>) => void;
  /* Which catalogue is open, across the whole Builder. See `ChoiceRow`. */
  picker: string | null;
  onPicker: (id: string | null) => void;
}) {
  const groups = optionGroups(ctx);
  /*
    Which group is showing its whole list rather than the top three. Separate
    from `picker`, which is *which catalogue is open at all* - one is "show me
    the rest of the maneuvers", the other is "show me maneuvers".

    Hooks cannot live behind the early return below, so it is declared first.
  */
  const [expanded, setExpanded] = useState<string[]>([]);
  if (!groups.length) return null;

  const agonizing = agonizingChoices(build);
  const eligibleCantrips = ctx.spellcasting.chosen.filter((spell) =>
    warlockDamageCantrip(build, spell, ctx.spellcasting.sources),
  );
  const setAgonizing = (ids: string[]) => patch({ agonizingBlastIds: ids });

  const toggle = (id: string, kind: string) => {
    if (id === AGONIZING_BLAST && build.ruleset === '2024') {
      const held = build.classOptionIds.includes(id);
      patch({
        classOptionIds: held ? build.classOptionIds.filter((o) => o !== id) : [...build.classOptionIds, id],
        agonizingBlastIds: held ? undefined : [],
      });
      return;
    }
    if (kind === 'pact-boon') {
      // Exactly one, and changing it can invalidate invocations that needed
      // the old one - so report what it dropped rather than silently pruning.
      const next = { ...build, pactBoon: build.pactBoon === id ? undefined : id };
      const reconciled = reconcileClassOptions(next, deriveBuild(next));
      patch({ pactBoon: reconciled.build.pactBoon, classOptionIds: reconciled.build.classOptionIds });
      return;
    }
    // A 2024 pact saved before it became an invocation (§168) is still in
    // `pactBoon`, so that is where it has to be taken away from.
    if (build.pactBoon === id) {
      patch({ pactBoon: undefined, classOptionIds: build.classOptionIds.filter((o) => o !== id) });
      return;
    }
    patch({
      classOptionIds: build.classOptionIds.includes(id)
        ? build.classOptionIds.filter((o) => o !== id)
        : [...build.classOptionIds, id],
    });
  };

  /*
    No subtitle. It used to count each group here - "fighting styles: 0/1 ·
    maneuvers: 0/3" - and since §33.2 every row says its own count on its own
    line, so this was the same sentence twice.
  */
  return (
    <Panel title="Class options">
      {groups.map((group) => {
        const taken = group.suggestions.filter((s) => s.taken);
        const available = group.suggestions.filter((s) => !s.taken && s.eligible);
        const isExpanded = expanded.includes(group.kind);
        /*
          Three, not eight. A Battle Master choosing a fighting style and three
          maneuvers was shown sixteen ranked cards for two decisions, which is
          most of a screen of things you are not going to take. The list is
          ranked, so the fourth-best is rarely the answer - and when it is, the
          whole list is one click away.

          What you have already taken is never truncated: an option you cannot
          see is an option you cannot remove.
        */
        const shown = group.open > 0 ? (isExpanded ? available : available.slice(0, 3)) : [];
        const hidden = available.length - shown.length;
        const rowId = `class-option-${group.kind}`;

        return (
          <ChoiceRow
            key={group.kind}
            id={rowId}
            title={group.label}
            summary={
              group.open > 0
                ? `${group.slots - group.open} of ${group.slots} chosen · ${group.open} to choose`
                : `all ${group.slots} chosen`
            }
            /*
              The chips are the taken options, and each removes itself. This is
              the row's whole claim to being closeable: the catalogue of what
              you have not taken can be hidden, but what you *have* cannot.
            */
            taken={taken.map((suggestion) => ({
              id: suggestion.id,
              label: group.kind === 'invocation' && build.ruleset === '2024' && suggestion.id === AGONIZING_BLAST
                ? `Agonizing Blast (${agonizing.map((id) => spellById(id, build.ruleset)?.name ?? id).join(', ') || 'choose a cantrip'})`
                : suggestion.option.name,
              onRemove: () => toggle(suggestion.id, group.kind),
            }))}
            open={picker === rowId}
            onOpen={(next) => onPicker(next ? rowId : null)}
          >
            {[...taken, ...shown].map((suggestion, index) => (
              <OptionCard
                key={suggestion.id}
                suggestion={suggestion}
                rank={index + 1}
                onToggle={() => toggle(suggestion.id, group.kind)}
              />
            ))}

            {group.kind === 'invocation' && build.ruleset === '2024' && build.classOptionIds.includes(AGONIZING_BLAST) && (
              <div>
                {(agonizing.length ? agonizing : ['']).map((id, index) => (
                  <div key={index}>
                    <label>
                      Agonizing Blast cantrip
                      <select value={eligibleCantrips.some((spell) => spell.id === id) ? id : ''}
                        onChange={(e) => setAgonizing(agonizing.length
                          ? agonizing.map((pick, i) => i === index ? e.target.value : pick)
                          : [e.target.value])}>
                        <option value="" disabled>Choose a known Warlock damage cantrip</option>
                        {eligibleCantrips.filter((spell) => spell.id === id || !agonizing.includes(spell.id))
                          .map((spell) => <option key={spell.id} value={spell.id}>{spell.name}</option>)}
                      </select>
                    </label>
                    {agonizing.length > 1 && (
                      <button type="button" className="btn btn-sm"
                        onClick={() => setAgonizing(agonizing.filter((_, i) => i !== index))}>
                        Remove cantrip
                      </button>
                    )}
                  </div>
                ))}
                {group.open > 0 && agonizing.length > 0 && eligibleCantrips.some((spell) => !agonizing.includes(spell.id)) && (
                  <button type="button" className="btn btn-sm"
                    onClick={() => setAgonizing([...agonizing, eligibleCantrips.find((spell) => !agonizing.includes(spell.id))!.id])}>
                    Add another Agonizing Blast
                  </button>
                )}
              </div>
            )}

            {group.open > 0 && hidden > 0 && (
              <button
                className="btn btn-sm"
                onClick={() => setExpanded([...expanded, group.kind])}
              >
                {/* The label carries its own case: "maneuvers" is a common
                    noun, "Eldritch Invocations" is not. */}
                Show {hidden} more {group.label}
              </button>
            )}
            {group.open > 0 && isExpanded && available.length > 3 && (
              <button
                className="btn btn-sm"
                onClick={() => setExpanded(expanded.filter((k) => k !== group.kind))}
              >
                Show fewer
              </button>
            )}
            {group.open > 0 && available.length > 3 && (
              <p className="muted" style={{ marginTop: 6 }}>
                Ranked against this build, so the order changes with your combat profile and pact.
              </p>
            )}
          </ChoiceRow>
        );
      })}
    </Panel>
  );
}

function OptionCard({
  suggestion,
  rank,
  onToggle,
}: {
  suggestion: OptionSuggestion;
  rank: number;
  onToggle: () => void;
}) {
  return (
    <details
      className={`suggestion ${suggestion.taken ? 'is-top' : ''} ${!suggestion.eligible ? 'is-blocked' : ''}`}
    >
      <summary>
        <span className="rank">{suggestion.taken ? '✓' : rank}</span>
        <span className="title">
          <strong>{suggestion.option.name}</strong>
          <span className="src">{suggestion.option.source}</span>
        </span>
        <FitBar score={suggestion.score} />
      </summary>
      <div className="body">
        <p>{suggestion.option.summary}</p>
        {!suggestion.eligible && (
          <div className="callout error" style={{ marginBottom: 10 }}>
            {suggestion.blockedBy.join('; ')}
          </div>
        )}
        <ReasonList reasons={suggestion.reasons} />
        {suggestion.eligible && (
          <button className="btn btn-sm" style={{ marginTop: 12 }} onClick={onToggle}>
            {suggestion.taken ? `Remove ${suggestion.option.name}` : `Take ${suggestion.option.name}`}
          </button>
        )}
      </div>
    </details>
  );
}

/**
 * Slots, what is recorded, and ranked picks for what is not.
 *
 * The levels are tabs rather than one long list: a Wizard 9 can draw from over
 * a hundred spells, and a single scrolling column of them is not a choice, it
 * is a wall.
 */
function SpellsPanel({
  build,
  ctx,
  patch,
  picker,
  onPicker,
}: {
  build: Build;
  ctx: BuildContext;
  patch: (partial: Partial<Build>) => void;
} & PickerProps) {
  const casting = ctx.spellcasting;
  const groups = spellGroups(ctx);
  const [level, setLevel] = useState(0);
  /* §85: ten levels wearing role="tab", answering no arrow key and costing
     ten presses of Tab to walk past. */
  const { tablistProps, tabProps } = useRovingTabs();
  const [query, setQuery] = useState('');
  // A character who does not cast still needs this panel if they are carrying a
  // spell from a class they used to have - otherwise it is stranded on the
  // build with nothing on screen able to remove it.
  const hasNothingToShow = !casting.casts || !groups.length;
  if (hasNothingToShow && !casting.illegal.length) return null;

  const active = groups.find((g) => g.level === level) ?? groups[0];
  const search = query.trim().toLowerCase();

  /*
    Which class taught a spell only matters to a multiclass caster with two
    casting abilities, and for them it decides the DC it is cast at. Where only
    one of their classes could have taught it there is nothing to ask, so it is
    recorded silently; where two could, the pick defaults to the better of them
    and the card offers the choice.
  */
  const teachersOf = (id: string) => {
    const spell = spellById(id, build.ruleset);
    return spell ? casting.sources.filter((s) => spell.classes.includes(s.classId)) : [];
  };
  /*
    The default has to be the class that casts it best, because that is what
    `sourceForSpell` falls back to. Anything else and the card would say one
    thing while the sheet printed another.
  */
  const bestTeacher = (id: string) =>
    teachersOf(id).reduce<CastingSource | undefined>(
      (found, s) => (!found || s.saveDc > found.saveDc ? s : found),
      undefined,
    );

  const toggle = (id: string) => {
    const dropping = build.spellIds.includes(id);
    const sources = { ...(build.spellSources ?? {}) };
    if (dropping) delete sources[id];
    else {
      const best = bestTeacher(id);
      if (best) sources[id] = best.classId;
    }
    patch({
      spellIds: dropping ? build.spellIds.filter((s) => s !== id) : [...build.spellIds, id],
      spellSources: Object.keys(sources).length ? sources : undefined,
    });
  };

  const setSource = (id: string, classId: ClassId) =>
    patch({ spellSources: { ...(build.spellSources ?? {}), [id]: classId } });

  const togglePrepared = (id: string) =>
    patch({
      preparedIds: build.preparedIds.includes(id)
        ? build.preparedIds.filter((s) => s !== id)
        : [...build.preparedIds, id],
    });

  const knownLabel =
    casting.spellsKnown !== null
      ? `${casting.spellsKnown - casting.openSpells}/${casting.spellsKnown} known`
      : casting.preparesFromBook
        ? `${build.spellIds.filter((id) => (casting.chosen.find((c) => c.id === id)?.level ?? 0) > 0).length} in the book, ${casting.prepared.length}/${casting.spellsPrepared} prepared`
        : casting.spellsPrepared !== null
          ? `${casting.spellsPrepared - casting.openSpells}/${casting.spellsPrepared} prepared`
          : null;

  const subtitle = [
    `${casting.cantripsKnown - casting.openCantrips}/${casting.cantripsKnown} cantrips`,
    knownLabel,
    casting.saveDc !== null ? `save DC ${casting.saveDc}` : null,
    casting.attackBonus !== null ? `spell attack +${casting.attackBonus}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // A search crosses every level - looking for Counterspell should not require
  // knowing it is 3rd level - and shows every match, since you asked for it by
  // name. Browsing stays capped, because a Wizard can draw from nearly 200.
  const pool = search
    ? groups.flatMap((g) => g.suggestions).filter((s) => matchesSpell(s, search))
    : (active?.suggestions ?? []);

  const taken = pool.filter((s) => s.taken);
  // Granted spells are yours already, so they belong beside the ones you took
  // rather than in the ranked list of things to consider.
  const granted = pool.filter((s) => s.granted && !s.taken);
  const offered = pool.filter((s) => !s.taken && !s.granted);
  const SHOWN = 10;
  const shown = search ? offered : offered.slice(0, SHOWN);

  const openPicks = casting.openCantrips + casting.openSpells;
  const topPicks = openPicks > 0 ? recommendSpells(ctx, 4) : [];

  return (
    <ChoiceRow
      {...rowState('spells', { picker, onPicker })}
      title="Spells"
      summary={hasNothingToShow ? 'this character no longer casts' : subtitle}
      emptyLabel="none chosen yet"
      /*
        Every spell you took, which for a high-level wizard is a long row of
        chips - and it should be. The list of what you *have* is the character;
        the ranked list of what you have not is the catalogue, and only the
        catalogue folds away. Granted spells are not here: an ✕ cannot take
        back a domain spell.
      */
      taken={build.spellIds.map((id) => ({
        id,
        label: spellById(id, build.ruleset)?.name ?? id,
        onRemove: () => toggle(id),
      }))}
    >
      {!hasNothingToShow && (
      <div className="slot-row">
        {casting.bySpellLevel.map((count, index) =>
          count > 0 ? (
            <div className="slot-cell" key={index}>
              <div className="k">{index + 1}</div>
              <div className="v">{count}</div>
            </div>
          ) : null,
        )}
        {casting.pact && (
          <div className="slot-cell is-pact" key="pact">
            <div className="k">Pact {casting.pact.level}</div>
            <div className="v">{casting.pact.count}</div>
          </div>
        )}
        {!casting.bySpellLevel.some((c) => c > 0) && !casting.pact && (
          <p className="muted" style={{ margin: 0 }}>
            No spell slots yet — cantrips only.
          </p>
        )}
      </div>
      )}

      {/*
        A spell that is off every list this character can draw from has no card
        anywhere else, because the tabs are built from what you *can* cast. It
        gets one here, or it would be stranded on the build with no way out.
      */}
      {/*
        A book caster is the one case where what you have recorded and what you
        can cast today are different lists. A Sorcerer knows eight spells and
        can cast all eight; a Wizard copies far more than that into a book and
        decides each morning which of it is live. So the book is the rows and
        the ticks are the morning.
      */}
      {casting.preparesFromBook && casting.chosen.some((s) => s.level > 0) && (
        <div style={{ marginTop: 14 }}>
          <div className="field-label" style={{ marginBottom: 6 }}>
            Prepared today — {casting.prepared.length}/{casting.spellsPrepared} from your spellbook
          </div>
          {[...casting.chosen]
            .filter((spell) => spell.level > 0)
            .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
            .map((spell) => (
              <label className="prepared-row" key={spell.id}>
                <input
                  type="checkbox"
                  checked={build.preparedIds.includes(spell.id)}
                  onChange={() => togglePrepared(spell.id)}
                />
                <span className="name">{spell.name}</span>
                <span className="src">{describeSpell(spell)}</span>
              </label>
            ))}
          <p className="muted" style={{ marginTop: 6 }}>
            Cantrips are always ready and are not prepared. Changing what is prepared takes a long
            rest plus a minute per spell level.
          </p>
        </div>
      )}

      {casting.illegal.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="field-label" style={{ marginBottom: 6 }}>
            Not on any list you can draw from
          </div>
          {casting.illegal.map((spell) => (
            <div className="suggestion is-blocked" key={spell.id}>
              <div className="body" style={{ display: 'block', padding: '10px 14px' }}>
                <strong>{spell.name}</strong> <span className="src">{describeSpell(spell)}</span>
                <button className="btn btn-sm" style={{ marginLeft: 10 }} onClick={() => toggle(spell.id)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/*
        Which level to look at is itself a question when you have eight picks
        open, so the best few across every level you can reach come first.
      */}
      {openPicks > 0 && !search && topPicks.length > 0 && (
        <p className="note" style={{ marginTop: 12 }}>
          <strong>{openPicks} still to pick.</strong> Best across every level you can reach:{' '}
          {topPicks.map((s, i) => (
            <span key={s.id}>
              {i > 0 && ', '}
              <button className="linkish" onClick={() => toggle(s.id)} title={s.headline}>
                {s.spell.name}
              </button>
            </span>
          ))}
          .
        </p>
      )}

      {!hasNothingToShow && (
        <div className="searchbar" style={{ marginTop: 12 }}>
          <input
            type="text"
            placeholder="Search every spell you can cast…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      {!search && !hasNothingToShow && (
        <div className="spell-levels" role="tablist" {...tablistProps}>
          {groups.map((group) => (
            <button
              key={group.level}
              role="tab"
              aria-selected={group.level === active.level}
              {...tabProps(group.level === active.level)}
              onClick={() => setLevel(group.level)}
            >
              {group.level === 0 ? 'Cantrips' : group.level}
            </button>
          ))}
        </div>
      )}

      {search && !pool.length && (
        <p className="muted">Nothing on your lists matches “{query.trim()}”.</p>
      )}

      {/*
        What you have comes first and is never truncated - a recorded spell you
        cannot see is one you cannot remove.
      */}
      {taken.map((suggestion) => {
        const teachers = teachersOf(suggestion.id);
        return (
          <div key={suggestion.id}>
            <SpellCard ruleset={build.ruleset} suggestion={suggestion} onToggle={() => toggle(suggestion.id)} />
            {/*
              Only where it is a real question. One class and there is nothing
              to choose; one casting class and the whole idea does not apply.
            */}
            {teachers.length > 1 && (
              <div className="spell-source">
                <span>Learned as a</span>
                {teachers.map((s) => (
                  <button
                    key={s.classId}
                    type="button"
                    className={
                      (build.spellSources?.[suggestion.id] ??
                        bestTeacher(suggestion.id)?.classId) === s.classId
                        ? 'is-on'
                        : ''
                    }
                    onClick={() => setSource(suggestion.id, s.classId)}
                    title={`Cast at DC ${s.saveDc} on ${ABILITY_NAMES[s.ability]}`}
                  >
                    {s.className} · DC {s.saveDc}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {granted.length > 0 && (
        <>
          <div className="field-label" style={{ margin: '10px 0 6px' }}>
            Granted by your class — always prepared, and free
          </div>
          {granted.map((suggestion) => (
            <SpellCard
              ruleset={build.ruleset}
              key={suggestion.id}
              suggestion={suggestion}
              onToggle={() => toggle(suggestion.id)}
            />
          ))}
        </>
      )}
      {shown.map((suggestion, index) => (
        <SpellCard
              ruleset={build.ruleset}
          key={suggestion.id}
          suggestion={suggestion}
          rank={index + 1}
          onToggle={() => toggle(suggestion.id)}
        />
      ))}

      {!search && offered.length > SHOWN && (
        <p className="muted" style={{ marginTop: 4 }}>
          Showing {SHOWN} of {offered.length} you could still take. Scored spells come first and are
          ranked against this build; the rest are legal picks the app has no opinion on.
        </p>
      )}

      {casting.notes.map((note, i) => (
        <p className="note" key={i}>
          {note}
        </p>
      ))}
    </ChoiceRow>
  );
}

/** Name, school and summary, so a half-remembered effect still finds the spell. */
function matchesSpell(suggestion: SpellSuggestion, search: string): boolean {
  const spell = suggestion.spell;
  return (
    spell.name.toLowerCase().includes(search) ||
    spell.school.includes(search) ||
    spell.summary.toLowerCase().includes(search)
  );
}

function SpellCard({
  suggestion,
  ruleset,
  rank,
  onToggle,
}: {
  suggestion: SpellSuggestion;
  ruleset: Ruleset;
  rank?: number;
  onToggle: () => void;
}) {
  const spell = suggestion.spell;
  return (
    <details className={`suggestion ${suggestion.taken ? 'is-top' : ''}`}>
      <summary>
        <span className="rank">{suggestion.taken ? '✓' : (rank ?? '·')}</span>
        <span className="title">
          <strong>{spell.name}</strong>
          <span className="src">{describeSpell(spell)}</span>
        </span>
        {suggestion.score !== null ? (
          <FitBar score={suggestion.score} />
        ) : (
          <span className="tag" title="No opinion recorded for this spell">
            unrated
          </span>
        )}
      </summary>
      <div className="body">
        <p>{spell.summary}</p>
        <div className="statline" style={{ marginBottom: 10 }}>
          <div>
            <div className="k">Casting</div>
            <div className="v sm">{CASTING_TIME_LABELS[spell.castingTime]}</div>
          </div>
          <div>
            <div className="k">Range</div>
            <div className="v sm">{spell.range}</div>
          </div>
          <div>
            <div className="k">Duration</div>
            <div className="v sm">{spell.duration}</div>
          </div>
          {spell.damage && (
            <div>
              <div className="k">Damage</div>
              <div className="v sm">
                {describeDamage(spell)}
              </div>
            </div>
          )}
          {spell.healing && (
            <div>
              <div className="k">Heals</div>
              <div className="v sm">{describeHealing(spell)}</div>
            </div>
          )}
        </div>
        {spell.note && <p className="note">{spell.note}</p>}
        <ReasonList reasons={suggestion.reasons} />
        {/* The verdict and the ranking come first; the rules are for after you
            have chosen, so they sit at the bottom behind a disclosure. */}
        <RulesDisclosure kind="spell" name={spell.name} ruleset={ruleset} />
        {suggestion.granted && !suggestion.taken ? (
          <p className="muted" style={{ marginTop: 12, marginBottom: 0 }}>
            Your class or subclass grants this. It is always prepared and costs you none of
            your picks, so there is nothing to add — and taking it as a pick as
            well would spend one for nothing.
          </p>
        ) : (
          <button className="btn btn-sm" style={{ marginTop: 12 }} onClick={onToggle}>
            {suggestion.taken ? `Remove ${spell.name}` : `Add ${spell.name}`}
          </button>
        )}
      </div>
    </details>
  );
}

/** What this character has, and what the next level brings. */
function ClassFeaturesPanel({ ctx }: { ctx: BuildContext }) {
  const held = ctx.features;
  const next = ctx.slices.flatMap((slice) =>
    classFeaturesAtExactly(slice.klass.id, slice.entry.level + 1, ctx.build.ruleset).map((f) => ({
      ...f,
      source: slice.klass.name,
    })),
  );

  const byLevel = new Map<number, typeof held>();
  for (const feature of held) {
    byLevel.set(feature.level, [...(byLevel.get(feature.level) ?? []), feature]);
  }

  return (
    <Panel
      title="Class features"
      subtitle={`${held.length} features from ${ctx.slices.map((s) => `${s.klass.name} ${s.entry.level}`).join(' / ')}.`}
    >
      {[...byLevel.keys()]
        .sort((a, b) => a - b)
        .map((level) => (
          <div key={level} style={{ marginBottom: 10 }}>
            <div className="field-label" style={{ marginBottom: 3 }}>
              Level {level}
            </div>
            {byLevel.get(level)!.map((feature, i) => (
              <div className="feature-row" key={`${feature.name}-${i}`}>
                <strong>{feature.name}</strong>
                <span className="src">{feature.source}</span>
                <p>{feature.summary}</p>
              </div>
            ))}
          </div>
        ))}

      {next.length > 0 && (
        <div className="feature-next">
          <div className="field-label" style={{ marginBottom: 3 }}>
            Next level
          </div>
          {next.map((feature, i) => (
            <div className="feature-row" key={`${feature.name}-${i}`}>
              <strong>{feature.name}</strong>
              <span className="src">{feature.source}</span>
              <p>{feature.summary}</p>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

/**
 * Main hand, off hand and magic bonuses, plus the style and loadout they imply
 * shown read-only. Those two used to be dropdowns you filled in; they are
 * derived now, and the panel says what produced them.
 */
function WeaponPickers({
  build,
  ctx,
  patch,
}: {
  build: Build;
  ctx: BuildContext;
  patch: (partial: Partial<Build>) => void;
}) {
  const proficiencies = weaponProficiencies(ctx.slices, ctx.race, build);

  const weapons = weaponsFor(build.ruleset);
  const byId = new Map(weapons.map((w) => [w.id, w]));

  // The pact weapon is the one in the main hand, and the pact trains you in it.
  const trained = (weapon: Weapon, main: boolean) =>
    isProficientWith(weapon, proficiencies) || (main && Boolean(pactBladeOf(build, ctx.slices, weapon)));

  const options = (melee: boolean | null, main = false) =>
    weapons.filter((w) => melee === null || w.melee === melee).map((weapon) => ({
      value: weapon.id,
      label: `${weapon.name} — ${damageDice(weapon)} ${weapon.damage.type}${
        trained(weapon, main) ? '' : ' (not proficient)'
      }`,
      group: `${weapon.category === 'simple' ? 'Simple' : 'Martial'} ${weapon.melee ? 'melee' : 'ranged'}`,
    }));

  const setWeapons = (partial: Partial<Build['weapons']>) =>
    patch({ weapons: { ...build.weapons, ...partial } });

  const mainHand = ctx.loadouts.mainHand;
  const offHandUsable = mainHand && !isTwoHanded(mainHand) && !build.defenses.shield;

  return (
    <>
      <Select
        label="Main hand"
        value={build.weapons.mainHandId ?? ''}
        onChange={(mainHandId) => setWeapons({ mainHandId: mainHandId || undefined })}
        options={[{ value: '', label: '— nothing equipped —' }, ...options(null, true)]}
      />

      {offHandUsable && (
        <Select
          label="Off hand"
          value={build.weapons.offHandId ?? ''}
          onChange={(offHandId) => setWeapons({ offHandId: offHandId || undefined })}
          options={[
            { value: '', label: '— empty —' },
            ...options(true).filter((o) => isLight(byId.get(o.value)!)),
          ]}
        />
      )}
      {mainHand && isTwoHanded(mainHand) && build.weapons.offHandId && (
        <p className="note">
          {mainHand.name} is two-handed, so the off-hand weapon is not in play.
        </p>
      )}

      {mainHand && (
        <Select
          label={`Magic bonus (${mainHand.name})`}
          value={String(build.weapons.magicBonus[mainHand.id] ?? 0)}
          onChange={(value) =>
            setWeapons({
              magicBonus: { ...build.weapons.magicBonus, [mainHand.id]: Number(value) },
            })
          }
          options={[0, 1, 2, 3].map((n) => ({ value: String(n), label: n ? `+${n}` : 'None' }))}
        />
      )}

      <MasteryPicker build={build} ctx={ctx} patch={patch} />

      <p className="note">
        <strong>
          {WEAPON_STYLE_LABELS[ctx.weaponStyle]} · {LOADOUT_LABELS[ctx.loadout]}
        </strong>
        <br />
        {ctx.loadouts.why}
      </p>
    </>
  );
}

/** What you roll to hit and for damage, itemised like the AC breakdown. */
function AttacksPanel({ ctx }: { ctx: BuildContext }) {
  if (!ctx.attacks.length) return null;

  return (
    <Panel title="Attacks" subtitle="Per weapon in hand, before any situational bonus.">
      {ctx.attacks.map((attack) => (
        <div key={`${attack.weapon.id}-${attack.hand}`} style={{ marginBottom: 14 }}>
          <div className="field-label" style={{ marginBottom: 4 }}>
            {attack.weapon.name}
            {attack.hand === 'off' && ' (off hand)'}
          </div>
          <div className="statline" style={{ marginBottom: 8 }}>
            <div>
              <div className="k">To hit</div>
              <div className="v">
                {attack.toHit >= 0 ? '+' : ''}
                {attack.toHit}
              </div>
            </div>
            <div>
              <div className="k">Damage</div>
              <div className="v">
                {attack.damage.dice}
                {attack.damage.bonus ? `+${attack.damage.bonus}` : ''}
              </div>
            </div>
          </div>
          <Breakdown lines={attack.toHitLines} total={attack.toHit} />
          {attack.problems.map((problem, i) => (
            <div className="callout error" key={i} style={{ marginTop: 8 }}>
              {problem}
            </div>
          ))}
          {attack.notes.map((note, i) => (
            <p className="note" key={i}>
              {note}
            </p>
          ))}
        </div>
      ))}
    </Panel>
  );
}

/** 2024 weapon mastery: which weapons you have the property with. */
function MasteryPicker({
  build,
  ctx,
  patch,
}: {
  build: Build;
  ctx: BuildContext;
  patch: (partial: Partial<Build>) => void;
}) {
  const slots = masterySlots(ctx.slices, build.ruleset);
  if (slots === 0) return null;

  const proficiencies = weaponProficiencies(ctx.slices, ctx.race, build);
  const suggestions = recommendMasteries(build, proficiencies, ctx.weaponStyle);
  const open = Math.max(0, slots - build.masteryIds.length);

  const toggle = (id: string) =>
    patch({
      masteryIds: build.masteryIds.includes(id)
        ? build.masteryIds.filter((m) => m !== id)
        : [...build.masteryIds, id],
    });

  return (
    <div data-field="masteries">
      <div className="field-label" style={{ marginTop: 14, marginBottom: 4 }}>
        Weapon mastery — {open > 0 ? `${open} to choose` : 'all chosen'}
      </div>
      {[
        ...suggestions.filter((s) => s.taken),
        ...(open > 0 ? suggestions.filter((s) => !s.taken && s.eligible).slice(0, 5) : []),
      ].map((suggestion) => (
        <div className="skill-row" key={suggestion.weapon.id}>
          <label className="skill-name">
            <input
              type="checkbox"
              checked={suggestion.taken}
              onChange={() => toggle(suggestion.weapon.id)}
              aria-label={`${suggestion.weapon.name} mastery`}
            />
            <span className={suggestion.taken ? 'is-proficient' : ''}>{suggestion.weapon.name}</span>
            <span className="tag">{suggestion.label}</span>
          </label>
          <span className="src">{suggestion.summary}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * What this character can put back.
 *
 * Beside the damage curve rather than inside it. Damage and healing are never
 * traded off against each other - nobody asks whether Cure Wounds beats Fire
 * Bolt - so one number covering both would invite a comparison that means
 * nothing. It only appears for a character who has a healing spell, which
 * keeps it off every sheet that would find it noise.
 */
function HealingPanel({ ctx }: { ctx: BuildContext }) {
  const healing = ctx.healing;
  if (!healing.heals || !healing.best) return null;

  const { best, bestSingleTarget } = healing;
  return (
    <Panel
      title="Healing"
      subtitle="An average, and an honest one: healing has no attack roll and no saving throw, so what you roll is what you restore."
    >
      <div className="statline" style={{ marginBottom: 12 }}>
        <div>
          <div className="k">Best casting</div>
          <div className="v">{best.total}</div>
          <div className="sub">
            {best.spell.name}
            {best.targets > 1 ? ` across ${best.targets}` : ''}
          </div>
        </div>
        {bestSingleTarget && bestSingleTarget !== best && (
          <div>
            <div className="k">To one creature</div>
            <div className="v">{bestSingleTarget.perTarget}</div>
            <div className="sub">{bestSingleTarget.spell.name}</div>
          </div>
        )}
      </div>

      <ul className="reasons">
        {healing.lines.map((line) => (
          <li key={line.label}>
            <b>{line.label}</b> — {line.detail}
          </li>
        ))}
      </ul>
      {healing.notes.map((note) => (
        <p className="note" key={note}>
          {note}
        </p>
      ))}
    </Panel>
  );
}

/**
 * Damage per round. The curve is the point: -5/+10 is worth taking below a
 * break-even AC and a trap above it, and a single number hides that.
 */
function DamagePanel({
  build,
  ctx,
  byLevel,
  patch,
}: {
  build: Build;
  ctx: BuildContext;
  /* §139: derived once by the page and handed to both readers of it - twenty
     `deriveBuild` calls is too much to run twice for one screen. */
  byLevel: LevelPoint[];
  patch: (partial: Partial<Build>) => void;
}) {
  const dpr = ctx.dpr;
  const [against, setAgainst] = useState<'level' | 'ac'>('level');
  /*
    Twenty `deriveBuild` calls, so it is memoised on the build and the armor
    class it is measured at - and computed whichever chart is showing, because
    the alternative is a stall on every toggle.
  */

  // A caster with nothing in hand still has a damage number - it comes from
  // cantrips rather than swings, so the panel stays. Hooks first: this early
  // return cannot sit above them.
  if (!ctx.attacks.length && !ctx.spellcasting.casts) return null;

  const setAssumption = (partial: Partial<Build['combatAssumptions']>) =>
    patch({ combatAssumptions: { ...build.combatAssumptions, ...partial } });

  const peak = Math.max(...dpr.curve.map((p) => p.nova), 1);
  const levelPeak = Math.max(...byLevel.map((p) => p.nova), 1);

  return (
    <Panel
      title="Damage per round"
      subtitle={
        against === 'level'
          ? `Every level against AC ${dpr.targetAc}, so the rise is the build rather than the target.`
          : `Against AC ${dpr.targetAc}, which is typical for level ${ctx.totalLevel}.`
      }
    >
      {/*
        Two questions, and they are different ones. Against level: is this
        build front-loaded, or does it come good at eleven? Against armor
        class: can I hit this dragon? The level curve is the one people mean by
        scaling, so it leads - and the other stays, because it is the only one
        that answers the second question.
      */}
      <div className="seg" role="group" aria-label="What to chart damage against">
        {(['level', 'ac'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            className={against === mode ? 'is-on' : ''}
            aria-pressed={against === mode}
            onClick={() => setAgainst(mode)}
          >
            {mode === 'level' ? 'By level' : 'By target AC'}
          </button>
        ))}
      </div>

      <div className="statline" style={{ marginBottom: 12 }}>
        <div>
          <div className="k">Sustained</div>
          <div className="v">{dpr.sustained}</div>
        </div>
        <div>
          <div className="k">Nova</div>
          <div className="v">{dpr.nova}</div>
        </div>
      </div>

      {against === 'ac' ? (
        <>
          <div className="dpr-chart" role="img" aria-label={`Damage per round from AC 10 to 25, ${dpr.curve.map((p) => `AC ${p.ac}: ${p.sustained}`).join(', ')}`}>
            {dpr.curve.map((point) => (
              <div className="dpr-bar" key={point.ac} title={`AC ${point.ac}: ${point.sustained} sustained, ${point.nova} nova`}>
                <span className="nova" style={{ height: `${(point.nova / peak) * 100}%` }} />
                <span className="sustained" style={{ height: `${(point.sustained / peak) * 100}%` }} />
                {point.ac === dpr.targetAc && <span className="marker" />}
              </div>
            ))}
          </div>
          <div className="dpr-axis">
            <span>AC {dpr.curve[0].ac}</span>
            <span>AC {dpr.targetAc}</span>
            <span>AC {dpr.curve.at(-1)!.ac}</span>
          </div>
        </>
      ) : (
        <>
          <div
            className="dpr-chart"
            role="img"
            aria-label={`Damage per round by level against AC ${dpr.targetAc}, ${byLevel.map((p) => `level ${p.level}: ${p.sustained}`).join(', ')}`}
          >
            {byLevel.map((point) => (
              <div
                className="dpr-bar"
                key={point.level}
                title={`Level ${point.level}: ${point.sustained} sustained, ${point.nova} nova`}
              >
                <span
                  className="nova"
                  style={{ height: `${(point.nova / levelPeak) * 100}%` }}
                />
                <span
                  className="sustained"
                  style={{ height: `${(point.sustained / levelPeak) * 100}%` }}
                />
                {point.level === ctx.totalLevel && <span className="marker" />}
              </div>
            ))}
          </div>
          <div className="dpr-axis">
            <span>Level {byLevel[0]?.level ?? 1}</span>
            <span>Level {ctx.totalLevel}</span>
            <span>Level {byLevel.at(-1)?.level ?? 20}</span>
          </div>
        </>
      )}

      <ul className="reasons" style={{ marginTop: 12 }}>
        {dpr.lines.map((line, i) => (
          <li key={i}>
            <span className="delta pos">{line.value}</span>
            <span>
              {line.label}
              {line.detail && <span className="src"> {line.detail}</span>}
            </span>
          </li>
        ))}
      </ul>

      <div className="row" style={{ marginTop: 10 }}>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={build.combatAssumptions.advantage}
            onChange={(e) => setAssumption({ advantage: e.target.checked })}
          />
          <span>Assume advantage</span>
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={build.combatAssumptions.concentrating}
            onChange={(e) => setAssumption({ concentrating: e.target.checked })}
          />
          <span>Assume a concentration buff is up</span>
        </label>
        {ctx.spellcasting.casts && (
          <label className="field field-sm">
            <span>Targets an area spell catches</span>
            <input
              type="number"
              min={1}
              max={8}
              value={build.combatAssumptions.targets}
              onChange={(e) =>
                setAssumption({ targets: Math.max(1, Math.min(8, Number(e.target.value) || 1)) })
              }
            />
          </label>
        )}
      </div>

      {dpr.notes.map((note, i) => (
        <p className="note" key={i}>
          {note}
        </p>
      ))}
    </Panel>
  );
}

/**
 * What to spend an ability score improvement on, offered where it is spent.
 *
 * Every other choice on this page already ranks itself in place - skills, class
 * options, spells - and this was the one that did not, because the ranking
 * lived on the Optimizer. That meant taking a feat and seeing which feats you
 * had taken were two different screens.
 *
 * The forward plan to level 20 answers a different question - "what should this
 * character become", against "I have a slot open right now" - so it is a
 * separate panel, pinned in the rail since §33.5 rather than on a tab of its
 * own.
 */
function NextPicks({
  ctx,
  build,
  onChange,
  picker,
  onPicker,
}: {
  ctx: BuildContext;
  build: Build;
  onChange: (build: Build) => void;
} & PickerProps) {
  const unspent = ctx.asiSlotsReached - ctx.asiSlotsSpent;
  const suggestions = useMemo(() => recommendNext(ctx, unspent > 0 ? 10 : 5), [ctx, unspent]);
  if (!suggestions.length) return null;

  const take = (suggestion: Suggestion) => {
    if (suggestion.kind === 'feat') {
      onChange({
        ...build,
        featIds: [...build.featIds, suggestion.id],
        featAsiChoices: suggestion.asiChoice
          ? { ...build.featAsiChoices, [suggestion.id]: suggestion.asiChoice }
          : build.featAsiChoices,
      });
    } else {
      onChange({ ...build, asiPicks: [...build.asiPicks, [...suggestion.allocation]] });
    }
  };

  return (
    <ChoiceRow
      {...rowState('next-picks', { picker, onPicker })}
      title={unspent > 0 ? 'Spend now' : 'If you had a slot right now'}
      summary={
        unspent > 0
          ? `${unspent} unspent ${unspent === 1 ? 'slot' : 'slots'}`
          : 'a preview of your next level-up'
      }
      /*
        No chip strip. This is the one catalogue whose taken list is already on
        screen permanently, in the feats and improvements above it - so a strip
        here would repeat it, and an empty one would be a lie.
      */
    >
      <p className="muted" style={{ marginTop: 0 }}>
        {unspent > 0
          ? 'Ranked for the build exactly as it stands. Click Take to apply one.'
          : 'Nothing is unspent, so this is a preview of your next level-up. The full plan is in the Progression panel beside this one.'}
      </p>
      {suggestions.map((suggestion, index) => (
        <SuggestionCard
          key={suggestion.id}
          suggestion={suggestion}
          rank={index + 1}
          onTake={() => take(suggestion)}
        />
      ))}
    </ChoiceRow>
  );
}
