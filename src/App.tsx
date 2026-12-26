import { adoptKeptRoom, publishKeptView, useKeptView } from './keep';
import type { RelayConfig } from './sync';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { flush, onSaveTrouble, saveTrouble } from './persist';
import type { SaveTrouble } from './persist';
import { backupDueNow, downloadBackup } from './backup';
import { originalsShown, setOriginalsShown } from './originals';
import { RULESETS, RULESET_LABELS } from './types';
import type { Build, ClassId, Ruleset } from './types';
import { CLASSES_BY_ID } from './data/classes';
import { RACES_BY_ID, racesFor } from './data/races';
import { blankBuild, deriveBuild, equipBestArmor, weaponsForProfile } from './engine/character';
import { optimalPointBuy } from './engine/pointBuy';
import { defaultDefenses } from './engine/defense';
import {
  LEGACY_BUILD_KEY,
  ROSTER_KEY,
  activeBuild,
  activeEncounter,
  activePlay,
  addCharacter,
  isPristine,
  hydrateRoster,
  loadRoster,
  newId,
  saveRoster,
  updateActive,
  updateEncounter,
  updatePlay,
} from './storage';
import type { Roster } from './storage';
import { loadBestiary, saveBestiary } from './bestiary';
import type { Monster } from './data/monsters';
import { decodeBuild, seatFromLocation, tableFromLocation, takeDmFromLocation, tokenFromLocation } from './share';
import { canRedo, canUndo, forget, historyFor, record, redo, undo } from './undo';
import { push } from './toast';
import type { Intent, Seat } from './seats';
import { chairsAt, dmAt } from './chairs';
import type { ChairAsk, Chairs, KnownDm } from './chairs';
import { heardMarks } from './heardMarks';
import { ChairAsks, DmAsk } from './components/ChairAsks';
import { claimSeat, queueIntent, releaseSeat, withdrawIntent } from './seats';
import { aRelay, rememberRelayUrl, tableSession } from './sync';
import { markRoster } from './playMark';
import { useTableTalk } from './components/useTableTalk';
import { emptyJournal, journalSender, takeNews } from './journal';
import type { Jotting, SharedEntry } from './journal';
import { makeLimiter } from './tableTalk';
import { ownBoard } from './playersView';
import type { PlayersBoard, PlayersView, StepAsk } from './playersView';
import type { ActAsk } from './seatTurn';
import type { SessionRole, TableSession } from './sync';
import { artSender, heldPieces, holdArt, pictureOf } from './mapArt';
import type { HeldArt } from './mapArt';
import { faceSender, holdFace, withFaces } from './faces';
import { called } from './checkCall';
import type { CheckCall } from './checkCall';
import { read } from './persist';
import { aString, useStored } from './storedState';
import type { Toast } from './toast';
import { ToastHost } from './components/ToastHost';
import {
  applyTheme,
  loadThemeChoice,
  resolveTheme,
  saveThemeChoice,
  systemTheme,
} from './theme';
import type { ThemeChoice } from './theme';
import type { Histories } from './undo';
import { BuilderTab } from './components/BuilderTab';
import { TitleScreen } from './components/TitleScreen';
import type { TitleGroup } from './components/TitleScreen';
import { activeCampaign, loadCampaigns } from './campaign';
import { addShelf, takeShelf } from './shelf';
import { loadDungeons } from './dungeons';
import { addCharacter as joinFight, isRunning } from './encounter';
import { Panel } from './components/shared';

/*
  The Builder is the tab you land on, so it is bundled. The other three are
  loaded when you first open them.

  This is not shaving a few kilobytes off a page: the matrices behind the
  Optimizer are 43 lineages x 13 classes of written prose, the sheet carries the
  whole printable layout, and the Characters tab drags in the D&D Beyond
  importer and the comparison view. None of that is needed to open a character.

  A named chunk per tab rather than one "everything else", so a build's output
  says which tab grew.
*/
const SheetTab = lazy(async () => ({ default: (await import('./components/SheetTab')).SheetTab }));
/*
  §33.8. The Optimizer is retired and this is what is left of it.

  It was three sections behind a sub-tab - the progression plan, the feat
  browser and the species/class matrix - on the reasoning that they were one
  question, "what should I take?". They are, and the Builder is now where that
  question gets asked: the plan is pinned in its rail (§33.1, §33.5) and the
  feats rank themselves in the panel where you take them, through the same
  `recommendFeats` and the same card.

  The matrix held out longest. Picking a pairing calls `loadPairing`, which
  resets ability scores, defenses, feats, improvements and weapons - so it
  belonged on a screen you visit *before* building. §154 found the honest
  home for that condition: the guided flow's first step, which only shows
  while the sheet is untouched - the one moment there is nothing to wipe.
  The Builder lazy-loads the explorer itself; no tab remains.
*/
const CharactersTab = lazy(async () => ({
  default: (await import('./components/CharactersTab')).CharactersTab,
}));
/*
  The Table drags in the bestiary loader, and through it a 590 kB chunk of stat
  blocks fetched on first use. A player who never runs a game pays for neither.
*/
const AwayTable = lazy(async () => ({ default: (await import('./components/AwayTable')).AwayTable }));
const HandoutOver = lazy(async () => ({ default: (await import('./components/Journal')).HandoutOver }));
/* §216: drawn only over the table and a seat, and both bring its chunk with them. */
const TalkOverlay = lazy(async () => ({ default: (await import('./components/TableTalk')).TalkOverlay }));
const TableTab = lazy(async () => ({ default: (await import('./components/TableTab')).TableTab }));
/* §221: an evening's adventure, and the words are most of it. */
const FirstGameTab = lazy(async () => ({ default: (await import('./components/FirstGameTab')).FirstGameTab }));
const CampaignTab = lazy(async () => ({
  default: (await import('./components/CampaignTab')).CampaignTab,
}));

const DungeonsTab = lazy(async () => ({
  default: (await import('./components/DungeonsTab')).DungeonsTab,
}));

/* §93: the player's phone-sized view - the sheet, the fight, the queue. */
const SeatTab = lazy(async () => ({ default: (await import('./components/SeatTab')).SeatTab }));

/*
  Loading a chunk off a local static host takes a frame or two, so this is a
  placeholder rather than a spinner - a spinner that flashes for 30ms reads as
  a glitch, and an empty box that is replaced reads as nothing at all.
*/
function TabLoading() {
  /* §76: role="status" so a screen reader hears the wait instead of a silent
     page change, and --text-dim rather than the faint token, which fails AA
     against the page background in parchment. */
  return (
    <p role="status" style={{ padding: '24px 0', color: 'var(--text-dim)' }}>
      Loading…
    </p>
  );
}

const RULESET_CHOSEN_KEY = 'dnd-forge:ruleset-chosen';

/**
 * Four tabs, one per activity: build a character, read the sheet, ask what to
 * take next, manage the ones you have. The species matrix and the feat browser
 * were tabs of their own and are sections of the Optimizer now, because both
 * answer the same question; import and export moved onto Characters, because
 * both produce or consume a whole character rather than a part of one.
 */
type Tab =
  /*
    §31.2. The app opens here rather than on a form: a table has several jobs
    and a tab strip above the Builder answers "which part of the Builder"
    rather than "what are we doing tonight".
  */
  | 'title'
  | 'builder'
  | 'sheet'
  | 'characters'
  | 'dungeons'
  | 'campaign'
  | 'seat'
  | 'first'
  | 'table';

/*
  One nav, and this is not it.

  §35 deleted the tab strip: the title screen offered seven destinations and
  every one of them landed on a page whose top row offered the same seven
  again - two complete navigation systems, one of them decoration. The title
  screen is now the only global nav, the way a tactics game's main menu is,
  and each screen carries a small wordmark chip as its one way back.

  What survives of the strip is its labels, because the browser tab still
  says which screen it is showing.
*/
const TAB_LABELS: Record<Tab, string> = {
  title: 'Menu',
  builder: 'Builder',
  sheet: 'Character sheet',
  characters: 'Characters',
  dungeons: 'Dungeons',
  campaign: 'Campaign',
  seat: 'Player seat',
  first: 'A first game',
  table: 'Battle',
};

