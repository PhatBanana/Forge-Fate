# Roadmap

What is left to do, what was decided against, and why. The README says what the
app does today. Finished work, with its reasoning, is in
**[docs/HISTORY.md](docs/HISTORY.md)**, and nothing finished stays here.

**The goal** is a complete virtual tabletop that a remote group can play a whole
evening on, in the spirit of TaleSpire.

**Status:** `[ ]` not started · `[~]` in progress · `[!]` blocked ·
`[–]` decided against

**Size:** **S** an hour or so · **M** a sitting · **L** its own phase. These are
guesses made before the work.

Anything claiming a rules fact says where the fact came from. See **Provenance**.

---

## 1. The virtual tabletop

In the order they should be done. The list was made on 2026-12-24 by searching
the code for what a tabletop like TaleSpire offers and finding nothing. The order is
a judgment about what a group would miss first, and nobody has played a session on
it yet.

- `[ ]` **A real session, on real phones.** Everything so far has been tested by
  scripts driving a browser. An evening with people on their own phones will reorder
  the rest of this list. Two things only a person can check: the spell search with a
  phone's keyboard up, and whether the ambient sound is any good. **M**
- `[~]` **Pictures on tokens.** A character's portrait shows on the DM's 3D board
  and in the turn order. It does not show on the flat map or on any phone, and a
  monster cannot have a picture at all. **M**
- `[ ]` **Dice you can see roll.** Rolls are shared (§172) as numbers and shapes.
  There are no 3D dice. **M**
- `[ ]` **Sight for each player.** The fog is lifted for the whole party at once. Each
  character's own view is worked out and sent to the phones already (§170), but
  everybody shares one explored map. **M**
- `[ ]` **Maps from other tools.** A picture can go under a map (§175), but its walls,
  doors and lights have to be drawn by hand. The Universal VTT format carries all
  three. **M**
- `[ ]` **A first game.** Nothing walks a new DM from an empty app to people around a
  table. A short sample adventure and a guide to running it. The adventure has to be
  our own writing. **M**
- `[ ]` **Drawing on the map**, by the DM and by players. **S**
- `[ ]` **Random tables**, rolled from the DM's screen. **S**
- `[ ]` **Weather on the 3D board.** **S**
- `[ ]` **Minis from a file**, GLB models in place of the drawn ones. They are big, and
  every phone would need a copy. **L**

Also absent, and not planned until somebody asks: hex maps, a turn timer, and voice.

## 2. The rules at the table

The fight runs the core rules. These are the ones it still leaves to the people
playing. The section named in each says why it was left.

- `[ ]` **What Slow says and nobody enforces**: an action or a bonus action and not both, one
  attack a turn, and what it does to spells. Hex's disadvantage on a check too, and a
  balor's Lightning Blade. **M**. §202, §213.
- `[ ]` **What "Run it" leaves alone**: breaths and spells that hold, heal or stay on the
  ground, a save against one creature, a burst for a bonus action, and a breath or a
  spell in place of one attack of a Multiattack. **M**. §206, §207.
- `[ ]` **The rest of the reactions**: Riposte, throwing back what a monk deflects, and
  Hellish Rebuke for a monster, for a tiefling's free casting, and against harm that is
  not a strike or a spell. **M**. §204, §211, §214.
- `[ ]` **The 141 stat block abilities** that name a condition and are not read. Mostly
  ones that depend on a charge, on failing by five, or on 0 hit points. **M**. §200.
- `[ ]` **Burning a web** with a fire spell, and the attacks that deal no damage and are not
  webs: a guardian naga's spittle, a lamia's touch, a roper's tendrils and a rug of
  smothering. **S**. §209.
- `[ ]` **Harm that comes round and is still read out**: a 2014 mound's Engulf, a kraken's
  Swallow, a djinni's whirlwind, a rug of smothering, and hit point maximums that fall
  by the day. **S**. §210.
- `[ ]` **Natural Recovery's free Circle spell** (2024), which needs a way to pay for a
  spell with a use and not a slot, and Nature's Sanctuary. **M**. §199, §212.
