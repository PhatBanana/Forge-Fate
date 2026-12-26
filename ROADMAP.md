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
- `[ ]` **TaleSpire builds that come as several slabs.** Big builds are shared in parts, because
  one slab stops at 30 kB. Each part takes the place of the last one today. They need a way to be
  laid side by side. **S** §222.
- `[ ]` **A map back out to TaleSpire**, as a slab to paste there. It needs a table of which of the
  reader's own pieces to use for each kind of ground, wall, door and prop. **M** §222.
- `[ ]` **Running inside TaleSpire**, as one of its Symbiotes. Its documentation (API 0.1, read
  2026-12-26) lets a web page put dice in the tray and hear the results, and read creatures'
  places, hit points and the initiative order. It does not let a page move a creature, change its
  hit points or set the turn, so TaleSpire's board would lead and this app would follow. **L**
- `[ ]` **Minis from a file**, GLB models in place of the drawn ones. They are big, and
  every phone would need a copy. **L**

Also absent, and not planned until somebody asks: hex maps, a turn timer, and voice.

## 2. The rules at the table

The fight runs the core rules. These are the ones it still leaves to the people
playing. The section named in each says why it was left.

- `[!]` **What "Run it" leaves alone**, for the DM to choose: spells that stay on the ground,
  whatever only charms or pushes, a wall, and a roper's tendrils. §206, §207, §246, §252, §264.
- `[!]` **The last of the stat block reactions**, left to the DM: a goblin boss swapping places, a
  chain devil's mask, a rust monster's antennae, a shield guardian's ward, a giant octopus's ink
  and the few others §247 lists. §247, §263.
- `[!]` **The last 9 stat block abilities** that name a condition and are not read. The DM
  runs these whole: ghosts possessing, chain devils unnerving, the 2014 kraken's fling, the 2024
  roc's drop and the 2024 mummy lord's sand. §200, §258, §261, §262, §270.
- `[!]` **The rest of what this app's own classes do**, left to the DM: orders given on somebody
  else's turn, companions, teleports, and the powers that are about talk or knowledge. §266 to §268
  did the ones that change a roll. §253, §268.
- `[!]` **Lair actions.** No licensed source carries them, so building them would mean
  making the content up, and Sean decided on 2026-12-26 not to: people want the book's own,
  not an imitation. §42.
- `[!]` **Non-SRD subclasses** (about 108). No licensed source. The app's own
  subclasses fill the count and are never offered as the missing ones. The same decision
  holds here. What could be built is a way for a group to type in or load
  what is in the books they own, kept on their own devices and never in this repository. **L**

---

## Decisions on record

Things deliberately not done, kept here so they stay decisions rather than
drifting back into "todo". Each was argued once; the full reasoning is in
`docs/HISTORY.md` under the section named.

- **Git LFS, or dropping the probe screenshots** - the 821 PNGs in
  `scratchpad/` come to 104 MB (2026-12-26), up from 92 and 27 MB when this was
  decided, and the repository is about 210 MB. Neither cure looked worth it:
  LFS puts a setup step in front of every clone, and dropping them
  destroys the visual record the "Gates" lines cite. They grew faster than
  that decision expected, so it is worth asking again. What *was* worth doing is the cheap half -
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
- **Read in the SRD PDFs by hand, with no test against them:** what sets off Hellish Rebuke and
  Counterspell, the order damage is adjusted in, and the class features §257 lists.
- `[!]` **In neither SRD, so still from memory:** Sharpshooter, Crossbow Expert, Gunner, Spell
  Sniper, Great Weapon Master, Defensive Duelist, 2014's Hex, and the Battle Master's Riposte
  and dice. Two different things that each halve a speed halve it once here. Neither SRD says
  whether that is right. (§213, §257)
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
| **The SRD PDFs**, 5.1 and 5.2.1 | Both | Published by Wizards of the Coast. They print what the APIs leave out, such as what a reaction waits for. Read by hand, not loaded. |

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