/*
  §138. Four readings of one character, and they are not four destinations.

  The Builder and the sheet were two tabs with a door between them because
  they were two activities: you built, then you went and read what you had
  built. §138 fused them - the guided flow now runs on the sheet, filling its
  boxes as you answer - so what is left is one character shown four ways:

    flow    the guided flow, on the sheet          (Builder)
    sheet   the sheet as a screen surface          (Character sheet)
    paper   the same data in the printed arrangement (Character sheet)
    page    every choice as one dense page         (Builder)

  Which is why this is a `view` beside the tab rather than four more tabs.
  §35's rule holds: the menu is still the only navigation, and this switches
  what you are looking at, never where you are. The tab is derived from the
  view rather than tracked beside it, because a view that disagreed with its
  tab is a state this app should not be able to hold.
*/
type BuildView = 'flow' | 'sheet' | 'paper' | 'page';

const VIEW_TAB: Record<BuildView, Tab> = {
  flow: 'builder',
  page: 'builder',
  sheet: 'sheet',
  paper: 'sheet',
};

/* The bar's caption, which now has to say which reading as well as which
   screen - "Character sheet" twice over would leave the switcher looking
   like it had done nothing. */
const VIEW_LABELS: Record<BuildView, string> = {
  flow: 'Builder · guided',
  sheet: 'Character sheet',
  paper: 'Character sheet · paper',
  page: 'Builder · dense page',
};

const VIEW_BUTTONS: { view: BuildView; label: string; title: string }[] = [
  { view: 'flow', label: 'Guided', title: 'The flow, one choice at a time, on the sheet' },
  { view: 'sheet', label: 'Sheet', title: 'The whole character as a screen' },
  { view: 'paper', label: 'Paper', title: 'The same character in the printed arrangement' },
  { view: 'page', label: 'Dense page', title: 'Every choice as one page' },
];

/* §103: the §92 rule as a function - the screen showing decides the
   session's role. Everything that is not the table or a seat is off, so a
   tab editing a character never has broadcasts land on its half-typed name. */
const roleOf = (tab: Tab): SessionRole =>
  tab === 'table' ? 'host' : tab === 'seat' ? 'seat' : 'off';

/** "Wood Elf Ranger 11 / Rogue 3, 2014 rules" - enough to decide on. */
function describeShared(build: Build): string {
  const classes = build.classes
    .map((entry) => `${CLASSES_BY_ID[entry.classId]?.name ?? entry.classId} ${entry.level}`)
    .join(' / ');
  const race = RACES_BY_ID[build.raceId]?.name ?? build.raceId;
  return `${race} ${classes}, ${RULESET_LABELS[build.ruleset]}.`;
}

/**
 * A share link in the address bar, decoded. Read synchronously on mount rather
 * than in an effect, because whether there is one changes what the first render
 * shows: a link answers the ruleset question by itself, so someone arriving on
 * one must not be stopped and asked.
 */
function readShare(): { build: Build | null; error: string | null } {
  const token = tokenFromLocation();
  if (!token) return { build: null, error: null };
  const { build, error } = decodeBuild(token);
  return { build, error: build ? null : (error ?? 'That link could not be read.') };
}

/**
 * The light/dark switch.
 *
 * Two buttons rather than one, because a single toggle has to say either what
 * you are looking at or what you would get, and every such control gets that
 * backwards for somebody. Two states, one of them pressed, has no such
 * ambiguity - and `aria-pressed` says which to a screen reader.
 */
/**
 * §186: on a phone the bar is one row, and everything but the way out folds
 * behind a button that says which reading is up. On anything wider this draws
 * nothing of its own: the button is hidden and the wrapper has no box.
 */
function GbarMore({ label, children }: { label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <span className={`gbar-more${open ? ' is-open' : ''}`} ref={box}>
      <button type="button" className="btn btn-sm gbar-more-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label ?? 'Display'} <span aria-hidden="true">▾</span>
      </button>
      <span className="gbar-more-body">{children}</span>
    </span>
  );
}

function ThemeToggle({
  choice,
  onChange,
}: {
  choice: ThemeChoice;
  onChange: (choice: ThemeChoice) => void;
}) {
  const active = resolveTheme(choice);
  return (
    <div className="theme-toggle" role="group" aria-label="Colour theme">
      {(['light', 'dark'] as const).map((theme) => (
        <button
          key={theme}
          type="button"
          className={active === theme ? 'is-on' : ''}
          aria-pressed={active === theme}
          onClick={() =>
            // Picking the one the system would have given you anyway means you
            // have no preference of your own, so the choice is cleared and the
            // app goes back to following the machine.
            onChange(theme === systemTheme() ? 'system' : theme)
          }
        >
          {theme === 'light' ? 'Parchment' : 'Dark'}
        </button>
      ))}
    </div>
  );
}

/**
 * The originals switch, in the menu's corner beside the theme.
 *
 * Here rather than in the Builder because it is a settings act - it changes
 * what every catalogue in the app offers, not what this character has - and
 * because the menu is the one screen you pass through on the way to anything.
 *
 * The reload is not laziness. `classesFor`, `subclassesFor` and the other four
 * accessors read module-level state during render; nothing subscribes to it,
 * so flipping the flag would leave every already-rendered picker showing the
 * old list until something unrelated happened to re-render it. A page that
 * half-changed would be worse than one that took a second. Storage is written
 * first, so the reload comes back with the new answer.
 */
function OriginalsToggle() {
  const shown = originalsShown();
  return (
    <button
      type="button"
      className={`originals-toggle ${shown ? 'is-on' : ''}`}
      aria-pressed={shown}
      title={
        shown
          ? 'Forge originals are on the table. Turn them off to see only what the books print.'
          : 'Show this project’s own classes and subclasses alongside the published ones. Never presented as official.'
      }
      onClick={async () => {
        setOriginalsShown(!shown);
        await flush();
        location.reload();
      }}
    >
      Forge originals: {shown ? 'on' : 'off'}
    </button>
  );
}