- `[ ]` **Limits on casting.** 2024 allows one spell slot a turn, and 2014 limits what
  can be cast beside a bonus action spell. Neither is enforced. **S**. §214.
- `[ ]` **Rules written from memory.** What sets off Hellish Rebuke, and 2014's
  Counterspell, is not printed in the licensed data, so it needs checking against a
  book. So does the order that halving and stacking penalties apply in (§213). **S**
- `[!]` **Lair actions.** No licensed source carries them, so building them would mean
  making the content up. §42.
- `[!]` **Non-SRD subclasses** (about 108). No licensed source. The app's own
  subclasses fill the count and are never offered as the missing ones. §56.

---

## Decisions on record

Things deliberately not done, kept here so they stay decisions rather than
drifting back into "todo". Each was argued once; the full reasoning is in
`docs/HISTORY.md` under the section named.

- **Git LFS, or dropping the probe screenshots** - the 92 PNGs in
  `scratchpad/` are about half this repository's history by bytes, and
  they grow by roughly a megabyte a section. Neither cure is worth it:
  LFS puts a setup step in front of every clone, and dropping them
  destroys the visual record the "Gates" lines cite. At 27 MB this is
  years from mattering. What *was* worth doing is the cheap half -
  `docs/development.md` now says not to commit a re-run whose only
  difference is anti-aliasing. (§109)
- **Suffocation, lifestyle expenses and downtime** - none of them happen in a
  fight or on a character sheet.
- **Splitting the entangled core of the battle screen** (map stage, cockpit,
  field) - each part reads eight or more pieces of state, so cutting there moves
  the complexity without reducing it. (§108)
- **The `App.tsx` session binding, and the undo effect's missing dependency
  array** - moving either buys nothing anybody would notice. (§124)
- **Splitting `EncounterState`** - about twenty-five files import it and no seam
  is obvious. (§126)
- **The Builder's section-to-panel and section-to-rail relations** - one
  component's own layout, with no second reader. (§123)
- **The retro Tactical view** - taken out. The 3D board does its job. (§187)
- **Mounted combat, underwater combat, chase rules** - out of scope for a
  tabletop aid at this table's scale. The DM rules them.
- **Massive damage** - a table call, unmodelled with a comment in the code
  saying so.
- **The XP-per-level table** - not in the data this project ships, so the
  app records experience and refuses to say what level it makes you.
  Milestone tables ignore the threshold anyway. (§7)
- **Light casts no shadows** - a torch lights the far side of a pillar.
  Doing it properly means a line-of-sight trace from every source to every
  square on every render; the honest trade is that a DM can see where the
  torch is. (§40)
- **Sunlight Sensitivity** - triggers on *sunlight*, and nothing here can
  tell a sunbeam from a lantern. Stays a ruling. (§40)
- **Whether a hand is free** for a grapple - a shield can be doffed and a
  torch dropped, and a DM who has to argue with a tool about it will stop
  using the tool. (§39)
- **Flanking and the resistance qualifiers** - noted in the log, never
  applied, because they are rulings. Flanking is behind an optional-rules
  switch. (§26.3)

---

## Provenance, and what cannot be verified

The rule this project runs on: anything claiming a rules fact says where the
fact came from. "Written from the books" is honest provenance and a weaker
one than "verified against the SRD" - the audits exist because that
difference turned out to matter fourteen times over.

- **Verified in `npm test`:** classes (hit die, saves, skill picks, and the
  whole 2014 feature table), lineages (speed, size *and* ability increases,
  plus the four SRD subraces), skills, conditions, languages, spells,
  equipment, weapons, magic items, subclass progressions in **both**
  editions, 2014 subclass spell lists, class resource columns in both
  editions, armor and weapon proficiency, the skill list each class chooses
  from, and every casting column - slot grid, pact slots, cantrips known,
  spells known, 2024 prepared. Drift fails a build.
- **Stronger than audited:** starting equipment is *loaded from* its fixture
  rather than transcribed beside it, so there is nothing to drift.