export default function App() {
  /*
    The menu is the landing, except for somebody arriving on a share link -
    they came to look at a character, and a menu between them and it is a
    question the link already answered.
  */
  const [tab, setTab] = useState<Tab>(() => {
    if (seatFromLocation() !== null) return 'seat';
    if (tokenFromLocation()) return 'builder';
    /* §96: a phone that held a seat at a table boots back into it - a
       reload mid-session (or the browser evicting the tab) must land the
       player on their sheet, not the menu. Leave the seat to leave. */
    // §124: through the store, like the two values themselves - a raw
    // `localStorage` read here would have started disagreeing with them.
    try {
      if (read('dnd-forge:seat:v1') && read('dnd-forge:relay:v1')) return 'seat';
    } catch {
      // Private browsing; the menu it is.
    }
    return 'title';
  });
  /*
    §138: which of the four readings is showing. Not persisted, because the
    tab is not either - a reload lands on the menu, and a view remembered from
    a session two days ago would be answering a question nobody asked.
  */
  const [view, setView] = useState<BuildView>('flow');
  /* Switching the reading is switching the screen when the reading lives on
     the other one. One call, so the two can never disagree. */
  const showView = useCallback((next: BuildView) => {
    setView(next);
    setTab(VIEW_TAB[next]);
  }, []);
  /*
    The other direction. Every way into these two screens that is not the
    switcher - the menu, a share link, "Add to my characters" - sets the tab
    and knows nothing about views, and would otherwise leave a Paper reading
    showing under a Builder heading. Snapping here rather than at each of
    those call sites keeps the rule in one place: arriving at a screen by any
    other route gives you that screen's first reading.
  */
  useEffect(() => {
    if (tab !== 'builder' && tab !== 'sheet') return;
    if (VIEW_TAB[view] !== tab) setView(tab === 'builder' ? 'flow' : 'sheet');
  }, [tab, view]);
  /* §93: which roster character this device's seat plays. `''` from a bare
     `#seat` fragment lands on the picker; null means no seat taken.
     §96: persisted, so the phone reload walks back to its own sheet. */
  const [seatId, setSeatId] = useStored('dnd-forge:seat:v1', aString, seatFromLocation);
  /** §177: kept tables picked up since the page opened. */
  const [pickups, setPickups] = useState(0);
  const [seats, setSeats] = useState<Seat[]>([]);
  /*
    §96: the table's roster, on a seat device. §95 persisted incoming state
    straight over this device's own roster - harmless on a fresh phone and
    a data-loss bug on one that had characters of its own. The synced fight
    now lives in its own store: it survives a reload and a dead relay (the
    player's own hit points and slots are on their phone, as asked), and it
    never touches the characters they built for themselves.
  */
  /* §118: hydrated, not cast. This store is written from what a host
     broadcast over the wire - the one roster whose author might be
     hostile - and a poisoned copy must load as an empty table, not as a
     crash at every boot. §124 made that the only way in. */
  const [tableRoster, setTableRoster] = useStored('dnd-forge:table-roster:v1', hydrateRoster);
  /*
    §92's plan queue, lifted: the battle cockpit and the player seat write
    the same one, and a plan survives the DM stepping out to another screen.
    Still ephemeral on purpose - in memory beside the stores, never in them.
  */
  const [plans, setPlans] = useState<Intent[]>([]);

  /* §77: a dungeon on its way to the battle screen - set by the Dungeons
     screen's "Use in a battle", consumed once by TableTab, then cleared.
     §90: the same door, marked when it is being entered as a delve. */
  const [editingMapId, setEditingMapId] = useState<string | null>(null);
  useEffect(() => {
    if (tab !== 'dungeons') setEditingMapId(null);
  }, [tab]);
  const [pendingDungeon, setPendingDungeon] = useState<{ id: string; delve?: boolean } | null>(
    null,
  );
  const [roster, setRoster] = useState<Roster>(loadRoster);
  /*
    §94/§103: the table's session. The protocol - roles, handshakes, the
    §96 quarantine, the §97 rejoin - lives in sync.ts behind tableSession;
    what stays here is the binding. The refs below are the session's
    `world`: current-value readers, because a session outlives many
    renders and must always see the current world.
  */
  const sessionRef = useRef<TableSession | null>(null);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const rosterRef = useRef(roster);
  rosterRef.current = roster;
  const plansRef = useRef(plans);
  plansRef.current = plans;
  const seatsRef = useRef(seats);
  seatsRef.current = seats;
  /** §181: this device's own chair, name and all, whatever the lobby says. */
  const chairRef = useRef<Seat | null>(null);
  chairRef.current = seats.find((s) => s.rosterId === seatId) ?? chairRef.current;
  /*
    §141: what the DM is asking the table for. Ephemeral on purpose, like
    the plan queue - a question outlives nothing but the moment it is
    answered, and a call restored from disk on a Tuesday would be a
    question nobody remembers being asked. It is truth on the *wire*
    though: the host re-says it after a reconnect, so a phone that blipped
    mid-question does not sit blank while the table waits on it.
  */
  const [call, setCall] = useState<CheckCall>(null);
  const callRef = useRef(call);
  callRef.current = call;
  /*
    §143: what the table rolled, for the save being asked. Keyed by roster
    id and cleared whenever the question changes, because an answer to a
    question nobody is asking any more is a number with no meaning - and
    leaving it up would have the DM reading last round's saves.
  */
  const [answers, setAnswers] = useState<Record<string, number>>({});
  /*
    §170: the shared board. On the DM's side the battle screen works out what
    players may know and leaves it here for the session to send, and only once
    somebody is listening. On a player's side it is the last one that came.
  */
  const viewRef = useRef<PlayersView | null>(null);
  const [heard, setHeard] = useState(false);
  const [board, setBoard] = useState<PlayersBoard | null>(null);
  const [steps, setSteps] = useState<(StepAsk | ActAsk)[]>([]);
  /* §193: whose chair is whose, and who has asked for one that is taken. */
  const chairsRef = useRef<Chairs | null>(null);
  const [marks] = useState(heardMarks);
  const [chairAsks, setChairAsks] = useState<ChairAsk[]>([]);
  /* §203: whose word a phone takes for the DM's, who else has tried, and who
     the player has said no to. */
  const dmRef = useRef<KnownDm | null>(null);
  const [otherDm, setOtherDm] = useState<string | null>(null);
  const notDm = useRef(new Set<string>());
  /** The one just left, whose screen may still be open. Not asked about for a moment. */
  const leftDm = useRef<{ name?: string; at: number }>({ at: 0 });
  const [ownName, setOwnName] = useState<string>();
  const [refusal, setRefusal] = useState<{ rosterId: string; why: string } | null>(null);
  /* §175: the picture under the map, cut to what the party has found. */
  const [heldArt, setHeldArt] = useState<HeldArt | null>(null);
  const [art] = useState(() => artSender((cut) => sessionRef.current?.say({ kind: 'art', ...cut })));
  /* §216: and the faces its tokens wear. */
  const [heldFaces, setHeldFaces] = useState<Record<string, string>>({});
  const seatBoard = useMemo(() => withFaces(board && ownBoard(board, seatId), heldFaces), [board, seatId, heldFaces]);
  const [faces] = useState(() => faceSender((face) => sessionRef.current?.say({ kind: 'face', ...face })));
  const publish = useCallback((view: PlayersView | null) => {
    viewRef.current = view;
    art.show(view?.art ?? null);
    faces.show(view?.faces);
    if (view) sessionRef.current?.announce('state');
    else setSteps([]); // nobody left to take them
  }, [art, faces]);
  /* §191: the journal. The DM's side sends what is shared of it as it changes,
     a seat's holds what came. */
  const [heldJournal, setHeldJournal] = useState(emptyJournal);
  const heldJournalRef = useRef(heldJournal);
  const [jottings, setJottings] = useState<Jotting[]>([]);
  const [slowNotes] = useState(() => makeLimiter());
  const sharedRef = useRef<SharedEntry[]>([]);
  const lastStateRef = useRef<Parameters<ReturnType<typeof publishKeptView>['publish']>[0] | null>(null);
  const [journal] = useState(() =>
    journalSender((news) => sessionRef.current?.say({ kind: 'journal', news }), pictureOf),
  );
  const keepState = useCallback(() => {
    const shared = sharedRef.current;
    if (!lastStateRef.current) return;
    // The relay keeps one frame of it, and the map is the part to save.
    const fits = JSON.stringify(shared).length < 200_000;
    keptPublisher.current?.publish(lastStateRef.current, fits ? shared : []);
  }, []);
  const shareJournal = useCallback((entries: SharedEntry[] | null) => {
    sharedRef.current = entries ?? [];
    journal.show(entries);
    if (entries) keepState();
  }, [journal, keepState]);
  const setJournalUp = (id: string | null) =>
    setHeldJournal((heldJournalRef.current = { ...heldJournalRef.current, up: id === null ? null : { id } }));
  const seatIdRef = useRef(seatId);
  seatIdRef.current = seatId;
  /* §97: whether the line to the table is up. Always true on the
     same-browser broadcast; a relay says so itself, and the seat screen
     stops pretending when it says no. */
  const [linkUp, setLinkUp] = useState(true);
  const tableRosterRef = useRef(tableRoster);
  tableRosterRef.current = tableRoster;
  /* Persisted so the phone that reloads without its fragment - or the DM
     who closed the lid - walks back into the same room. §96 also remembers
     the URL alone, so the next join asks only for a code.
     §118: shape-checked, because a malformed relay would be handed straight
     to `new WebSocket` at boot. */
  const [relay, setRelay] = useStored('dnd-forge:relay:v1', aRelay, tableFromLocation);
  const relayRef = useRef(relay);
  relayRef.current = relay;
  const watched = !!relay || heard;
  const [liveRoom, setLiveRoom] = useState<RelayConfig | null>(null);
  const awayView = useKeptView(tab === 'seat' ? relay : null, !!relay && liveRoom === relay);
  const keptPublisher = useRef<ReturnType<typeof publishKeptView> | null>(null);
  useEffect(() => {
    if (!relay || tab !== 'table') return;
    const publisher = publishKeptView(relay);
    keptPublisher.current = publisher;
    return () => {
      publisher.close();
      keptPublisher.current = null;
    };
  }, [relay, tab]);
  useEffect(() => {
    if (relay) rememberRelayUrl(relay.url);
  }, [relay]);
  /* §172: pings, chat, dice and ambience. The DM's screen answers for the
     table; a seat asks it. */
  const talk = useTableTalk({
    side: tab === 'table' ? 'dm' : tab === 'seat' ? 'seat' : null,
    me: seatId,
    say: (news) => sessionRef.current?.say({ kind: 'talk', talk: news }),
    board: () => viewRef.current?.board ?? null,
    nameOf: (rosterId) => {
      const entry = rosterRef.current.entries.find((e) => e.id === rosterId);
      return entry ? entry.build.name || 'Unnamed' : null;
    },
    /* §181: a DM's page that has just opened has an empty lobby, and says so
       to everybody. Players whose line never dropped have to sit again. */
    onNewDm: () => {
      const id = seatIdRef.current;
      const known = tableRosterRef.current ?? rosterRef.current;
      if (!id || !known.entries.some((e) => e.id === id)) return;
      const mine = chairRef.current?.rosterId === id ? chairRef.current : claimSeat([], id)[0];
      sessionRef.current?.say({ kind: 'sit', seat: mine });
    },
  });
  const { introduce } = talk;
  const heldUp = heldJournal.up && heldJournal.entries.find((e) => e.id === heldJournal.up!.id);
  const wantPicture = (id: string) => sessionRef.current?.say({ kind: 'journal', news: { t: 'want', id } });
  useEffect(() => {
    /*
      §103: the protocol policy - who answers a hello, what a rejoin
      re-says, which roster incoming truth may touch - lives behind the
      session's seam in sync.ts, where the tests reach it. This effect is
      only the React binding: current-value readers in, state setters out.
    */
    chairsRef.current = relay && chairsAt(relay);
    setChairAsks([]);
    dmRef.current = relay && dmAt(relay);
    const door = tableFromLocation();
    const invited = takeDmFromLocation();
    if (invited && relay && door?.url === relay.url && door.room === relay.room) dmRef.current?.follow(invited);
    setOtherDm(null);
    notDm.current.clear();
    setOwnName(undefined);
    const session = tableSession(
      relay,
      {
        roster: () => rosterRef.current,
        plans: () => plansRef.current,
        seats: () => seatsRef.current,
        seatId: () => seatIdRef.current,
        tableRoster: () => tableRosterRef.current,
        call: () => callRef.current,
        view: () => relayRef.current === relay ? viewRef.current : null,
        chairs: () => chairsRef.current,
        marks,
        dm: () => dmRef.current,
      },
      {
        /* §188: read back before the next render, because two marks can arrive
           inside one and the second is made to what the first left. */
        onRoster: (incoming, home) => {
          if (home === 'table') setTableRoster((tableRosterRef.current = incoming));
          else setRoster((rosterRef.current = incoming));
        },
        onPlans: setPlans,
        onSeats: setSeats,
        onCall: setCall,
        onAnswer: (rosterId, total) => setAnswers((was) => ({ ...was, [rosterId]: total })),
        onRelayState: (state) => {
          lastStateRef.current = state;
          keepState();
        },
        onBoard: (next) => {
          if (relay) setLiveRoom(relay);
          setBoard(next);
          setRefusal(null); // the map has moved on from whatever that was
        },
        onStep: (ask) => setSteps((waiting) => [...waiting, ask]),
        // §173: one line for both. A walk and the swing after it are in order.
        onAct: (ask) => setSteps((waiting) => [...waiting, ask]),
        onRefused: (rosterId, why) => setRefusal({ rosterId, why }),
        onHello: () => {
          setHeard(true);
          art.again();
          faces.again();
          talk.greet();
          journal.again();
        },
        // The name it first gave: a phone turned away sits again with the holder's.
        onChairAsk: (ask) =>
          setChairAsks((was) =>
            was.some((one) => one.device === ask.device && one.seat.rosterId === ask.seat.rosterId)
              ? was
              : [...was, ask].slice(-4),
          ),
        onNamed: setOwnName,
        // One question at a time, and none after three noes: new names are free.
        onOtherDm: (name) => {
          if (notDm.current.has(name) || notDm.current.size >= 3) return;
          const left = leftDm.current;
          if (name === left.name && Date.now() - left.at < 30_000) return;
          setOtherDm((asked) => asked ?? name);
        },
        onArt: (cut) => setHeldArt((held) => holdArt(held, cut)),
        onFace: (face) => setHeldFaces((held) => holdFace(held, face)),
        onTalk: talk.receive,
        onJournal: (news) => {
          if (news.t === 'want') return journal.want(news.id);
          if (news.t === 'write') {
            // Eight in ten seconds is a stuck key and not a player.
            if (slowNotes(news.rosterId, Date.now(), 8) !== 'ok') return;
            const { id, rosterId, text } = news;
            return setJottings((waiting) => [...waiting, { id, rosterId, text }]);
          }
          setHeldJournal((heldJournalRef.current = takeNews(heldJournalRef.current, news)));
        },
        onStatus: (up) => {
          setLinkUp(up);
          if (!up) return;
          art.again(); // what was said into a dead line was not heard
          faces.again();
          talk.greet(); // §172: the mood, after a dead spot
          journal.again();
        },
      },
    );
    sessionRef.current = session;
    setLiveRoom(null);
    setLinkUp(!relay); // a relay starts down and says when it is not
    setBoard(null); // §170: another table's map is not this one's
    talk.reset(); // §172: nor its chat
    setHeldJournal((heldJournalRef.current = emptyJournal())); // §191: nor what it was given
    lastStateRef.current = null;
    session?.setRole(roleOf(tabRef.current));
    if (relay) session?.announce('state');
    else talk.introduce(); // a relay's is said when the line comes up
    return () => {
      session?.close();
      sessionRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relay]);
  /* The §92 rule as a switch: the screen showing decides the role. */
  useEffect(() => {
    if (tab !== 'seat') setLiveRoom(null);
    sessionRef.current?.setRole(roleOf(tab));
    // §170: the battle screen's effects ran before this one made it the host.
    if (viewRef.current) sessionRef.current?.announce('state');
    // §181: a DM coming to the table later than the players needs their keys.
    if (tab === 'table') introduce();
  }, [tab, introduce]);
  /* The host says so whenever the truth changes - or the moment it becomes
     the host, which is the same announce. A non-host announcing is a no-op,
     which is the protocol rule kept where the protocol lives. */
  useEffect(() => {
    // §170: while somebody watches, the battle screen's `publish` says it.
    if (!viewRef.current) sessionRef.current?.announce('state');
  }, [tab, roster]);
  useEffect(() => {
    sessionRef.current?.announce('plans');
  }, [tab, plans]);
  useEffect(() => {
    sessionRef.current?.announce('seats');
  }, [tab, seats]);
  useEffect(() => {
    sessionRef.current?.announce('call');
  }, [tab, call]);
  /* A new question wipes the old answers - see the note where they live. */
  useEffect(() => setAnswers({}), [call]);
  /*
    Monsters you made, kept in their own store rather than on the roster.

    A bestiary outlives a party - the goblins reskinned for a campaign are
    worth keeping after every character in the roster has been replaced - so
    clearing out old characters must not take the stat blocks with them.
  */
  const [bestiary, setBestiary] = useState<Monster[]>(loadBestiary);
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(loadThemeChoice);

  /*
    Applied as an effect rather than at the call site so that following the
    system stays *live*: with no saved choice the media query is listened to,
    and a machine that flips at sunset takes the app with it.
  */
  useEffect(() => {
    applyTheme(resolveTheme(themeChoice));
    if (themeChoice !== 'system' || typeof matchMedia !== 'function') return;
    const query = matchMedia('(prefers-color-scheme: dark)');
    const follow = () => applyTheme(systemTheme());
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, [themeChoice]);

  const chooseTheme = (choice: ThemeChoice) => {
    saveThemeChoice(choice);
    setThemeChoice(choice);
  };
  // Someone who arrived on a share link sees the character first and decides
  // whether to keep it; nothing is written to their roster until they do.
  const [share, setShare] = useState(readShare);
  const incoming = share.build;
  const linkError = share.error;
  const clearShare = () => setShare({ build: null, error: null });

  /*
    §83: what the app says back, when the control that caused it is not under
    the user's eye. See `toast.ts` for the rule - a label flip on the button
    you just pressed is still the better answer, and the three the app already
    has are staying.
  */
  const [toasts, setToasts] = useState<Toast[]>([]);
  const say = useCallback(
    (text: string, action?: { label: string; onAct: () => void }) =>
      setToasts((current) => push(current, text, action)),
    [],
  );

  /*
    §160: a save the store refused is said out loud, once per kind per
    session. Before this a full quota or a private window looked exactly
    like saving, right up until the reload that proved otherwise. Trouble
    recorded before this mounted (the memory-only fallback is decided at
    boot) is said on mount.
  */
  useEffect(() => {
    const told = new Set<SaveTrouble>();
    const tell = (kind: SaveTrouble) => {
      if (told.has(kind)) return;
      told.add(kind);
      say(
        kind === 'unreadable'
          ? 'Could not read your saves. Reload to retry. Changes in this tab are temporary, so download a backup before leaving.'
          : kind === 'memory-only'
          ? 'This browser is not keeping anything - nothing made here will survive closing the tab. A private window does this; a normal one will save.'
          : 'Saving failed - the browser refused the write, usually because storage is full. Your work is still here; download a backup now, and remove a portrait or two to make room.',
      );
    };
    const now = saveTrouble();
    if (now) tell(now);
    return onSaveTrouble(tell);
  }, [say]);

  /*
    §161: the backup reminder, asked once when the app opens. Two weeks of
    real work with no backup, and it says so with the button right there;
    showing it snoozes the next for three days (see backup.ts). Read from
    the roster as it stood at open - a reminder that fired mid-edit would
    be about the wrong moment.
  */
  const openingRoster = useRef(roster);
  useEffect(() => {
    if (!backupDueNow(!isPristine(openingRoster.current))) return;
    say('No backup of your characters in two weeks - a browser that clears its storage takes them all.', {
      label: 'Back up now',
      onAct: () => void downloadBackup(),
    });
  }, [say]);

  // Undo lives in memory, not in the saved roster: a deep stack across several
  // characters would multiply the roster on disk many times over, to keep
  // forever what only a session ever needs. See `undo.ts`.
  const [histories, setHistories] = useState<Histories<Build>>({});

  const build = activeBuild(roster);
  const activeHistory = historyFor(histories, roster.activeId);

  // Both updates are queued from here rather than one inside the other's
  // updater: a state updater has to be pure, and React calls it twice in
  // development, which would record every edit onto the history twice.
  const setBuild = (next: Build | ((current: Build) => Build)) => {
    const updated = typeof next === 'function' ? next(build) : next;
    if (updated === build) return;
    setHistories((all) => ({
      ...all,
      [roster.activeId]: record(historyFor(all, roster.activeId), build),
    }));
    setRoster((current) => updateActive(current, updated));
  };

  const stepBack = () => {
    const step = undo(activeHistory, build);
    if (!step) return;
    setHistories((all) => ({ ...all, [roster.activeId]: step.history }));
    setRoster((current) => updateActive(current, step.value));
  };

  const stepForward = () => {
    const step = redo(activeHistory, build);
    if (!step) return;
    setHistories((all) => ({ ...all, [roster.activeId]: step.history }));
    setRoster((current) => updateActive(current, step.value));
  };
  /**
   * First run, in two questions.
   *
   * There is no good default for the ruleset: 2014 is the complete dataset,
   * 2024 is what new campaigns use. And the character waiting behind that
   * question is a fully equipped Battle Master 5 - a fine demonstration, and a
   * confusing thing to be handed if you came to enter your own. So the second
   * question asks which of those two you actually wanted.
   */
  const [setup, setSetup] = useState<'ruleset' | 'start' | null>(() => {
    // A shared character carries the rules it was built under, so being handed
    // a link is itself the answer. Asking here would bury the character behind
    // a question the link already settled.
    if (tokenFromLocation() || seatFromLocation() !== null) return null;
    try {
      const fresh =
        !localStorage.getItem(RULESET_CHOSEN_KEY) &&
        !localStorage.getItem(ROSTER_KEY) &&
        !localStorage.getItem(LEGACY_BUILD_KEY);
      return fresh ? 'ruleset' : null;
    } catch {
      return null;
    }
  });

  const chooseRuleset = (ruleset: Ruleset) => {
    try {
      localStorage.setItem(RULESET_CHOSEN_KEY, ruleset);
    } catch {
      // Nothing to do; the prompt simply reappears next time.
    }
    setBuild((current) =>
      ruleset === current.ruleset
        ? current
        : {
            ...current,
            ruleset,
            raceId: racesFor(ruleset)[0].id,
            backgroundId: undefined,
            flexibleAsiPicks: [],
            originFeatIds: [],
            customOrigin: false,
          },
    );
    setSetup('start');
  };

  const chooseStart = (kind: 'blank' | 'example' | 'game') => {
    // Written straight to the roster rather than through `setBuild`, so that
    // answering a setup question does not become the first entry on your undo
    // stack. Undo should reach back to changes you made, not to the app's.
    setRoster((current) =>
      updateActive(
        current,
        kind !== 'example'
          ? blankBuild(activeBuild(current).ruleset)
          : // Named, so it is never mistaken later for a character you made.
            { ...activeBuild(current), name: 'Example Fighter' },
      ),
    );
    setSetup(null);
    /*
      §77: land where the answer points. "Show me an example" promised the
      damage curve, the feat rankings and the sheet - and then dropped you on
      the main menu to go find them. Both answers are about building, so both
      land in the Builder; the wordmark chip is one press from the menu.
    */
    setTab(kind === 'game' ? 'first' : 'builder');
  };

  const landCircle = activePlay(roster).landCircle;
  const ctx = useMemo(() => deriveBuild(build, landCircle), [build, landCircle]);

  useEffect(() => saveRoster(roster), [roster]);
  useEffect(() => saveBestiary(bestiary), [bestiary]);

  // A character that has been deleted should not leave its history behind.
  useEffect(() => {
    setHistories((all) => {
      const live = new Set(roster.entries.map((e) => e.id));
      const stale = Object.keys(all).filter((id) => !live.has(id));
      return stale.length ? stale.reduce(forget, all) : all;
    });
  }, [roster.entries]);

  // Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z, except while typing - a text field has its
  // own undo and stealing it would be worse than not having one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      e.preventDefault();
      if (e.shiftKey) stepForward();
      else stepBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /*
    The browser tab says which character it is showing.

    Comparing two builds means having the app open twice, and both tabs read
    "Forge & Fate — D&D 5e builder & optimizer", which is no help at all when
    the whole point is telling them apart.
  */
  useEffect(() => {
    const label = TAB_LABELS[tab];
    const name = build.name?.trim();
    document.title = name
      ? `${name} · ${label} — Forge & Fate`
      : `${label} — Forge & Fate`;
  }, [tab, build.name]);

  // The fragment is cleared once read, so a refresh does not re-offer a
  // character already dismissed. Pasting a link while the app is open only
  // changes the fragment and never remounts, so that case needs listening for.
  useEffect(() => {
    const strip = () => window.history.replaceState(null, '', location.pathname + location.search);
    if (tokenFromLocation()) strip();

    const onHashChange = () => {
      // §203: an invitation pasted into an open app is read as it is at the door.
      if (tableFromLocation()) return void flush().then(() => location.reload());
      if (!tokenFromLocation()) return;
      setShare(readShare());
      setSetup(null);
      strip();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  /** Jumping in from the matrix: swap lineage and class, keeping levels sane. */
  const loadPairing = (raceId: string, classId: ClassId) => {
    const klass = CLASSES_BY_ID[classId];
    setBuild((current) => equipBestArmor({
      ...current,
      raceId,
      flexibleAsiPicks: [],
      classes: [
        {
          classId,
          level: current.classes[0]?.level ?? 5,
          subclassId: undefined,
        },
      ],
      baseScores: optimalPointBuy(klass.abilityPriority),
      defenses: defaultDefenses(),
      featIds: [],
      featAsiChoices: {},
      asiPicks: [],
      weapons: weaponsForProfile(
        klass.defaultWeaponStyle,
        klass.defaultWeaponStyle === 'dex-ranged' ? 'ranged' : 'two-handed',
      ),
    }));
    setTab('builder');
  };

  if (setup) {
    /*
      The two first-run questions, asked in the title screen's voice: centred
      wordmark, the question underneath, nothing else. This used to carry the
      masthead, which §35 deleted everywhere - a first screen that looks like
      a website header sets the wrong expectation for everything after it.
    */
    return (
      <div className="app is-title">
        <div className="setup-screen">
          <div className="title-corner">
            <ThemeToggle choice={themeChoice} onChange={chooseTheme} />
          </div>
          <h1 className="title-mark">
            Forge<span>&</span>Fate
          </h1>
          <div className="stack setup-body">
          {setup === 'ruleset' && (
            <Panel
              title="Which rules does your table use?"
              subtitle="This changes where your ability score increases come from, which species and feats exist, and how the origin ratings work. You can switch at any time in the Builder."
            >
              {RULESETS.map((ruleset) => (
                <details className="suggestion" key={ruleset}>
                  <summary>
                    <span className="title">
                      <strong>{RULESET_LABELS[ruleset]}</strong>
                    </span>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => chooseRuleset(ruleset)}
                    >
                      Use these rules
                    </button>
                  </summary>
                  <div className="body">
                    <p>
                      {ruleset === '2014'
                        ? 'Species carry your ability score increases, so which species you pick genuinely changes which classes you are good at. This is the more complete dataset here: 43 lineages, 75 feats and a fully curated species/class matrix.'
                        : 'Species grant traits only; your background carries the +2/+1 and a free Origin feat. Feats are sorted into Origin, General, Fighting Style and Epic Boon, with level prerequisites, and the level 19 improvement is an Epic Boon. Every class picks its subclass at level 3, and there is no Artificer.'}
                    </p>
                  </div>
                </details>
              ))}
            </Panel>
          )}

          {setup === 'start' && (
            <Panel
              title="Where would you like to start?"
              subtitle="Whichever you pick, nothing is locked in — you can make as many characters as you like, and delete this one."
            >
              <details className="suggestion">
                <summary>
                  <span className="title">
                    <strong>From scratch</strong>
                    <span className="src">a blank sheet</span>
                  </span>
                  <button className="btn btn-sm btn-primary" onClick={() => chooseStart('blank')}>
                    Start blank
                  </button>
                </summary>
                <div className="body">
                  <p>
                    A 1st-level character with nothing decided: no name, every score at 8 with the
                    whole point-buy budget unspent, nothing worn and nothing held. Pick this if you
                    have a character in mind, or one on paper to type in.
                  </p>
                </div>
              </details>

              <details className="suggestion is-top" open>
                <summary>
                  <span className="title">
                    <strong>From an example</strong>
                    <span className="src">a level 5 Fighter, already equipped</span>
                  </span>
                  <button className="btn btn-sm btn-primary" onClick={() => chooseStart('example')}>
                    Show me an example
                  </button>
                </summary>
                <div className="body">
                  <p>
                    A Variant Human Battle Master in chain mail with a greatsword. Every panel has
                    something in it, so the damage curve, the feat rankings and the character sheet
                    all show you what they do before you have made a single choice.
                  </p>
                </div>
              </details>

              <details className="suggestion">
                <summary>
                  <span className="title">
                    <strong>With a game</strong>
                    <span className="src">one evening, ready to run</span>
                  </span>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => chooseStart('game')}
                  >
                    Show me the game
                  </button>
                </summary>
                <div className="body">
                  <p>A short adventure with its maps, monsters and four characters.</p>
                </div>
              </details>
            </Panel>
          )}
          </div>
        </div>
      {/* §161: toasts raised on the first screens used to vanish - only the
          main layout rendered this, so a save failure or a backup reminder
          raised at open was lost on whichever screen opened. */}
      <ToastHost toasts={toasts} onChange={setToasts} />
      </div>
    );
  }

  /*
    What the menu offers, grouped as the three decisions a table actually
    faces - play, create, keep - and carrying live state per line. Built here
    rather than inside the screen because every line of it is a fact this
    component owns: whose fight is on the table, which campaign is being
    played, how many characters and maps exist.

    The counts are read on render rather than held as state: the menu renders
    exactly when you arrive on it, which is exactly when they may have
    changed.
  */
  const fightOn = isRunning(activeEncounter(roster));
  const playing = activeCampaign(loadCampaigns());
  const dungeonCount = loadDungeons().length;
  const groups: TitleGroup[] = [
    {
      name: 'Play',
      entries: [
        fightOn
          ? {
              id: 'table',
              label: 'Resume the fight',
              hint: 'The board is exactly as you left it',
              state: `Round ${activeEncounter(roster).round}`,
              primary: true,
            }
          : {
              id: 'table',
              label: 'Run a battle',
              hint: 'The map, the initiative, the dice',
              primary: true,
            },
        {
          id: 'seat',
          label: 'Take a seat',
          hint: 'A player\'s view — your sheet, the fight, your next move',
        },
        { id: 'first', label: 'A first game', hint: 'One evening, ready to run' },
      ],
    },
    {
      name: 'Create',
      entries: [
        {
          id: 'builder',
          label: 'Build a character',
          hint: 'Species, class, feats, equipment, spells',
          state: build.name?.trim() || undefined,
        },
        { id: 'sheet', label: 'The character sheet', hint: 'The paper one, and the dice that go with it' },
      ],
    },
    {
      name: 'World',
      entries: [
        {
          id: 'characters',
          label: 'Characters & bestiary',
          hint: 'The roster, monsters you made, import and export',
          /* §77: "1 saved" before anybody saved anything was the starter
             entry talking. Pristine shows nothing, like the empty dungeons. */
          state: isPristine(roster) ? undefined : `${roster.entries.length} saved`,
        },
        {
          id: 'dungeons',
          label: 'Dungeons',
          hint: 'Draw the places you will fight in',
          state: dungeonCount ? `${dungeonCount} ${dungeonCount === 1 ? 'map' : 'maps'}` : undefined,
        },
        {
          id: 'campaign',
          label: 'Campaign',
          hint: 'The party, and the record of what it did',
          state: playing?.name,
        },
      ],
    },
  ];

  if (tab === 'title') {
    return (
      <div className="app is-title">
        <TitleScreen
          /* §77: the roster is never empty by construction, so the pristine
             check is what makes the welcome line reachable - a brand-new
             visitor should read "start with a character", not be told an
             "Unnamed character" they never made is loaded. */
          character={isPristine(roster) ? null : build.name || 'Unnamed character'}
          campaign={playing ? playing.name : null}
          groups={groups}
          onPick={(id) => setTab(id as Tab)}
          aside={
            <>
              <OriginalsToggle />
              <ThemeToggle choice={themeChoice} onChange={chooseTheme} />
            </>
          }
        />
      {/* §161: toasts raised on the first screens used to vanish - only the
          main layout rendered this, so a save failure or a backup reminder
          raised at open was lost on whichever screen opened. */}
      <ToastHost toasts={toasts} onChange={setToasts} />
      </div>
    );
  }

  /*
    The Table is a workspace rather than a document, so it gets the whole
    window. Everything else is reading matter - a form, a sheet, a matrix -
    and its *content* keeps the 1240px column that makes reading possible,
    while the chrome around it stops pretending to be a website.
  */
  return (
    <div
      className={`app ${tab === 'table' ? 'is-wide battle' : ''} ${
        // §38: the dungeon workshop is a stage too - its subject is a map, so
        // it takes the whole region under the game bar and manages its own
        // insides, exactly as the battle does. It keeps the bar, because it
        // is still a desk screen and the way home has to be somewhere.
        tab === 'dungeons' ? 'is-wide stage' : ''
      }`}
    >
      {/*
        The game bar: the only chrome a desk screen has since §35.

        One slim row. The wordmark chip on the left is the single way back to
        the menu - the same spot on every screen, so it becomes muscle memory
        - and the right side holds the screen's *own* actions, never global
        navigation. The tab strip this replaces offered all seven destinations
        on every screen, which made the title screen's menu a decoration.

        A bar rather than a floating overlay because desk screens scroll under
        their top edge, and §34.7 was a whole commit about chrome that was
        present, correct, and underneath something else.

        The battle screen renders none of this: the map takes the whole
        window, and its ways out are commands at the end of its own bar.

        ## The one correction §35 needed

        "Never global navigation" was the right rule and was applied one step
        too widely. Builder, sheet and battle are not three destinations - they
        are one character seen three ways, and during a session you move
        between them constantly. §35 gave Builder and sheet a door to each
        other and left the battle reachable only through the hub, so the most
        travelled route in the app was the one with a screen in the middle of
        it. Reported, and fair.

        So the three carry doors to each other, and nothing else does. The rule
        is unchanged: a screen offers its *neighbours*, not the whole map. The
        Dungeons, Characters, Campaign and Species screens still hold only
        their own actions, because nobody flips between those mid-fight.
      */}
      {tab !== 'table' && (
        <header className="gbar">
          <button type="button" className="gbar-home" onClick={() => setTab('title')}>
            Forge<span>&</span>Fate
          </button>
          {/* §138: on the two fused screens the caption names the reading as
              well as the screen, since "Character sheet" for both the screen
              surface and the printed page would make the switcher look inert. */}
          <span className="gbar-screen">
            {tab === 'builder' || tab === 'sheet' ? VIEW_LABELS[view] : TAB_LABELS[tab]}
          </span>
          <span className="gbar-actions">
            {/* §138: the switcher, first in the cluster because it is the one
                control here that changes what you are reading rather than
                doing something to it. It also *is* the door between Builder
                and sheet that §35's correction added - two buttons that each
                went one way, replaced by one control that shows where you are
                while it offers where else you could be. */}
            <GbarMore label={tab === 'builder' || tab === 'sheet' ? VIEW_BUTTONS.find((b) => b.view === view)?.label : undefined}>
            {(tab === 'builder' || tab === 'sheet') && (
              <span className="gbar-views" role="group" aria-label="How to read this character">
                {VIEW_BUTTONS.map((b) => (
                  <button
                    key={b.view}
                    type="button"
                    className={view === b.view ? 'is-on' : ''}
                    aria-pressed={view === b.view}
                    title={b.title}
                    onClick={() => showView(b.view)}
                  >
                    {b.label}
                  </button>
                ))}
              </span>
            )}
            {tab === 'builder' && (
              <>
                <button
                  className="btn btn-sm"
                  onClick={stepBack}
                  disabled={!canUndo(activeHistory)}
                  title="Undo (Ctrl+Z)"
                >
                  ↶ Undo
                </button>
                <button
                  className="btn btn-sm"
                  onClick={stepForward}
                  disabled={!canRedo(activeHistory)}
                  title="Redo (Ctrl+Shift+Z)"
                >
                  ↷ Redo
                </button>
                {/* §138: "Character sheet →" and "← Edit in Builder" stood
                    here, one on each screen. The switcher is both of them and
                    a state readout besides, so keeping them would have left
                    two controls doing the same trip. */}
              </>
            )}
            {/* §78: the theme lived only on the title and setup screens, so
                switching it from a desk screen meant a trip home. It rides
                the bar every screen already wears. */}
            <ThemeToggle choice={themeChoice} onChange={chooseTheme} />
            </GbarMore>
            {(tab === 'builder' || tab === 'sheet') && (
              <button className="btn btn-sm" onClick={() => setTab('table')}>
                Battle →
              </button>
            )}
          </span>
        </header>
      )}

      {/*
        The content region, named so a screen reader can jump straight here.
        The share banner and link error live inside it now - on the battle
        screen they are deliberately not shown at all, because a fight owns
        its window and a banner arriving mid-round would sit over the board;
        they are waiting on any desk screen.
      */}
      <main id="content">
      {tab !== 'table' && linkError && (
        <div className="callout error" style={{ marginBottom: 14 }}>
          {linkError}
          <button className="btn btn-sm" style={{ marginLeft: 10 }} onClick={clearShare}>
            Dismiss
          </button>
        </div>
      )}
      {tab !== 'table' && incoming && (
        <Panel
          title={`Someone shared ${incoming.name || 'a character'} with you`}
          subtitle="Nothing has been saved yet. Adding it keeps your own characters untouched."
        >
          <p className="note">
            {describeShared(incoming)}
          </p>
          <div className="btn-row">
            <button
              className="btn btn-primary"
              onClick={() => {
                setRoster((current) => addCharacter(current, incoming));
                clearShare();
                setTab('builder');
              }}
            >
              Add to my characters
            </button>
            <button className="btn" onClick={clearShare}>
              No thanks
            </button>
          </div>
        </Panel>
      )}
      {/*
        The Builder is inside this, and was not until §33.4 - it sat above
        `#content`, as a direct child of `.app`, which is `overflow: hidden`.
        So the Builder simply did not scroll: everything past the first screen
        was unreachable by wheel, and only an anchor could move it. That went
        unnoticed while each section was about one screen tall; putting the
        whole character on one page made it fatal.

        Eager rather than inside the `Suspense` below, which is how it was
        before: it is the tab most sessions open on, and a loading flash on the
        thing you came for is worse than the few kilobytes.
      */}
      {tab === 'builder' && (
        <BuilderTab
          build={build}
          ctx={ctx}
          /* §138: the tab is one of two readings, and the switcher above says
             which. `VIEW_TAB` guarantees only these two reach the Builder. */
          view={view === 'page' ? 'page' : 'flow'}
          onView={showView}
          play={activePlay(roster)}
          onChange={setBuild}
          onPlayChange={(next) => setRoster((current) => updatePlay(current, current.activeId, next))}
          /* §154: the flow's first card loads pairings with the same hand
             the old separate screen used. */
          onPairing={loadPairing}
          /* §155: the done step's doors - the finished sheet, or the table
             the character was built for. */
          onFinished={(dest) => {
            if (dest === 'sheet') {
              showView('sheet');
              return;
            }
            /* §159: the card promised a chair at the table, so the door
               seats them - into the active fight, at initiative 0 for the
               player to roll. Joining twice is a no-op, so pressing it
               again is safe. */
            setRoster((current) =>
              updateEncounter(
                current,
                joinFight(activeEncounter(current), current.activeId, { dex: ctx.mods.dex }),
              ),
            );
            setTab('table');
          }}
        />
      )}
      <Suspense fallback={<TabLoading />}>
        {tab === 'sheet' && (
          <SheetTab
            ctx={ctx}
            /*
              §141: the DM's question, already answered against the party.
              Resolved here rather than on the sheet because the comparison
              wants the whole table - which over a relay is §96's table
              roster and on one browser is this device's own - and a sheet
              has no business knowing which of those it is looking at.
            */
            called={called(call, ctx, roster.activeId, tableRoster ?? roster)}
            /* §138: `VIEW_TAB` guarantees only these two reach the sheet. */
            view={view === 'paper' ? 'paper' : 'sheet'}
            play={activePlay(roster)}
            onPlayChange={(next) => setRoster((current) => updatePlay(current, current.activeId, next))}
            onBuildChange={setBuild}
            /*
              §139: a finding in the sheet's foot takes you to the Builder,
              on the section that fixes it. Through the hash rather than
              through a prop that reaches into the Builder's own state -
              §33.4 argued anchors for exactly this (keyboard, the back
              button, a URL you can send someone), and a button that
              navigates by the same mechanism as the band's links keeps one
              way of getting to a section rather than two.
            */
            onGoTo={(section) => {
              showView('page');
              window.location.hash = `section-${section}`;
            }}
          />
        )}
        {tab === 'table' && (
          <TableTab
            key={pickups}
            roster={roster}
            onChange={setRoster}
            bestiary={bestiary}
            ruleset={build.ruleset}
            onHome={() => setTab('title')}
            onSheet={() => setTab('sheet')}
            say={say}
            pendingDungeonId={pendingDungeon?.id ?? null}
            pendingDelve={pendingDungeon?.delve}
            onPendingDungeonDone={() => setPendingDungeon(null)}
            onMapDelve={(id) => setPendingDungeon({ id, delve: true })}
            onMapEdit={(id) => {
              setEditingMapId(id);
              setTab('dungeons');
            }}
            plans={plans}
            onPlansChange={setPlans}
            relay={relay}
            onRelayChange={setRelay}
            dm={ownName}
            keep={{
              snapshot: () => ({ version: 1, roster, bestiary, shelf: takeShelf() }),
              restore: (target, key, table, savedAt, trouble) => {
                adoptKeptRoom(target, key, savedAt);
                if (table.shelf) addShelf(table.shelf);
                // The battle screen holds its own copy of the drawers.
                setPickups((n) => n + 1);
                say(trouble ?? 'Table picked up.');
                setRoster(table.roster);
                setBestiary(table.bestiary);
                setPlans([]);
                setSeats([]);
                setSteps([]);
                setCall(null);
                setSeatId(null);
                setRelay(target);
              },
            }}
            seats={seats}
            call={call}
            onCall={setCall}
            answers={answers}
            onPlayersView={watched ? publish : undefined}
            talk={talk}
            onJournal={shareJournal}
            onHold={watched ? journal.hold : undefined}
            jottings={jottings}
            onJotted={() => setJottings([])}
            steps={steps}
            onStepDone={(ask, why) => {
              setSteps((waiting) => waiting.filter((one) => one !== ask));
              if (why) sessionRef.current?.say({ kind: 'refused', rosterId: ask.rosterId, why });
            }}
            aside={<ThemeToggle choice={themeChoice} onChange={chooseTheme} />}
          />
        )}
        {tab === 'characters' && (
          <CharactersTab
            roster={roster}
            onChange={setRoster}
            bestiary={bestiary}
            onBestiaryChange={setBestiary}
            ruleset={build.ruleset}
            onImport={setBuild}
            onEdit={() => setTab('builder')}
            onPrint={() => setTab('sheet')}
            say={say}
          />
        )}
        {tab === 'dungeons' && (
          <DungeonsTab
            editMapId={editingMapId}
            ruleset={build.ruleset}
            /* §77: "Use in a battle" - the drawn place goes to the fight in
               one press instead of a four-screen walk through the picker. */
            onBattle={(dungeonId, delve) => {
              setEditingMapId(null);
              setPendingDungeon({ id: dungeonId, ...(delve ? { delve } : {}) });
              setTab('table');
              /* §83: the clearest case for a toast in the app - the press
                 leaves the screen it was made on, so a label flip would be
                 acknowledging to nobody. */
              if (!delve) say('Loaded into the battle. The map is on the board.');
            }}
            say={say}
          />
        )}
        {tab === 'first' && (
          <FirstGameTab
            roster={roster}
            onSet={(next) => {
              setRoster(next);
              setTab('table');
              say('The table is set.');
            }}
          />
        )}
        {tab === 'campaign' && <CampaignTab roster={roster} say={say} />}
        {tab === 'seat' && (awayView ? (
          <AwayTable view={awayView} seatId={seatId} onLeave={() => {
            setSeatId(null);
            setRelay(null);
          }} />
        ) : (
          <SeatTab
            /* §96: at a relayed table the seat reads and writes the synced
               copy; on one device it is still this device's own roster. */
            roster={relay ? (tableRoster ?? { entries: [], activeId: '' }) : roster}
            plans={plans}
            /* Ops travel to the host when a wire is up, and apply locally
               either way - on one device the local apply IS the table, and
               with a host its echo simply confirms what we already show. */
            onQueue={(intent) => {
              sessionRef.current?.say({ kind: 'intent', op: 'queue', intent });
              setPlans(queueIntent(plans, intent));
            }}
            onWithdraw={(combatantId) => {
              sessionRef.current?.say({ kind: 'intent', op: 'withdraw', combatantId });
              setPlans(withdrawIntent(plans, combatantId));
            }}
            /* §188: the same rules here first, so a phone does not wait to see
               its own mark, and what they refuse is not worth asking. */
            onPlay={(rosterId, mark) => {
              const made = markRoster(relay && tableRoster ? tableRoster : roster, rosterId, mark);
              if ('why' in made) return say(made.why);
              if (relay && tableRoster) setTableRoster(made.roster);
              else setRoster(made.roster);
              sessionRef.current?.say({ kind: 'mark', rosterId, mark });
            }}
            seats={seats}
            /* §96: sitting claims the chair here and announces it up the
               wire, so every lobby shows who took what. */
            onSit={(rosterId, playerName) => {
              const next = claimSeat(seats, rosterId, playerName);
              setSeats(next);
              const seat = next.find((one) => one.rosterId === rosterId);
              if (seat) sessionRef.current?.say({ kind: 'sit', seat });
              setSeatId(rosterId);
            }}
            relay={relay}
            onRelayChange={setRelay}
            seatId={seatId}
            /*
              §144: leaving empties the chair, here and at the table. It used
              to only forget the seat on this device, so the DM's lobby kept
              showing the player for the rest of the session - a chair could
              be *replaced* by sitting elsewhere and never simply vacated.
            */
            onSeatChange={(next) => {
              if (next === null && seatId !== null) {
                sessionRef.current?.say({ kind: 'leave', rosterId: seatId });
                setSeats(releaseSeat(seats, seatId));
              }
              setSeatId(next);
            }}
            linkUp={linkUp}
            /* §141: the question itself. The seat answers it, because the
               seat is the one holding both halves - this character, and the
               roster it reads, which at a relayed table is the table's. */
            call={call}
            /* §143: a called save's total, back to the DM. It travels as an
               operation and lands locally too, so on one device the answer
               shows up the same way it does across a wire. */
            onAnswer={(rosterId, total) => {
              sessionRef.current?.say({ kind: 'answer', rosterId, total });
              setAnswers((was) => ({ ...was, [rosterId]: total }));
            }}
            /* §162: a roll is said, never applied here too - the host writes
               it into the log, and on one browser the tabs share a roster,
               so applying it locally as well would log every roll twice. */
            onRoll={(roll) => sessionRef.current?.say({ kind: 'roll', roll })}
            board={seatBoard}
            art={heldPieces(heldArt, board?.art)}
            talk={talk}
            journal={{
              held: heldJournal,
              onWant: wantPicture,
              onLook: setJournalUp,
              onWrite: (text) => {
                const id = newId();
                sessionRef.current?.say({ kind: 'journal', news: { t: 'write', id, rosterId: seatId!, text } });
                return id;
              },
            }}
            onStep={(ask) => sessionRef.current?.say({ kind: 'step', ...ask })}
            onAct={(ask) => sessionRef.current?.say({ kind: 'act', ...ask })}
            refusal={refusal?.rosterId === seatId ? refusal : null}
            say={say}
          />
        ))}
      </Suspense>
      </main>
      {/*
        §86: the honest half of the phone decision. The battle and the editor
        are boards worked with two hands - §31.3 built the battle as a
        full-screen HUD deliberately - and at phone widths their command bars
        crush to single letters over a map nobody can hit. Pretending
        otherwise would ship a broken screen; this says what is true and
        offers the way back. CSS decides, not a resize listener: the div is
        in the DOM whenever either screen is, and only the ≤480 block shows
        it (hiding the screen behind it), so rotating a phone to landscape
        brings the board straight back.
      */}
      {(tab === 'table' || tab === 'dungeons') && (
        <div className="narrow-gate">
          <h2>{tab === 'table' ? 'The battle screen' : 'The dungeon workshop'} wants a tablet or wider</h2>
          <p>
            {tab === 'table'
              ? 'It is a full-screen board with drawers on both hands, and at this width the map would be all drawer. Nothing is lost — the fight is exactly as you left it.'
              : 'Drawing a map is two-handed work: brushes on one side, the drawing under them. Nothing is lost — your maps are exactly as you left them.'}
          </p>
          <p>Turn the phone sideways, or come back on a bigger screen.</p>
          <button type="button" className="btn btn-primary" onClick={() => setTab('title')}>
            Back to the menu
          </button>
        </div>
      )}
      {/*
        §83: inside `App` rather than beside it in `main.tsx`, where
        `UpdatePrompt` lives - these are answers to things done in here, and
        the state that holds them is here. The prompt stays outside the error
        boundary because it may be the fix for the thing that broke; a toast
        about a saved map is not.
      */}
      <ToastHost toasts={toasts} onChange={setToasts} />
      {tab === 'table' && (
        <ChairAsks
          asks={chairAsks}
          roster={roster}
          onAnswer={(ask, yes) => {
            const { rosterId } = ask.seat;
            setChairAsks((was) => was.filter((one) => (yes ? one.seat.rosterId !== rosterId : one !== ask)));
            if (!yes) return;
            chairsRef.current?.give(rosterId, ask.device);
            setSeats((was) => [...releaseSeat(was, rosterId), ask.seat]);
            sessionRef.current?.announce('state'); // and the refusal is taken down
            introduce(); // §181: its key was not listened to until now
          }}
        />
      )}
      {tab === 'seat' && otherDm !== null && (
        <DmAsk
          onAnswer={(moved) => {
            setOtherDm(null);
            if (!moved) return void notDm.current.add(otherDm);
            leftDm.current = { name: dmRef.current?.who(), at: Date.now() };
            dmRef.current?.follow(otherDm);
            // Nothing the last one said belongs to this one, its key least of all.
            setBoard(null);
            talk.reset();
            setHeldJournal((heldJournalRef.current = emptyJournal()));
            sessionRef.current?.say({ kind: 'hello' });
          }}
        />
      )}
      {(tab === 'table' || tab === 'seat') && <Suspense fallback={null}><TalkOverlay talk={talk} /></Suspense>}
      {tab === 'seat' && heldUp && (
        <Suspense fallback={null}>
          <HandoutOver
            key={heldUp.id}
            entry={heldUp}
            src={heldUp.picture && heldJournal.pictures[heldUp.picture]}
            onWant={wantPicture}
            onClose={() => setJournalUp(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