- `[!]` **Not verifiable from SRD 5.1:** the feat list and the background
  list. Checked, not assumed: the SRD 5.1 API carries exactly one of each -
  Grappler and Acolyte. Every other row in both tables is written from the
  books, and no 5.1 fixture can say otherwise. The 2024 halves are checked as
  far as SRD 5.2 goes, which is 17 feats and 4 backgrounds. (§50)
- **Compared by hand, with no test:** the summaries of the 12 SRD subclasses in
  2024, §168. The class features themselves are audited in both directions.
- **Written from the books, and not in any SRD:** the whole **Artificer** -
  it is TCoE, so no fixture reaches it, and the audits that pass over every
  other class say nothing about this one. Two of its rules were wrong until
  §47 read the book by hand: it casts from 1st level, and it rounds *up*
  when multiclassing. Both are now flags on the class carrying that
  provenance in a comment. Treat the rest of it as unverified.
- `[!]` **Not verifiable, and counted rather than assumed:** ~108 non-SRD
  subclasses, **54** of the 70 2024 feats, and **12** of the 16 2024
  backgrounds. Each is labelled by its source badge in the Builder, and the
  SRD-covered fraction is pinned in the audit so it cannot drift quietly.
- `[!]` **Not verifiable:** the ~108 non-SRD subclasses. No licensed source
  carries them; the community sites that do are unlicensed copies, and the
  two open-source alternatives evaluated in 2026-08 turned out to be
  reimagined homebrew. Inventing them would be worse than the gap. The
  twelve SRD subclasses **are** verified, in both editions.
- `[!]` **Lair actions** - the same problem in miniature: no fixture carries
  them, so building the feature would mean authoring content.

### Where the data comes from

Surveyed and timed on 2026-08-09, because "no source exists" had been
asserted twice on the strength of one unchecked URL and one bad afternoon.

| Source | Covers | Notes |
|---|---|---|
| **dnd5eapi** `/api/2014/*` | SRD 5.1 | 24 endpoints. The only source for **spells**, `rules` and `rule-sections`. |
| **dnd5eapi** `/api/2024/*` | SRD 5.2 | Feats, backgrounds, species, poisons, weapon-mastery-properties, and since autumn 2026 all 341 monsters, 339 spells and the class levels. Rate-limited to 100 requests a second. |
| **Open5e** `v2/?document__key=srd-2014` | SRD 5.1 | Second opinion. 319 spells, 1 feat, 1 background. |
| **Open5e** `v2/?document__key=srd-2024` | SRD 5.2 | The 2024 equipment table and class progressions; 339 spells, 17 feats, 4 backgrounds. Also 331 creatures, and the only source for a 2024 monster's initiative. |

Two traps worth writing down:

1. **`/api/feats` is not `/api/2024/feats`.** The unversioned paths alias to
   2014, so checking `/api/feats`, finding one record and concluding "the SRD
   has no feats" is a mistake this project has now made once. Always name the
   edition.
2. **Open5e serves 24 documents and only two of them are the SRD.** Kobold
   Press (Tome of Beasts, Deep Magic), Level Up A5e, Tal'dorei and Black Flag
   all sit behind the same endpoints under different `document__key`s. They
   are separately licensed third-party content, not SRD, and this project
   takes neither - `document__key` is a filter that has to be passed every
   time, not a default.

GitHub is a third route in principle - the `5e-bits/5e-database` repo is what
dnd5eapi serves - but `api.github.com` is gated in this environment (403,
needs an explicit repo grant) and the raw-content paths did not resolve on a
first guess. Not needed while both APIs answer.

This is also why the app may write **its own** subclasses under its own
names, badged and off by default - that is a new thing rather than a
forgery. They were built in §53, §56, §58 and §59.

---

## History

Every finished section is in **`docs/HISTORY.md`**, in the order it was built. Code
comments cite the numbers, so nothing there is ever renumbered. Comments that say
"ROADMAP §9" mean the older plan, which was moved whole into §215.
