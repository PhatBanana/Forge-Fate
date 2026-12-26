# History

Every section this project shipped, in the order it was built, with the
reasoning intact.

**This file is load-bearing.** Code comments across the app cite these
numbers - `§26.2` for the shove that gave elevation teeth, `§32.1` for the
letterbox fix, `§34.7` for what invisible chrome costs - so nothing here is
ever renumbered. It was split out of `ROADMAP.md` on 2026-08-09, when forty-
five numbered sections had made a *plan* unreadable: a roadmap should say
what is left, and this says what was done. Nothing was cut in the move.

The numbers are chronology, not structure. §39 is "Grappling" because
grappling is what got built that afternoon, not because grappling deserves a
heading of its own - and reading this as a table of contents is exactly what
made the plan look like a list of features rather than one unfinished job.

---

## 1. Data provenance

The audits are the reason the rest of this section is short. They run inside
`npm test` now, so drift fails a build rather than waiting for someone to
remember.

- `[x]` **Bring the audit scripts into the repo.** **M**
  `scripts/audit/refresh.mjs` fetches the SRD and writes distilled fixtures to
  `src/data/srd`; `src/data/srdAudit.test.ts` compares every table against them
  with no network, inside `npm test`. So the audit is no longer an errand you
  remember to run — it fails when the data drifts.
  `npm run audit` runs it alone; `npm run audit:refresh` re-fetches.

- `[x]` **Record the deliberate disagreements as data, not prose.** **S**
  The audit's `EXPECTED` table carries one row per departure with its reason,
  and a departure that stops applying fails the run — a stale excuse reads as
  though someone checked, which is worse than no excuse at all.

- `[!]` **Verify the non-SRD subclass features.** **L** — *blocked, no source*
  ~108 of the 120 subclasses are from Xanathar's, Tasha's and later books and
  were written from the books rather than verified. No licensed source carries
  them: the SRD covers twelve, and the community sites that do have the text
  are unlicensed copies of copyrighted material. Unblocked only by someone
  checking them against their own books, or by WotC licensing more.
  The twelve SRD subclasses **are** verified, in both editions.

  **Amended 2026-08-04.** "Inventing them would be worse than the gap" is about
  inventing *the named ones* - a fabricated Hexblade presented as the real one,
  which would be worse than the gap and is still ruled out. It does not rule
  out this project writing **its own** subclasses under **its own** names,
  badged, off by default and never described as published. That is section 9,
  and the distinction is the difference between a forgery and a new thing.

  **Attempted solution (2026-08-01):** Built a pipeline to compare against two
  open-source sources — the [Open5e API](https://api.open5e.com) and the
  [Free5e repository](https://github.com/wyrmworkspublishing/free5e). Both were
  found to contain **reimagined/homebrew content** with different subclass names,
  mechanics, and structures. They are NOT standard D&D 5e rules. The gap remains
  unfillable without a licensed PHB/Xanathar's/Tasha's source.

- `[x]` **Keep casting times at book fidelity.** **M**
  `'long'` meant "an hour or more", so the sheet could not tell you whether
  Find Familiar cost an hour or Hallow cost a day. The union now carries the
  nine distinct times the 319 SRD spells actually use, and 28 spells were
  remapped from the fixture rather than by hand. The audit checks the field, so
  it cannot flatten again. `'action'`, `'bonus'` and `'reaction'` are unchanged,
  which is what kept the engine untouched.

- `[–]` **"260 of the 371 magic items say nothing at all."** — *withdrawn, the
  measurement was wrong*
  This sat here as an **L** for a while and it should never have been written.
  It claimed the 260 items with no mechanical `effect` and no `note` were "a
  name and a rarity on your sheet", and scheduled a phase of writing 74
  one-line verdicts.

  Every one of those verdicts already existed. `summary` is a **required** field
  on `MagicItem`, all 371 carry a real one, and both the items panel and the
  character sheet render it. The Oathbow reads *"Name a sworn enemy for 3d6
  extra damage against them, at the cost of disadvantage against everyone
  else."* What the 260 actually are is items with nothing the engine can
  compute — which is correct, since most of them genuinely have nothing — and
  nothing to apologise for, which is why they carry no `note`.

  The mistake was reading a query as a finding: I counted `!effect && !note`
  and wrote it up as "silent" without opening the file to see what a row looked
  like. It is recorded rather than deleted because the failure is worth keeping
  in view — a roadmap can invent work as easily as it can miss it, and this
  entry would have cost a phase.

  The one real gap underneath it has since been closed — see 1.6.

- `[x]` **1.6 Five items that were computable and were not computed.** **S**
  Asked whether the app could know what more items do, I counted rather than
  guessed: **83 of 371 carried a computable effect**, not "about a third" as the
  README had been claiming for some time. Five more were added here, so it is 88
  now, and the count is asserted by `readmeCounts.test.ts` rather than written
  down once — this entry itself briefly said 83 after the five had landed, which
  is precisely the drift that test exists to catch.

  Of the 288 without one, most are correctly without one. Reading their actual
  SRD text rather than trusting a keyword sweep, the categories break down as
  spell-granting (38), resistance or immunity (37), their own damage (22),
  movement or senses (20), advantage on something (20) — and almost all of
  those need a model this app does not have. A first pass over the summaries
  suggested 22 damage riders were available; the text said otherwise, because
  most trigger on a creature type and `magicItems.ts` already documents why
  those are excluded: folding a Dragon Slayer's 3d6 into a curve quietly
  assumes every fight is against a dragon.

  Five survived that check, and each was chosen because its absence made the
  app state something **false** rather than merely incomplete:

  - **Mithral Armor** removes the Stealth disadvantage and the Strength
    requirement from whatever armor it is. Both are penalties `defense.ts`
    already computes, so the app was telling a Mithral-clad character their
    armor gave disadvantage on Stealth — the exact opposite of the item, and a
    build review finding that was simply wrong.
  - **+1/+2/+3 Ammunition** now reaches a weapon that fires it. Deliberately
    *not* `weaponBonus`: a quiver of +3 arrows must not improve the greatsword
    on your back, so it is a separate effect keyed off `weapon.ammo`, and it
    takes the better of itself and the bow's own bonus rather than stacking.
  - **Sword of Life Stealing** gains its 3d6 necrotic crit rider, the same
    shape as a Vicious Weapon: it triggers on a natural 20 against anything,
    which is the existing test for belonging in the curve. The SRD exempts
    constructs and undead, and the item's note says so.

  What is still out, and why: **resistances (37 items)** need a damage-taken
  model, which an optimizer does not have; **spell-granting items (38)** need
  charges and a spell source; **Adamantine Armor** needs crits-against-you;
  **Arrow-Catching Shield** needs AC that varies by attack type. Each is real
  work rather than an oversight, and the summary says what the item does in
  the meantime.

  The next one worth doing is **advantage-granting items** — Cloak and Boots of
  Elvenkind on Stealth, Weapon of Warning on initiative. Those became cheap the
  moment the sheet gained a dice roller that already understands advantage.

- `[x]` **Produce Flame's range.** **S**
  Recorded as `30 feet`; the range is `Self` and the 30 feet is how far you may
  then hurl the flame. Now `Self (30-foot throw)`, matching how the app already
  writes `Self (15-foot cone)`. The audit had no way to see it — the spell
  fixture carried neither range nor duration — so both are now captured and
  checked across all 319 SRD spells.

---

## 2. Rules the engine does not model

Most of these were handled by saying so on the item rather than computing it,
which is the honest fallback. Three of them are now computed; the rest are
still notes. Listed so the honesty stays a decision rather than a gap nobody
noticed.

The first entry is different in kind and is deliberately at the top: it was not
a gap the app admitted to, it was **a wrong number the app stated
confidently**. Those rank above everything else in this file.

- `[x]` **Subclass spell lists were rated and never granted.** **M** — *found
  in review, fixed*
  Nothing anywhere handed over a Life Cleric's Bless and Cure Wounds, a
  Devotion Paladin's oath spells or a Fiend Warlock's expanded list. The app
  had been *rating subclasses on them* the whole time — the Circle of the Land
  note reads "Free spells and recovered slots" and Aberrant Mind's reads "Free
  extra spells known" — while the character never received one.
  `Subclass.spells` now carries them and `grantedSpells` hands them over:
  always prepared, exempt from every count, marked on the printed sheet, shown
  in their own group in the Builder rather than as picks to consider, and
  flagged by the build review if you spent a pick on one anyway. Verified
  against SRD 5.1 for Life, Devotion and the Fiend, and checked by the audit —
  which records two departures. dnd5eapi lists only Death Ward at Cleric 7
  where the book gives Guardian of Faith too, so the book wins. And **Circle of
  the Land is deliberately not granted**: its spells depend on which land you
  chose, a choice the app does not model, and the API flattens all seven into
  one list — granting it would hand a coastal Druid the mountain spells.
  2024 revised every one of these lists and no licensed source carries the
  revisions: the SRD 5.2 API serves each subclass and returns an empty spell
  list. So a 2024 character is granted nothing rather than handed the 2014
  table under a 2024 label. That is the same wall as 1.3, and a test pins it,
  because the tempting thing is to grant it anyway and hope nobody checks.

- `[x]` **Weapon mastery was ranked and never modelled.** **M** — *found in
  review, fixed*
  `dpr.ts` mentioned mastery zero times. The app has ranked which mastery to
  take since masteries landed — from `MASTERY_VALUE`, a curated table of
  opinions — while the damage model could not see them, so a 2024 Fighter with
  six masteries and one with none produced the same curve, and the ranking sat
  beside a model that disagreed with it by omission.
  Two of the eight are arithmetic and are now computed. **Graze** is the ability
  modifier on every miss, which makes it the one line on the whole curve worth
  *more* against a high AC. **Vex** advantages your next swing after a hit, so a
  round is a two-state Markov chain rather than N copies of one number; the
  first swing of the round carries nothing in, which understates rather than
  flatters. The other six move the fight rather than the damage — prone,
  disadvantage, forced movement, a second target — and stay ranked and
  unmodelled, with a note naming which one is missing rather than letting the
  number read as complete.
  Found on the way in: **the regression fingerprint pinned no damage at all.**
  One 2024 case carries masteries on an equipped greatsword and could not
  notice this change. `dpr` is now a fingerprint field, which re-recorded ten
  snapshots as pure additions and no edits.

- `[x]` **A single-class Paladin or Ranger was short a slot at every odd
  level.** **M** — *found in review, fixed*
  `computeSlots` applied the *multiclass* caster-level formula to every
  character, including those who are not multiclassed. A half caster contributes
  `floor(level / 2)` to a shared pool — but a character with one casting class
  reads that class's own printed table, which rounds up. A single-class Ranger 5
  has **four 1st-level slots and two 2nd**; the app gave them three 1st-level
  slots and nothing else, a whole spell level short. Verified against the SRD 5.1
  Paladin and Ranger tables at all 20 levels, and wrong since spellcasting
  landed, in both rulesets, for Paladins, Rangers, Eldritch Knights and Arcane
  Tricksters.
  The two rules now sit side by side — `soleCasterLevel` for a character with one
  casting class, `casterLevelContribution` for the shared pool — because both are
  correct in their own place, and a Paladin 5 / Fighter 1 really does have fewer
  slots than a Paladin 5. Only two 2024 snapshots moved, both by hand-checked
  amounts; no 2014 case in the set is a single-class half caster, which is how
  this survived a regression suite.

- `[x]` **2024 casters were counted by the 2014 rules.** **M** — *found in
  review, fixed*
  `spellcasting.ts` had no reference to `ruleset` anywhere. 2024 replaced both
  "spells known" and "ability modifier + level" with one printed **Prepared
  Spells** column per class, and the app applied the 2014 rules under both —
  wrong for seven of the eight casters. A 2024 Sorcerer 5 was told they knew 6
  spells where the book prepares 9; a Ranger 5, 4 against 6. It cuts the other
  way too, since the column ignores your ability score: a Wisdom 20 Cleric 5
  prepared 10 and now prepares 9. Only the Warlock's column was unchanged.
  2024 also starts a Paladin and Ranger's casting at 1st level rather than 2nd,
  so a 2024 Ranger 1 was shown as a non-caster and has two 1st-level slots.
  `PREPARED_2024` is transcribed from `srd/srd-2024-classes.json` and checked
  against it by the audit, along with the half-caster slot progression above —
  the same fixture that unblocked the 2024 resource counts, one endpoint nobody
  had read twice.

- `[x]` **A multiclass caster got one save DC, and it was the wrong one for
  half their spells.** **M** — *found in review, fixed*
  `computeSpellcasting` took the ability from `castingSlices[0]`. For a
  Paladin/Sorcerer that is harmless, since both key off Charisma. For a
  Cleric 5 / Wizard 5 with Wisdom 14 and Intelligence 20 the sheet printed
  **DC 14** and the character's Wizard spells were **DC 17** — three points,
  stated as fact, on the sheet you take to the table. Wrong since spellcasting
  landed, in both rulesets.
  `SpellcastingResult` now carries a `CastingSource` per casting class. The
  singular fields remain as the *best* of them rather than the first, so a
  single-class caster is unchanged and no snapshot moved — which is what said
  the change was contained. The damage model was reading one DC for every
  spell too, so a Cleric/Wizard's Fireball was modelled at the wrong one.

- `[x]` **Record which class a spell was learned through.** **M**
  The fix above had to answer "whose DC is this spell cast at" and the app did
  not store the answer — `spellIds` was one flat list, and every spell fell back
  to whichever of your classes casts it best. That is the favourable reading
  rather than the certain one, and it was the last assumption the save DC work
  shipped under.
  `Build.spellSources?: Record<string, ClassId>` now carries it: set when a
  spell is taken, offered as a chooser on the card where two of your classes
  could have taught it, imported from D&D Beyond through `characterClassId`,
  and absent on every character built before it existed. `sourceForSpell`
  returns whether it is guessing, so the sheet's disclosure note appears only
  where a number really was guessed at, and each spell on the printed page says
  which class it is cast as — the pair of save DCs at the top of the spell page
  is an answer rather than a puzzle.
  An absent or stale entry degrades to the old behaviour rather than to
  nonsense: a recorded class that could not have taught the spell is ignored,
  and no regression snapshot moved.

- `[x]` **Weapon damage riders in the DPR model.** **M**
  Flame Tongue's 2d6, Frost Brand's 1d6, a Vicious Weapon's 7 on a critical and
  the Scimitar of Speed's bonus-action attack now reach the damage curve, each
  itemised in the breakdown. Per-hit riders apply across hit and crit; crit
  riders apply only to the crit share, so a Champion's widened range feeds
  through on its own.
  Riders that depend on the *target* — Dragon Slayer, Giant Slayer, Holy
  Avenger — are deliberately excluded and keep their `note`: folding them into a
  curve would quietly assume every fight is against a dragon.

- `[x]` **Sorcery points to spell slots, and back.** **S**
  Both directions are on the sheet, on the slot row each applies to. The rate
  comes from the SRD rather than from memory — it is in the core fixture and
  the audit checks it, because 5 points for a 3rd-level slot and 6 for a 4th is
  not a number anyone should be trusting their recall on.
  A made slot is counted separately from the ones the class table gives, so it
  can be marked as made and taken away by a long rest rather than refilled.
  The exchange stays lossy in both directions, which is what the rules intend.
  A design note in the repo had the cost, the return and the pool Metamagic
  draws on all wrong. It was not used, and it is gone.

- `[x]` **Ammunition in play.** **S**
  A quiver row under the attacks it feeds, counted in arrows rather than in
  bundles bought — every weapon with the ammunition property now knows which
  gear it loads, and every ammunition row knows how many come in a bundle.
  Recovery is the real rule, not a rest: a minute searching the battlefield
  returns half of what you shot, rounded down. Wiring it to a rest was the
  original sketch here and it was wrong — arrows do not grow back overnight,
  so ammunition is the one thing on the sheet a long rest leaves alone.
  The build review now says so when you carry a bow and no arrows, which the
  Gloom Stalker regression build promptly turned out to be doing.
  The 2024 firearms had nothing to load; SRD 5.2's firearm bullets are in the
  gear table now.

- `[x]` **2024 class resource counts.** **M** — *was `[!]`; it never should have been*
  This sat blocked on the claim that "the 2024 sources describe what changed
  qualitatively and never print the per-level tables". They print them. SRD 5.2
  carries a column per resource and Open5e serves it under
  `document__key=srd-2024` — the same Wizards of the Coast, Creative Commons
  document already trusted here for the 2024 weapon table. Nobody had looked at
  the class endpoint.

  **And the fallback was worse than advertised.** The entry said the app "uses
  the 2014 counts under both editions". It did not: every row was tagged
  `rulesets: ['2014']`, so a 2024 character was shown *no class resources at
  all*. A 2024 Fighter 9 had no Second Wind, no Action Surge, no Indomitable.

  Now: `srd-2024-classes.json` holds the progressions, the audit checks five of
  them column by column, and the rows carry an `in2024` override in the same
  shape `weapons.ts` and `feats.ts` use. What changed —
  - Fighter **Second Wind** 2/3/4 at 1/4/10, where 2014 gives one flat. The
    change most likely to be missed, and now visible: a 2024 Fighter 9 reads
    three where a 2014 Fighter 9 reads one.
  - Cleric **Channel Divinity** 2/3/4 at 2/6/18, one more at every step.
  - Paladin **Channel Divinity** 2 at 3rd and 3 at 11th, where 2014 gives one.
  - Monk **Ki → Focus Points**, a rename with the count unchanged, so it is one
    row with a new label rather than two that can drift.
  - Ranger **Favored Enemy**, new: 2/3/4/5/6 free castings of Hunter's Mark,
    which 2014 has no equivalent of.

  Three rows stay 2014-only and each says why on the row, because the rule this
  file always had still applies — a number that cannot be sourced is not written
  down. **Wild Shape**: SRD 5.2 points at a Wild Shape column that is not in the
  source, so everything past "twice" would be invented. **Divine Sense**: 2024
  folds it into Channel Divinity, so it is not a separate resource. **Flash of
  Genius**: the Artificer is not in SRD 5.2 at all.

- `[x]` **Healing is not a number the app knows.** **M**
  `Spell.healing` mirrors `Spell.damage`, seven spells carry it with figures
  read off the SRD rather than from memory, and a Healing panel sits beside the
  damage curve — never inside it, because damage and healing are not traded off
  against each other and one number covering both would invite a comparison
  that means nothing.
  Disciple of Life is folded in at 2 + the slot's level *per creature*, which
  is what puts a Life Cleric's Mass Cure Wounds so far ahead of anyone else's.
  Mass Heal and Power Word Heal are deliberately left unquantified: "700 hit
  points divided as you choose" and "all of them" are not amounts a per-casting
  average describes, and inventing numbers for them would make the column lie
  at exactly the two levels someone would check it.

- `[x]` **Buff spells do not reach the damage model.** **S**
  The switch knew Hunter's Mark and Hex and nothing else, so it did nothing at
  all for a Cleric — and for anyone carrying both it *added them together*,
  which is two concentration spells at once. The breakdown listed one of them,
  so the number disagreed with its own explanation.
  It now takes the best of the buffs the character actually has, resolved per
  AC because which one wins depends on the target: +1d4 to hit is worth more
  when you are missing often, a flat d6 per hit when you are not.
  Bless caught a subtlety worth recording. It improves the odds on every attack
  rather than adding damage to one, so folding it into the weapon line *and*
  giving it a line of its own counted it twice — a breakdown reading 5.7 under
  a headline of 4.9. Every line is computed without the buff now and the buff
  carries the whole difference. A test pins that the lines sum to the headline,
  since that is the mistake this nearly shipped.

- `[x]` **Bane, and Shillelagh.** **M**
  The two left out of 2.8.
  **Shillelagh** went into `attacks.ts` rather than the damage model: it changes
  the die and the ability your club attacks with, so computing it in the curve
  alone would have left the attack table saying 1d4 on Strength while the number
  below it assumed 1d8 on Wisdom. Applied without a toggle — a cantrip lasting a
  minute and costing no concentration is one a Druid has always cast — and
  itemised on the attack line so it is visible rather than silent.
  **Bane** went into the spell branch, dropping the target's effective save
  bonus by 2.5 and saying out loud that it assumes they failed Bane's own save.
  **Bless** went with it: 2.8 had given it to weapon swings and not to spell
  attacks, which would have been an asymmetry needing an excuse.
  The spell branch picks one buff for the whole branch, the way the weapon
  branch does, because choosing per spell would run Bless on a Fire Bolt and
  Bane on a Fireball at once — the same two-concentrations-at-once mistake 2.8
  had just fixed. A character holding candidates for both branches is fine:
  only one branch is ever reported, so they are concentrating on whichever
  helps the round they actually take.
  Testing Bless on a spell attack needed a Cleric/Wizard, which is worth
  recording: Bless is Cleric and Paladin only, and neither has an attack-roll
  cantrip for it to improve.
  No snapshot moved for either.

---

## 3. Import and export

- `[x]` **Import gear, magic items and background from D&D Beyond.** **M**
  One pass over the sheet's `inventory` array fanning out to four places: the
  weapons in hand, the armor and shield worn, anything the sheet calls magic to
  the item list with its attunement, and the rest to gear. Plus the background,
  the purse, and — because the background is now known — its two skills stop
  reading as your own picks.
  Ammunition needed converting: D&D Beyond counts forty arrows, this app counts
  two bundles of twenty, so bundled items are divided and rounded up.
  Two warnings that had become untrue are gone. "Armor is not read from the
  sheet" and "weapon loadout could not be read" now only appear when the sheet
  genuinely had nothing equipped, which is a different and useful thing to say.

---

## 4. Housekeeping

- `[x]` **The README has drifted from the app.** **S**
  Seven stale counts, four caveats that had outlived what they described, and
  four files missing from the map. The rule this item wanted — that a commit
  changing a table updates the README — is now a test rather than a habit:
  `src/data/readmeCounts.test.ts` checks eighteen stated numbers against the
  tables and fails if a retired caveat comes back.

- `[x]` **The bundle is one 843 kB chunk.** **M**
  Now six: `vendor` (190 kB), `data` (461 kB), the app (142 kB), and one chunk
  per deferred tab — Character sheet, Optimizer, Characters — fetched the first
  time you open them and not again. No chunk exceeds 500 kB, so the warning is
  gone.

  **Be honest about what this bought.** A cold first load went from 845 kB to
  793 kB, 236 kB gzipped to 222 kB. That is 6%, not a transformation, and the
  reason is that almost every table is reached from `deriveBuild` or `analyze`
  — the Optimizer's lineage matrices included, via `cellFor` in the build
  review — so they are genuinely shared and the bundler is right to hoist them.
  Route splitting cannot move data the first route needs.

  What it did buy, and the reason to keep it: the 461 kB of rules text is now
  its own file with its own hash, so a deploy that only changes components
  invalidates 142 kB rather than all of it. Left to itself the bundler produced
  that shared chunk anyway and named it `jsx-runtime`, after whichever module
  happened to be first.

  Getting the initial load meaningfully below this needs the *Builder's own*
  sections deferred — the spell picker is 162 kB of source on its own — which
  is a different and larger piece of work than this item described.

---

## 5. The 2024 ruleset

Both rulesets are a headline feature and the app switches between them
everywhere. For a long time only one of them had a safety net.

- `[x]` **No 2024 build has a pinned fingerprint.** **M**
  All seventeen regression snapshots were 2014 builds — the describe block said
  so in its name. Four 2024 cases now sit beside them, each covering a
  dimension the 2014 table cannot reach: masteries taken, the same shape with
  nothing chosen, a background using the +1/+1/+1 spread, and a caster whose
  two save DCs differ.
  The fingerprint grew rather than changed: the edition-specific parts are
  spread in only when they have something to say, so all seventeen 2014
  snapshots are byte-identical and the new signal is not buried in churn.

- `[x]` **The build review has nothing to say about 2024's own choices.** **M**
  A 2024 Fighter 9 with the background's +2/+1 unassigned and no masteries
  chosen produced **zero** findings about either.
  Split along the standing decision: the badges count what is unchosen —
  Identity reads 2 for an unassigned +2/+1, Equipment counts the mastery slots
  — and the review carries only the mistakes, a mastery on a weapon you are not
  holding and a background increase on an ability the background cannot raise.
  The second immediately caught an illegal pick in the 2024 regression fixture
  written an hour earlier, which is the shortest gap yet between adding a check
  and it earning its place.

---

## 6. Decisions on record

Not backlog. These are settled, and are written down so they are not
relitigated by a future session that notices the gap.

- `[–]` **Only 2014 and 2024.** No Level Up A5E, no Tales of the Valiant, no
  playtest material. Set by the project owner.
- `[–]` **Artificer infusions.** Excluded deliberately.
- `[–]` **Unlicensed sources.** Community sites hosting Xanathar's and Tasha's
  text are copies of copyrighted material and are not scraped, even though
  doing so would close item 1.3. Free5e (CC BY 4.0) was tested but contains
  reimagined content, not standard PHB rules — it is not suitable as a source
  for this project's data.
- `[~]` **Rules text is summarised, never reproduced.** *Superseded, and the
  second half of it was never true.* The first half stands: a one-line verdict
  is more useful than a paragraph while you are choosing, and every card still
  leads with one. But "text it has no licence to" was wrong about the SRD —
  5.1 and 5.2 are CC-BY-4.0 and may be reproduced with attribution, which is
  the same licence this file cites as the reason the *tables* are trustworthy.
  The app was leaving 319 spell and 361 item descriptions on the table on the
  strength of a decision that had quietly stopped being about the licence. Now:
  summary while you build, full text behind a disclosure when you look closer
  (section 7, phase 1).
- `[–]` **Unfinished choices are not build-review findings.** The section
  badges count them. A review that opens with nine entries on an untouched
  character teaches you to stop reading it.
- `[–]` **No backend.** `localStorage` and share links in the URL fragment. A
  fragment is never sent to a server, so no character lands in an access log.
- `[–]` **Tablets and desktops, not phones.** *Set by the project owner,
  2026-08-04, when the app grew a DM's screen.* The reason is content rather
  than taste: a turn order, a map and a character's numbers all want to be on
  screen at once, and a 380px column can hold one of the three. The floor is a
  **tablet in portrait, about 768px**.

  What that changes is the *verification standard*, not the code. Browser
  passes now run at **1360px, 1024px and 768px** rather than 1360 and 380.
  Existing narrow rules are left where they are - nothing here is a reason to
  go and break a layout that already works - but a new layout is no longer held
  to a phone, and the workspace rails stack rather than shrinking below 1000px
  because three columns in a portrait tablet is three columns nobody can use.
- `[~]` **No DM tools.** *Overruled by the project owner, 2026-08-04.* It was
  set when section 7 was scoped — "deeper player tools only" — and it held for
  the whole of that section. The owner has now asked for the other half of the
  table: a party tracker, combat encounters with monsters, a sheet that pops
  out into its own window, and a dungeon map. That is section 8.

  It is left here rather than deleted, marked `[~]` rather than `[–]`, because
  a decision that was real and then reversed is worth more as a record than as
  a blank. The three constraints it travelled with are **not** reversed: no
  backend, 2014 and 2024 only, and nothing unlicensed. Section 8 is built
  inside all three, which is why it has no live party view and why its monsters
  are SRD 5.1.

---

## 7. Toward D&D Beyond's free tier

Asked to close the gap with D&D Beyond, and then told which half to close:
**deeper player tools only.** No DM tools, no homebrew editors, no campaigns or
accounts, no backend.

> The "no DM tools" half of that scope was **overruled on 2026-08-04** and is
> now section 8. Everything below was built under it and is unaffected; the
> line is left standing because it is what this section was built to.

Half of D&D Beyond's value is licensed book content behind a paywall, and that
half is permanently closed here — see the unlicensed-sources decision above. So
the honest target is its *free* tier, plus the optimizer work it has no answer
to. What an audit of the two found missing: full rules text, a dice roller,
guided level-up, starting equipment, a portrait, and offline use. Two more were
found later, in use rather than in the audit: consumables that could not be
consumed, and no accounting of a turn.

- `[x]` **7.1 Full SRD rules text, verdict first.** 319 spells and 361 magic
  items now carry the SRD's own words behind a **Full description** disclosure,
  under the one-line verdict rather than in place of it. Captured by a new
  `srd-2014-text` set in the audit refresh script, keyed through the same alias
  table the audit uses — the SRD files Tenser's Floating Disk as "Floating
  Disk", so the translation had to be shared rather than copied, and it moved
  out of the test into `src/data/srd/names.ts` to be shared.

  The text is 524 kB, larger than every other table put together, so it is a
  dynamic `import()` in its own chunk fetched on the first expand.
  `vite.config.ts` excludes `src/data/srd/` from the `data` chunk to keep it
  that way, and `scripts/bundle-budget.mjs` now fails the build if `data` grows
  past its budget — because losing that exclusion would put half a megabyte in
  front of every visitor and nothing else would have noticed.

  The entries with no text say so, and deliberately do not say *why*. For
  spells the reason is the licence: the source carries all 319 SRD spells, so
  an absence really is a non-SRD spell. For items it is not that clean — both
  SRD APIs are missing entries the SRD itself has (Eye of Vecna, Sword of Kas,
  Mariner's Armor), so "not in the SRD" would have been a false statement about
  some of them. The exempt sets are pinned by test at 25 spells and 21 items so
  neither can silently grow.

- `[x]` **7.2 Dice roller on the sheet.** The most-used feature of D&D Beyond's
  sheet, and the app had nothing. Every modifier is now the button that rolls
  it — six abilities, six saves, eighteen skills, initiative, each attack's
  to-hit and damage, hit dice, death saves — with the working shown and the
  last twenty rolls kept in `PlayState`, where a refresh cannot lose them.

  `engine/dice.ts` takes its RNG as an argument rather than reaching for
  `Math.random`, because a roller whose output cannot be pinned is one whose
  "advantage" could quietly be "roll twice, keep the second" with every
  averaging test still passing. There is a test for exactly that. Crits double
  the dice and not the flat bonus, which is the rule `dpr.ts` already models —
  the two share their vocabulary so a player cannot be shown one rule while the
  optimizer reasons from another — and the extra dice are rolled fresh rather
  than the first ones doubled, which is not the same distribution.

  Death saves apply the two faces everybody misplays: a natural 20 is not a
  success, it is standing up with one hit point, and a natural 1 is two
  failures. A hit die spends and heals in one press, since doing only the first
  leaves the useful half to arithmetic in somebody's head.

  Two things surfaced on the way. Advantage printed `d20: 7 7` when both dice
  landed the same, because "which one was kept" was decided by value — it reads
  the index now, so exactly one die is always shown as dropped. And the sheet's
  own ink palette had never been contrast-checked, having no test that knew it
  existed: `--ink-faint` sat at 3.85:1 on the paper, under the bar every other
  text colour here is held to, and it carries the box labels on a sheet meant
  to be read at a table in poor light. Both are covered by tests now.

- `[x]` **7.3 Offline / PWA.** A manifest, icons, and a service worker
  precaching every built asset — including the 524 kB rules text, since a
  visitor who never opened a description would otherwise find that the one
  thing needing a network was the thing they wanted at a table with no signal.

  `scripts/build-sw.mjs` writes `dist/sw.js` after the build, because the
  asset names are content-hashed and only known then. Not `vite-plugin-pwa`:
  it brings Workbox, which is larger than the script and answers questions
  this app does not have. The build fails if the worker ends up precaching
  itself, or if `index.html` is missing from the list.

  The update path is the whole risk, so it is explicit. The cache name is a
  hash of the precached *bytes*, so any deploy fills a fresh cache and
  `activate` deletes the old one — never a half-updated mixture. The new
  worker does not `skipWaiting()` on its own; it waits, the app says "a new
  version is ready", and the swap happens when the reader presses Reload.
  Navigations are network-first, so somebody online is never a deploy behind.

  Two things a unit test could not have found, both caught by actually going
  offline in a browser. The first: every asset lookup missed, and the app
  served its cached page and then failed to load a single script — a blank
  page with the right title. The cause is `Vary: Origin`, which Vite's preview
  server sends and CDNs commonly do: the worker's own precache request carries
  no `Origin`, and the page's module-script requests always do, so the two are
  not equivalent. `ignoreVary` on the lookups, with the reason written down
  where the next person will meet it. The second: the build id hashed the
  asset *names*, which are content-hashed and so would have been enough for
  the assets — but `index.html`, the manifest and the icons keep their names
  forever, so a deploy touching only those would have left an offline visitor
  on the old page indefinitely. It hashes contents now.

- `[x]` **7.4 Starting equipment by class.** Both editions, all twelve SRD
  classes, from the structured `starting_equipment_options` the API serves.
  Offered at 1st level only and for a single class, because a Fighter 3 taking
  a Rogue level gets the multiclassing list instead and a level 5 character
  being typed in already owns things. Taking it writes `weapons`,
  `defenses.armorId`, `defenses.shield`, `gear` and — for 2024 — `coins`.

  The two editions differ in kind, not only contents: 2014 asks four separate
  questions, 2024 asks one whose answers are whole kits plus "or take the
  gold". Both normalise to groups of options, so one renderer serves both and
  neither is the special case. Where the book says *any martial melee weapon*
  the option carries a **pick** — a category and a count — answered from the
  edition's own weapon table, so a 2014 character is never offered a firearm.

  Three things came out of building it. 2024's gold is stated **only in prose**
  (`"...and 4 GP; or (c) 155 GP"`), and one option per class is structurally
  empty because it *is* the gold — so it is read positionally out of the
  sentence, but only where the count of amounts matches the count of options
  exactly, which holds for all twelve. The bundle unit differs: the source
  counts single arrows and this app owns bundles of twenty. And a build holds
  two weapons with nowhere to put a spare, so a Barbarian's four javelins are
  **reported as unrecorded** rather than dropped — an honest gap beats a quiet
  one.

  The `data` chunk grew ~20 kB, which the bundle budget caught and which was
  paid rather than made lazy: 2.6 kB over the wire for a Builder panel that
  should feel instant.

- `[!]` **Starting equipment by background.** — *blocked, no source*
  The other half of what this item originally claimed, and it cannot be done
  from anything licensed. **SRD 5.1 carries exactly one background** (Acolyte),
  and even that one's list in the API is two items where the book has six. SRD
  5.2 has four — Acolyte, Criminal, Sage, Soldier — and Open5e serves them only
  as a sentence of prose, not structure. The app carries 13 backgrounds for
  2014 and 16 for 2024. Writing kits for the missing twelve would be exactly
  the provenance this file treats as weaker, applied to a table nobody could
  check against anything. Unblocked by a licensed structured source, or by
  someone deciding the four 2024 ones are worth a prose parse on their own.

- `[x]` **7.5 Guided level-up.** Raising the level by one now says what
  happened: hit points, features gained by name, and every decision the level
  opened, each with a count and a button to the section that already knows how
  to make it. **The number field is untouched** — typing 12 over 3 still works
  and says nothing, because that is entering a character rather than levelling
  one.

  It computes rather than stores. Two builds go in and the differences come
  out, so it cannot drift from what the engine believes and there is no "you
  levelled" record to migrate. It reuses the existing machinery rather than
  reimplementing any picker: the same `optionGroups`, the same spell counts,
  the same subclass-level rule that knows 2024 moved every subclass to 3rd.

  `defenses.hpMode` gained a fourth value, `rolled`: one die per level above
  the first, in order, so this level's die can be rolled without disturbing the
  ones before it. A level not yet rolled counts as the **average**, not zero -
  and because the list has to survive JSON, "not rolled" is the sentinel 0
  rather than a hole, since a hole becomes `null` on the way through. Levelling
  twice before reaching for the dice must not silently cost hit points.

  Two things it caught in itself. A class swap - Fighter 4 becomes Wizard 5 -
  read as a level-up, because only *growth* was checked and the Wizard did grow
  from nothing; it now also refuses when anything shrank. And the hit point
  sentence was baked into the summary at level-up, so it went on saying "the
  fixed average" a moment after somebody rolled — the wording is written by the
  panel now, against the character's current mode.

- `[x]` **7.6 Character portrait.** In the box a paper sheet has for one, at
  the top left, and it prints — a face is part of the sheet rather than a
  control on it. The buttons under it are `cs-screen` and are not.

  What you choose is never what gets stored. The image is drawn onto a canvas,
  cropped to centre rather than letterboxed, and re-encoded as JPEG — a phone
  photograph is four megabytes and has no business sitting in a roster.
  Verified in a browser: 3.6 MB of incompressible noise comes out at 32 kB and
  256×256.

  *The sizes here — 256 square, 40 kB, six qualities stepping down to 0.3 —
  were set against a roster-wide `localStorage` budget of five megabytes, and
  §24 raised them once that ceiling came off. `engine/portrait.ts` carries the
  current numbers.*

  It refuses rather than storing something oversized when even the lowest
  quality will not fit, and the sheet says what the portrait costs — "why did
  my characters stop saving" is a bad way to learn about a shared quota.

  **Not carried in share links.** A link is a URL fragment of about 1.2 kB, and
  a portrait would make it a hundred times longer — past what several chat
  clients send in one piece and well past what anyone will paste. That argument
  only got stronger when §24 raised the portrait ceiling. Stripped in
  `share.ts` beside `combatAssumptions`, and pinned by a test that asserts the
  link stays short.

- `[x]` **7.7 Potions and scrolls get used up.** 41 potions and 12 scrolls were
  catalogued with good summaries and *none of them did anything*: the model had
  no concept of a consumable — no count, no use action, and no way to record
  which spell was on a scroll. `CarriedItem` gained `quantity` and `detail`,
  both optional so no save needed migrating, and both offered only on the two
  kinds the books use up, because a quantity on a Cloak of Protection would
  invite two of a thing whose effect does not stack.

  `detail` exists because the SRD has no "Scroll of Invisibility" — it has a
  Spell Scroll (2nd Level), and the spell is written on the scroll. Free text
  rather than a picker from this app's spell list, since a scroll can carry a
  spell this app does not know and a picker would make that unrecordable.

  Only healing has anywhere to go. `MagicItem.use` is deliberately a separate
  field from `effect` — `effect` means "changes a number while you carry it",
  and folding a one-shot into it would corrupt the count of items that do — and
  the four healing potions carry structured dice that roll through the same
  engine as everything else and land in the roll log. Everything else is spent
  and logged with what it was: silently refusing to spend a Potion of Speed
  because the app cannot model haste would be a worse answer than spending it.

- `[x]` **7.8 The action economy, and counters the books here do not have.**
  Action, bonus action, reaction and movement, on the sheet beside the armor
  class and `cs-screen` throughout — what is left of a turn is true for about
  six seconds, and a printed sheet claiming your reaction was spent would be
  wrong before the ink dried.

  There is deliberately **no "end turn"**. All four come back at the *start* of
  your turn, the reaction included, and that is the rule tables misplay most
  often: a reaction spent on somebody else's turn feels like it belongs to last
  turn and gets ticked back a beat early. The only control is "New turn".

  Dash adds your speed again rather than doubling what is left — twenty feet
  into a 30 ft move it leaves forty, not twenty — and costs nothing, because it
  is an action for most characters, a bonus action with Cunning Action and free
  for a Tabaxi burning Feline Agility. Charging one of those would be wrong two
  times in three. Movement measures against the speed the sheet prints, so
  heavy armor you are too weak for and Boots of Speed both reach it.

  Spell slots, pact slots and every class resource were already tracked; this
  closed the one gap next to them. **Piety was the case that shaped the rest.**
  It is not SRD content — Theros is a supplement this project cannot reproduce
  — and it is not a pool either: it is a *score*, counting up rather than down,
  that no rest touches. So `Build.customResources` lets you name a counter with
  a maximum, a direction (`startsAt: 'full' | 'empty'`) and a recharge that can
  be `none`. Values live in `PlayState.customValues` as the number on screen
  rather than an amount spent, because "spent" means nothing for a score. They
  are left out of `isFresh` on purpose: 12 piety is progress, not something a
  rest could give back.

Deliberately out of scope for *this section*: homebrew authoring; campaigns,
party view, accounts and sync; PDF export; VTT integration. The last four need
the backend section 6 rules out. **Monsters, the encounter builder and the
combat tracker were on this list and have moved to section 8**, the owner
having asked for them.

---

## 8. The DM half

Asked for "more of a dungeon master, player tracker & combat encounter — the
whole Shabbag", with a DM who can pick a combatant out of turn order, bring up
their sheet and **ping it open in a mini window**; the same for monsters; and a
dungeon map generator. This reverses §6's "no DM tools", which is recorded
there rather than quietly dropped.

Three constraints survive intact: **no backend**, **2014 and 2024 only**, and
**nothing unlicensed**. Two consequences fall straight out of them and are
stated in the app rather than papered over — the monsters are SRD 5.1, and
encounter difficulty is rated by this project's own damage model rather than by
a reproduced XP-threshold table.

- `[x]` **8.1 Monsters as data.** All **334 SRD 5.1 stat blocks**, fetched by a
  new `srd-2014-monsters` set in the refresh script into
  `src/data/srd/srd-2014-monsters.json`, and served through `data/monsters.ts`
  by the same lazy-import pattern `rulesText.ts` uses.

  **There are no 2024 monsters, and this is a real gap rather than an
  oversight.** The 2024 endpoint serves three creatures — an aboleth and two
  dragons — so no licensed structured source carries SRD 5.2's bestiary. A 2024
  table gets the 5.1 monsters and is told why, which is the answer the full
  rules text already gives for the spells it has no licence to. It costs a 2024
  table less than it sounds: monsters changed far less between the editions
  than characters did.

  The distillation is where the work was. The source states the same fact three
  ways and none of them reads like a stat block: a recharge is
  `{type:'recharge on roll', min_value:5}`, a per-day use is
  `{type:'per day', times:3}`, and `hover` is a **boolean filed among the
  speeds** — a will-o'-wisp is `{walk:'0 ft.', fly:'50 ft.', hover:true}`, which
  left alone prints as "hover true ft." Speeds become numbers because the map
  will measure against them; a sense keeps its string when it carries a
  qualifier, because "60 ft. (blind beyond this radius)" is not a number and
  rounding it to one loses the words that matter.

  **`hit_points_roll` is "19d12+133", which `parseNotation` already reads**, so
  rolling a monster's hit points and its damage needs no new dice code at all —
  the engine written for the character sheet serves the bestiary unchanged.

  `monsters.test.ts` asks a different question from every other data test here.
  The others ask whether upstream has drifted from the app's table; there is no
  table, so this one asks whether the code can read what it will be handed —
  all 140 damage expressions and all 334 hit point rolls parse, every speed is
  a number, and every condition immunity names a condition the app knows. That
  last one found the single honest exception: **exhaustion**, which this app
  models as a six-level track rather than a condition, so it is allowed through
  by name and by reason rather than by silence.

- `[x]` **8.2 The encounter engine and the tracker.** A **Table** tab: the party
  from the roster, monsters from the bestiary, initiative, rounds, and what is
  left of everybody. `src/encounter.ts` is a sibling of `play.ts` under the same
  contract - session state, persisted, off the undo stack.

  **A character in the fight is a reference, not a copy.** The combatant holds
  their roster id and nothing else; every read goes through `hpNow` on the
  `PlayState` their sheet uses and every write through `updatePlay`. So the hit
  points on the DM's screen *are* the hit points on the player's sheet rather
  than two numbers that have to be reconciled - verified in a browser, damage
  dealt in the tracker showing on the sheet without a refresh. The alternative
  was a second copy plus a push-back step, which is two sources of truth and a
  bug waiting for whoever edits the other one. `combatants[0]` carries no `hp`
  key at all, and there is a test asserting exactly that.

  Advancing onto a character's turn calls the `newTurn` written in 7.8, so the
  action economy comes back where the rules say it does rather than when
  somebody remembers to press it. That is the whole payoff of tracking a turn.

  Two ordering rules are load-bearing. **Initiative ties break on a stored
  tie-break, decided once when initiative is rolled** - resolving them at sort
  time, off a stat block or worse off `Math.random`, would reorder the list on
  some later render for reasons nobody could see, in the middle of a fight.
  And **removing a combatant keeps the pointer on whoever is up**: taking out
  somebody earlier in the order shifts everyone below them down one, so an
  untouched index silently skips the next turn. Both have tests named after the
  bug rather than the feature.

  Monsters store the SRD index and never the stat block, so a saved fight is a
  few hundred bytes against the roster's shared quota; the block is resolved
  from the lazy bestiary at render time. `hydrateEncounter` drops a combatant
  naming a character who has since been deleted, the same guard `hydrateBuild`
  applies to an unknown class - a stale reference reaching the UI is a crash on
  every load, and the roster is read at start-up.

  The stat block shares the character sheet's ink palette rather than copying
  it: `.cs, .mc` is one declaration, so the contrast test that caught
  `--ink-faint` at 3.85:1 now covers the bestiary too. Verified in a browser at
  1360px and 380px in both themes and both rulesets: the bestiary chunk is
  fetched **0 times before the Table tab is opened and once after**, and the
  printed page keeps the stat block while dropping every control.
- `[x]` **8.3 The mini window.** `window.open` plus a React **portal**, so the
  popped-out content is the *same component instance* rendered into another
  document. A hit point changed in the window changes in the tracker in the
  same tick, because it is one JS context and one state tree - verified in a
  browser, 49 to 42 in both at once. `BroadcastChannel` and storage events are
  both answers to a problem this shape does not have.

  A new window starts with an empty `<head>`, so every stylesheet is cloned
  across and `data-theme` is mirrored onto the child root and *kept* mirrored
  through a `MutationObserver` - otherwise the theme toggle moves the app and
  leaves the window behind. Confirmed by computing `.cs`'s background in the
  child rather than by counting `<link>` tags, since a stylesheet that arrives
  and does not apply looks identical to one that never arrived.

  **The fallback is not the sad path.** Where a popup is blocked, or the
  viewport is under 900px and there is nowhere to put a window, a draggable
  in-page panel renders instead and callers never branch. It is also the
  default in jsdom - `window.open` returns null there - so every component test
  that pops something out exercises it, which was the standing worry about
  building two paths.

  **The browser pass earned its place again.** `beforeunload` on a popup is the
  obvious hook for "the window was closed" and it does not fire reliably when
  the window is closed rather than navigated. Every unit test passed and the
  app went on believing the window was open, leaving a button reading "Close
  window" with nothing to close. `closed` is polled twice a second instead,
  with `pagehide` kept for when it does fire; a guard means whichever arrives
  first wins and neither repeats.
- `[x]` **8.4 What this fight will actually do.** Party damage per round against
  these monsters' armor, monster damage against this party's, hit points on both
  sides, and who runs out first - read off the damage curve `dpr.ts` already
  computes for every character, so it knows real weapons and feats rather than a
  level. `engine/forecast.ts`.

  **No XP-threshold verdict**, because those thresholds are DMG content and this
  project does not reproduce what it has no licence to. A test asserts the
  wording never uses "deadly", "hard" or "medium": borrowing the vocabulary
  would imply the arithmetic behind it. Each monster's own XP *is* SRD, so the
  total is shown beside the model and labelled as the one figure that is not one.

  It needed a data change. **148 of the 334 monsters have a Multiattack and they
  are the dangerous half**, so reading only a stat block's first attack would
  rate an adult red dragon at a third of what it does. The refresh script now
  keeps the structured `{action_name, count}` list the source states alongside
  the prose - 113 of the 148 have one, and every name in them resolves to a real
  action. The other 35 state it in prose alone; those are counted at one attack
  and the forecast **says so by name** rather than being quietly understated.

  Recharge abilities and saving-throw effects are excluded and also named. A
  dragon's breath counted every round overstates a fight as badly as ignoring it
  understates it - it is a die rolled each turn, and the party's six save
  bonuses are not in the model. Naming it is the honest middle.

  **The bug worth recording:** the first version reached for `dpr.ts`'s
  `parseDice`, which is anchored on bare dice (`^(\d+)d(\d+)$`) because the
  weapon table keeps its bonus in a separate column. Almost every monster's
  damage is written "1d6+2", so it returned zeroes and a goblin was silently
  rated at **1 damage a round instead of 2.9**. Caught because the test worked
  the number by hand rather than pinning whatever came out. It uses
  `parseNotation` now - the same parser `monsters.test.ts` already asserts all
  140 damage expressions against, so there is one parser for one job.
- `[x]` **8.5 The dungeon generator.** Binary space partition, a room per leaf,
  corridors joining neighbours, doors where a corridor crosses a wall. Rendered
  as **SVG** so it prints at any size, needs no `ref` or resize handler, and is
  in the DOM for a screen reader. Ink on paper in both themes, from the palette
  now shared by `.cs`, `.mc` and `.dmap` - three paper artefacts, one
  declaration, one contrast test.

  **Seeded, and that is the design rather than a detail.** A 30-line xorshift32
  and an FNV hash mean any text is a seed, the same seed always gives the same
  map, and the state worth keeping is eight characters. So a DM writes
  `the sunken abbey` in their notes and gets the map back; a map travels in a
  link as a word rather than as a picture; and - the part that made this
  buildable - "it generates a dungeon" becomes testable.

  The tests assert *properties*, not output. Pinning the rectangles would fail
  on any change and say nothing about whether the change was an improvement.
  What has to hold is that rooms never overlap, every room is inside the map and
  big enough to walk into, **every room is reachable** by walking the corridor
  graph, corridors move only orthogonally, and every door is in a wall.

  **That last one was a real bug.** The first version marked the square on the
  far side of each boundary, on both the entering and the leaving branch, so
  every door floated one square out into open floor. It was perfectly plausible
  in a list of coordinates and obvious within a second of drawing the map as
  text - which is the argument for rendering something before trusting it. A
  door is now always the threshold square *inside* a room, deduplicated where
  two corridors meet at one, and `everyDoorIsOnARoomEdge` pins it across seven
  seeds. Merging the two corridor legs into one walk fixed a second artefact at
  the same time: the elbow belonged to both, so every corner grew a door.

  Rooms are numbered left to right rather than by tree order, and joined in a
  chain by position rather than by BSP sibling - a sibling join produces two
  rooms adjacent on screen and twenty squares apart to walk, and "the third room
  on the left" has to mean what it says.
- `[x]` **8.6 Tokens on the map.** Combatants get a square, and dragging one
  reports how far it went - five feet a square, **diagonals included**, which is
  the ordinary rule rather than the optional 5/10 variant. Choosing the variant
  for everybody would quietly change how far a Rogue gets on a turn.

  A character's drag is **charged against the movement their sheet already
  tracks**, so the map and the turn tracker written in 7.8 are two views of one
  number rather than two that have to be kept in step. Verified in a browser:
  four squares dragged on the map, and the sheet reads "10 of 30 ft". Monsters
  are moved but not charged - nothing tracks a monster's movement, and inventing
  a budget the app then policed would be worse than not having one.

  `moveCombatantTo` measures and returns the distance rather than applying it,
  because what a move costs depends on whose it is and `encounter.ts`
  deliberately does not reach into a character's `PlayState`.

  **A browser pass caught the design error.** The map's seed lived in component
  state while the tokens lived on the encounter, so opening a character sheet
  and coming back regenerated the map and left everyone standing where the *old*
  map's rooms had been. The seed is on `EncounterState` now - eight characters,
  and the map is part of the session, which is what that object is for. A fixed
  default rather than a random one, so a reload does not move the dungeon under
  a DM mid-session.

  The pointer handlers are on the `<svg>` rather than on each token: a drag that
  outruns the token - which every drag does - would otherwise stop the moment
  the pointer left the circle it started on.

---

## 9. Forge originals — **parked after 9.1**

Asked how to fill the gaps with *"intellectually distinct content inspired by
the later expansions."* The answer is that you cannot add the missing content -
you can add *different* content covering the same ground, and that difference
is both what makes it legal and what makes it useless as a substitute. Somebody
who wants the Hexblade wants the Hexblade, because that is what is at their
table.

Game **mechanics** are not copyrightable; specific **expression** is - the
prose, the names, and the particular selection and arrangement of features.
That asymmetry is why Kobold Press and Level Up A5E exist. So a new subclass
under an original name is clean, and "Hexblade with every sentence reworded" is
not, however far the wording moves. The owner chose the first, off by default.

- `[x]` **9.1 Say where every row came from.** The `source` field four tables
  already carried, closed into a union with `'Forge'` as a member and put on
  screen. The SRD is deliberately *not* one of the codes: it is not a book but a
  CC-BY subset of the Player's Handbook, and one field cannot hold both facts.
  Fixed a bug on the way in - `subclassSource` rewrote every source to
  `PHB 2024` under the 2024 ruleset, which would have told a player a Forge
  original came from the Player's Handbook.

- `[~]` **9.2 The originals switch** — *parked 2026-08-04.*
- `[~]` **9.3 Twelve original subclasses** — *parked 2026-08-04.*

  Parked by the project owner once the app grew a DM's screen and section 10
  became the live thread. **Nothing is blocked**: 9.1 shipped the whole
  provenance layer, so the switch and the content can land whenever they are
  wanted, on a foundation that is already tested and already knows how to badge
  an original. The design and the editorial standard - original names guarded by
  a reserved-name test, a required design note, and a balance check running
  `computeDpr` against the band each class's SRD subclasses occupy - are written
  up and waiting.

---

## 10. The workspace

A three-panel layout, asked for after section 8: *"Center pane is where all the
action is with left and right panels (moveable) for turn order, player
stats/sheets."* The shape Photoshop, Foundry and Roll20 all settle on, for the
same reason - two questions stay live while you work on the third.

Scoped to the **Table tab first** rather than the whole app, and to **resize and
collapse** rather than full docking. Most of what docking buys is already there:
8.3's pop-out detaches anything into its own window, which goes further than a
dock.

- `[x]` **10.1 The workspace shell.** Two rails and a centre; dividers drag to
  resize and collapse to a labelled strip; widths remembered per surface. Rules
  in `workspace.ts` with no DOM, including what to do with a stored width that
  is not a number - a grid handed `NaNpx` silently collapses the column, which
  reads as the rail failing to render rather than as bad stored state.

  Three deliberate choices. The drag listeners are on `window` rather than the
  divider, because seven pixels cannot keep up with a pointer between renders.
  The dividers are real focusable separators with arrow-key resize and
  `aria-valuenow`. And the centre is `minmax(0, 1fr)` rather than `1fr`, or one
  wide table would push the rails off screen instead of scrolling itself.

- `[x]` **10.2 The compact play card.** Not the character sheet, which is paper
  and wants the width it was designed for. A different thing with a different
  job: what a DM needs about somebody *while it is not their turn*. Hit points
  and armor class, because that is what the next attack roll is measured
  against; the proficient saves, because half of what a monster does is a
  saving throw; the attack line and the movement left, for when it *is* their
  turn. No skills, no equipment, no spell list - those are a click away on the
  sheet, and the point of a rail is that it fits.

  It is a **view**, not a store. Every number is read from the same
  `BuildContext` and `PlayState` the sheet reads and every write goes back
  through `damage`, `heal` and `toggleTurnSlot`. A second copy of a character's
  hit points would not announce itself; the card would simply drift from the
  sheet over an evening, so the tests check the numbers agree rather than that
  the card renders.

- `[x]` **10.3 Lay the Table tab out in the workspace.** Turn order pinned left,
  the map in the centre, the selected combatant on the right. Five stacked
  panels became three columns, and the tab stopped being a scroll.

  **Selection is held, not derived.** "Whose turn is it" and "who am I looking
  at" are different questions - a DM checks the Wizard's hit points on the
  Fighter's turn - so a rail that snapped back to the active combatant every
  time the turn advanced would be unusable for exactly the thing it is for. It
  falls back to whoever is up when nothing is chosen, so it is never empty
  during a fight without somebody having emptied it.

  The inline "Stat block" expander is **gone**: a stat block belongs beside the
  fight, not stuffed into the turn order it pushes apart. Selecting a monster
  puts its block in the rail, and a character gets the compact play card.

  **The Table takes the whole window** (`.app.is-wide`). The 1240px cap is what
  keeps the Builder and the sheet readable - prose stretched across a wide
  monitor is harder to read, not easier - but the Table is neither a form nor a
  document, and capping it left the centre pane at 606px on any monitor. It is
  726px at 1360 now and grows from there.

  Verified at 1360, 1024 and 768 in both themes: three columns above 1000px and
  a single stack below, drag resizes, collapse leaves a labelled strip and
  reopens at the width it had, and print drops both rails and keeps the map.

---

## 11. Monsters you made

Asked for after section 10: *"Monsters may want to be moved into characters so
they can be built and saved for later."* The 334 SRD stat blocks are a
reference; a campaign runs on the twelve of them a DM has bent to fit, and until
now every one of those bends lasted until the fight ended.

Three decisions, all the project owner's:

1. **Characters is the workshop; the Table keeps its own search.** Browsing,
   duplicating, editing and deleting happen under Characters. The Table does not
   send you there mid-fight - its search box simply covers both stores.
2. **Duplicate an SRD block and tweak it**, rather than a blank creator. Nobody
   starts a monster from nothing; they start from the one that is nearly right.
3. **Its own store**, not part of the roster. A bestiary outlives a party - a DM
   clearing out old characters should not lose two years of stat blocks by doing
   it - so it gets its own `localStorage` key and its own export.

- `[x]` **11.1 The bestiary store.** `src/bestiary.ts`: its own key, a `custom:`
  id namespace so an SRD id can never be shadowed by accident, and hydration
  with the same discipline `hydrateBuild` uses - this is read at start-up, so a
  record missing a field the card renders would white-screen the app on every
  load and the only way out would be clearing site data.

  A saved monster **is a `Monster`**. Nothing downstream learns a new type:
  `MonsterCard` renders one, `forecast.ts` measures one, `addMonster` puts one
  in the turn order.

  It also carries `xpForCr`, because editing a challenge rating has to move the
  XP with it. Checking that table against the fixture found **four SRD stat
  blocks carrying the row above's value** — a Brass Dragon Wyrmling at CR 1
  worth 100 XP, a Dretch and a Riding Horse at CR 1/4 worth 25, a Deep Gnome at
  CR 1/2 worth 50. The refresh script now derives XP from the rating rather than
  the record, so the same drift upstream is corrected instead of shipped. CR 0
  is left alone: the SRD awards 0 XP or 10 depending on whether the thing can
  fight, and only the record knows which.

- `[x]` **11.2 The workshop.** A Bestiary section beside "Your characters" and
  "Import / Export": search across both stores, copy any of the 334, edit it,
  delete it. Name, size, type, alignment, armor class, hit points and hit dice,
  five speeds, ability scores, challenge rating, languages, and traits, actions,
  reactions and legendary actions in full — with the stat block drawn beside the
  fields, because a form that only showed fields would mean saving, switching
  tab and coming back to find the header now reads "Medium humanoid, ".

  **Edits are written through**, no save button and no draft, the same way the
  Builder writes to the active character. Safe here for the same reason it is
  safe there: you can only ever edit a copy. The tests check the *store* rather
  than the screen, because a field that changed one without the other would look
  exactly like a field that worked.

  To hit and damage stay editable beside the prose. Leaving them off would have
  been tidier and would have made the app lie — a DM who doubles a giant's club
  damage in the text and is then told the fight is easy has a wrong answer from
  the forecast rather than a missing one.

- `[x]` **11.3 The Table searches both, and the bestiary travels.** One list,
  yours first, each row tagged. The workshop is under Characters, but a fight is
  no time to change tabs.

  A combatant whose stat block is not there now says which of the two things has
  happened. "Still loading…" was true for the first moment of a session and a lie
  for ever after a saved monster was deleted mid-fight — and the row keeps
  working either way, because a monster's hit points live in the encounter rather
  than in the stat block.

  Export is its own file with no characters attached, for the reason the store is
  its own: a DM handing their monsters to whoever runs next week should not have
  to hand over their party. Re-opening your own export updates by id rather than
  giving you two of everything.

---

## 12. The DM tool: Create and Play

The pivot, asked for in these words: *"overhaul the ui and UX. since this is now
moving into a new direction from character builder to full DM tool… almost as if
there should be a play(battle) and create (builder character / monster) modes"*,
with the battle screen taking *"heavy inspiration from the X-COM games. as it is
a grid, turn order, action economy, class based game as well."*

What was asked for, in scope order: encounter **simulation** so a fight can be
balance-checked before it is run; **line of sight** (explicitly not fog of war);
**terrain** placed by hand (rocks, trees, pillars) and tracked in play;
**areas of effect** that persist on the map (a wall of fire, a cloudkill); a
**generator with more options** in the spirit of donjon; and the two-mode
split.

Inspiration is inspiration: the X-COM *shape* — a map that owns the screen, a
turn strip, an action bar for the unit whose turn it is — with nothing copied
from anybody's assets or names. Same rule as always.

Decisions taken (reversible, but taken rather than asked, per the working
style):

1. **Two modes, one switch.** Create holds the Builder, the sheet, the
   Optimizer and Characters (with the Bestiary); Play is the battle screen and
   owns the whole window. The mode control replaces the flat five-tab strip.
2. **The battle screen keeps its engine.** Everything under the new HUD is the
   same `EncounterState`, `PlayState` and damage model — this section is a new
   face and new spatial systems, not a second copy of any number.
3. **Simulation samples real dice**, using each side's actual attack lines
   through the existing dice engine, because an expectation was already built
   in 8.4 and the question a DM actually has is "how often does this wipe
   them", which only a distribution answers.

- `[x]` **12.1 Two modes: Create and Play.** The nav becomes a mode switch;
  Create keeps its four tabs; Play fills the window and takes the desk tabs
  with it; switching back lands on the tab you left. `table` stayed a `Tab`,
  so everything keyed off it - title, wide layout, lazy chunks - was untouched.

- `[x]` **12.2 The battle HUD.** An initiative strip of unit tiles across the
  top of the map — initiative, name, hit bar, whose turn — and an action bar
  stuck to the bottom of the pane for whoever is up: action, bonus action and
  reaction as spendable pips, the movement budget as a draining bar, and End
  turn. The pips are the sheet's own `turn` object through `toggleTurnSlot`; a
  reaction spent on the bar is spent on the sheet in the same tick — a fourth
  window onto one turn, never a second copy.

  The advance moved: starting and ending turns belongs on the bar that is
  always on screen, so the rail's Next-turn button went, as did the map
  panel's duplicate movement line. One readout beats two that agree.

  The skin is geometry and weight, not a third palette — cut-corner tiles,
  mono headings, an accent-edged bar — all drawn from the theme's own
  variables, so parchment stays parchment and dark stays dark. Neither the
  strip nor the bar prints; what prints from a battle is the map.

- `[x]` **12.3 Terrain, and the Z axis.** Seven brushes — wall, pillar, rock,
  tree, water, rubble, floor — painted onto squares by click or drag, plus
  Raise and Lower for height in steps (+1 a ledge, −1 a pit; what a step means
  in feet is the table's call). Painting the same thing again erases it, so
  the commonest fix needs no eraser. All of it stored on the encounter beside
  the tokens, validated square by square on load.

  The kinds carry the flags the rules care about: wall/pillar/rock block sight
  and ground, a tree blocks sight but can be stood under, water and rubble are
  difficult ground - shown, not policed, the same choice as monster movement.
  **Floor is how a DM builds**: with zero rooms the generator hands over a
  blank grid, and floor and wall brushes carve a hand-made map onto it, which
  is what "manual placement of rooms" means on a grid.

  Two bugs paid for along the way. The room count lived in component state for
  two phases with exactly the bug the seed had already taught - set twelve
  rooms, refresh, get eight with the tokens stranded - so every generator
  input (seed, size, rooms) now lives on the encounter. And drag-painting
  outran the render loop, dropping squares mid-stroke: the same stale-closure
  shape `advance` guards against, met as gaps in a painted line, fixed by
  accumulating the stroke through a ref.

- `[x]` **12.4 Line of sight, with height.** `engine/sight.ts`: the line runs
  centre to centre between eyes half a step above the ground stood on, and a
  square cuts it when its top rises strictly above the line there. On a
  generated map everything outside rooms, corridors and painted floor is solid
  rock; painted walls are infinite; pillars, rocks and trees stand one step
  over their ground; bare ground blocks where Z says so.

  That one linear interpolation buys the table's own rulings: a ridge hides
  two people on the flat, an archer a step up shoots over the mid-field rock,
  the same rock still hides whoever crouches right behind it - and a pit's
  floor is hidden from a distant ledge by nothing but its own rim, which a
  test discovered by expecting the opposite and being wrong.

  On screen: a toggle draws lines from whoever is selected - solid when clear,
  dashed when cut - and the same facts in prose beside the map, because a DM
  narrates: "cannot see Goblin B" is a sentence before it is a line. Half
  cover (+2 AC) is reported when a blocking square stands beside the target on
  the attacker's side - a note, not an automatic modifier, because whether
  that pillar counts is famously a ruling.

- `[x]` **12.5 Areas of effect.** The problem is memory, not geometry: by round
  four the table is arguing about where the wall of fire was. A zone is that
  fact, drawn - sphere, cube, cone or line, placed with a click (aimed shapes
  take two: origin, then the way it points), labelled, tinted, counted in
  rounds and burned down as the top of the order comes back around. Who is
  standing in each is listed beside the map.

  The shapes measure the SRD's way: a sphere under the five-foot-diagonal rule
  is the square-ish blob it is on every table's grid; a cone is as wide as it
  is long. What a zone *does* is deliberately not modelled - a zone that
  rolled the saves would be playing the game instead of tracking it. It knows
  where, until when, and who; the table does the rest.

- `[x]` **12.6 Encounter simulation.** "Run it 1,000 times", in the forecast
  panel. Monster dice are real - initiative, every attack roll, every damage
  die, multiattacks attack by attack, crits doubling dice - through the same
  dice engine as the sheet's roller. The party deals its modelled
  damage-per-round against the monster it focuses, because sampling a caster's
  actual round would mean inventing decisions this app has no business making;
  the DPR curve is the honest summary. The caveat prints with the results.

  Out the other side: how often the party wins, the median length, hit points
  left on a win, and each character's chance of hitting the floor - the number
  the expectation cannot give, because the danger in a close fight lives in
  the variance it throws away. Tactics are fixed and dumb on purpose (focus
  fire one way, random targets the other), so two runs differ only by dice.
  Runs on request and clears when the sides change, so a stale distribution
  never sits beside fresh combatants. Deterministic under an injected rng,
  which is what makes any of it testable.

- `[x]` **12.7 The token knows its sheet.** Asked for directly: *"ensure
  players tokens have actions/spells based on their sheets and inventories…
  movement speed, dash action, attack actions"*, and then *"player health,
  status effects, and other key things like exhaustion"*.

  An action tray docks above the bar for whoever is up, and everything in it
  is the sheet with buttons on it. The attack lines roll to hit and damage
  (crit doubling dice) through the dice engine, spending the action with the
  roll and landing in the character's own roll log. Dash adds their speed and
  spends the action. Spells come from the castable list against real slots -
  the cheapest slot that can carry each spell, upcast when its level is spent,
  pact magic when that is what remains - spending the pip its casting time
  names; what a spell *does* stays with the caster. Potions and scrolls are
  used through the same `consumeItem` the sheet uses, healing rolled for real.
  A book caster's cantrips stay on the tray with nothing prepared, because
  cantrips are known, not prepared - a bug the tests caught on the way in.

  The bar itself gained the vitals: hit points with a draining bar (temp hp
  beside them), conditions as removable tags with the full list one select
  away - written to whichever store owns them, a character's sheet or the
  monster combatant - and an exhaustion badge.

---

## 13. Running the monsters

The review after section 12 named the biggest remaining gap in one sentence:
the players' tokens got their sheets, and the monsters' tokens did not get
their stat blocks. When it is a monster's turn the app shows the block and the
DM does everything else in their head. This section closes the DM's own loop.

- `[x]` **13.1 The monster's tray.** The active monster's stat block as
  buttons: every attack aimable, Multiattack as the whole routine, save-based
  abilities announced with their DC and dice ("DC 21 DEX, 18d6 fire" is the
  call a DM reads out), recharge abilities gated behind their own d6, per-day
  uses counted on the *instance* - Goblin A's breath being spent says nothing
  about Goblin B's. Legendary actions live in the rail on the selected
  monster, because a dragon acts when it is not the dragon's turn; three a
  round, refreshed by the engine at the start of its own. And a capped battle
  log on the encounter, because a monster has no sheet for its rolls to land
  on and an exchange belongs to the fight, not either side of it.

- `[x]` **13.2 Roll-to-target.** Aim - from a monster's action row or the
  character tray's "vs…" button - then click anybody in the strip or the
  order. The app rolls each strike, compares against the target's real armor
  class with half cover (+2) counted when both stand on the map, doubles dice
  on a natural 20, applies the total to whichever store owns the hit points,
  and logs every line. The whole exchange is one roster write, because a
  Multiattack resolved as several writes would have the dragon's claws erasing
  its own bite - the same stale-closure shape this file keeps meeting.

- `[x]` **13.3 Group saving throws.** The call, the answers, the damage. Every
  living combatant rolls with their real bonus - a monster's from its stat
  block, a character's from the same sum their sheet prints - pass and fail
  are listed for reading out, then full damage to the failed and half to the
  passed in one write. A fireball in three clicks.

## 14. The fight's clocks

Zones got round-counting in 12.5; nothing else did. Concentration is not
tracked at all despite `spell.concentration` sitting in the data; conditions
are toggles somebody has to remember to untoggle; a downed character's death
saves live only on their sheet.

- `[x]` **14.1 Concentration.** Casting a concentration spell marks it on the
  sheet's own store; casting a second drops the first *and says so* - the half
  of the rule tables forget, handed back by `startConcentration` to be said
  out loud. The bar carries the chip, pressable when it breaks; damage landing
  on a concentrating character writes the CON save and its real DC (10 or half
  the damage) into the fight's log at the moment the rule fires. It does not
  survive a long rest.

- `[x]` **14.2 Condition durations.** The bar's condition select gained a
  rounds box: filled, the condition carries a clock, ticked as the top of the
  order passes on the same beat as the zones, gone at nothing. Untimed
  conditions still wait for a hand, and clearing one by hand clears its clock.
  Both stores - a character's sheet, a monster's combatant - run the same
  rule.

- `[x]` **14.3 The order bends.** When the active character is at nothing the
  bar swaps its pips for death saves: the six dots and a roll that applies the
  two special faces - a 20 stands them up on 1 hp, a 1 is two failures. Delay
  steps a combatant exactly one place down the order by taking the next
  combatant's initiative with a tie-break just under it, and when the delayer
  was up, the pointer now names who moved up - which is what "you go, I'll act
  after" means.

## 15. Encounter prep

There is exactly one encounter slot, and a DM preps four fights for Saturday.

- `[x]` **15.1 The encounter library.** `encounters.ts`: saved, named fights -
  monsters, map seed and size, terrain, zones - in their own store beside the
  bestiary's, saving under the same name replacing, because that is what
  re-prep means. Loading one starts fresh: round nothing, no stale pointer, no
  last month's log, and any character reference today's roster no longer holds
  is dropped - the fight was prepped for a door, not for a departed party.

- `[x]` **15.2 Bestiary filters.** CR range and creature type beside the
  search box on the Table, because "CR 2 to 4, undead" is how prep actually
  asks.

- `[x]` **15.3 Difficulty from the simulation.** A fixed-seed 200-run estimate
  in the forecast panel that moves as monsters are added, worded in bands - a
  walkover, comfortable, a real fight, desperate, a likely wipe. The
  XP-threshold table it replaces is DMG content this app does not carry; this
  number is the app's own work, and better - it knows these characters.

---

## 16. The battle screen answers the hand

Sections 13–15 closed the data loop; this closes the pointer's. Asked for
directly: *"should be able to play Players and Monsters by selecting their
portrait in turn order and then the tile"* and *"Spells should have an overlay
to show where the effect is before clicking to place"*, plus four approved
extras in the same register.

- `[x]` **16.1 Portrait → tile.** Select anybody in the strip or the order,
  click a square, they go - the flow squad-tactics screens taught everybody.
  A character is charged through the same path the drag uses and **refused
  outside their wash**; a monster moves free, as its drags always have. The
  wash is the selected combatant's remaining movement drawn on the map -
  Chebyshev minus rock, walls and standing-blocked terrain, the same rule the
  charge runs on - and doubles as the mis-click guard.

- `[x]` **16.2 Ghosts before commitment.** While placing a spell, the same
  `zoneSquares` that will draw the real thing draws a dashed, thinner ghost at
  the cursor - sphere and cube ride it; a cone or line waits for its origin
  then swings toward the pointer. The brush gets the same cursor square
  outline. What you see is exactly what the click commits.

- `[x]` **16.3 The hand's small change.** A ruler in the map's corner - the
  distance in feet from the selected combatant to the cursor, no tool to pick
  up. Space or N ends the turn; Escape puts down whatever is in hand, most
  urgent first: aim, spell, brush, save results. Damage landing replays a hit
  flash on the token and the strip tile (the flash count lives in the React
  key, because remounting is what replays a CSS animation); at half hit
  points both turn bloodied amber, the word every table uses. Clicking a
  token targets it while aiming; double-clicking pops out its sheet or block.

- `[x]` **16.4 Walked, not radiused.** Asked for plainly: *"People cannot go
  through walls (typically)"*, and *"The Distance tracker should show a line
  between the two targets."* The wash's first cut was a Chebyshev circle with
  blocked squares removed - which offered the far side of a wall at five feet,
  the wall being merely in the way rather than underfoot. `engine/path.ts`
  walks the grid instead: Dijkstra with walls and rock impassable, difficult
  ground costing double (the rule the app previously only *showed*), diagonals
  at five feet like every other step, and no cutting the corner between two
  pillars. The cost the walk reports per square is what the click charges, so
  going around the wall costs the going-around. Drags refuse unwalkable
  destinations too. And the ruler draws the dotted line it is measuring,
  because a number with no line is a quiz.

  Two of the walk's tests were corrected by the walk: one hand-worked the wade
  through water at fifteen feet and Dijkstra found the dry ten-foot route
  around it, and one gave a corner-detour ten feet of budget and was surprised
  the square was missing - the detour is fifteen, and the detour is the point.

- `[x]` **16.5 Acting from the order.** Voice-noted plainly: *"the attack
  actions were down there; they should be in the left where the player is…
  you should be able to do all your movement and everything from somewhere
  where you could still see the map."* The trays moved out of the bottom dock
  and into the turn order itself: click anybody and their row expands with
  what they can do - a character's attacks, spells, dash and pack; a monster's
  stat-block actions - beside the map, not a screenful below it. One turn
  order, not two; the sheet stays on the right for double-checking. The dock
  keeps only what must never scroll away: whose turn, the vitals, End turn.
  And the ruler's readout rides the cursor now, clamped inside the drawing,
  because measuring the bottom-right of a big map with the answer printed
  forty squares away was a quiz.

- `[x]` **16.6 The walk owns the picture.** From the screenshot that showed
  the ruler crossing two walls: the walk (`walkMap`, now with predecessors)
  serves the wash, the click's price and the ruler from one computation. The
  ruler's line **bends along the actual route** - through the door, around
  the wall - and its number is the walked feet; where no route exists it says
  "no path" instead of inventing one. The wash gained a **dash tier**: an
  amber band beyond plain movement showing what a Dash would reach, and a
  click into it *is* the Dash - budget grows by their speed, the action pip
  goes with it, the log says so. And before the fight starts, click-select
  then click-place is free setup, charged to nobody.

  One test began by setting the active character's movement to nearly spent
  and watching the click-to-move "fail" - the app was correctly handing
  movement back, because starting the fight begins their turn. The test moved
  to a character whose turn it was not; the rule stood.

- `[x]` **16.7 Speed is derived, movement is spent.** Two halves of the same
  promise: the number on the map is the sheet's number, and everyone pays it.
  The speed formula (`race.speed - penalty + items`) had been copy-pasted
  across six components, so a character with **Mobile** walked a base 30 on
  the battle map no matter what their sheet said. `computeSpeed` now lives in
  the engine with a breakdown line per source - race base, armor Strength
  penalty, magic items, Mobile/Speedy, Squat Nimbleness, Boon of Speed,
  **Barbarian Fast Movement** (5th level, denied only by *heavy* armor) and
  **Monk Unarmored Movement** (+10 at 2nd scaling to +30 at 18th, forfeited
  by armor or a shield) - and every reader asks `ctx.speed.total`. The
  Builder's speed breakdown shows the engine's own lines.

  And monsters now spend movement like everyone else: `moved` sits on the
  combatant, refunded when its turn comes round (beside the legendary-action
  clock, by the thing that knows a turn began), charged by click-moves and
  drags alike once the fight is on. The monster's wash shrinks as it walks,
  the dash tier is real ("Goblin Dashes." in the log), the bar's Move readout
  counts a monster's feet down, and the cursor ruler says what the walk will
  take: plain feet, "· Dash", or "— too far".

---

## 17. The FFT treatment

The reference points are Final Fantasy Tactics' remaster and X-COM's
targeting. The battle screen borrows their presentation outright: the game
styling applies in Play only, and the ink-on-paper map stays untouched for
printing and Create-mode building.

- `[x]` **17.1 The chrome.** The turn strip is an FFT timeline: queue number
  counted from whoever is up (1 is acting, 2 is next — blue for the party,
  red for the enemy), the face (a character's portrait when they have one),
  name over the hit bar. The action bar's "who" became the unit card: face,
  name, class-and-level line ("Champion Fighter · Lv 5"; a monster shows its
  CR). Over the map itself: a hint pill saying what the tool in hand wants
  next ("Click a lit tile to move — amber needs a Dash", "Click the origin
  square, then point the shape"), the FFT **Height** readout at the cursor
  (steps and feet), and a controls legend in the corner. None of it prints.

- `[x]` **17.2 The ground speaks.** The move tiles are FFT's lit blue, each
  with its own bright edge; the dash tier is X-COM's amber. Around each tier
  runs a hard perimeter line - solid for plain feet, dashed for the Dash -
  built from every tile edge the wash does not share with itself. While a
  spell is being placed, the grenade lob: an arc from the caster (or the
  aimed shape's origin) to the cursor, an impact ring where it lands, and
  the hint counting what the footprint would catch ("catches 2 creatures"),
  counted by the same `combatantsIn` the real zone uses. None of the
  tactical light prints.

- `[x]` **17.3 Tactical View.** The isometric camera. `IsoMap` is a *sibling*
  of the flat map with the same props contract - same tokens, washes, zones,
  ruler, arc, handlers - so `TableTab` swaps cameras on one toggle. A grid
  vertex lands at `((gx − gy)·HW, (gx + gy)·HH)` lifted by `z·ZH`; cells
  paint back-to-front by `x + y` with south-east and south-west skirt faces,
  so the map's real Z-heights finally *look* like height. Painted walls
  stand as blocks; tokens are billboards with ground shadows; every diamond
  carries `data-at` so the DOM says which tile is which. One inverse
  function (`squareAtIso`, trying taller candidates first, exactly as
  cover works visually) makes click-to-move, drags, hover, the ruler and
  targeting work verbatim. Arming a brush snaps back to the flat map -
  painting a square wants a square - and print always uses the flat map.

  The first click through the new camera landed four squares off: the
  inverse had forgotten the viewBox's raised y-origin. The component test
  computes its click point from the rendered polygon itself, which is what
  caught it.

---

## 18. Playing the genre

What else FFT and X-COM have to teach, beyond the look. Considered and left
out on purpose: facing/back-attacks and charge-time casting (not 5e rules),
overwatch as a mechanic (5e's Ready action is a table ruling), sound (no
audio identity yet), pod activation (needs fog of war, deferred at the time).

- `[x]` **18.1 The shot HUD.** X-COM's percentage: while an attack is aimed,
  every live target gets a chip - name, hit chance (each strike's bonus
  against their AC, half cover's +2 folded in exactly as `resolveAim`
  charges it), hit-weighted expected damage from the dice's true averages
  (`expectedTotal` joined the dice engine), "cover" and "no sight" tags.
  Clicking a chip is clicking the token: same `resolveAim`. The same
  percentage floats over each targetable token in both cameras, and the
  hint pill names the best shot. Enemies of the attacker sort first;
  friendly fire is offered - the DM is the DM - but dimmed.

- `[x]` **18.2 Combat juice.** Every hit-point change floats off the token -
  "-7" rising red, "+5" rising green, keyed so each change replays once.
  Conditions ride over the head as FFT status bubbles ("POI·STU", full
  names in the tooltip), yielding the space to the aim percentage when both
  want it. Advancing flashes the phase card over the map - "Goblin A's
  turn", "Round 3" on the wrap - decorative only, since the bar announces
  the same turn accessibly. And going down is an event: one collapse
  animation when the class first lands, then the dimmed marker. All of it
  in both cameras; none of it prints.

- `[x]` **18.3 The timeline ticker.** The strip now displays in true queue
  order - whoever is up leads, the rest follow, re-rotating every advance -
  which is what makes it FFT's timeline rather than a list with numbers.
  Each tile carries its clocks ("stunned 1", "conc: Bless"); the round
  boundary stands where the wrap really happens, naming the next round and
  whatever ends there ("Wall of Fire ends", from zones on their last
  round).

- `[x]` **18.4 The debrief.** X-COM's post-mission report as a DM's recap.
  A `tally` on the encounter scores every blow where damage already lands -
  aimed attacks credit the dealer, group saves and the rail's own buttons
  score the taker, the dropping blow marks a kill and a knockdown, and
  overkill pads nobody (capped at the hit points that existed). Cleared
  when a fight starts; `endEncounter` stamps the rounds it ran and writes
  "The fight ends — N rounds." to the log. The panel shows rounds, an MVP
  line, and a row per combatant - dealt, took, downed, dropped - and it
  prints, because it is the recap you read to the table.

- `[x]` **18.5 Two tactical extras.** The Tactical View rotates through
  four facings - FFT's L1/R1 as a Rotate button - via a quarter-turn
  permutation applied before the projection and inverted after the
  pointer's inverse, so every click still lands where it looks (a probe
  clicks the same tile at all four facings and checks where the combatant
  lands). And the shot chips gained rulings the map can see coming, noted
  in green and never applied: **flanked** (the DMG optional rule - an ally
  directly opposite a melee target) and **high ground** (steps of real
  elevation over the target), both also written into the attack's log
  line beside half cover. A flaky delay-turn test was pinned along the
  way: rolled initiative can tie, and a tie made "one place down"
  ambiguous.

---

## 19. The unseen battlefield

- `[x]` **19.1–19.3 Fog of war, activations, stealth.** Deferred earlier,
  then taken up as the last thing combat needed to be feature complete.
  Three legs, one system:

  **Fog of war.** A toggle on the map. What the party sees is the union of
  every standing character's `lineOfSight` - the same rule attacks and
  cover use - and it draws in three states: never seen is dark, seen-before
  is dim (the explored set persists on the encounter, because what the
  party has mapped is a fact about the session), in sight is clear. Both
  cameras. Monsters the party cannot see are not on the picture at all;
  the rail still lists everyone, because the DM is the DM.

  **Activations.** Under fog, a new monster arrives *dormant* - the squad
  game's unactivated pod. The turn pointer passes over dormant monsters
  (`nextTurn` skips them, opening the fight past a dormant top of the
  order), and they wake three ways: the party lays eyes on them ("Goblin A
  is spotted — it activates!"), they take damage from anything, or the DM
  presses Wake. Their strip tiles carry a "dormant" note.

  **Stealth.** A Hide button on every row rolls the real bonus - the stat
  block's Stealth skill or the sheet's, expertise and armor and all - and
  the total lives on the combatant. A hidden monster is off the party's
  picture even in plain line of sight; a hidden character draws dashed and
  translucent. Spotting is passive Perception against the roll, both
  directions, with a clear line required and the log naming who noticed
  whom. Attacking is the reveal, hit or miss, and the shot's log line says
  "unseen attacker — advantage" - noted, never applied. All the fog's
  bookkeeping (memory, activation, spotting) lives in one composed write,
  after two separate effects spent a test run clobbering each other from
  their own closures.



## 20. The right pane is the cockpit

- `[x]` **20 Retire the dock.** The bottom pane earned nothing where it
  stood and belonged folded into the right one. It was - the dock had
  been a thin duplicate since 16.5
  moved the trays into the rail. The bottom bar is gone; its unique pieces
  moved: **End turn / Start the fight** sits at the top of the right pane
  in a slim turn panel ("Round N · X is up"), always reachable, Space and
  N unchanged. The right pane **follows the turn** - advancing selects
  whoever came up, the way a squad game's camera does, and the DM can
  still click anyone else. The character card grew the dock's widgets:
  the movement bar (same title, same numbers), condition quick-add with
  the rounds clock, the concentration chip, and a death-saves roller
  where the bare warning used to be. The monster rail grew its Move
  readout and the same condition quick-add. The **shot chips** float
  along the map's bottom edge now - the aim row sits where the shooting
  is. The active combatant's unit card went entirely: the timeline's
  leading tile is that card. `ActionBar.tsx` deleted.

---

## 21. The command menu

- `[x]` **21 Attack / Cast / Item from the pips.** Clicking Action should
  show what a character can actually take, in the register of the older
  console RPGs - Breath of Fire's box, the Pokémon combat grid.
  An unspent **Action or Bonus pip now opens a JRPG command box**
  under the pips (a spent pip still refunds; Reaction stays a toggle). The
  Action menu is the PHB's own list: **Attack** drills into the sheet's
  attack lines (roll, damage, crit, the `vs…` aim chips), **Cast a spell**
  into the castables whose `castingTime` this pip can pay — Shield, a
  reaction, never appears — with slots, upcast, pact and concentration
  intact, **Use an item** into the consumables, **Dash / Disengage /
  Dodge / Help / Ready** resolve in one click (pip spent, log line
  written), and **Hide** rolls real Stealth into the fog through 19.3's
  machinery *and* spends the action. The Bonus menu carries the off-hand
  swing, bonus-time spells (Misty Step's shelf) and "Just spend it".
  Monsters get the same box standing open in their rail: Attack (routine +
  recharge/per-day gating), Abilities, and the one-click commands. The
  left rail's expansion tray retired — acting has one home, and the
  cockpit already follows the turn. Entries a character has nothing
  behind (Cast for a fighter, an empty pack) simply do not appear.
  Mechanically the menu is the old trays restructured, not a second model:
  every write goes through the same `play.ts` / roster functions. The one
  new rule it forced: a command that touches several stores (a potion is
  the pack + the hit points + the fight's log) reports everything in **one
  composed `onAct` write**, because two `onChange` calls built from one
  snapshot erase each other. Also fixed along the way: the `▸` pointer is
  CSS `content: '▸' / ''`, so screen readers — and Playwright — see
  "Attack", not "▸ Attack".

---

## 22. The battlefield earns its rules

Four defects found in one pass over the battle screen, all landed:

- `[x]` **22.1–22.2 Nobody starts in melee.** Deploy used to dump the
  party and the monsters into room 1 together, row-major.
  `planDeployment` (engine/deploy.ts, pure and deterministic)
  seats the party in room 1 and round-robins the monsters across the
  *other* rooms, farthest first; occupied and unwalkable squares are
  skipped, surplus bodies stay unplaced rather than stacking, and the
  degenerate maps (one room, a blank grid) fall back to opposite corners.
- `[x]` **22.3 The Dungeons tab.** Play is for playing, so building moved
  off it: the map builder (seed, size, rooms, terrain brushes,
  Raise/Lower) is now a Create-mode **Dungeons** tab that edits a local
  draft and saves named places into its own drawer
  (`dnd-forge:dungeons:v1`, mirroring the encounter drawer). The battle
  panel became **The battlefield**: a Load-a-dungeon picker that copies a
  saved map onto the live encounter in one write — tokens come off,
  because the rooms they stood in are gone — plus the play-time controls
  (deploy, fog, sight lines, tactical camera). Cold start unchanged:
  first light, medium, eight rooms.
- `[x]` **22.4 The character cockpit stands its menu.** Characters should
  read in the right pane the way monsters already did: the command box is
  open the moment the fight selects somebody, like the monster rail's;
  acting collapses the submenu back to the grid; pips still switch slots
  and refund. (The card already carries the character statblock: vitals,
  saves, attack lines.)
- `[x]` **22.5 Movement is deliberate.** Three rules that were not being
  kept: movement should be spent deliberately rather than by any stray
  click, it must not exceed the turn's budget in initiative, and out of
  combat it is free. So in initiative, walking is FFT's explicit **Move**
  command (both menus;
  spends no pip — movement is its own budget). Armed, the glow lights
  and clicks walk, priced by the real path, the amber tier taking the
  Dash, beyond it refused; Escape or the turn ending puts the walk down;
  only the active combatant walks. Drags follow the same law — the old
  teleport-anywhere drag override is gone (it was exactly how "clicking
  to attack a monster moved it instead"), drags are dead while an attack
  is aimed, and setup drags are free for characters too, who used to be
  billed for them. Out of combat, click-to-move stays free.
- `[x]` **22.6 Click the goblin, hit the goblin.** During a character's
  turn, clicking a living, seen monster's token IS the attack — the
  main-hand routine against its real AC through the same dice, cover,
  fog and reveal rules as the aim chips, action spent in the same write.
  A spent pip makes the next click a plain selection; the rail and the
  timeline only ever select. `resolveAim` split into `resolveStrikes` so
  the token click and the aim chips share one attack path.

---

## 23. The battlefield enforces the rules

Four more found in the same pass: hazards did not hurt anyone, pathing
ignored them, the attack click still wore the grab-hand, and items were
narration rather than mechanics.

- `[x]` **23.1 Zones learn what they do.** A zone carries an effect as
  data - damage dice and type, the save (half on a pass), when it bites
  (entry / end of turn), whether it blocks (Wall of Force), whether its
  ground is difficult (Web). `ZONE_PRESETS` ships the SRD shelf: Wall of
  Fire, Wall of Force, Blade Barrier, Cloudkill, Moonbeam, Spike Growth,
  Web, Grease. Changing spell IS changing fields - line to sphere, fire
  to force - which was the ask.
- `[x]` **23.2 The ground bites, and routes avoid it.** The pathfinder
  eats the zones as overlays; a walk prefers the route that stays out of
  the fire whenever the budget allows (the glow tiles and the ruler price
  that route), and only when nothing but the burning shortcut fits does
  it go through - at which point the zone bites for real: dice rolled,
  the walker's real save bonus against the DC, hit points off the store
  that owns them, all in the movement's own write. Ending a turn in a
  hazard bites through End turn the same way. Walking out of a living
  enemy's reach logs the opportunity-attack ruling (noted, never
  applied - the register cover and flanking use).
- `[x]` **23.3 The cursor says attack.** An enemy token a click would
  attack wears a crosshair on both cameras; everything else keeps the
  grab-hand. Retires when the action is spent or a tool is armed.
- `[x]` **23.4 Items act.** Acid, alchemist's fire and holy water carry
  structured `thrown` data and throw through the aim flow (DEX to hit,
  improvised, flask spent either way). Spell scrolls cast what is written
  on them - the carried detail names the spell, the log carries the
  scroll level's DC. Potions already rolled their healing.

**Rules coverage, on the record** - which general rules this app
enforces, and which it leaves to the table: *enforced in code* - action
economy,
movement budgets and Dash, real path costs and difficult ground, cover
(+2 AC applied), zone damage and saves, concentration DCs announced,
death saves, conditions with clocks, stealth/hide, fog and activation,
opportunity-attack provocation (logged). *Noted, never applied* -
flanking, high ground, the OA swing itself (the reaction is the
defender's choice). *Deliberately absent* - grappling/shoving arithmetic,
mounted combat, readied-action triggers, spell components: rulings richer
than a grid should model, logged by hand where they come up.

---

## 24. The ceiling comes off storage

Everything this app remembers — a roster, a bestiary, prepped fights,
saved dungeons, a workspace layout, a theme — shared one `localStorage`
budget of about five megabytes for the whole origin. That is not a lot,
and it had already started shaping the code rather than the design:
`engine/portrait.ts` existed largely to buy headroom back a kilobyte at
a time.

- `[x]` **24.1 `persist.ts`: a synchronous surface over an asynchronous
  store.** IndexedDB has no such ceiling and an API this app cannot use
  directly — a hundred `useState(loadRoster)` call sites want an answer
  *now*, not a promise. So the asynchrony lives in exactly one file.
  `hydrate()` runs once before the first render and fills an in-memory
  cache; `read`/`write`/`remove` are synchronous against that cache, and
  writes echo to the store in the background, coalesced, so a
  save-per-render burst costs one transaction rather than thirty.
- `[x]` **24.2 The six stores repointed.** `storage`, `bestiary`,
  `encounters`, `dungeons`, `theme` and `workspace` swap
  `localStorage.getItem/setItem/removeItem` for `read/write/remove`.
  **No signature changed and no call site moved** — that is the whole
  point of 24.1.
- `[x]` **24.3 Boot hydration, and a store behind an adapter.** One
  `await hydrate()` in `main.tsx` before the tree is built, plus a flush
  on `pagehide` and on the tab being hidden, because a coalesced write
  must not be lost to a closing page. The store sits behind an adapter
  for two reasons: a browser that refuses IndexedDB falls back to
  `localStorage` and then to memory rather than failing to start, and
  jsdom has no IndexedDB at all, so the tests get the `localStorage`
  adapter — which answers synchronously, so a test seeding a fixture
  mid-run is seen at once, exactly as before. **All 1358 tests passed
  with no test file touched**, which is what makes the swap provably
  transparent rather than merely claimed to be.

  Old data is carried across once, keyed on a marker so it cannot happen
  twice, and only for keys the new store lacks so it can never overwrite
  something newer. `localStorage` is deliberately left intact: a version
  rolled back finds every character where it left them.
- `[x]` **24.4 The portrait stops being rationed.** The payoff, landed
  separately so the migration itself stands on "behaviour is identical".
  256 square at 40 kB with a six-step quality search grinding a
  photograph down to 0.3 was what five shared megabytes could afford,
  and it showed. Now 512 square — sharp on a tablet at 2x — with half a
  megabyte to fit in, and the search shrinks to two steps because at
  that ceiling 0.85 fits an ordinary photograph outright. Sized against
  the worst case rather than by eye: 1600×1200 of pure random noise, as
  badly as JPEG can possibly do, encodes to 146 kB. Still refused rather
  than stored above the cap — a store with more room is not a store with
  no limit — and the encoder got the tests it never had.

**What this unblocks.** Not a feature yet, but the reason several were
never proposed: the bestiary holding full stat blocks rather than SRD
indices, a dungeon library measured in dozens rather than a handful,
map thumbnails, an encounter log kept across sessions. Each of those was
a few hundred kilobytes against a budget that could not spare them.

---

## 25. The enemy phase

Every monster turn was hand-driven: pick the token, arm Move, click a
square, open the menu, pick the attack, click the target. Fine for one
ogre, miserable for eight goblins, and the biggest single reason the
battle screen was slower to run than a sheet of paper.

- `[x]` **25.1 Reach and range become data.** The stat blocks state them
  only in prose — "reach 5 ft.", "range 80/320 ft." — which was fine
  while a human read the line and decided where to stand. Three patterns
  cover all 514 attacks across the 334 stat blocks, and the test asserts
  that count rather than spot-checking, because the failure mode is a
  data refresh rewording the sentence and silently making every monster
  melee-only. Eleven attacks carry both a reach and a range; a bandit
  captain with a dagger really can either stab or throw.

  It found something on its first run: nine swarms say *"reach 0 ft.,
  one creature in the swarm's space"*, which is true to the book and
  unusable on a grid where nobody shares a square. The parser still
  reports the 0 — a parser should say what the page says — and the reach
  helpers floor it at adjacent, with the ruling written beside the
  functions whose job is deciding where to stand.
- `[x]` **25.2 A routine leaves the menu.** The `Strike` shape and the
  Multiattack expansion move to `engine/strikes.ts`, so a planner can
  ask what a dragon does in a round without rendering a tray to find
  out. `routineOptions` replaced a first-action-wins helper that would
  have marched every archer into melee: each single attack is its own
  option, while a Multiattack stays one indivisible round priced by its
  *shortest* reach.
- `[x]` **25.3 The turn gets decided.** `engine/enemyTurn.ts` returns a
  plan and never acts. Attack if you can, taking a kill over more damage
  and more damage over a shorter walk; never Dash into an attack, since
  the Dash **is** the action; otherwise close on the nearest enemy with
  everything you have; otherwise hold, and say so. Pure, deterministic,
  and ignorant of the roster — it takes a flat view of the field and the
  caller's own price function, so a plan can never route through a wall
  of fire the DM's own click would have gone around. It rolls no dice:
  the odds it weighs are `hitChance` against real AC and averages off
  the same notation, so the plan does not change when you look twice.

  Writing its tests found a hole: the walk maps the *ground*, not the
  *crowd*, so the planner would plan to stand on top of the fighter —
  and `moveSelected` would then refuse to run its own plan. It subtracts
  occupied squares now, the fallen included.
- `[x]` **25.4 The cockpit proposes; the DM runs it.** Move and attack
  grew cores that take a roster and return one, landed first with **no
  test edits at all** — 88 TableTab tests passing untouched was the
  whole claim. That is what lets a walk and a routine reach the store in
  one write; two would each build from the same render's roster and the
  second would discard the first, so the monster would swing from the
  square it had already left. It is also what makes §27 cheap.

  On top of that, a panel: the turn it would take, the reasoning that
  produced it, and **Run it**. The command menu stays underneath rather
  than being replaced, because a proposal you cannot overrule is an
  instruction, and the DM is the one who knows these goblins are
  cowards.

**What the probe caught that no unit test would have.** In jsdom every
test passed. On a real generated dungeon the goblin announced *"can
reach nobody and get no closer"* and stood still for the whole fight: it
was against the west wall of its room with the party 200 ft west, and
"closer" was measured in straight lines, so every square in the room
scored the same and none looked like progress. The door was the way out
and only a walk knows that.

This is the exact trap `path.ts` documents in its own header — the first
reach wash was a Chebyshev radius that offered a square five feet away
on the far side of a wall — reintroduced one layer up. `walkMap` now
takes several sources at once, seeded at zero, so one sweep from the
whole party gives every square its true walking distance to the nearest
character. A square the party cannot reach at all is *infinitely* far
rather than zero, so a sealed alcove never looks like the ideal place to
stand.

---

## 26. The battlefield borrows from the video games

Asked for by name: the parts of Baldur's Gate 3 and Disgaea that a grid
can actually hold. All four turned out to be small, because §23 and
§12.3 had already built the machinery and then not used it.

- `[x]` **26.1 Surfaces react to each other.** §23 made a wall of fire
  different from a drawing of one, and still left every zone alone in
  the world: fireball a slick of grease and the grease sat there being
  slippery. A zone effect gains a **material** — separate from its label,
  because "Wall of Fire", "Flaming Sphere" and a patch of ignited grease
  are three labels and one material. `surfaces.ts` holds the table: fire
  catches grease, fire flashes a web away, water douses fire, ice freezes
  water, lightning conducts through a pool, acid dissolves web. Each row
  is something a table would rule the same way unasked — the bar is
  remembering the obvious, not inventing house rules — and the ones
  needing a ruling (what a fireball does to a cloudkill) are absent on
  purpose.

  A reaction may **consume**, **become**, or **jolt** — bite everyone
  standing in it once, which is what makes lightning-into-water
  frightening rather than decorative. A jolt is shaped like the surface
  it happened to, not the thing that set it off: lightning into a lake
  catches everyone in the lake, not everyone in the bolt.
- `[x]` **26.2 Shove, and the drop.** §23 filed shoving under
  "deliberately absent" beside grappling. That was right about grappling
  and wrong here, for a reason the register missed: **this map has
  height**, and had never once let it change a number. A ledge nobody
  can be pushed off is scenery. Shoving also fits in a function — one
  contested roll, two outcomes, no ongoing state — where grappling does
  not, and grappling stays absent.

  **Shove** pushes five feet; **Trip** puts them down. Two entries rather
  than a submenu, because the SRD leaves the choice to the shover. The
  defender resists with their better skill rather than being asked, since
  the choice has one right answer. A tie goes to the defender. Both cost
  the action pip whether or not the contest was won — a shove replaces
  one attack of the Attack action, so the *attempt* is what is spent —
  while a mis-click across the room costs nothing.

  Pushed into a wall is a shove that went nowhere; pushed off a ledge is
  1d6 per ten feet, capped at 20d6, landing prone. `terrain.ts` keeps
  height in abstract steps on purpose, so this reads a step as ten feet
  and **prints the feet in the log** — a table calling it five can halve
  the dice, and can only know to if it can see the number.
- `[x]` **26.3 High ground applies, if you say so.** Computed since
  §12.4 and only ever announced. Now an opt-in +2, **off by default and
  staying off**: the app's claim is that it plays the rules as written,
  and a number quietly disagreeing with the book would make every other
  number harder to trust. The log distinguishes the two either way —
  "(high ground +2)" against "(high ground)" — so a fight can be read
  back and understood whichever way the switch was set, and the shot HUD
  gets the same bonus the dice will.

  Two rather than advantage, because advantage stacks strangely with
  everything else the map grants. Stored rules are read field by field,
  so a file from a version that knows about flanking cannot switch
  flanking on in a version with no idea how to apply it.
- `[x]` **26.4 Ground that helps, and ground that picks a side.** The
  zone model could say "this hurts" and nothing else, which left every
  beneficial area a drawing with a label — and left Spirit Guardians,
  which burns your enemies and spares your cleric, impossible to state
  correctly. `affects` names a side, gating damage, difficult ground and
  grants together. `grants` is the other sign: numbers where the app can
  apply them, a note where it cannot — a fog cloud's obscurement is a
  paragraph of rulings, a paladin's aura is plainly +3 to saves.

  The grants land in five places, which is what "applied" means: the
  target's AC, the roll made from inside, a zone's own save, the room
  save, and healing at the end of a turn. The difficult overlay became
  per-walker, so Spirit Guardians is deep going for the goblins and open
  floor for the party.

**Two rulings made on purpose.** Overlapping auras stack — the SRD's
non-stacking rule is about the same spell cast twice, and a table that
disagrees can move a token five feet, which is what a map is for. And
healing ground does not raise the dropped: that is a ruling, and a loud
one, not a side effect of standing somewhere.

**What the tests found.** A test-isolation defect the house-rules switch
introduces by existing: it outlives a render, so it outlives a test, and
one test turning high ground on had the next toggling it back off.
Cleared per test now.

---

## 27. The numbers become true

Asked for as a question — *what else is not wired up?* — and answered from
the code rather than from memory. The audit found one pattern repeated
four times: **data the app records faithfully and never reads**. It is the
same defect §26.2 fixed for elevation, and it was quietly wrong on most
attacks against half the bestiary.

- `[x]` **27.1 Damage lands through defences.** 165 of the 334 stat blocks
  carry `resist`, `immune` and `vulnerable`, and nothing had ever consulted
  them: a fire elemental took full damage from a wall of fire, a skeleton
  full damage from a club. Every strike carried a damage *type* that was
  only ever printed.

  All nineteen entries the bestiary uses are read. Twelve are a bare type.
  Seven carry a prose qualifier, split honestly: the ones the app **can**
  settle (whether the swing was magical — an answer `attacks.ts` had been
  computing and throwing away), and the ones it **cannot** — silvered,
  adamantine, alignment, from-spells — which are announced with the
  qualifier named rather than guessed. Unrecognised prose makes the entry
  advisory, so a data refresh degrades to *"tell the DM"* rather than to a
  wrong number.

  Applied per damage part, since a strike dealing slashing *and* fire
  against something resisting only fire has to split. Immunity beats
  everything; resistance and vulnerability **cancel**, which is a ruling —
  the SRD does not say, and cancelling is the only answer that does not
  depend on which is applied first.
- `[x]` **27.2 Conditions change the dice.** Every read of a condition
  either set one or rendered a list. Not one changed a roll — while the log
  had announced *"unseen attacker — advantage"* since §19.3 over a die
  rolled straight. Stating an advantage you do not grant is worse than
  never mentioning it, and §26.2 had made it worse by creating **prone**
  that nothing read.

  `engine/advantage.ts` gathers every circumstance and folds them with the
  one rule 5e has: they do not stack, any number of each cancels, one alone
  decides. Prone cuts both ways — advantage in reach, *disadvantage*
  beyond — which is what makes going down a choice rather than a
  downgrade. Condition immunities read too: a zombie cannot be poisoned.

  **Frightened was skipped here and then fixed**, which is the more
  interesting half. The rule turns on whether the source of the fear is in
  sight, and nothing recorded what frightened you — so conditions grew
  `conditionSources`. Both halves now work: advantage costs only while the
  source can be seen, and a frightened creature cannot willingly move
  *closer* to it, refused as a destination. Both remain refusable — no
  source, or no sight model, and the rule stays quiet.
- `[x]` **27.3 The trackers that were only ever watched.** Ammunition
  (§2.3 gave the sheet a quiver nothing came out of), the concentration
  save (the DC printed correctly since §2.8, never rolled), and death saves
  (`applyDeathSaveRoll` had the whole rule since §7 and nothing called it).
  Exhaustion and charmed came free — three levels of exhaustion cost
  advantage and two halve the speed; a charmed creature will not attack its
  charmer, using the source field frightened needed.

**What the checking found.** Two of my own mistakes, both worth naming
because both looked at first like app defects. A test asserted a skeleton
*resists* bludgeoning while its own comment said *vulnerable* — the code
was right. And the browser probe swung a greatsword at a skeleton and
reported no defence note as a failure: a skeleton is vulnerable to
bludgeoning and indifferent to slashing, so printing nothing was exactly
correct. The probe now attacks a grick, which resists all three physical
types from nonmagical weapons — the fighter's greatsword is mundane, so
the ruling is wholly decidable and the log reads *"hit, 13 → 6 slashing"*
followed by *"Grick — resists slashing."*

**Rules coverage, restated.** The register in §23 is out of date, and this
replaces it.

*Enforced in code* — action economy; movement budgets, Dash and difficult
ground; real path costs; cover; **damage type against resistance, immunity
and vulnerability**; **advantage and disadvantage, and the conditions that
grant them**; **condition immunities**; zone damage, saves and grants;
**concentration saves, rolled**; **death saves, rolled**; **ammunition**;
**exhaustion on attacks and speed**; **shove, falling and prone**; surface
reactions; stealth, fog and activation; monster recharge and per-day uses;
**opportunity attacks, taken** (§28); **Disengage and Dodge** (§28).

*Noted, never applied* — flanking (the obvious next row on §26.3's switch)
and the resistance qualifiers only a table can settle. The
opportunity-attack swing left this list in §28, along with Disengage and
Dodge.

*Deliberately absent* — mounted combat, readied-action triggers, spell
components. Frightened left this list in §27.2; shoving left it in §26.2;
grappling left it in §39, once conditions had a source to hang a hold on.
The list is meant to shrink.

*Known gap* — **characters have no damage resistances at all**. The build
model's `Defenses` is AC and hit points, so a raging Barbarian or a
Dragonborn's ancestry is still applied by hand. Named in `defencesOf` so it
is visible rather than implied.

---

## 28. Reactions become real

§22.5 made movement deliberate and, in the same breath, wrote the note this
section replaces: *"leaves the reach of X — opportunity attack, unless they
Disengaged."* That sentence has been printed on every walk out of melee
since, and no die has ever followed it. It was the last large entry in the
noted-never-applied register and the most consequential one left, because
the whole reason to spend an action on Disengage is a swing that never
happened.

The dice were never what was missing — `strikesInto` has resolved a full
exchange since §13.2. Three pieces of **state** were.

- `[x]` **Disengage as a fact.** Both trays offered it and both only wrote a
  line in the log, so the app could not tell the creature that spent its
  action from the one that did not. Dodge came with it for the same reason
  and the same price: it is per-turn state that comes back when your turn
  *starts*, which is exactly when a dodge stops protecting you. Dodging now
  costs the attacker advantage through the same circumstance fold everything
  else goes through, and lapses the moment the dodger is stunned or paralysed
  — the SRD suspends it when you are incapacitated.
- `[x]` **A reaction the monsters own.** Characters have had a reaction pip
  since §7; the monster side of the table had legendary actions, recharge
  dice and movement and no reaction at all. It resets when the creature's own
  turn begins — the direction tables get wrong most often is the other one,
  handing it back at the end of the turn it was spent on.
- `[x]` **Reach in feet.** The old note fired on Chebyshev adjacency, so an
  ogre watched people walk out of its ten-foot reach unremarked. Characters
  had no reach at all: the monsters have carried it since §25.1 and nothing
  had ever asked the sheet.

**The swing is one melee attack, never a Multiattack.** A dragon reacting
with its whole routine would be the largest damage bug this app could ship,
so `opportunityStrike` returns at most one and the tests assert that across
all 334 stat blocks. It resolves *before* the step, which is when the rule
fires and the only order in which cover, prone and the ground read from the
square the mover is still standing on. Dropped on the way out means the step
does not happen. A walk past three guards is three swings and one write.

Hiding still works: a rogue who vanished leaves unremarked, which is what
the Hide action buys.

---

## 29. The fight pays out

The two halves of this app had never spoken after a fight. Hit points carry,
because the battle screen writes the same `PlayState` the sheet reads — and
then the fight ends and *nothing else does*. Every stat block has carried an
`xp` since the bestiary landed and the only thing that ever read it was the
forecast, to say how hard a fight looked *before* it happened. Afterwards the
number was thrown away and somebody did the arithmetic on paper.

The debrief now has two buttons, because after a fight a party does exactly
two things: they take what they earned, and they sit down.

- `[x]` **Award.** Every monster at nought hit points, grouped by stat block
  name so "Goblin A" and "Goblin B" read as two goblins, summed, and split
  between everyone who was **in** the fight rather than everyone still
  standing — a party that gained by losing someone would be a rule nobody
  plays. Rounded down with the remainder going nowhere, because distributing
  it would mean picking a character to favour over a rounding error. The
  encounter records what it paid, so the button becomes a receipt: one that
  can be pressed twice and pays twice is a bug.
- `[x]` **Rest.** The sheet has had both rest buttons since §7 and pressing
  them five times over is the DM's least favourite part of the evening. The
  party rests together, each character's short-recharge keys and hit dice
  derived exactly as their own sheet derives them, all in one composed write.

**Two things this deliberately does not do.** It does not say when you level
up: the XP-per-level table is not in the data this project ships, and a
threshold nothing here can source has no business on a character sheet —
milestone tables ignore it anyway. And it does not roll treasure, for the
same reason the encounter-difficulty thresholds stay out.

---

## 30. The campaign layer

Everything else in this app is about one afternoon. A roster of everyone you
have ever built, a drawer of prepped encounters, a library of dungeons, and a
battle screen that runs exactly one fight and forgets it when the next
starts. §29 made the fight pay out; this is where the payments accumulate.

A campaign is two things and no more, because a campaign manager that tries
to be a wiki ends up being neither.

- `[x]` **A party.** Which of the roster's characters are the ones playing.
  The roster is everybody — your friend's Paladin, the Barbarian you were
  trying out, three drafts of the same Wizard. The party is who is at the
  table on Saturday, and the battle screen seats them in one press. A
  character deleted between sessions is *named* rather than silently dropped:
  tidying the roster must not quietly rewrite who was playing.
- `[x]` **A chronicle.** One line per fight, written when the debrief pays
  out — what was beaten, how long it took, who did the most, what it was
  worth. Written by the app rather than by the DM, because the DM is busy,
  and a record nobody has to keep is the only kind that gets kept. Capped at
  fifty, because `localStorage` is not a database.

Its own store key, for the reason the bestiary and the dungeons have theirs:
a campaign outlives any particular character, and clearing the roster must
not clear the record of what the party did. The Campaign tab **reads** the
roster and never writes it — choosing who is at the table is not editing a
character, and the one thing this page must not be able to do is lose one.

A session with no campaign behaves exactly as it did before, which is the
test of whether an added layer is optional or merely claims to be.

**What the probe found.** Two of my own mistakes again, both mine and neither
the app's. The probe clicked at coordinates measured while the map was still
below the fold — the §26 stale-geometry trap, in a new costume — and then
picked a destination by arithmetic (*"four squares east"*) in a dungeon that
has walls there. Both fixed by asking the app instead of guessing: scroll,
re-measure, and walk to the farthest tile the map has actually lit. A third:
the probe dropped the goblin with the −5 button and then wondered why the
debrief was empty. Manual hit-point edits write no tally, correctly — so the
fighter now swings for real, one attack per turn because that is the rule
the app enforces.

---

## 31. The UI makeover: a game rather than a page

Asked for in a sentence — *"the UI should feel more like a full screen game
with buttons and menus to pull up characters, monsters, terrain"* — and the
defect behind it was measurable rather than a matter of taste. On a 1360×900
screen the battlefield began **460 pixels down a scrolling page** and ran off
the bottom. A DM had to scroll to see their own map, and every panel opened
underneath pushed it further away. Thirty sections of building a very good
*document*.

- `[x]` **31.1 The frame.** The shell is a screen: exactly the height of the
  window, chrome pinned at the top, one region below it that fills whatever is
  left, and nothing scrolls but the insides of things. A tab that really is a
  document — the Builder, the character sheet — scrolls within the frame and
  puts its 1240px measure back on, because 74 characters of prose on a 27-inch
  monitor is not an improvement.

  `100dvh` rather than `100vh`: on a tablet with a retracting browser bar those
  differ by the height of the bar, and the version that guesses wrong hides a
  command bar behind chrome. Paper has no viewport, so print undoes all of it.
- `[x]` **31.2 The title screen.** The app opens on a menu that says what it
  knows: which character is loaded, which campaign is being played, and whether
  a fight is still on the table. That last one is why it earns its place — a DM
  who closed the laptop mid-combat gets **"Resume the fight — Round 1 is still
  on the table"**, where before they got a Builder and a hunt.

  No animation and no splash. This is in front of somebody every launch, and a
  screen you sit through is one you resent by the fourth time. A share link
  still lands straight on the character: a menu in front of it is a question
  the link already answered.
- `[x]` **31.3 The battle HUD.** The map *is* the screen. Initiative along the
  top, the cockpit docked right, the last three log lines bottom-left, and
  seven command-bar buttons — Party, Bestiary, Field, Areas, Order, Prep,
  After — that slide over the map and go away. One at a time, Escape closes.

  The cockpit **reserves** its width rather than floating, which is a
  correction to the first draft: deploy puts monsters in the rooms farthest
  from the party, those are often on the right, and the probe caught a goblin
  standing behind the cockpit where nobody could click it. A drawer may cover
  the map, because a drawer is something you opened on purpose. §32.2
  generalises that reservation into a safe area every docked float shares.
- `[x]` **31.4 The Builder becomes a route.** The five sections were already
  the steps of making a character; the strip above them said so only by their
  order, which is the one thing a row of pills does not communicate. Numbered,
  with Back and Next that name where they go. The last step says everything is
  already saved rather than offering a Finish — nothing is submitted at the
  end, and a Finish button would be a lie about how this app works. Still tabs:
  a returning player editing one thing must not walk past four screens.
- `[x]` **31.5 Chrome.** Three moves and no more. The cut corner the mode
  switch has had since §12.1 goes onto everything you press to go somewhere; a
  bevel — a hairline of light on top, a shadow under, reversed when held — which
  is the whole trick behind why a game's buttons look pressable; and weight on
  the selected tab, because an underline is a table of contents and a fill is a
  menu.

**The Workspace is deleted.** §10.1 built it as a shell "so a second surface
can adopt it if it earns it, rather than because every screen should look the
same". No second surface ever did, and the one that had it moved on — a battle
screen with a resizable left rail is a tool for reading about a fight rather
than for running one. Unused code carrying its own tests reads as
load-bearing, so it goes.

**A correction to §§27, 29 and 30.** Every "verified in both themes" claim
before this section was false. The probes set the theme by writing
`localStorage`, but the theme goes through `persist`, which is IndexedDB-backed
in a browser — so that key was never read and both runs rendered parchment. The
behaviour those probes checked was real; the theme coverage was not. They click
the toggle now.

**What the test migration found.** The 122 battle-screen tests open the drawer
a control lives in, which is what a DM does. One of them caught the trap that
creates: a node captured before a drawer closes is detached by the time it is
clicked, and clicking a detached node does nothing at all.

---

## 32. The HUD floats inside the game window

The ask, in the user's words: *"more of the UI should be within the map — think
about how the game is full screen. There's elements floating within the game
window, not alongside of. I still want pop-out windows, but a lot of it should
be HUDs or elements within the main window."*

§31 got the map to full screen and then stopped half way. The initiative
timeline and the command bar were still chrome *around* the stage, so the
battle screen was three stacked regions with a map in the middle one. This
section removes the middle.

- `[x]` **32.1 A click lands on the square you clicked.** Both maps mapped a
  click by dividing straight through the SVG element's box, which is only
  correct while the drawing fills its element. §31.3 made it stop: it styled
  the map `height: 100%` to fill the stage, and an SVG with a viewBox
  letterboxes inside a box of a different aspect. On the real 988×662 stage
  against a 672×504 grid there were 52px bars either side and a click at the
  drawing's right edge resolved **six squares out**.

  Token clicks were unaffected — a token is its own element with its own
  correct box — which is why every browser probe missed it for a whole section,
  and why the regression test clicks empty ground. `engine/letterbox.ts` does
  the maths, taking the viewBox origin as an argument because the isometric
  map's is not zero. The CSS also stops stretching the map, so in practice
  there is no letterbox at all now; the fix still belongs in the maths, because
  a stylesheet can be changed by anybody at any time.
- `[x]` **32.2 One stage.** `.btl-stage` is the whole window, with the
  timeline, cockpit, log tail, drawers and command bar positioned inside it
  over a board that runs edge to edge.

  Floating over a battle map is only survivable with a rule about who may cover
  what, so the stage owns four numbers — `--hud-top/right/bottom/left` — and the
  drawing is inset by them. **Docked floats reserve; drawers do not**, because
  you opened a drawer and can close it, and neither does the log tail, which
  takes no clicks.

  Fitting the drawing to that rectangle took three attempts, and the two failed
  ones are worth naming. `width: 100%` with `max-height` clamps one axis and
  leaves the box the wrong shape. The photograph recipe — `auto` plus both
  maxima — fits but never grows, leaving a 672-wide map in a 1004-wide space.
  Contain is a *comparison* of two axes, so the rule has to see both: the map
  publishes its shape as `--map-ratio` and the stage sizes it in container
  query units.
- `[x]` **32.3 One floating frame.** The cockpit and the drawer were two frames
  doing nearly the same job with their own header markup, and neither could be
  collapsed, dragged or torn off. `HudPanel` is the one frame; the two class
  names now say only where each sits.

  Collapsing and dragging are the same bargain with the safe area: a panel
  docked to a known edge may honestly reserve a rectangle, and one collapsed to
  its title bar or dragged somewhere of the DM's choosing may not — so both hand
  the space back, and Dock puts it on its edge again. Collapsing hides the body
  with CSS rather than unmounting it, so a half-typed damage number survives
  somebody glancing at the board.

  The turn moves out of the cockpit into its own float. It was a header on it,
  which meant whose turn it is and End turn vanished with any panel somebody
  shut — the two things on this screen that must never be more than a glance
  away.

  **A bug found by extracting the drag.** `useDragPosition` comes from
  `PopOut`'s in-page fallback, where the listeners were attached in an effect
  guarded on a ref — and pressing a title bar sets a ref without causing a
  render, so nothing was ever listening and the panel did not move at all. It
  shipped unnoticed because that panel only appears under 900px wide.
- `[x]` **32.4 More than one window, and a key that shows the board.** Pop-out
  has been one at a time since the mini window was built, on the argument that
  six floating panels recreated the problem the tracker solved. That does not
  survive this section: the reason to tear a panel off is precisely that it
  should not be on this screen — a second monitor, or a sheet beside the stat
  block it is fighting.

  Holding **H** fades every float to 15% and stops it taking clicks. Held
  rather than toggled, because a HUD you can switch off is one somebody leaves
  off and then wonders where the controls went. It deliberately does not
  release the safe area: resizing the drawing under a held key would move every
  square out from under the pointer.

**What the probe measures.** That the element box equals the drawing box (zero
skew against the viewBox), that no deployed token's centre falls inside a
docked float, that collapsing and dragging both widen the board and Dock
restores it, that two real browser windows coexist, and that the fade lands
without the drawing changing size. Both themes at 1360, clicking the theme
toggle.

**Deferred: §34, the camera.** Pan and zoom means a `{x, y, scale}` driving the
viewBox, and it must rewrite `squareAt` in lockstep in *both* maps — the
isometric one hardcodes its own origin. That coupling is the riskiest edit on
this screen, which is exactly why it is not in the same section as the HUD.

---

## 33. The Builder becomes one window

The ask, verbatim: *"The actual builder, like the suggestions and stuff. It
should be just one big wizard to walk you through it as opposed to having to go
to a different tab for the lineages and then another tab for the abilities or
feats. It should be just one big window with your character, what your race,
you know, class, all that, and like suggestions and the scaling."*

### The constraint, and the rule that answered it

`BuilderTab`'s own header recorded that this had been tried and abandoned:
seventeen panels open at once ran **five screens tall**, and the pain named was
scrolling past sixteen ranked cards to reach the feats. §31.4 split it into one
section at a time. Four more panels arrived afterwards with nothing to stop
them, so a naive merge would have been worse than the design already rejected.

What made it fit was a rule rather than a diet:

> Your character is always visible. The catalogue of things you have **not**
> taken is not. Exactly one catalogue is open at a time.

That bounds the page at the closed rows plus one picker, so the eighteenth
panel costs about fifty pixels instead of a screen. `ChoiceRow` has no
uncontrolled mode for exactly that reason - per-row state would be more
convenient and would quietly delete the bound.

- `[x]` **33.1 Progression leaves the Optimizer**, and its pure half goes to
  `engine/plan.ts` - which is what let it be tested. It had none, and it does
  two things at once: raises class levels *and* spends ASI slots. Twelve tests,
  including the invariant that every choice applied is paid for by a slot the
  build now owns.
- `[x]` **33.2 `ChoiceRow`**, proven on Class options alone: most of a screen
  down to two rows. What you have taken stays on the closed row as removable
  chips, because class options already ruled that *"an option you cannot see is
  an option you cannot remove"*.
- `[x]` **33.3 The other eight catalogues.** Chips are hidden while a row is
  open, since the catalogue shows the same removals - which makes one thing a
  contract: an open body **must** show what is taken. Omitting `taken` entirely
  differs from passing an empty array; the feats row is the one whose taken
  list is already on screen above it.
- `[x]` **33.4 The merge.** Every section renders at once as a real
  `<section id>`, with a sticky rail of anchors. §31.4's Back/Next route is
  deleted and so are the six tests that walked it.
- `[x]` **33.5 The readouts get pinned**, with **Next choices** naming what is
  left and where rather than counting it. Damage per round and the progression
  plan stop being contextual: a feat and an ability score move damage as much
  as a weapon does.
- `[x]` **33.6 Damage against level**, which is what scaling means. The whole
  build is re-derived at each level rather than extrapolated, so the Fighter's
  step at five is Extra Attack and not a trend line. Two judgements stated out
  loud: one armor class for the whole curve, and feats trimmed to the slots
  that level had reached.
- `[x]` **33.7 The rail follows the page.** `section` state did not die with
  the tabs - its input changed from a click to scroll position. Guarded on
  `typeof IntersectionObserver`, which jsdom does not implement.
- `[x]` **33.8 The Optimizer is retired.** The feat browser is deleted outright
  - it ranked the same feats through the same card as the panel where you take
  one. `RacesTab` survives as its own tab and is deliberately not inlined:
  picking a pairing resets scores, defenses, feats and weapons, and a button
  that wipes the build does not belong in the page where you are editing it.

**The honest number.** The plan estimated 2.2 screens with every catalogue
closed. Measured at 1360 it is **3.34**, and the estimate was optimistic about
one panel: `Character` is 754px by itself and is deliberately the one thing
never compacted. What the design actually claims is that the page does not grow
with the *number* of catalogues, and that holds - nine cost nine rows, and the
closed page sits well under the tallest single open picker. `run33.mjs` asserts
both, at the measured thresholds rather than the hoped-for ones.

### Four bugs found while building it, three of them older than this section

- **`.title` collided with every ranked suggestion card.** §31.2 named the
  title screen's root `.title`, which also matches the `<span class="title">`
  inside every feat, class-option and spell card. They inherited
  `height: 100dvh; display: grid`, so each **collapsed** card rendered 926px
  tall - a near-blank box with the feat's name floating in the middle. Live for
  two sections on the app's most-used screen. 926px to 47px.
- **The Builder did not scroll.** It rendered above `<main id="content">`, as a
  direct child of `.app { overflow: hidden }`. Everything past the first screen
  was unreachable by wheel; only an anchor could move it. Harmless while each
  section was about a screen tall, fatal the moment §33.4 landed.
- **The battle screen printed a 2x2 map.** Broken since §31.3 - confirmed
  against a build of 31.6, where it printed 988 by 2 - and §32.2's absolute
  stage took the width with it. A dungeon map is the whole argument for drawing
  in SVG rather than canvas.
- **`PopOut`'s drag never worked.** The listeners were attached in an effect
  guarded on a ref, and pressing a title bar changes a ref without causing a
  render. It shipped unnoticed because that panel only appears under 900px.

None of the four had a test or a probe looking at them. Both probes do now.

---

## 34. The camera: pan, zoom and rotate

The ask, verbatim: *"wasd can be used for map movement. q and e for rotation"*
and *"use hold right click to drag with mouse"*.

The board is 48×36 squares drawn into roughly 880×660 pixels. A square is about
18px, and a token's conditions, hit bar and floating numbers are drawn inside
it — so on a full map you cannot read them, and there was no way to get closer.

### The camera is the viewBox, not a transform

This is the load-bearing decision and everything else follows from it. Both maps
resolve a click through `getBoundingClientRect()` of the `<svg>` itself, which
reports the element's **untransformed** box. A CSS transform would move the
drawing on screen while every click kept resolving to where the drawing used to
be — silently, because a token is its own element with its own correct box, which
is exactly how the §32.1 bug survived a whole section.

Expressed in the viewBox instead, `toUserSpace` needed **no change at all**: it
already took an arbitrary `ViewBox`, because IsoMap's origin was never zero.
That was §32.1's real payoff, cashed here.

Stored **normalised** — the centre as a fraction of the drawing, not a
coordinate in it. The two maps have unrelated coordinate systems, and rotating
the isometric one changes its width, height, `minX` and `pad` together. A
fraction survives all of that; a coordinate would land somewhere arbitrary.

> **At `scale: 1` the viewBox is byte-identical to the one rendered before §34.**

That invariant is the reason about forty existing tests — which stub a map's box
and compute clicks as raw client coordinates — needed no edits. It is asserted
in `camera.test.ts` for both the flat frame and the isometric `-pad` one rather
than left to be noticed.

- `[x]` **34.1 One viewBox per map.** Each map used to write it **twice** — a
  template string in the JSX, an object literal inside `squareAt` — with nothing
  but discipline keeping them equal. This step changed no behaviour and is what
  made the next one a change to a single expression.
- `[x]` **34.2 `engine/camera.ts`**, pure, with the scale-1 identity asserted
  first. Two things surfaced while testing it, both now in the code: zooming
  **in** can never need the clamp (the anchor is already inside the window and
  the window only shrinks around it), and a drag must convert through the same
  `meet` scale the pointer maths uses or it tracks at one zoom and slips at the
  rest.
- `[x]` **34.3 The maps take a camera.** Right-drag pans, the wheel zooms at the
  pointer, two fingers pan and pinch. Left-drag is deliberately **not** a pan —
  it already places a combatant before the fight and walks them during it.
  Wired once in `useMapCamera`, because duplicated pointer maths across these
  two files is precisely what §32.1 was about.
- `[x]` **34.4 The keys.** WASD moves, Q/E turn the tactical view, `+`/`-` zoom
  and `0` fits. Every step is a fraction of what is on screen rather than a
  distance, so one press moves the view by the same visible amount at every
  zoom. Modifiers bow out first: Ctrl/Cmd+S is a save and Cmd+A is select-all.
- `[x]` **34.5 Follow the turn — only off screen.** Recentring every turn when
  the whole fight is already in view is the version of this people turn off. At
  the fitted view nothing is ever off screen, so it never fires until somebody
  zooms in. Plus a zoom widget, and notes that clamp against the *window*
  instead of the whole drawing.
- `[x]` **34.6 Gates, probe both themes at 1360, and the dead `.ws-*` CSS
  deleted** — 245 lines orphaned when §31.3 removed the Workspace component.
  §31.3's own commit argued that kept-but-unused code reads as load-bearing;
  it deleted the component and left the styles.
- `[x]` **34.7 The view toggle comes out of the drawer.** Reported straight
  after shipping: *"there is no button for Isometric / tactical view."* It
  existed — inside the Field drawer, two clicks in and below two checkboxes,
  which is a strange home for the control you reach for most in a fight and
  unfindable if you did not already know it was there. Plan/Tactical and
  Rotate now sit on the board beside the zoom, since all three answer the same
  question. `.view-toggle` went with them; it was the last thing using that
  style.

### A real bug fixed on the way in

Both maps' `onPointerDown` checked `onPaint` and the token drag but **never
checked `e.button`** — so right-clicking the battle map already placed or walked
the selected token, on top of opening the browser's context menu. Right-drag
could not be added without fixing it, and it was worth fixing regardless.

### Two things the probe caught that nothing else could

- **The zoom widget was invisible.** Bottom-left is the obvious corner and is
  already taken: `.btl-tail`, the combat log, floats there at a higher
  z-index and covered the widget completely. The DOM said it was there and the
  right size. Found by *looking at the screenshot*, which is why `run34.mjs`
  now asserts occlusion with `elementFromPoint` and not merely presence.
- **My own first probe passed vacuously**, twice. It skipped arming Move
  without saying so, and picked a target tile that the camera had scrolled off
  screen — an SVG clips to its viewBox, so the tile still reported a rect but
  was not there to be clicked. Both now fail loudly. A probe that quietly
  passes when it found nothing to click is worse than no probe, which is how
  §32.1 lived through a section.
- **Plan and Tactical rendered identically.** `.hud-cam .seg button` and
  `.seg button.is-on` have the *same* specificity, so the darkened background
  written for the map overlay won on source order alone and killed the accent
  that says which view you are in. `aria-pressed` was correct throughout, so
  the tests were happy. The probe now compares the two halves' computed
  background — a toggle you cannot read is worse than no toggle.

### Decisions taken without asking

- **Battle screen first.** The Dungeons editor passes no camera and is
  unaffected; adopting it there later is small.
- **Maximum zoom 4×** — about eight squares across, close enough to read a
  token's conditions. Minimum is fit-to-map; you cannot zoom out past the board.
- **Not persisted.** A fight reopened starts looking at the whole board, the
  way it did before the camera existed.

---

## 35. One nav, one look: the website chrome dies

The ask, verbatim: *"I am not liking the menu. Seem pretty redundant when it
leads to same page with all the tabs at the top. I am thinking the entire app
should have that full screen game feel."*

The complaint was exact, and it was a real defect in §31's design. The title
screen offered seven destinations; press any of them and you landed on a page
whose top rows offered **the same seven destinations again** — a masthead
with a wordmark and tagline, a CREATE/PLAY mode switch, and six tabs. Two
complete navigation systems for one set of places, one of them decoration.
Underneath that, a split visual language: the battle screen was the
full-bleed game the user kept asking for, and every other screen was a
website wearing its chrome.

### Hub and spoke

Fixed by **deleting the duplicate, not the menu**. The title screen is now
the app's only global navigation — a tactics game's main menu — and every
screen is a spoke with one small, consistent way back:

- **Desk screens wear one slim game bar**: the wordmark chip (home) on the
  left, the screen's name in the middle, the screen's *own* actions on the
  right — never global nav. Builder: Undo/Redo and "Character sheet →";
  Sheet: "← Edit in Builder", because that is the pair people flip between.
  A bar rather than a floating overlay, because desk screens scroll under
  their top edge and §34.7 was a whole commit about chrome that was present,
  correct, and underneath something else.
- **The battle wears nothing.** The map takes the two deleted rows — the
  whole 1360×900 from pixel zero, probe-asserted against the viewport rather
  than against yesterday's layout. Its way home is a **Menu** command at the
  end of its own bar, styled as a door rather than another drawer.
- **The hub earns its screen**: grouped as the three decisions a table faces
  — **Play** (primary) · **Create** · **World** — with live state on any
  line that has something to report: the loaded character on Build, the
  roster count on Characters, the map count on Dungeons, the campaign name,
  the round number on Resume. A hub that says nothing makes you press a
  button to find out.
- **Readability was kept, not traded**: `#content` and its 1240px column are
  untouched. The chrome went to the edges; the words did not.

What went with the strip: the masthead and tagline, the CREATE/PLAY mode
switch and the `createTab` memory that existed only to serve it, the
`tab-actions` undo cluster (undo now lives where it acts), the per-screen
theme toggle (the title corner has it — changing theme is a settings act,
done at the menu), and every line of their CSS, including the battle-skin
restyle of a tab strip that no longer exists. The first-run wizard lost the
masthead too: it asks its two questions under a centred wordmark, in the
title screen's voice.

- `[x]` **35.1 The shell**: game bar in, both navigation rows out; share
  banner and link error moved inside `#content` (shown on desk screens only
  — a banner arriving mid-fight would sit over the board); `document.title`
  reads a plain label map.
- `[x]` **35.2 The battle's way home**: `onHome` prop, Menu command,
  full-viewport board.
- `[x]` **35.3 The hub**: groups and live state lines; `TitleScreen` takes
  `groups`, and its tests grew the two claims that matter — state lines
  appear only where there is state, and the groups read in order.
- `[x]` **35.4 Gates, probe, ship.** `run35.mjs` walks every spoke in both
  themes at 1360: no `.masthead`/`.tabs`/`.mode-switch` anywhere, the home
  chip visible by `elementFromPoint` on every desk screen, both jumps of the
  Builder⇄Sheet pair, print hiding the bar while the sheet keeps its width,
  the battle filling the window, and Menu landing back on the hub.
  `run34.mjs` re-run untouched — the camera did not care that the board
  moved up two rows, which is exactly what §34 promised.

### The judgement call, stated

Hub-and-spoke costs a press: Builder → Dungeons is now two clicks (home,
then Dungeons) instead of one tab. That is the price of having one
navigation instead of two, and it is paid exactly where traffic is lightest
— the pairs that are actually flipped between (Builder⇄Sheet, and
mid-fight glances handled inside the battle's own drawers) have direct
doors. If a third pair turns out to matter, it gets a door too; the menu
does not come back to the top of every screen.

---

## 36. The battle HUD moves onto the board

The ask, verbatim: *"The play/fight screen still has elements 'outside the
screen' such as the turn order at the top, all the buttons on the bottom."*

Correct, and structural: since §32.2 the timeline and the command bar floated
*inside* the stage but reserved rows (`--hud-top`/`--hud-bottom`) that the
board's fit rectangle never extended under - so they sat on page-coloured
margins looking exactly like the chrome rows §35 had just deleted everywhere
else. The §35.5 hold-H fix had already proven the board can take the whole
window; this makes it the resting state.

- **The board's stage spans the full window height, always.** The strip and
  bar reservations died; only the cockpit keeps its column, because it is a
  workspace you read and type in, and §32's token-hiding argument still
  holds for a full-height opaque panel.
- **The in-map floats offset themselves by the same `--hud-top`/`--hud-bottom`
  vars** the reservations used to consume - so the hint, the camera cluster,
  the height readout and the legend clear the strip and bar, and slide to
  the window edges when hold-H zeroes the vars or the strip is absent. One
  set of vars, two consumers swapped.
- **The strip and bar wear the battle's dark glass.** A scrim behind each,
  and the command buttons themselves went from page-coloured panels to the
  same translucent dark the hint, the shot bar and the camera cluster
  already speak - which is most of what made them read as "outside the
  screen" in the first place. Theme-independent, like all the battle glass.

The §32-era worry - tokens hidden under floats - is answered by machinery
that did not exist then: the camera pans and zooms (§34), and hold-H clears
and expands everything (§35.5). `run35.mjs` now asserts the stage spans the
viewport height and both scrims exist, in both themes.

---

## 37. Standing pawns for the tactical view

The ask, verbatim: *"I would like to have 3d Pawns for the tactical view."*

The tactical view exists because height has been in the data since §12 and a
flat wash was the only way to see it. Everything on that board stands up -
tiles are extruded blocks with skirts, walls are two steps tall - except the
tokens, which stayed discs lying flat. That was the last thing still
pretending the board was flat.

A token is now a **cardboard standee**: an elliptical shadow on the ground,
a wedge base sitting in it, and a card standing out of the base carrying the
character's portrait, or their initials when they have no face. §7 gave
characters portraits and only the sheet and the timeline ever showed them; a
standee is a piece of cardboard with a picture on it, which is what the
portrait was for.

**SVG, not a 3D library** - the load-bearing decision. The whole map pipeline
is dependency-free SVG with a box-based hit test, a viewBox camera (§34), a
print path and a browser probe that clicks rendered geometry. A WebGL canvas
would orphan all four at once, for an effect that a wedge, a shadow and
painter's-order overlap already sell. If real 3D is wanted later it is its
own conversation, not a side effect of this one.

The states came with it. The flat map writes every token state on a
`circle` - party fill, active stroke, bloodied tint, down, hiding - so the
card restates each on its own rect rather than inventing a second palette:
the *rules* differ because the shape does, the *meanings* are identical. Down
is the one that changed for the better: the card falls over, which is what a
table does with a dropped miniature and needs no legend.

`run34.mjs` re-run unchanged - clicking a rendered tile still lands the token
on that exact square, which is the check that matters when token geometry
moves.

---

## 38. The desk screens finish the game look

The leftovers from the §35 review, in the order they mattered.

**The dungeon workshop becomes a stage.** It was the last screen laid out as
a document, and its subject is a *map* - a form stacked above a drawing that
scrolled below the fold. It is now built the way the battle screen is and
borrows its parts: the same `.map-stage` fit, the same `--hud-*` safe area,
the same `.hud-cam` cluster, the same `.hud-legend`. The brushes are a rail
at the edge nearest the hand, because they are the screen's primary verb;
the generator and the library are panels in a column opposite.

Both columns **reserve** rather than cover, which is §36's distinction
restated: a full-width row of chrome over a board is chrome, but a side
column you work in is a workspace - and on a screen whose whole purpose is
clicking squares, every square has to stay clickable.

§34's camera is plumbed in here for the first time. It was built for exactly
this - a big map you want to get close to - and this is where close matters
most, because a brush stroke lands on one square.

**Found while doing it.** `.app.battle` was the only stage, so "not the
battle screen" had quietly become the test for "is a document": the new
stage overrode `#content`'s padding but not `.app:not(.battle) > #content > *`,
which caps children at 1240px and centres them. The stage was still in a
column and the map came out 120px narrow. The test is the positive one now -
`.app.stage` - and `run35.mjs` measures the stage against the viewport so
the same mistake cannot come back quietly.

**The rest:**
- **The Campaign empty state sells the record** instead of reporting its
  absence. One grey line on an empty screen said nothing was there and left
  you to guess what would be; it now names the three things a campaign keeps,
  which is also the shortest honest description of the feature.
- **The roster carries faces.** §7 gave characters portraits and the one
  screen that is *about* your characters showed a name and three numbers.
  Initials stand in where there is no picture, so the rows stay a grid.
- **Two polish items.** A `.field` is capped at 30rem, because a control is
  not a paragraph and a class dropdown a metre wide reads as a mistake; and
  the sheet's Print button is separated from the two layout tabs beside it,
  since it was styled like a third tab and is an action.

---

## 39. Grappling

Section 23 put grappling in the "deliberately absent" register beside
shoving. §26.2 took shoving back and wrote that grappling "stays absent, and
stays absent for its own reasons". Those reasons were real, and they are now
spent — which is the whole justification for this section.

**Why it was absent, and what changed.** A shove resolves and is over; a
grapple is a *relationship* that persists across turns, and the app had
nowhere to record "this goblin is holding that wizard". It has had somewhere
since §27.2, when conditions grew a **source** for frightened and charmed:
`conditionSources.grappled` is exactly the missing field, already persisted,
already migrated, already undone by undo. The other half — the condition's
speed 0 — needed a speed to zero, and §16.7 derived one and made it a budget.
So the only remaining reason to leave grappling out was that it had always
been left out, and that is not a reason.

**One contest, three modes.** `shoveContest` in `engine/shove.ts` already
*was* the grapple contest — attacker's Athletics against the defender's
better of Athletics and Acrobatics, ties to the defender. So the armed shove
state widened from two modes to three rather than growing a sibling beside
it: the size rule, the reach check, the mis-click refund and the spent action
are shared, and only the last step differs. `engine/grapple.ts` holds the
half shoving does not need — the escape contest, when a hold breaks, and what
dragging costs.

**The escape is its own function, not the contest with the arguments
swapped.** In a shove the *defender* picks the better of two skills; in an
escape it is the *escapee* who picks and the grappler who is stuck with
Athletics. Passing the arguments in the wrong holes would still typecheck and
would silently hand the grappler Acrobatics.

**A hold that outlives its grappler is the bug this section exists to
prevent.** It is checked on every render rather than remembered, because all
four endings can happen without anyone touching the grapple: the grappler is
stunned by somebody else's spell, dropped by somebody else's arrow, the
target is moved out of reach, or the grappler leaves the fight. The check
uses the grappler's real reach, so a creature with a ten foot arm holds
somebody at arm's length.

**The six conditions that stop movement now stop it.** Grappled and
restrained say "speed 0"; paralysed, petrified, stunned and unconscious say
"can't move", which is the same sentence by a different author. All six were
tracked and all six were decorative — the app would happily walk a stunned
creature across the map. `speedUnderConditions` is one function beside
`speedUnderExhaustion`, and `speedOf` reads both.

**Dragging, which is what makes a grapple tactical rather than a stalemate.**
Half speed unless they are two or more sizes smaller, and the dragged
creature lands on the last square of the route — not on the square the
grappler vacated, which is the same thing for one step and wrong for two: a
four-square walk left them behind and the hold snapped on the distance check
a moment later. Forced movement, so no opportunity attack is provoked on
their behalf.

**Two things this refuses to decide.** Whether a hand is free — a shield can
be doffed and a torch dropped, and a DM who has to argue with a tool about it
will stop using the tool. And a `grappled` the DM ticked by hand with no
source named is left alone: that is the DM's own note, not a hold this screen
made.

**Fixed on the way past:** an armed shove had never said so on screen. You
armed it from a menu that then closed, and nothing told you the next click
was a contest rather than a selection — the aim has had a banner since §18.1
and its sibling never did. Three modes on the same gesture made that worse,
so it got the same banner.

Gates green: 1767 tests, `tsc`, `oxlint`, `npm run build`.

---

## 40. Light and darkness

The biggest honest gap on the DM side, and the reason it was one: the
battlefield had fog of war - what the party can see, by line of sight, from
their own eyes - and no reason for a corridor to be dark. Line of sight had
unlimited range and every square was implicitly floodlit, so a dungeon at
midnight played exactly like a meadow at noon. **Darkvision**, a trait the
Builder rates and one of the top three reasons anyone picks a species,
changed nothing at all.

**Three levels, two obscurities, one ladder.** `engine/light.ts` keeps light
and obscurity lined up the way the SRD does: bright is normal, dim is
*lightly obscured* (disadvantage on sight-based Perception, which for a
passive score is -5), dark is *heavily obscured* (effectively blinded).
Darkvision shifts one step within its range - darkness reads as dim, dim
reads as bright - and **not two**, which is the mistake everyone makes at
the table. A dwarf in an unlit room still has disadvantage on Perception.

**Lights are their own layer, not a kind of zone.** A zone is an effect with
a shape and a clock; a torch does nothing to whoever stands in it and lasts
until somebody snuffs it. A light is fixed to a square *or* carried by a
combatant, and a carried light's position is derived from its bearer on
every render - a torch that stays where it was lit is not a torch. The radii
are the SRD's own: candle 5/5, torch 20/20, lamp 15/30, hooded lantern
30/30, bullseye 60/60, Light 20/20, Daylight 60/60. The brightest source
wins rather than the levels adding up, because two torches do not make
daylight.

**One field is the whole feature.** `ambientLight` on the encounter, absent
meaning bright - so every fight saved before this section, and every outdoor
fight at noon, plays exactly as it did. Set it to `dark` and the dungeon is
a dungeon.

**It reaches all three places it had never reached.** The fog asks a second
question of every square now, and each pair of eyes answers for itself: the
dwarf sees the unlit corridor and the human beside him does not, and the
union is what the party knows between them. The dice take "disadvantage
swinging at what you cannot see" and "advantage on somebody who cannot see
you" as two separate facts, so mutual darkness cancels to a straight roll -
which is the SRD's answer and the reason it is two booleans rather than one
"in the dark" flag. And the passive-Perception spotting check reads the
gloom through the watcher's own darkvision before it takes its -5.

**Six conditions stopped being decorative on the way past.** Grappled and
restrained say "speed 0"; paralysed, petrified, stunned and unconscious say
"can't move". All six were tracked and none of them stopped anybody - §39
added `speedUnderConditions` for the grapple, and this section is what made
the rest of them matter.

**What it refuses to model, stated rather than discovered.** Light spreads by
distance and does not care what is in the way, so a torch lights the far side
of a pillar; doing it properly means running `lineOfSight` from every source
to every square on every render, and the honest trade is that a DM can see
where the torch is. Sunlight Sensitivity turns on *sunlight* specifically and
nothing here can tell a sunbeam from a lantern, so it stays a ruling.

The map draws the dark as a blue-black wash - deliberately not the fog's warm
brown, because the two layers stack and a DM has to tell "nobody has been
here" from "there is no light here" at a glance - under the fog, in both
cameras, and off the printed page.

Gates green: 1801 tests, `tsc`, `oxlint`, `npm run build`; probed in both
themes at 1360, flat and tactical.

---

## 41. Surprise

Everything this needed had existed since §19.3 - the Hide action rolls a
real Stealth score, the hidden state lives on the combatant, and a watcher
with the passive Perception to beat it finds them - and initiative still
started every fight the same way. An ambush from a pitch-dark alcove and two
parties meeting at a doorway were the same first round.

**Per creature, not per side.** The elf with the good ears acts while the
rest of the party stands there, which is the whole texture of the rule. And
a creature is surprised only if it notices **nothing**: one goblin standing
in the open blows the ambush however well its friends are hiding, because
"doesn't notice a threat" is about threats, plural.

**A spent turn, not a skipped one.** "You can't move or take an action on
your first turn of the combat, and you can't take a reaction until that turn
ends." The turn happens and everything in it is gone before it starts -
which is exactly a spent action economy, and the app has enforced one of
those everywhere since §16.7, so nothing else had to learn the rule. The
feet are taken twice on purpose: `speedOf` answers nought so the walk is
refused at the one place that already refuses walks, *and* the movement is
marked spent, because the cockpit's bar reads the sheet's speed and a card
saying "30 of 30 ft left" over a map that refuses every step is the exact
defect this project keeps finding.

**It ends when that turn ends**, not when it begins - which is the half
everybody forgets, since the reaction is barred for the whole of it. And it
does not survive the fight: `endEncounter` clears it, so that a DM marking
somebody surprised *before* a fight - which is when an ambush is actually
decided - is never indistinguishable from a flag left over from the last
one.

**The DM has the last word**, because "the DM determines who might be
surprised" is the rule's first sentence. The fight computes it on start from
real Stealth against real passive Perception and says so in the log; every
row in the order carries a Surprised toggle that overrules it either way.

Gates green: 1813 tests, `tsc`, `oxlint`, `npm run build`.

---

## 42. The smaller combat rules

Six items, verified against the code before any of them were built. Five
were real and are done; the sixth was not there to do, and saying so is the
point of the exercise.

**Three-quarters cover (+5).** The sight engine has reported cover since
§12.4 as a boolean, and the battle has added +2 for it ever since - so a
target tucked into a masonry corner and shot at diagonally, with stone on
both of the axes the attack comes down, got the same +2 as somebody leaning
past a single pillar. `cover` is now a degree rather than a flag: one
blocking side is half, two is three-quarters, and `COVER_AC` prices them at
the SRD's own +2 and +5. Widened rather than joined by a second field,
because two fields describing one fact is one of them waiting to go stale.

**Frightened's other half, drawn as well as enforced.** `walkInto` has
refused to let a frightened creature approach what frightened it since
§27.2 - and the movement wash went on lighting those squares, so the tiles
said "you can walk here" and the click did nothing. A refusal nobody can see
is indistinguishable from a bug.

**Heroic Inspiration.** It was in the data - the 2024 Human's Resourceful
trait says "gain Heroic Inspiration on every long rest" - and there was
nowhere on a sheet to put one, so the trait was a sentence rather than a
resource. One chip on the play card, and a boolean rather than a counter,
because that is the rule: you have one or you do not, and a second is not a
second reroll.

**The bonus-action spell rule.** The 2014 restriction nothing enforced:
casting a spell with a bonus action bars every other spell that turn except
a cantrip with a casting time of one action. Two flags on the turn rather
than one, because it fires in **either order** - Fireball then Healing Word
breaks it as surely as the reverse - and the menu needs to know both which
happened and whether either did. Barred spells are greyed with the reason in
the tooltip rather than hidden: a spell that vanishes off your own list looks
like a bug, and one that says why does not.

**Ritual casting.** `Spell.ritual` has been on every spell since the list was
built and was surfaced **nowhere** - data with no reader is the same thing as
no data. It now tags the spell on the character sheet, and the command menu
grows a rituals row that casts for ten minutes and no slot. Its own row
rather than a second button on each spell, because a ritual is a different
act and mixing the two into one control is how a slot gets spent by accident.

**Lair actions - struck, because the claim was wrong.** This section's own
list said they were "parsed off the stat block and dropped". They are not:
`data/monsters.ts` has no lair field, `scripts/audit/refresh.mjs` never
reads one, and the SRD fixture contains the phrase "lair actions" only
inside the prose of *other* abilities. Nothing drops them because nothing
has them. Building the feature would mean **authoring** lair actions that no
licensed source in this repository carries, which is exactly what the
provenance discipline rules out - so it is struck rather than done, on the
same principle as the ten items §42 struck when it was written: a roadmap
that invents work is the failure mode item 1.5 was about, and an item that
invents *data* is worse.

Gates green: `tsc`, `oxlint`, `npm run build`, and the full suite.

---

## 43. Two Builder correctness gaps

One was real. The other had been fixed already and the roadmap had not
noticed - the second stale entry the §42 audit list turned out to carry, and
worth recording as plainly as the work itself.

**Multiclass prerequisites, which nothing checked.** `checkPrereq` has
covered *feats* since the Builder had feats, and the SRD's Multiclassing
prerequisites table was never in the data at all - so a Wizard 5 with
Intelligence 8 could take a Fighter level and no screen in the app said a
word about it. The table is now on the class records, and `checkMulticlass`
reads it in both directions, because the rule has two halves and the second
is the one people skip: "you must meet the ability score prerequisites for
**both your current class and the new one**". The `mode` field earns its
keep - a Fighter wants Strength 13 **or** Dexterity 13 and a Paladin wants
Strength 13 **and** Charisma 13, and collapsing the two would let a Paladin
in on Strength alone.

It **flags rather than forbids**, and the reason is what the Builder is for:
half of why anyone opens it is to find out whether a build works before
committing, and refusing the class would answer that question by hiding it.
It is also the only behaviour that can be right for a table running the
optional waiver, or for a sheet imported from one. So it lands in the build
review as an `error` - "your character could not legally have been made" is
a different severity from "your build is weak" - with the waiver named in
the fix.

The Artificer has no row, because the multiclassing table never covered it,
and a missing row is not a failed one.

**Open language and tool slots - already done, entry stale.** The claim was
that the Builder "prints '2 extra languages to choose' and offers no way to
choose them, so the pick never reaches the sheet". `ToolsPanel` does exactly
that job, is mounted in the Builder, writes `build.languages` and
`build.toolIds`, and the proficiency engine reads both back. What was
missing was a *test* pinning it - the gap the audit described would have
reappeared silently - and one signpost: the Proficiencies panel announced
the open slots without saying where to spend them, two sections above the
row that spends them. Both fixed.

That is two stale items in one audit list (lair actions in §42, this one
here). Both were written from reading the roadmap rather than the code, and
both are struck by the same discipline item 1.5 established: check first,
then write it down.

Gates green: `tsc`, `oxlint`, `npm run build`, and the full suite.

---

## 44. The Builder completeness pass — the audit

Run 2026-08-09. No code changed; the deliverable is the list, and the list
is in the live plan above as 44.1 to 44.7.

The method was the one §42 and §43 arrived at the hard way: **check the code
first, then write the item down.** That pass found two entries that had been
written from reading the roadmap rather than the repository - lair actions,
which no fixture carries, and the language chooser, which was already built.
So this audit did the checking first and kept a second list: everything the
character-creation chapter asks for that this app **already does**, struck
before it could become work.

**Struck - verified already done:**

- **Alignment, personality traits, ideals, bonds, flaws, backstory and
  player name.** All on `CharacterDetails`, all editable on the character
  sheet, and none of them carry `cs-screen`, so all of them print. The
  original entry read "alignment/personality carried to the sheet"; they
  are. They are absent from the *Builder*, which is the right split - the
  Builder is about numbers and the sheet is about the person.
- **Hit points at level.** Maximum at 1st, then average, rolled or max by
  the build's own `hpMode`, with the rolled list walked level by level and
  falling back to the average for levels not yet rolled.
- **Epic boons.** Nine of them, and `allowedInSlot` restricts the level-19
  improvement to boons and every earlier slot to non-boons. The original
  entry said "epic boon coverage" without saying what was wrong with it;
  nothing was.
- **Level-20 capstones** - struck once already, in the §42 pass.

  *Corrected 2026-08-09.* This entry said "for all twelve classes ... and
  re-checked here", and both halves were wrong. There are **thirteen**
  classes, and nothing here re-checked anything: the SRD fixture carries
  `name`, `hitDie`, `saves` and `skillPicks` per class and no per-level
  features at all, so there was nothing to check against. Reading
  `CLASS_FEATURES` directly afterwards: every class has a level-20 feature
  except the Paladin, whose capstone is the Sacred Oath's - which is where
  5e puts it, so the *data* is right. The Paladin is missing **level 18**
  (Aura Improvements) and the Bard is missing Magical Secrets at **14 and
  18**, which is now a named gap under the live plan's data-provenance
  item rather than a claim of completeness.
- **Subclass timing.** The picker appears only at the level the class
  chooses one, and switching ruleset clears a pick that is now too early,
  with a sentence saying why.
- **Point buy and standard array**, with a review finding when the base
  scores are not legal point buy.
- **Over-spent ASI and feat slots**, and **skill picks no list can pay
  for** - both already errors in the build review. Which is what made 44.1
  worth probing rather than assuming: three of the four counts are checked
  and the fourth kind is not.

**What the shape of the findings says.** Four of the five real gaps are
*verification* rather than *behaviour* - feats, backgrounds and the 2014
class features are all data nothing checks, and the fifth is a table whose
licence has to be established before it can be typed. The Builder's
behaviour is in better shape than its provenance is, and 44.2 to 44.4 are
one job wearing three hats: extend `refresh.mjs` and `srdAudit.test.ts` to
the three tables they never reached.

---

## 45. Every rule enforced at every level

§44 ended on a sentence worth acting on: the Builder's behaviour is in
better shape than its provenance - and, it turned out, than its
**enforcement**. Modelling a rule and enforcing it are different jobs, and
this app had been doing the first well and the second by accident.

**What the sweep found.** Rather than reason about it, all thirteen classes
were walked in both rulesets with every budget deliberately over-spent -
every level for progression, six sampled levels for the budget sweep, which
derives a build per over-spend:

- **Progression is clean.** Proficiency bonus, ASI slots, subclass timing,
  caster slot rows and total level agree with the tables at every single
  level of every class in both rulesets. Zero mismatches. That is the half
  of "are the rules applied at every level" that was already true, and it
  deserves saying plainly.
- **Enforcement was not.** Roughly **two hundred illegal builds** the app
  had nothing to say about: a Bard knowing 25 spells of a permitted 22, a
  level-3 Fighter with four fighting styles, a Barbarian with five weapon
  masteries of two, a Warlock with five invocations of two, expertise in
  three skills with no expertise slots at all, and a level-3 Artificer
  holding a 2nd-level spell with no 2nd-level slot to cast it from.

**One cause, six symptoms.** Every budget was written the same way and got
the same bug. `openSpells` is `Math.max(0, known - chosen)`; so is
`openCantrips`, so is `openExpertisePicks`, so is a class option group's
`open`. That clamp is a *correct* answer to "how many are left to pick" and
it silently destroys the question nobody was asking: how many too many.
Nobody wrote a bad check - six people wrote the same good check six times
and none asked what happens past zero. Which is why a test per rule would
never have found it, and why the fix is one `engine/legality.ts` holding **a
list of budgets** rather than six checks bolted onto six panels. A seventh
budget now arrives with a row there or the conformance suite fails.

**Two more found by probing rather than reading.** An origin feat slot took
a *general* feat without complaint - 2024 backgrounds grant an **Origin**
feat specifically - and origin feats' prerequisites were never checked at
all, because the prerequisite loop walks `featIds` and `originFeatIds` is a
second list nobody pointed it at. The same feat was flagged in one slot and
silent in the other. Both were briefly masked by the over-count check beside
them, which fires on a character with *no* origin slot and reads like a
category complaint until you give the character a real slot and watch it go
quiet.

**The pact boon is the exception, and the reason is instructive.** It is the
one budget enforced by its *type* - `Build.pactBoon` is a single optional
string, so a second cannot be recorded at all - and it is the one budget
that never had the bug. A test pins that, so the day it becomes a list this
stops being true loudly rather than silently.

**`conformance.test.ts` is the real deliverable.** It walks the whole space:
progression at every level; every budget over-spent by one, with somebody
required to notice; the spell-above-your-slots case for every caster; the
origin slot; and - the half that keeps the rest honest - **a legal build at
every level must report nothing**, because a check that always fires is the
same as no check.

**The play side was checked too, and is sound.** `spendSlot`,
`spendHitDie`, `spendResource` and the ammunition counters all refuse to go
past what is left, and the command menu disables a spell with no slot to pay
for it. The enforcement hole was specific to the Builder - which is exactly
what §44 predicted, and the reason to check rather than assume.

Gates green: `tsc`, `oxlint`, `npm run build`, and the full suite.

## Recently completed

The SRD audit pass, in order. Each was a real defect, not a tidy-up.

- `[x]` **Weapon table split by edition.** Lance, trident, war pick, warhammer
  and dart differ between 2014 and 2024, and one row was serving both — a 2014
  lance was rolling 1d10 instead of 1d12. Added the 2024 firearms.
- `[x]` **Four magic items corrected.** Two staffs a rarity low; Cubic Gate and
  Periapt of Proof against Poison wrongly requiring attunement, which cost the
  sheet an attunement slot.
- `[x]` **Barding derived from the armor table** at four times cost and twice
  weight — twelve rows that were simply absent.
- `[x]` **Magic item families enumerated.** Ten families were one generic row
  each; 283 entries to 371, with rarity and attunement from the SRD.
- `[x]` **Spell lists corrected.** Eighteen wrong class lists — thirteen of them
  spells offered to Warlocks who cannot take them — three wrong schools, and six
  spells missing, including Hellish Rebuke.
- `[x]` **2024 subclass progressions.** All twelve SRD subclasses were showing
  2014 feature levels under 2024, and the Champion was granting a
  half-proficiency bonus that 2024 does not give.
- `[x]` **Spell ranges and durations are checked.** Fixing Produce Flame meant
  teaching the audit to see the field at all. Doing that exposed a bug in the
  audit's own bookkeeping: it judged an exception stale per *domain*, so adding
  a second spell check made the five class-list exceptions look unused. It
  reconciles per field now.
- `[x]` **The README stopped lying.** Four caveats described an app that no
  longer existed — ordinary gear "not tracked at all", one spell list rather
  than known-versus-prepared, subclass features "not exhaustive", dip tools
  untracked — and every one of them was the opposite of the truth. A stale
  number is untidy; a false caveat is read, believed, and stops someone looking.
- `[x]` **The audit became a test.** Turning the one-off scripts into
  `npm test` found three more things on its first proper run: Bigby's Hand was
  on the Sorcerer list and Rary's Telepathic Bond on the Bard list, neither of
  which is true, and seven pack oddments — alms box, censer, vestments and the
  rest — were missing from the gear table. It also caught a bug in *itself*,
  comparing 2024 species against the 5.1 fixture and reporting a gnome speed
  defect that was not there.

---

## Data pipeline and source evaluation (2026-08-01)

The raw output was a set of scratch JSON files in the repo root; the
conclusion below is what survived them, and they have since been deleted.
`npm run audit` is the standing version of this question.

- `[x]` **Comprehensive gap analysis against Open5e and Free5e.** Built a pipeline
  to fetch and compare all data categories from two open-source sources: the
  [Open5e API](https://api.open5e.com) (OGL + CC-BY 4.0) and the
  [Free5e repository](https://github.com/wyrmworkspublishing/free5e) (CC BY 4.0).

  **The finding worth keeping:** Open5e's *own* documents — `a5e`, `bfrd`,
  `open5e-originals` — and Free5e are reimagined content, not PHB rules. Their
  archetypes carry different names and mechanics, so they cannot fill the
  non-SRD subclass gap in item 1.3. That conclusion stands.

  **The qualification:** Open5e also serves the real thing under
  `document__key=srd-2014` and `srd-2024`, and those are faithful. The data
  audit already uses `srd-2024` for the 2024 weapon table, because dnd5eapi's
  2024 cost column is broken. The source is usable when filtered by document;
  it is only the house content that is a different game.

  The comparison table this section originally carried has been removed rather
  than corrected. Its local-side figures were wrong in six of eight rows — it
  reported 18 magic items against 371, 37 subclass features against 589, 52
  feats against 97, 324 spells against 344 — and it read Open5e's v1 endpoints
  one 50-record page at a time, so the "gap" column did not follow from
  anything. Counting is what `npm run audit` and `readmeCounts.test.ts` are
  for, and they run on every commit.

## 46. The 2014 class feature table gets a source

The live plan's data-provenance item named three tables nothing verified.
This closes the third, and the other two turned out to be a different
problem than the item claimed.

**What it is.** `srd-2014-class-levels.json`, distilled from dnd5eapi's
`/api/2014/classes/{id}/levels`, and a check in `srdAudit.test.ts` that
walks it. The classes check next door compares hit die, saves and skill
picks - the only three fields the core fixture carries - so `CLASS_FEATURES`
had been checked against nothing since the day it was written, and it is
the table the Builder's Class features panel, the printed sheet's Features
and Traits box and the level-up summary all read from.

**What it found, immediately.** Eight features the SRD grants and the app
did not have:

| Class | Level | Missing |
|---|---|---|
| Monk | 2 | Flurry of Blows, Patient Defense, Step of the Wind |
| Paladin | 3 | Channel Divinity |
| Paladin | 18 | Aura Improvements |
| Cleric | 2 | Channel Divinity: Turn Undead |
| Ranger | 3 | Primeval Awareness |
| Sorcerer | 2 | Flexible Casting |

The Monk's is the one worth staring at. The Ki row's own summary read
"Points for Flurry of Blows, Patient Defense and Step of the Wind" and the
table listed none of the three - so a level-2 Monk was shown a pool of
points and, anywhere the app lists what you have, nothing to spend it on.
The Paladin's list simply stopped at 14, so the strongest defensive aura in
the game never grew.

Plus every scaling tier: Brutal Critical at 13 and 17, the Bard's
inspiration and Song of Rest dice, Magical Secrets at 14 and 18, Destroy
Undead's four CR steps, Channel Divinity's use count, Wild Shape's CR cap,
Indomitable and Action Surge. Each of those was a level that arrived and
said nothing.

**And a bug in the other direction.** Brutal Critical carried no `rulesets`
tag, so it applied to both editions - and 2024 replaced it with Brutal
Strike. A 2024 Barbarian was being handed the feature *and* its
replacement. That is what the audit's "puts nothing at a level the SRD
leaves empty" half is for, and it is why that half pins its allowed list
rather than being skipped as noise.

**Two bugs found on the way out**, both older than this section and both
the same shape - a fact travelling as a display string:

1. **The damage model read `f.name === 'Action Surge'`.** Renaming the row
   to "Action Surge (1 use)", which is what the SRD calls it, halved every
   Fighter's nova number in silence. Tags exist for exactly this; there is
   an `action-surge` tag now, and `dpr.ts` reads it the way `swings` has
   always read `extra-attack`. The regression snapshots caught this, which
   is the one time this session that an existing test earned its keep.
2. **The level-up summary keyed gained features by source and name.** So a
   feature granted twice matched itself: a Rogue reaching 6 was told the
   level gave them nothing, because "Rogue:Expertise" from level 1 was
   already in the set. Every repeated grant in the game was affected and
   nothing had ever noticed. The key carries the level now.

**Wired, not filed.** A row in a data table is not the deliverable - a
player finding out they have the thing is. So the tests assert the path
rather than the table: the derived build, the Builder's Class features
panel (reached the way a reader reaches it, by clicking the section rail,
because the panel lives in the scroll-spy'd contextual column), the printed
sheet, and the level-up summary that names what a level just gave you.

**What the other two items actually are.** Checked rather than assumed:
`dnd5eapi/api/feats` returns **one** record and `/api/backgrounds` returns
**one**. SRD 5.1 does not carry the feat list or the background list, so
those halves are not unaudited - they are unauditable, and they moved to
**Provenance** beside the non-SRD subclasses. The 2024 halves are auditable
in principle and blocked on Open5e, which was unreachable from this
container all session while dnd5eapi answered instantly.

**Still not verified:** the 2024 side of `CLASS_FEATURES`. This fixture is
SRD 5.1 and the check compares 2014 rows only. Nothing anywhere carries
2024 class features, so every `['2024']` row is still written from the
books - which is now said out loud in Provenance rather than left to be
assumed.

## 47. The casting rules, the lineages, and the Artificer

§46 gave the class feature table a source. This does the same for four more
tables, and the two bugs it turned up are both in the class the SRD does not
cover - which is exactly where an SRD audit cannot look, and the reason the
sweep did not stop at "the fixture is green".

**Four tables, one endpoint.** `/api/2014/classes/{id}/levels` carries the
spellcasting columns as well as the features, so the same fixture now feeds:
the full-caster slot grid, the pact-slot ladder, `CANTRIPS_KNOWN`,
`SPELLS_KNOWN`, and the half-caster round-*up* in `soleCasterLevel` - whose
comment already claimed it was "verified against the SRD 5.1 Paladin and
Ranger tables at all 20 levels" with nothing in the repo doing the verifying.

The check runs `deriveBuild` rather than reading the tables, because a right
table behind a wrong lookup is still a wrong sheet. **All four are clean**,
twelve classes at every level. The transcription was good; it just had no
way to prove it.

The Warlock needed reconciling rather than comparing: the SRD prints pact
slots in the same columns as everyone else's, so `spell_slots_level_5: 3` at
Warlock 11 means three pact slots at 5th level. The app keeps the two pools
apart on purpose - a Warlock 5 / Sorcerer 5 has both - so that one row of the
audit converts shapes instead of asserting equality.

**Two real bugs, both the Artificer.** It is not in the SRD, so no fixture
can reach it; both were found by walking the casting rules class by class and
asking what each one's book actually says.

1. **A 1st-level Artificer had no spell slots.** It shares
   `castingType: 'half'` with the Paladin and Ranger, and so inherited their
   2014 "casting starts at 2nd level" - but the Artificer's own table starts
   at 1st. The giveaway was internal: the app handed that same character two
   cantrips and nothing to cast them alongside.
2. **A multiclassed Artificer was a spell level short at every odd level.**
   TCoE's multiclassing sidebar says to add *half your levels rounded up*,
   where every other half caster rounds down. An Artificer 3 / Wizard 3 was
   casting as a 4th-level caster instead of a 5th - the difference between
   having 3rd-level spells and not.

Both are flags on `CharClass` rather than a third casting type, because
`'half'` is compared in five places and is right about everything else.
Both are TCoE and unverifiable from any fixture this project ships, which is
now written on the fields themselves.

**The test whose title was the least accurate line in the file.** "matches
every 2014 lineage on speed, size and ability increases" compared speed and
size. The increases - the part of a lineage that moves a modifier, an attack
bonus and a save DC - were never compared, and the fixture had been carrying
them the whole time. They are compared now, along with the four SRD subraces,
whose combined bonuses have to equal the lineage's plus their own because the
app flattens the two into one entry.

Every lineage passes. The single finding is the Variant Human, where
dnd5eapi records +1 to all six abilities: it flattened "+1 to two of your
choice" into a grant. The app models the choice and has none baked in, so the
app is right and the source is not - recorded in `EXPECTED` rather than
"fixed".

**The 2014 subclasses, and the 2014 resource columns.** §5 audited the *2024*
subclass progressions - and its finding was that every one of them had been
showing 2014 levels, which is precisely the argument for checking the 2014
levels too. All twelve SRD subclasses pass. So do the resource columns that
the app tracks as spendable pools: rages, ki, Action Surges, Indomitable,
sorcery points, Channel Divinity.

Two columns are deliberately unmapped, and both were findings against the
*test* rather than the app:

- `favored_enemies` is 2014's list of creature types. The app's row of the
  same name is the **2024** resource - free castings of Hunter's Mark - which
  is a different rule wearing the same label. Mapping them made a 2024-only
  row look like a missing 2014 one.
- `arcane_recovery_levels` counts slot levels recovered, not uses. The app
  tracked the one use a day, correctly, and left *how much* as the words
  "half your level rounded up" in a tooltip - so a 13th-level Wizard was
  handed the formula and left to run it at the table. `ClassResource` grows a
  `detail(classLevel)`, the sheet renders it beside the pip, and the audit
  pins it against the SRD's own column at every level.

**Still not verified:** everything 2024 outside the tables SRD 5.2 prints,
and the Artificer entirely. Said in Provenance rather than left to be assumed.

## 48. What a class is proficient in, and the crit that should have killed

Two more tables get a source, and a sweep through the rules the *engine*
applies rather than the tables it reads finds one live bug.

**Class proficiencies and skill lists.** The class check compared hit die,
saves and skill *count*; `armorProficiency`, `weaponProficiency` and the
skill *list* were compared against nothing. Those drive AC, the attack line,
half the feat prerequisites, and which skills the Builder offers - a class
with the wrong list is a Builder handing a Fighter Arcana, and no number
anywhere would have looked wrong. **All twelve classes pass.**

Getting the fixture right took three passes, and each failure is worth
keeping:

- The Fighter and Paladin are recorded as **"All armor"** rather than three
  rows, so a first pass had them proficient in none of it.
- Two classes phrase the skill choice as "Choose two **skills** from" and the
  rest as "Choose two from", which leaked the lead-in into the list.
- Anchoring on a few obvious skill names to find the skill sentence fails on
  the **Cleric**, whose list happens to contain none of them. The test is
  "names at least three of the eighteen skills", which every class's sentence
  passes and no instrument or tool choice does.

The Bard is the one class with no list to compare: the SRD says "choose any
three", so the fixture stores `null` and the audit reads that as
*unrestricted* rather than *unknown* - a different fact, and the app's
`ALL_SKILL_IDS` is what has to match it.

**The rules the engine runs, walked by hand.** Not everything has a fixture,
so these were read against the books:

- **Long rest** - restores hit dice up to half your total, minimum one;
  clears slots, pact slots, every resource, death saves and one level of
  exhaustion; keeps ammunition, conditions, the log and experience. Correct,
  and the exhaustion clause its comment promises is actually there.
- **Encumbrance** - capacity Strength × 15, encumbered at × 5, heavily at
  × 10. Correct.
- **Passive Perception and Investigation** - 10 + modifier, plus Observant.
  Correct; the situational ±5 for advantage is a DM's call rather than a
  sheet value.
- **Concentration** - Constitution, DC 10 or half the damage, and the battle
  screen rolls it rather than mentioning it.
- **The off-hand attack** - no ability modifier to damage without the
  Two-Weapon Fighting style, and it says so in a note rather than silently.
- **Starting equipment** - not audited, because it is *loaded from* the
  fixture rather than transcribed beside it. That is stronger provenance than
  a diff: there is nothing to drift.

**The bug.** A critical hit against a creature at 0 hit points is **two**
death save failures, not one. The app applied one, whatever landed.

That is not a rounding error - it decides the outcome. A downed character on
two failures dies to a crit and walks away from an ordinary hit, and the app
was quietly always choosing "walks away". `damage()` takes the crit now, and
the strike path tracks whether any attack in a volley crit, because a
Fighter's three attacks resolve as one damage write.

**Not verified, and not because nobody looked:** the DM's own hazards and
area effects call `damage()` without a crit flag, which is right - hazards do
not crit - but it does mean the rule is enforced on the attack path only. If
a future path can crit, it has to pass the flag; the parameter's default
being `false` makes forgetting silent, which is the one thing about this fix
worth watching.

## 49. Correction: the sources were there all along

§46 and §47 both said the feats and backgrounds audits were blocked. Both
were wrong, and the mistake is worth keeping because of its shape rather
than its size.

**The first error.** I checked `dnd5eapi/api/feats`, got one record
(Grappler), and concluded SRD 5.1 carries no feat list. That part is true.
What I then wrote is that the 2024 half needed Open5e - because I never
checked whether dnd5eapi had a 2024 namespace. It does:

    /api/2024/feats           17 records
    /api/2024/backgrounds      4 records

The unversioned paths alias to 2014, so `/api/feats` answers as
`/api/2014/feats` and says nothing whatever about 2024. One missing URL
segment, and a conclusion written into two shipped documents.

**The second error.** Open5e timed out on every request for the whole of
that session, so I recorded it "unreachable". It is not: it answers in
83-600 ms, and serves the same 17 feats and 4 backgrounds under
`document__key=srd-2024`. A transient outage written down as a property of
the source.

The two together are the same failure twice: a negative result from one
probe, promoted to a fact about the world. "I could not reach it" and "it is
not there" are different sentences, and only one of them belonged in a
roadmap.

**What the survey actually found.** Both APIs cover both editions, with one
gap each: dnd5eapi's 2024 namespace has no spells, and Open5e's SRD
documents are two of twenty-four - the rest are Kobold Press, Level Up A5e,
Tal'dorei and Black Flag, none of which this project takes. `document__key`
is a filter to pass every time, not a default. The table is in the roadmap
under **Where the data comes from**, with both traps written out.

**And the number that matters more than either.** The app ships **97 feats
and 29 backgrounds**. The SRD covers **17 and 4** under 2024, **1 and 1**
under 2014. So about eighty feats and twenty-five backgrounds have no
licensed source at all - the same position as the ~108 non-SRD subclasses,
and a much bigger fact than which API to call. Auditing these two tables
means verifying the SRD subset and labelling the remainder. It is a coverage
line under Provenance, not a box that will ever be ticked.

## 50. Feats and backgrounds, audited at last

The item §49 unblocked, built. Two fixtures, two checks, one real gap
filled, and a coverage figure that says out loud how much of these tables
can never be verified.

**The fixture spans both editions**, because the interesting fact is the
difference: SRD 5.1 carries one feat and one background, SRD 5.2 carries
seventeen and four, and the app ships seventy 2024 feats and sixteen 2024
backgrounds. One file, keyed by edition.

**Backgrounds passed outright.** All four - Acolyte, Criminal, Sage,
Soldier - agree on the three fields that move numbers under 2024: the
ability scores the +2/+1 can go to, the Origin feat granted at 1st level,
and the two skill proficiencies. That is the half of this item that was
argued for hardest ("a wrong row moves real numbers, not flavour") and it
turned out to be right already.

**Feats found two things.**

1. **Boon of the Night Spirit was missing.** The app carried nine epic
   boons; the SRD prints seven; the app had six of them plus three of its
   own. Being *longer* than the source is how this hid - nobody thinks to
   check a list of nine against a list of seven for something absent.
2. **Ability Score Improvement is listed as a feat by 2024**, and the app
   models it as what it has always been: the slots on `CharClass.asiLevels`,
   spendable on two points *or* a feat. Adding a row would put it in the
   feat list and in the slot it competes with, and a player could take it
   twice for one slot. Recorded in `EXPECTED` with that reasoning rather
   than "fixed".

**The coverage figures are pinned, and that is the point.** `{ feats: app
70, srd 17, covered 16 }` and `{ backgrounds: app 16, srd 4, covered 4 }`
sit in an assertion. A number that drifts on its own is the first sign of a
table leaving its source - and it earned that immediately, failing the
moment the new boon was added, then failing again in `readmeCounts` because
`docs/development.md` still said 69.

**What this item is, finally.** Not "the tables are verified" - fifty-four
of the app's seventy 2024 feats and twelve of its sixteen backgrounds are
2024 PHB content with no licensed source, the same position as the ~108
non-SRD subclasses. This audit verifies the SRD subset and **counts** the
remainder. Feats already render their source badge in the Builder, so the
labelling half was done in §9.1; what was missing was anyone checking the
part that could be checked.

**Wired, not filed.** The new boon is asserted through `featById` - the
ruleset-aware lookup the Builder actually uses - with its epic-boon category
and its level-19 prerequisite, and asserted *absent* under 2014, because a
2014 character being quietly handed an epic boon would be the obvious way to
get this wrong.

## 51. Exhaustion learns which edition it is in

The first of §50's survey findings, fixed. Also a flaky test file that had
been quietly devaluing every "gates green" in this log.

**The bug.** `EXHAUSTION_LEVELS` was a six-line array with no ruleset
dimension, so the 2014 ladder was applied to 2024 characters. SRD 5.2
replaced that ladder outright: every level is **−2 on all D20 tests and −5
feet of Speed**, cumulative, death at 6. A 2024 character was being told
"disadvantage on ability checks" at level 1 and having their speed halved at
2 - neither of which is their rule. Verified against
`/api/2024/conditions/exhaustion` rather than recalled.

This is the third instance of one pattern: **a 2014 rule applied to both
editions because the data had nowhere to say which edition it belonged to.**
§46 found it in Brutal Critical, §47 in the Artificer's casting, this in
exhaustion. Worth naming as a category - the next one will not be the last.

**The shape of the fix.** `engine/exhaustion.ts` answers the whole question
in one call: `exhaustionEffect(level, ruleset)` returns the d20 penalty, the
speed penalty, whether speed halves or stops, whether hit points halve,
whether it grants disadvantage, whether you are dead, and the lines to
render. Three places used to each remember one rung; now they all read this.

Wired, not filed - all four consumers moved:

- **The sheet** renders `exhaustionLines(level, ruleset)`, so a 2024 player
  reads their own rule.
- **Speed** goes through `speedUnderExhaustion(speed, level, ruleset)`, which
  is now a thin re-export over the new module.
- **Advantage** asks `exhaustionEffect(...).disadvantage`, which is true only
  under 2014. `Exchange` grew a `ruleset` for it, defaulting to 2014 so every
  existing caller keeps its behaviour.
- **The attack roll** subtracts the 2024 penalty from the bonus rather than
  the dice, and says so in the ruling notes. It has to be the bonus: a flat
  −2 is not disadvantage, and asking `circumstances` for it as well would
  apply it twice.

`data/conditions.ts` keeps a re-export, because a reader looking for
exhaustion looks there first.

**The flaky file.** While running the gates, `TableTab.test.tsx` failed - a
different test each time, about one run in three. Checked against stashed
pre-change code before blaming the change: **it flaked there too.** The cause
is `bestiaryReady()` using testing-library's default one-second `waitFor`
while the bestiary hydrates from `persist` and pulls a ~500 kB monster
fixture; comfortable alone, tight with eighty-five files in parallel.

Raised to five seconds, then four runs of the file and two full suites, all
green. Worth doing properly rather than re-running until it passed: a flaky
gate means every "tests green" in this history was two-thirds of a claim.

## 52. The gate is fixed, and it was not the helper

§51 raised one `waitFor` timeout, called the suite stable on the strength of
two green runs, and shipped. Five runs later it failed again. The fix was too
small and the evidence was thinner than the claim, in that order, and the
second is the worse of the two.

**Measured before touching anything.** Five full suites: green, green,
**fail**, green, one cut short. So roughly one run in four, still, after
§51's patch. "I ran it twice and it passed" is not a measurement of something
that fails a quarter of the time.

**The cause was never that call site.** testing-library's `asyncUtilTimeout`
defaults to one second and governs *every* async query - eight `waitFor`
calls across two files, every `findBy*`, and every `userEvent` interaction
that waits for a re-render. §51 patched the one helper that had been caught
in the act, which is chasing whichever test loses the race rather than fixing
the race.

**One lever.** `configure({ asyncUtilTimeout: 5000 })` in
`src/test/setup.ts`, and the per-call patch removed so there is a single
place that decides.

**Why this is a fix and not a mask.** Nothing is hidden underneath. The
bestiary is a deliberate dynamic import of a ~500 kB fixture through
`persist`; it is quick in a browser and slow only when vitest runs
eighty-five files in parallel on a shared box. One second was an arbitrary
default that happened to sit just above that load time on an idle machine and
just below it on a busy one. And the timeout is a **ceiling, not a delay** -
`waitFor` polls and returns the moment its assertion holds, so a green run
costs nothing and only a genuinely failing one pays the five seconds. No
assertion was weakened; no app code was touched.

**The result, and how much it is worth.** Six consecutive full-suite runs,
1899 tests, all green. Against a prior failure rate of roughly one in three
to one in four, six clean runs would happen by luck about nine to eighteen
percent of the time - so this is *strong evidence rather than proof*, and
what actually carries it is that the mechanism is understood and the fix
addresses it directly. Said plainly here because the temptation to write
"fixed, verified" over six green runs is exactly the temptation that made
§51 wrong.

**Checked and cleared while looking.** `encounter.test.ts` is the only other
file that names `Math.random`, and it is in a comment - its rolls run on a
seeded `always(10)`. No cross-file state leakage either: `setup.ts` already
resets `persist` and unmounts the tree after every test.

**What this changes retroactively.** Every "gates green" in this log from the
introduction of these component tests up to §51 was a two-thirds to
three-quarters claim rather than a whole one. None of the findings in §46-§51
rest on it - they are data audits and engine tests, which are deterministic -
but the phrase meant less than it read as, and now it means what it says.

---

## 55. Per-encounter recharge

`Recharge` had been `'short' | 'long'` since class resources became data, and
those two describe every published class. They are not enough to *fix*
anything, and the Warlock is the reason to want a third.

The Warlock's slots come back on a short rest. That sounds generous and means
the class's power level is set by how many short rests the table takes — a
number the player does not control and the DM rarely decides on purpose. With
no short rests in a day a Warlock casts like an Eldritch Knight; with two they
cast like a full caster. Nothing else in 5e swings that far on a scheduling
decision, and the discussion of it is old and settled
([EN World](https://www.enworld.org/threads/warlocks-pact-magic-and-a-proposal-now-updated.697474/)).

A per-encounter resource removes the variable: you have it at the start of
every fight, so the class is the same class in a six-room dungeon and in a
single set-piece.

**Where it lands.** `startOfEncounter` in `play.ts` is deliberately the
narrowest of the three restore functions — it touches `resourcesSpent` and
nothing else. A fight beginning is not a rest, and a character who walks into
round one at four hit points still has four hit points.

The battle screen presses it on the transition into round one — "was not
running, now is" — rather than on `round === 1`, which is true again on the
second fight of the evening and would have made the resource infinite.

**Both rests return it too**, and that is the part with a rule behind it:
anything you get back every fight you certainly have after an hour, and a
party that short-rests between two fights must not end up worse off than one
that walked straight into the second. Which is why the four call sites asking
`rechargeFor(...) === 'short'` are now one `restoredKeys` helper asking
`!== 'long'`. The old comparison became silently wrong the moment the union
grew, and it was spelled out in four separate places to be wrong in.

The sheet gains a **New fight** button, shown only to characters who have such
a resource. A sheet that says "each fight" and offers no way to start one
would be a rule the app states and cannot apply.

---

## 56. The subclass roster, levelled — and the switch that was never wired up

The ask: *"do the same so that the roster is flushed out with a balanced set
of choices. not one class having too many more subclasses."*

### The measurement, before anything was written

Under **2024** the roster was already flat. The Player's Handbook prints four
subclasses per class and the app carries exactly those four, so every 2024
character picked from the same size list.

Under **2014** it was not flat at all:

```
cleric 14 · wizard 13 · monk 10 · barbarian 9 · fighter 9 · paladin 9
rogue 9 · warlock 9 · bard 8 · ranger 8 · sorcerer 8 · druid 7 · artificer 4
```

A spread of ten. It is not a judgement about the classes — it is an accident
of publishing. The Cleric got a domain in nearly every book; the Artificer
arrived late in one. A player choosing a Druid or an Artificer was choosing
between a third as many things as the player beside them, for reasons that
have nothing to do with either class.

Published rows cannot be cut, so the only lever is the floor.

### The arithmetic, which is the whole design

Nineteen subclasses, and every row's `rulesets` tag chosen to hit two targets
at once:

- **2014** — no class below nine, the old median. The classes already at or
  above it are not inflated to chase the Cleric: the goal is that nobody is
  starved, not that everybody is identical.
- **2024** — every class gains exactly one, so flat-at-four becomes
  flat-at-five. Adding only where 2014 needed it would have broken the roster
  that was already balanced in order to fix the one that was not.

After:

```
2014  artificer 9 · barbarian 10 · bard 9 · cleric 15 · druid 9 · fighter 10
      monk 11 · paladin 10 · ranger 9 · rogue 10 · sorcerer 10 · warlock 10
      wizard 14
2024  five each, all twelve
```

Spread six where it was ten; floor nine where it was four. The Cleric and the
Wizard are still the tall ones and always will be — those are published rows.

`forge/forge.test.ts` measures both rosters rather than trusting the paragraph
above, including the *before* numbers with the switch off, so a later edit
cannot quietly claim an improvement it did not make.

### What they are, and what they are not

None is a reworded published subclass. §9 settled that: a table that wants the
Hexblade wants *the Hexblade*, and a renamed copy is both useless to them and
not ours to ship. Each fills ground the printed list leaves empty — a Fighter
who can actually hold a line, a Wild Shape that stays useful past tier two, a
Ranger who prepares the ground before the fight rather than naming a favoured
enemy at level one and hoping ([Mythcreants on the Ranger's
problem](https://mythcreants.com/blog/dd-5e-class-rework-ranger-part1/)). The
design note on each row says which hole it fills.

### The defect this found, which is the real story

§53 built the originals switch, gated all six catalogues, and tested the lot.
It never called `loadOriginals()` at boot.

So the setting existed, persisted correctly, and **could not be turned on from
the running app** — no matter what was in storage, every catalogue answered as
though it were off. There was also no control anywhere to set it with.

Every unit test passed throughout, and would have kept passing forever, because
they all set the flag directly through `withOriginalsForTests`. The accessors
consult module-level state during render rather than a hook, so nothing in the
React tree reads the store and nothing would ever have complained.

What caught it was the browser probe asking the built page for a Forge subclass
by name — and it only caught it on the *third* attempt, because the first two
assertions were worthless:

- `/Forge/` — satisfied by the app's own wordmark, "Forge&Fate".
- `/Forge original/` — satisfied by the **toggle's own label** once the toggle
  existed.
- `"Warden (Forge)"` — in the Fighter's subclass picker and nowhere else.

Only the third can be true unless the switch is read at boot, the rows are
folded into the class, the accessor lets them through, and the picker prints
the provenance. Two of those four were broken, and the two loose assertions
were green over both of them.

That is the same failure §53 was warned about in the standing instruction —
*wired in everywhere it needs to be, not in one spot being useless* — and it
was written by the section that quoted it. A probe that matches a substring is
not a probe; it is a spellcheck.

**The switch now has a control**, on the menu beside the theme, quiet when off
because off is the app's claim about itself. It reloads the page on change, and
that is not laziness: the accessors are read during render with nothing
subscribed, so a flip without a reload would leave every already-rendered
picker showing the old list until something unrelated re-rendered it. A page
that half-changed would be worse to ship than one that took a second.

### Cost

The `data` chunk grew ~21 kB (about 3 kB over the wire — the text is
repetitive and gzip knows it). Paid rather than made lazy, for a structural
reason: `classes.ts` folds the Forge rows in at module load because
`subclassesFor` is synchronous and called during render. Splitting them out
would mean the class list changing shape after first paint.

### Still open

The two **full original classes** — the Reckoner and the Harrier, in Warlock
and Ranger design space — are designed and not built. §55's per-encounter
recharge exists because the Reckoner needs it. The groundwork that landed here
is `CharClass.drawsSpellsFrom`, which lets a new class draw a published class's
spell list without touching several hundred spell rows, and the `listId` on
`CastingSource` that makes every "is this on your list?" test ask the right
question.

---

## 57. The door between the Builder and the fight

Reported: *"no easy way to bounce between builder and play. I see there is a
menu in play area but no menu button to go back to play"*.

Both halves are true, and the second is the sharper one. §35 gave the battle
screen a **Menu** command — one way out, to the hub — and gave the Builder and
the sheet a door to each other. It gave nothing a door to the fight. So the
route people actually walk during a session, Builder to battle and back, was
the only route in the app with a screen in the middle of it.

### Why §35 got it wrong, precisely

Its rule was: *the right side of the game bar holds the screen's own actions,
never global navigation*. That rule is correct and was applied one step too
widely. Builder, sheet and battle are not three destinations you navigate
between — they are **one character seen three ways**. Sending someone through
the hub to get from one to another is the two-navigation-systems problem §35
existed to delete, wearing a different hat.

The Builder⇄sheet pair already had its doors, and the reasoning written beside
them at the time was *"the pair people flip between, so each carries a door to
the other rather than a trip through the menu"*. That reasoning was right and
simply stopped one screen short.

### What landed

Three screens, doors between all of them, and nothing else changed:

| From | Offers |
|---|---|
| Builder | Character sheet → · Battle → |
| Sheet | ← Edit in Builder · Battle → |
| Battle | Sheet · Builder · Menu |

The battle's three sit at the end of its command bar, dashed and unfilled and
pushed right by an auto margin, so they read as a different kind of control
from the drawers beside them — a drawer puts something over the board; these
leave it. Nobody should click **Menu** reaching for **Terrain**.

Every one of them keeps the fight. The encounter lives on the roster, so
coming back finds the same round, the same initiative and the same hit points.

The rule survives intact: a screen offers its **neighbours**, not the whole
map. Dungeons, Characters, Campaign and Species still carry only their own
actions, because nobody flips between those mid-fight.

### The probe, and what it had to be careful about

`run57.mjs` walks the whole trip in both themes and presses buttons rather
than asserting about them. The distinction matters here more than usual:
every one of these screens was already *reachable* before this section — the
complaint was never "I cannot get there", it was "it takes a detour". A test
that checked reachability would have been green over the entire defect. So
each hop asserts it is **one press from the screen you are on**, and the last
check confirms the wordmark still reaches the hub — the doors are between
neighbours, not a second navigation system growing back.

---

## 58. Four classes of our own

The ask: *"now build the reckoner and harrier, as well as other original
classes to help fill the missing roster."*

§56 levelled the subclass roster and left the class list alone. That was the
right order and half the job: the class list has holes too, and they are not
holes of count — thirteen is plenty — but of design space the published
thirteen leave empty or handle badly enough that the argument never stops.

### The four, and why each one

**The Reckoner** — the Warlock's recovery clock. Pact Magic comes back on a
short rest, so the class's power level is set by how many short rests the
table takes: none in a day and a Warlock casts like an Eldritch Knight, two and
they cast like a full caster. Nothing else in 5e swings that far on a
scheduling decision. The Reckoner's currency comes back at the **start of every
fight**, which is why §54 taught the engine a third kind of recharge before
this section existed. It is a half caster on Charisma rather than a pact
caster, deliberately: inheriting Pact Magic would have been the bug with a new
name on it. The ceiling is kept — half-caster slots stop at 5th level, exactly
where Pact Magic does — and the clock is not.

**The Harrier** — Favored Enemy. It asks a 1st-level character to guess what
the campaign is about, gives no combat benefit when the guess is right, and has
been reworked three times without being fixed
([Mythcreants](https://mythcreants.com/blog/dd-5e-class-rework-ranger-part1/)).
The Harrier names its quarry *in the fight*, renames it every fight, and the
naming does something.

**The Marshal** — the commander. 4e had the Warlord and 5e never replaced it:
the Battle Master gestures at it with a handful of dice, and every other way to
help an ally in this game is a spell. It is missing because it is hard to
balance, not because nobody wants it.

**The Adept** — psionics. Wizards of the Coast attempted a psionic class at
least four times and shipped none, settling for subclasses that borrow the
flavour and none of the chassis. The Adept spends dice, has no spell list,
prepares nothing, and cannot be counterspelled.

### The balance gate, which changed the design twice

`forge/balance.test.ts` builds every class at levels 5, 11 and 17 in both
rulesets — same point buy, same equipment logic, its first subclass — and
measures the band the *published* classes occupy. Every Forge class has to sit
inside it, and none may top it.

The band is **measured at run time rather than pinned**. A pinned number goes
stale the moment `computeDpr` changes and then the test passes for the wrong
reason; this one moves with the model.

It caught two things, and both were real:

1. **The Harrier came out above every published class at 5th under 2024.** A
   once-per-turn rider bolted onto a class that already swings twice: second
   attacks and flat riders multiply, they do not add. Its steps moved to 7, 13
   and 19.
2. **The Adept edged past the Fighter at 11th**, by a tenth of a point — still
   outside the band, still a fail, and the right call. One attack a turn means
   a step of the rider is worth more there than on a class with Extra Attack.
   Its middle steps moved later.

The final numbers, sustained damage, 2014 (`*` = ours):

```
L5   Barbarian 15.1 · Fighter 12.7 · Paladin 12.7 · *Marshal 12.7 · Rogue 11.6
     *Reckoner 10.6 · *Harrier 10.6 · *Adept 9.3 · Ranger 7.6
L11  Fighter 17.5 · Rogue 17 · Barbarian 15 · *Adept 14.6 · *Harrier 12.6
     *Reckoner 12.5 · Paladin 11.7 · *Marshal 11.7 · Ranger 7
L17  Rogue 25.2 · Fighter 19 · *Adept 18.8 · Barbarian 17.5 · *Harrier 16.5
     *Reckoner 16.4 · Paladin 12.7 · *Marshal 12.7 · Ranger 7.6
```

**One fixture bug found on the way.** The band's floor was zero, because the
fixture arms each class from `defaultWeaponStyle` and a Wizard's is `'spell'` —
no weapon in hand, casting branch, no spells recorded, zero. That is the
fixture being silent about casters, not the model saying a Wizard deals no
damage, and a floor of zero is a floor nothing can fall through. Zeroes are
dropped now, and the band starts at a real number.

**What the gate cannot see, said out loud.** The Marshal's whole output is
other people's turns — an ally attacking off a Field Order does that ally's
damage on that ally's sheet — so it sits at the bottom of the band by
construction and its class note says the number understates it badly. No damage
model can price a granted attack. Inventing a rider so the number looked right
would have been worse than saying so.

### Two engine additions, and one refusal

`CharClass.oncePerTurn` makes the Sneak Attack shape data. It was about to
become the fourth hand-written `klass.id` branch in `dpr.ts` after Sneak
Attack, Rage and Divine Smite — and the published three **stay where they
are**, because each carries a condition this cannot express (finesse and an
ally, Strength and melee, a spent slot). Bending three correct implementations
around a fourth's convenience is not a refactor.

`CharClass.drawsSpellsFrom` lets a class borrow a published spell list. Every
spell carries its own `classes` array, which is the right shape for thirteen
classes and the wrong one for a fourteenth: adding one meant touching several
hundred spell rows for a fact that is one sentence written once. `CastingSource`
gained `listId` so every "is this on your list?" test asks the borrowed list
while `learnedFrom` still records the class — which is what decides the DC.

### Starting equipment, and why this is the one place the rule bends

`startingEquipment.ts` is a *verified* table diffed against the SRD, and there
is no source to diff four invented classes against. They could have shipped
with none, the way the Artificer does.

That would have been the wrong lesson to copy. The Artificer's kit exists in a
book this project cannot read, and writing one would be putting words in the
publisher's mouth. There is no book here, so there is nobody to misquote — and
a class that cannot tell a 1st-level player what they are holding is half a
class. The kits are held in `forge/classes.ts`, beside the classes, rather than
mixed into a table whose whole value is that everything in it was checked.

### What the tests had assumed

Four failed the moment a fourteenth class existed, and each was assuming
"thirteen" without saying so: the SRD feature audit, the starting-equipment
coverage check, the README counts, and §56's own roster spread — which counted
over the raw `CLASSES` list and so reported Forge classes as having zero
subclasses when the switch was off. All four now filter on `source` or count
through `classesFor`, which means a fifth class would be handled automatically
and a *published* class could never be excluded by accident.

The species × class matrix had the same shape of bug in the UI: it walked
`CLASSES` directly, so it printed an Artificer column under 2024 — a class that
does not exist there — and, once there were Forge classes, four more columns to
someone who had never turned them on.

### Cost

The `data` chunk went 530 → 575 kB, about 8 kB over the wire. Paid rather than
made lazy for the same structural reason as §56: `classes.ts` folds the rows in
at module load because `subclassesFor` is synchronous and called during render.
The budget file now carries a note saying that if this is raised a *third*
time, the reasoning should be re-examined rather than repeated — a lazily
loaded content pack behind the switch is the right answer at some size.

---

## 59. The wiring audit, and two defects older than the thing that exposed them

Asked what else needed wiring up, I built each of the four classes at level 8
in both rulesets and traced every table a class touches. Four gaps, in the
order they mattered.

### 59.1 The 2024 fighting style went nowhere

2024 turned fighting styles into feats, so every row in `classOptions.ts` is
tagged `['2014']`. The class **feature** that grants the slot did not move. So
`optionGroups` reported a slot to fill and `optionsFor` had nothing to fill it
from, and the Builder rendered, verbatim:

```
fighting styles
0 of 1 chosen · 1 to choose
nothing chosen yet
```

I found it looking at the Marshal. It was never a Marshal bug — the 2024
Fighter, Paladin and Ranger had it too, and had had it since the app grew a
2024 mode.

The quieter half was worse. Because the styles are feats, they were in the
**ability score improvement** list: a 2024 Fighter 5 could spend an improvement
on Archery, which the class hands over free at 1st level. Four were eligible
when measured.

`optionsFor('fighting-style', '2024')` now projects the feat rows into the
option shape — one place each style is written down, and the ids match across
editions exactly as the file's own comment had promised for months.
`allowedInSlot` refuses them as improvement picks.

**A test asserted the broken half.** It read *"keeps 2014 fighting styles out of
2024, where they are feats instead"* and asserted the 2024 list was empty. Both
halves of that title are true and the conclusion was wrong. A test can enshrine
a defect as neatly as it can catch one, and this one had. It is rewritten with
that said out loud, because the next person to read it deserves to know the
assertion was once the bug.

### 59.2 The matrix knew nothing about four classes

`needsFor` was seven hardcoded lists of published class ids plus two fields
derived from the class record. Invisible while thirteen classes was all there
was. The moment the app had four of its own they came back `featHungry` and
`frail` and **false for everything else** — so the species × class matrix and
the feat scorer were rating them on two bits of information.

The symptom was visible and silly: the recommender's top feat for a
Dexterity-and-bows Harrier, and for an unarmoured Intelligence Adept, was
**Great Weapon Master**.

Fixed by deriving rather than by adding four ids to seven lists, which is the
same mistake with a longer runway and a fifth class waiting to repeat it. The
lists stay authoritative for the classes they were written about — they
disagree with the derivation on purpose in places, the Druid curated as
stealthy for Wild Shape rather than its skill list, the Rogue as social for
Expertise rather than its ability priorities — and anything else reads its own
record.

**The sweep found a published class with the same problem.** The **Artificer**
appears in none of the seven lists. It arrived after they were written and
nobody added it, so it has been rated on hit die and casting type alone for as
long as it has been in this app. It derives now, which gives it
`weaponStarved` — true, simple weapons only — and its species matrix scores
move because they were wrong.

### 59.3 The feat catalogue had nothing behind the switch

§53 gated `featsFor` along with five other catalogues. §56 and §58 filled two
of them. This one was empty: the gate worked perfectly on nothing, which is the
quietest kind of unfinished, and it was part of the original ask.

Eight feats, each naming a gap rather than reskinning a published one:

- **Nothing in 5e makes healing better.** Healer works off a kit, Inspiring
  Leader hands out temporary hit points; no feat improves the spells a healer
  actually spends their turns on. → *Field Medic*
- **Nothing lets you help an ally's saving throw.** Lucky rerolls your own,
  Bless is a spell, Aura of Protection is a class feature. → *Standing Order*
- **The reaction is the least-used economy in the game** and no feat gives you
  another. → *Quick to Answer*
- **Nothing rewards standing still.** Every mobility feat pays you to move. →
  *Set*
- **Knowledge skills do nothing in combat.** → *Field Analysis*
- **Concentration has advantage and proficiency and no floor.** → *Unbroken
  Focus*
- **The exploration pillar has no feats with teeth.** → *Trailwise*
- **Breaking enemy concentration means Counterspell or nothing.** → *Disruptor*

`forge/feats.test.ts` sizes them against the published catalogue's own
distribution rather than a typed constant, and checks the floor as well as the
ceiling: a feat scored so low the recommender never surfaces it is content
nobody will see, which is a quieter waste than an overtuned one.

### 59.4 Two decisions the casters were making by omission

Neither threw. Both were the app answering a question nobody had asked, the way
a missing table always answers: with zero.

**The Reckoner had no cantrips.** It draws the Warlock list, a large share of
whose early usefulness *is* cantrips — so a 1st-level Reckoner held two spells,
two slots and a rapier, with a third of its own list unreachable. It gets the
Warlock's column. This is not a free upgrade: Agonizing Blast is an invocation
and the Reckoner has none, so Eldritch Blast carries no Charisma — about 6.6
damage a round at 5th against the class's own 10.6 with a weapon and a
Reckoning die. A fallback at range, not a replacement.

**The Harrier gets none**, and that is the same reasoning reaching the opposite
answer: the Ranger list has no cantrips in either edition, so a count would be
a column with nothing to spend it on.

**Neither prepared under 2024.** Every published caster in that edition
prepares from a printed column and can swap on a long rest; without a
`PREPARED_2024` row these two knew a fixed list — the app playing 2014 rules
under a 2024 heading. Both have one now, holding **their own** 2014 counts
rather than the borrowed class's: `drawsSpellsFrom` borrows *which* spells
exist, not how many you hold, and taking the Warlock's or the Ranger's column
would have handed a half caster several more spells in one edition than the
other for no reason except which table was nearest.

### What the audit cleared

Worth recording so the list above is not read as everything being broken.
Verified working before any of this: share links round-trip **with the switch
off** (an Adept token decodes with class and subclass intact, which was the
data-loss risk), the sheet renders `Commands EACH FIGHT 3/3` with its New fight
button, and `analyze`, `recommendNext` and `planProgression` all produce
sensible output for all four.

### 59.5 The bundle budget was a change detector wearing a limit's name

Asked why the `data` budget was 580 kB, and why there was a constraint at all.
The first half has no good answer and the second half does.

**Why 580.** Nothing principled. The file said so itself — *"the current sizes
plus a little headroom, not aspirations"* — and it had ratcheted 500 → 530 →
575 → 580, every raise reactive, every one because content grew and the number
was in the way. By the last of them:

```
data chunk: 579,966 bytes | budget 580,000 | headroom 34 bytes
```

Thirty-four bytes, set in the same commit as a note lecturing the next reader
about not nudging the number. The next sentence written into a class note
would have failed the build.

It was never defending a measurable target either. First paint is ~237 kB
gzipped across `data`, `vendor` and `index`, on a PWA whose service worker
precaches — repeat visits are free. No part of 580 kB was a performance
decision.

**Why the constraint at all.** The chunking, not the size. `vite.config.ts`
keeps two fixtures out of `data` because both are dynamically imported and most
visitors fetch neither:

```
srd-2014-text.json      ~537 kB   rules descriptions
srd-2014-monsters.json  ~519 kB   stat blocks
```

`data` is downloaded by every visitor on first paint. If that exclusion is lost
— or somebody adds a *static* import of a heavy fixture from a data file — half
a megabyte moves in front of everyone and **nothing visibly breaks**. No test
fails, no page looks wrong. That is the regression worth a build gate.

**What changed.** `data` gets a ceiling of 1 MB, roughly the size of either
fixture, so it fires on "half a megabyte moved" and stays quiet on "somebody
wrote three more sentences". The two lazy chunks gain a **floor**: a fixture can
only leave one of them by going somewhere, and the only somewhere is `data`.
Whether it takes the whole chunk or most of it, the floor catches it.

That is the invariant checked as itself, rather than proxied by a number that
gets edited whenever it becomes inconvenient.

**Verified by breaking it.** The floor was proved by truncating the monsters
chunk to 26 bytes in a copy of `dist` and running the script:

```
srd-2014-monsters: 0.0 kB is below its 390.6 kB floor - its fixture has left
this chunk, almost certainly into `data`, where every visitor pays for it
```

A guard nobody has watched fire is a comment.

**The failure message changed too.** It used to open *"Raise the budget in
scripts/bundle-budget.mjs if the growth is real"* — advice that was taken every
single time, which is most of how the ratchet happened. It now says the
ceilings are alarms rather than diets, points at `manualChunks` and at static
imports, and asks for a commit that says what moved before any number is
touched.

## 60. The condition text learns which edition it is in

*"do the 2024 condition text."* The last unticked rules item that was not
blocked on licensing.

**The bug, and it is the same bug.** `Condition` had one `summary` and no
ruleset dimension, so every screen that shows a condition - the sheet's
fourteen switches and the paragraph under the exhaustion track, the play
card's chips, the Table's chips - showed 2014 wording to a 2024 character.

That is the **fourth** time: §46 in Brutal Critical, §47 in Artificer
casting, §51 in exhaustion, this in the conditions. Same shape every time -
*a rule with nowhere to say which edition it belongs to*. It is the most
common defect in this codebase, and the reason is structural rather than
careless: the app was built as a 2014 tool and 2024 was added as a
dimension, so anything written before that date defaults to 2014 by being
silent about it.

**My first answer was reached by a broken method, and it happened to be
right.** The initial diff pulled both editions from the SRD and compared
`desc` on each. 2014 returns `desc` (an array of paragraphs); 2024 returns
`description` (a string). So I compared real text against `undefined` for
fourteen records and got "all fourteen changed" for free — a result that
looks like a finding and is actually an empty comparison. Redone correctly,
all fourteen *do* differ, which is exactly the kind of agreement that stops
somebody checking. Recorded here and in the test file's doc comment for that
reason.

**Why the diff cannot answer the question anyway.** 2024 rewrote the
*format*: every condition now opens "While you have the X condition..." with
a bolded heading per clause. Fourteen textual differences therefore report
where about five rules moved. Read rather than diffed:

- **Grappled** — disadvantage on attacks against anyone but the grappler,
  and the grappler drags you at one extra foot per foot. The 2014 "ends if
  the grappler is incapacitated" line is gone from the condition itself.
- **Incapacitated** — now also costs your Bonus Action, breaks
  Concentration, stops you speaking, and gives **disadvantage on
  Initiative**.
- **Invisible** — rebuilt around being *concealed* rather than heavily
  obscured, gains **advantage on Initiative**, and you lose the attack
  benefits against anything that can somehow see you.
- **Prone** — standing costs half your Speed rounded down, and you cannot
  stand at all at Speed 0.
- **Unconscious** — you remain Prone when it ends.

Paralyzed, petrified and stunned were restated rather than changed, and get
a 2024 line because the restatement is what a player at a 2024 table is
looking for. Blinded, charmed, deafened, frightened, poisoned and restrained
get none, and **the absence is the claim**: no `summaryIn2024` means the
rule did not change.

**The fix.** `summaryIn2024?: string` on `Condition`, and one
`conditionText(condition, ruleset)` that every call site goes through —
rather than `c.summaryIn2024 ?? c.summary` written out at each of the five,
which is precisely how the fifth gets added by somebody else on a different
day and is wrong.

**Testing a claim a diff cannot make.** `srdAudit.test.ts` gained a
`RESTS_ON` map: each 2024 line names the keyword of the SRD 5.2 clause it
depends on, and the test asserts that clause is present in the fixture. A
prose diff can only say "these strings differ"; this asks "is the rule I
wrote down actually in the source", which is the question. `srd-conditions`
joins the audited fixtures, generated by a new `conditions()` in
`scripts/audit/refresh.mjs` carrying both editions side by side.

**The one that was beyond scope, fixed anyway.** `TableTab`'s `rulesetOf`
fell back to `'2014'` for monsters. That is the same defect one layer down
and it is **mechanical, not cosmetic**: monsters at a 2024 table were
running the 2014 exhaustion ladder. It now falls back to the table's own
ruleset. Called out rather than slipped in, because a fix outside the stated
scope should be visible in the log — but leaving a known wrong rule in place
to keep a section tidy is not a trade worth making. `ruleset: string` on
`TableTab` became `Ruleset` in the same pass; `string` is how a fallback
like that survives review.

**Gates.** 1937 tests across 90 files, `tsc -b`, `oxlint`, `npm run build`
with all chunks in budget. `run60.mjs` presses the sheet at 1360 in both
themes under both rulesets — 36 assertions, each naming a phrase that exists
in exactly one edition's wording and checking it positively for its own
edition and negatively for the other, because "the tooltip has words in it"
passes no matter how broken the wiring is.

## 61. The hygiene pass

*"let's do some code hygiene."* Four reviewers were run over everything
unmerged against main - one each for reuse, simplification, efficiency and
altitude - and their findings deduplicated and applied. No behaviour was
meant to change except where a finding was itself a rule wired to the wrong
depth; those are named below, because a hygiene pass that quietly changes
rules is worse than none.

**The pattern the altitude review kept finding** is the codebase's own:
facts spelled out where they are used instead of on the record they are
about.

- The five "includes incapacitated" ids were listed in **three** engine
  files - dodge ending, grapple releasing, movement stopping. They are now
  two flags on the `Condition` records (`incapacitates`, `stopsMovement`),
  with `INCAPACITATING` and `SPEED_ZERO` derived beside the data.
- Bardic Inspiration's level-5 recharge upgrade was an id check inside
  `rechargeFor`. It is now `rechargeFrom` on the resource record, read
  generically.
- `bestClassesFor` ranked over raw `CLASSES` while its sibling
  `bestRacesFor` asked `racesFor` - so with the originals switch off a Forge
  class could top the "best classes for this species" list, and under 2024
  the Artificer could. It now iterates `classesFor(ruleset)`, and the call
  site's count-as-limit hack is gone. **This changes what the Species tab
  offers**, to what it always claimed to offer.
- `sizeOf` said every character was Medium while §39 built two size rules on
  top of it. It now reads `ctx.race.size`, so **a halfling can no longer
  grapple a Large monster**, which is the rule.
- `grappled` joined `CONDITIONS_WITH_A_SOURCE`: the engine read
  `conditionSources.grappled` for the escape and the release sweep, but a DM
  who ticked Grappled by hand had no selector to name the grappler - a
  speed-0 condition nothing could ever end.

**Reuse.** `light.ts` had re-implemented the app's one distance rule
(`distanceBetween` in encounter.ts) under a third name; deleted, along with
its `darker` helper that nothing but its own test consumed. `topSlotLevel`
re-derived `spellcasting.highestLevel` and stayed correct only by matching
logic; deleted. The audit script's `ABILITY_BY_CODE` was a byte-for-byte
copy of its own `ABILITY`; deleted. The monster passive-Perception fallback
existed twice in TableTab; once now.

**Simplification.** `holdOn`/`letGo` were mirror copies and are one
`setHeld`. `HeldResource` carries its `classLevel`, so the three identical
`levelOf` lambdas at the call sites are gone and `restoredKeys`/`rechargeFor`
lost a parameter. The two Forge subclass files shared their row shape and
grouping through a new `forge/rows.ts` instead of pasting it.
`FORGE_CLASS_FEATURES` is typed by its four keys at the definition, killing
a cast that would have hidden a typo. Sundry: a side-effecting `.find`
predicate made pure, four inline `import('./engine/light')` types became one
import, a stranded comment moved to the call it documents, a double feat
lookup in `illegalFeats` became single.

**Efficiency.** The movement wash rebuilt the mover's condition record per
washed square; hoisted. The srdAudit slot tests ran `deriveBuild` three
times over the same ~160 rows; memoized. The condition fixture fetch ran
its fourteen pairs sequentially; parallel now, as is the two-edition feat
fetch.

**The one deliberately partial fix.** Character darkvision is scraped out
of trait display text (`feetIn('Darkvision 60 ft.')`), and the altitude
review is right that a structured field is the real answer - but that is a
migration across the whole species table, not a hygiene edit. Instead the
scrape got a tripwire: a test that walks every darkvision-tagged trait and
fails loudly if any stops yielding a range. The test's comment names the
deeper fix so the migration has a trailhead.

**Test hygiene.** TableTab's suites held twelve byte-identical copies of the
map-box stub, three of `goblinOf`, eight of `logOf` - the file's own
comments record them breaking together on a drawer rename. One module-scope
copy of each now. The near-identical `brawl` flows across suites were left
alone: each differs subtly in what it stages, and consolidating them risks
weakening exactly what each suite means to pin.

**Gates.** 1936 tests / 90 files (one deleted with `darker`, one moved with
the exhaustion wrapper, one added as the darkvision tripwire), tsc, oxlint,
build in budget, and both standing probes - the Forge classes and the
per-edition condition text - green against the rebuilt app.

## 62. 2014 starting wealth: the rule without the table

*"do the 2014 starting wealth."* The roadmap line carried an instruction —
check `/api/2014/classes/{id}` before assuming the table is absent — and the
first work here was doing exactly that rather than trusting the note.

**The table is not in the SRD.** Checked four ways, none of them recalled:

```
/api/2014/classes/fighter    no wealth field of any kind
/api/2014/rule-sections      no starting-wealth or equipment entry
srd-2014-text.json           no "starting wealth", no "forgo", no gold dice
open5e Equipment sections    coins, expenses, packs, gear — none of it
```

Starting Wealth by Class lives in the Player's Handbook. That makes it the
same shape as the DMG's encounter thresholds, which §42 declined to retype,
and this project has no better claim to one than the other. **Precedent is
the point:** a table of numbers from an unlicensed book was ruled off-limits
once, and a second ruling that went the other way would mean the first was
about convenience rather than principle.

**So the app models the rule and asks for the number.** A 2014 first-level
character now gets a "forgo the kit and buy your own gear" control:
`takeStartingCoin(build, gp)` clears armor, weapons and gear, puts the amount
in the purse, and the SRD equipment tables the app already ships — with
prices, in a panel that already edits coins — are what it is spent on.
Nothing is invented, and nothing is missing but a die roll the app was never
allowed to print. The panel says that in as many words, because a player who
knows why can get on with it and a player who does not would assume the
option had simply been forgotten.

**2024 does not get the control, and that is a design decision rather than an
oversight.** All twelve of its SRD classes print a coin alternative *inside*
the equipment choice — the Fighter's "or 155 GP" is already a radio button
with the book's own number on it, and `applyStartingEquipment` has handed it
over since §97. A free-hand field there would let somebody start with gold
2024 does not grant them. `startingEquipment.test.ts` pins the split in both
directions: every 2024 class carries coin, no 2014 class does. If an SRD
refresh ever moves that, the test fires rather than letting the free-hand
path quietly become the wrong answer.

**Guarding the purse.** The field is a number input, and an emptied number
input yields `NaN`. `NaN` gold would land in `build.coins.gp` and poison
every total downstream of it with nothing looking wrong, so the engine floors
and clamps rather than trusting its caller — tested with `NaN`, a negative
and a fraction.

**Two things I got wrong on the way**, both caught by the gates rather than
by care: the component test asserted the 2024 Fighter offers "170 gp", which
is my sum of its three options and appears nowhere — the coin-only option is
155; and the same assertion then matched twice, because the group's legend
quotes the whole sentence including the number, so it is matched exactly now.
The probe made the same class of mistake in reverse and was fixed the same
way: it started from the example character, which is level 5, and the
starting-equipment panel only renders at 1st — it would have reported a
missing panel that was the probe's own fault.

**Gates.** 1946 tests / 90 files, tsc, oxlint, build in budget. `run62.mjs`
presses it at 1360 in both themes under both rulesets: 2014 types an amount
and reads it back off the **character sheet's purse**, which is downstream of
the engine and the save rather than of the button; 2024 asserts the field is
absent and the SRD's own coin option still offered. The control got its own
`.start-coin` rather than borrowing `.row` — whose `> *` rule stretches a
three-digit field across the panel — and `.hud-rounds`, which belongs to the
battle HUD.

## 63. Darkvision, wired from everywhere — and the dark it cannot beat

*"work on getting Darkvision 100% wired up. Also ensure that magical darkness
is respected unless a feat states otherwise."*

The audit came first, and it split the ask cleanly: everything *downstream*
of darkvision was already sound — the fog, the spotting checks and the attack
odds all consult one pair of eyes and one light level — and everything
*upstream* was wrong. Darkvision had exactly one source and read its range
out of a display string; magical darkness did not exist in the model at all.

**The scrape, and what it was hiding.** §61's review flagged this line as the
same defect the damage model had when it matched the string "Action Surge":

```ts
traits.filter((t) => t.tags?.includes('darkvision'))
      .reduce((most, t) => Math.max(most, feetIn(t.name) || feetIn(t.text)), 0)
```

That is fragile — reword a trait and the species goes blind, silently. But
the bigger problem was that it was the *only* source. A Twilight Cleric with
300 feet of Eyes of Night, a Shadow Sorcerer with 120, a Gloom Stalker, a
character wearing Goggles of Night, and a Warlock with Devil's Sight were all
as blind in a dark corridor as a human.

**The fix is one shape carried by five kinds of record.** `SightGrant` sits
on species traits, class and subclass features, invocations, feats and worn
item effects; `engine/senses.ts` gathers and resolves them. A new source is a
line of data rather than a branch — §61's lesson, applied before the fact
instead of after.

The resolution has one real subtlety, and it is worth the field it cost.
Goggles of Night and Umbral Sight both say *"60 feet, or N feet further if
you already have it"*, which a best-wins resolver gets wrong in both
directions: a human Gloom Stalker should get 60 and a drow one 150. So
`extendsBy` exists, and two extending grants deliberately do not compound —
each says "from another source", and reading that as "from each other" is a
table ruling.

**What the data does *not* claim.** Seven features in the file mention
darkvision and only three grant it: Shadow Arts *casts* the spell for ki,
Visage of the Astral Self lasts only while summoned, and The Third Eye and
Transmuter's Stone each offer it as one option among several that the build
model does not record. Tagging all seven would have handed a Monk a permanent
sense they have to pay for. The four absences are a claim, in the same way a
missing `summaryIn2024` is, and the tests pin two of them — verified
non-vacuous by printing the features, since a test asserting *absence* passes
just as happily against a typo'd subclass id.

**Magical darkness is a fourth light level, not a darker third.** Two
sentences of the spell make that necessary: "a creature with darkvision can't
see through this darkness, and nonmagical light can't illuminate it." The
second is why `lightAt` runs darkness as a *second pass* — a torch inside the
sphere would otherwise win on brightness, which is precisely what the spell
forbids. Held apart, a torch in a Darkness lights nothing, which is the rule
and the reason the spell is worth a slot.

Modelled as a light source rather than a zone, and the reason is `carriedBy`:
Darkness is routinely cast on a held object, and a zone sits at a fixed
square. In the light model a carried Darkness walks with its bearer through
the same `placeLights` a torch uses — the payoff that made the placement
choice more than a preference.

**"Unless a feat states otherwise" is generic.** `Eyes.magicalSight` is a
range, fed by any record carrying `sight.magical`. Devil's Sight is the SRD's
only example and it is an invocation rather than a feat — but `Feat` carries
the field regardless, because the rule the ask names is "something says
otherwise", and when something does it should be data.

**Recorded rather than guessed**, each stated where it is decided: a
monster's devil's sight has no structured home on a stat block and stays the
DM's ruling; the 2024 lineage whose trait is "darkvision *or* initiative" is
recorded as the darkvision half, since the build model has nowhere to store
the choice; and Daylight dispelling a lower-level Darkness is a
spell-versus-spell interaction this layer cannot see, so it stays one click.

**Two mistakes the gates caught.** The first sweep gave structured ranges to
24 traits and missed twelve — the entire 2024 species file is a separate
module, and the new test fired on exactly that. And giving Goggles of Night a
computed effect moved a README count from 88 to 89, which `readmeCounts`
caught; the count is now right.

**Gates.** 1976 tests / 91 files, tsc, oxlint, build in budget. `run63.mjs`
at 1360 in both themes places the sphere and counts `.dmap-gloom` elements by
class — 49 squares, which is a 7×7 block and exactly a 15-foot Chebyshev
radius — proves it draws as magical rather than ordinary dark, then drops a
torch inside it and asserts the count does not move.

## 64. V, S, M — the three letters, and what each of them costs

*"now do spell components V/S/M"*

Every spell in the app printed a level, a school, a range and a duration, and
nothing about what casting one *takes*. The roadmap line called that
"unmodelled rather than decided against", which is the distinction this list
exists to keep.

**This one is data, and that is the whole difference from §62.** Starting
wealth had to be modelled without its table because the numbers are Player's
Handbook content. Components are not: `/api/2014/spells` carries `components`
and `material` on every record, so the refresh script now pulls both, all 319
spells were generated from the fixture, and `srdAudit.test.ts` diffs them on
every run. Nothing here was typed from memory. The distribution — 174 V/S/M,
105 V/S, 26 V, 7 M/V, 4 S, 3 M/S, and 184 with material text — is a fact
about the SRD rather than a summary of my typing.

**Three rules a tool can check, and two it must not.** Verbal needs a voice.
Somatic needs a free hand, and War Caster removes exactly that restriction
and no other. Material needs a hand too — and the SRD is explicit that *the
same* hand serves both, which is why `castingBlocks` treats a full pair of
hands as one problem with two possible causes rather than two problems.
Subtle Spell answers both of the components a body performs. What it does not
decide: whether a holy symbol emblazoned on a shield frees that hand, and
whether a costly material is actually in the pouch. Both are stated in the
result rather than ruled on, because a tool that quietly rules on either is
worse than one that says "ask".

**Silence is what makes the V mean anything.** A verbal component is free at
every table until something takes the voice away, so the rule needed a way to
be triggered: `ZoneEffect.silences` and a Silence preset. Place it on the
board, stand a caster in it, and the tray disables their verbal spells with
the reason in the tooltip. Without that the V column would have been
decoration.

**The default weapon that made every wizard mute.** The first version read
what a caster was holding from `ctx.loadouts`, and the component rule fired
for *every* empty-handed caster. `loadouts` supplies a **default Greatsword**
to characters with no weapon recorded, so the damage model always has
something to swing — a stand-in for "we do not know", not a claim about what
is in their hands. `handsOf(build)` now reads the recorded ids only, and the
reason is a comment on the function rather than a thing to rediscover.

**And the test that had quietly stopped testing anything.** The shared
`wizard()` factory inherits `emptyBuild()`, which records a greatsword —
it is the example fighter. So the new rule disabled the spell buttons in
`ActionTray.test.tsx`, and one pre-existing test named "casts cantrips"
turned out to be **vacuous**: clicking a disabled button does nothing and
throws nothing, so it had been passing on an absence. Fixed by giving the
suite an `openHanded()` caster and restoring each test's intent, rather than
weakening the assertion to make the red go away. Third time this project has
found a test passing for no reason; the pattern is worth the name.

**The twenty-five spells with no components recorded** — the ones the app
carries that SRD 5.1 does not — leave the rule *unapplied*, not applied from
a guess. Same refusal as `canSee` and `canSpeak`: `undefined` means "this
caller has no model for it". A test pins the count at exactly 25, so a spell
gaining components without provenance fires.

**Gates.** 1998 tests / 92 files, tsc, oxlint, build in budget (`data 586.8
kB / 976.6 kB`). One run of the suite failed a `TableTab` test on a timeout
under parallel load and passed on re-run and in isolation (169/169) — a flake,
recorded rather than hidden.

**What the probe could and could not press.** `run64.mjs` at 1360 in both
themes places Silence from the areas palette and checks the zone carries the
`silences` flag — and the first version of that check read `localStorage`,
found nothing, and failed a working feature: §24 moved the app to IndexedDB,
and `localStorage` is now only the fallback. The probe reads the real store
now. It does *not* reach the sheet's component line or the "both hands are
full" review finding, because both need a caster with spells recorded and the
Builder's spell catalogue opens behind a collapse that stays at zero height
under this headless browser — an app behaviour §64 did not introduce and
should not paper over with a forced click. Those two are pressed where they
can be pressed honestly, in `ActionTray.test.tsx` and against a
mace-and-shield Life Cleric in `regression.test.ts`, and the probe's header
says so instead of leaving a gap for somebody to rediscover.

## 65. The ground gets a price: climbing, swimming, crawling and jumping

*"now do the jump/climb/swim movement costs"*

The last open line in section 1 of the roadmap, and the smallest-sounding
one. It was not the smallest.

**Verified first, written second.** Every number here is a number somebody
will check at a table, so none of it came from memory: SRD 5.1's
`rule-sections/movement` and `movement-and-position` were fetched and read.
Climbing and swimming cost 1 extra foot per foot, 2 extra in difficult
terrain, unless you have the speed. Crawling costs 1 extra always — and the
SRD spells out the sum for us, "crawling 1 foot in difficult terrain
therefore costs 3 feet", which is the check that the surcharges add rather
than replace. Standing up costs half your speed. A long jump is your
Strength **score** in feet; a high jump is 3 + your modifier; standing, half
of each. And the clause that means jumping needs no cost model of its own:
"each foot you clear on the jump costs a foot of movement".

**The sources went on the records, not into a list.** `MoveGrant` is the
same shape §63 gave sight, carried by species traits, class and subclass
features, feats, invocations and worn items, and gathered by
`engine/movement.ts`. The rule for the sweep was strict and worth stating: a
grant had to be readable from **the record's own recorded text**. Athlete's
summary says "stand from prone with 5 ft. of movement, and climb at full
speed", so it got exactly those two and not the run-up clause the book adds —
Athlete is PHB rather than SRD, and neither licensed feed carries it, so
extending it from memory would have been inventing content.

**Two climb grants, not one.** The SRD hands out "climbing costs no extra
movement" and "you have a climbing speed" as separate benefits, and they are
not the same thing: a speed is switchable mid-move and is what lets a spider
walk a ceiling. Collapsing them would have handed the Rogue's Second-Story
Work a wall-crawl it was never granted. So `climb` and `climbFree` are
separate fields, a speed implies the waiver, and the implication runs one way
only.

**Water stopped being difficult ground.** It was `difficult: true`, which
priced it right for everybody and wrong for exactly the creatures the rule
exists for: a Water Genasi with a permanent swim speed paid the same ten feet
a Dwarf in plate did. Water now carries `swim` and *not* `difficult`, which
looks like a downgrade and is not — both cost ten to somebody who cannot
swim, and marking it both would have left a difficult-ground charge that no
swim speed waives.

**Going up became a climb.** Elevation has been on the map since §26.2, and
gaining it cost nothing: a ledge three steps up was as cheap to reach as the
floor beside it, so the archers' high ground — which §26.3 gave a +2 for —
was free. Ascending a step now charges the climb surcharge. Descending
charges nothing, because gravity does not bill.

**A ruling, declared.** The SRD never prices a creature crawling up a cliff.
Stacking the surcharges is the literal reading and triples a cost off a
combination nobody wrote down, so this charges one and says so in the
function that decides it, rather than leaving a DM to reverse-engineer which
way it went.

**Standing up became a command.** Nothing in the app had ever charged for it,
which meant a Trip cost its victim a round of bad rolls and nothing else —
they stood back up for free. It is now a Stand up command in the battle tray,
priced at half your speed, offered only when the budget covers it and refused
outright at speed 0, exactly as the rule says. It sits beside Move for the
same reason Move is there: it spends feet, not the action.

**Two things found on the way.**

A latent one: `resolveItems` applied a magic item's effect whenever it was
carried, and **no consumable in the catalogue has an effect** — so the day
Potion of Climbing got its climb speed, it would have granted it permanently
from inside a backpack. The guard is in now, conditioned on there actually
being an effect so nothing changes on screen today.

And a self-inflicted one, caught before it shipped: the battle screen's
stand-up cost first detected the Athlete grant by checking whether the
profile's `standUp` equalled five. A character with a speed of 10 has a half
of five. That is precisely the inference-instead-of-a-field defect this
project has now paid for at least five times, so `quickStand` went on the
profile as a boolean.

**Two absences recorded rather than fixed**, in the same shape as §63's four:
Bestial Soul and Revelation in Flesh each offer a movement mode as a *choice*
— after a long rest, or for a sorcery point — and the build model has nowhere
to store which. The sweep test carries them by name with the reason attached.

**On 2024.** SRD 5.2 moves these rules to a Rules Glossary that neither
dnd5eapi nor open5e carries, so the 2024 numbers could not be verified the
way the 2014 ones were, and that is stated in the module rather than papered
over. What *was* verified from open5e's 5.2 "Movement and Position": difficult
terrain is still 1 extra foot, and climbing, crawling, jumping and swimming
are still modes of ordinary movement. There is no edition split here, and if
5.2 turns out to differ the fix is a table rather than a branch.

**The sweep test scans text, not a list.** §63's first pass missed twelve
species because the 2024 lineages are a separate module, and a hand-written
list of "records that grant this" cannot know that. So the test asks the
catalogues which records *talk* about climbing or swimming and requires each
to carry a grant or appear on a written list of reasons. It also asserts the
2024 species module is non-empty before concluding it grants nothing, because
an empty module would pass that claim for free.

**Gates.** 2042 tests / 93 files, tsc, oxlint, build in budget (`data 587.4
kB / 976.6 kB`). The README's magic-item count moved 89 → 96 and
`readmeCounts` caught it, as it did in §63.

**The probe**, at 1360 in both themes, presses the sheet's jump chips and
checks the long jump against the Strength score *read off the same page* —
so it stays true if the example character changes, and it cannot pass on a
modifier printed twice. It presses the Builder's Speed breakdown, and it puts
a real character on the map and confirms the wash still draws, which is the
integration risk now that the walk asks `movementFor` about the selected
combatant every render. What it does not do is charge a swim or a climb end
to end: both brushes live on the Dungeons tab and there is no path from a
running fight to a painted pool. Rather than contrive one, those are pinned
in `path.test.ts`, which runs the real Dijkstra over real water and real
elevation and checks a swimmer crosses at five feet where a walker pays ten.

## 66. The PS1 renderer: the Tactical view goes low-poly

*"how crazy would it be to give this a ps1 era retro graphics … leaning
toward the full low poly 3d"*

The biggest single piece of UI work since the battle screen itself, and the
answer to "how crazy" turned out to be: not very, if three facts are
respected. The camera was already orthographic with four fixed facings -
FFT's camera, and FFT is a PS1 game. The vendor chunk had ~20 kB of
headroom, which ruled out three.js by arithmetic and forced the better
design: a hand-rolled WebGL renderer, zero new dependencies, riding in the
already-lazy TableTab chunk for ~23 kB. And jsdom has no WebGL, which turned
the fallback into the test strategy.

**One projection, three renderers.** 66.1 moved the tactical projection -
constants, facing permutations, frame, face corners, the pointer inverse -
out of `IsoMap.tsx` into `engine/iso.ts`, pinned by tests before any GL
work started. The GL scene builders then *pre-project every vertex on the
CPU through that module*: the shader never re-derives the projection, which
is what makes the two views provably agree. The probe's best check presses
exactly this: the Classic SVG says where a pawn is drawn on screen
(`data-at` and a bounding box), and a click at that same client point in
the GL view must select the same token. It does, in both themes.

**Where each artifact lives, and the one that does not exist.** Vertex
snapping - the wobble - is in the vertex shaders: positions are floored to
the ~240-row virtual pixel grid, which is the artifact FFT actually had.
Bayer dithering and the RGB555 crush happen once, in the blit shader, the
way the console's video output stage did it; the 2×2 Bayer cell is
arithmetic (ES 1.00 has no dynamic array indexing) and a TypeScript twin
pins the recursion against the canonical 4×4 matrix. And **affine texture
warp is deliberately absent**: it is a perspective artifact, this camera is
orthographic, every w is 1 - there is nothing to emulate, and a test
asserts nobody "adds it back". Terrain is untextured flat-Gouraud prisms
with a deterministic per-cell jitter, which *is* the low-poly idiom rather
than a cut corner; the atlas carries only pawn cards, glyphs, markers and
outlined white text that tints color.

**The fallback is the feature.** `GlIsoMap` answers `IsoMap`'s exact props
(a shared type, so the contracts cannot drift) and owns which renderer
draws: the user's **Classic look** toggle, an environment without WebGL, or
a dead context all land on the SVG board - which is not a degraded mode but
the shipping view, tooltips, per-token titles, printability and screen-
reader access included. jsdom always takes that path, which is why the
4,466-line TableTab suite passed untouched. The toggle persists
(`dnd-forge:tactical-classic:v1`), sits beside Rotate, and is hidden where
WebGL is absent because a toggle that cannot toggle is a lie.

**Depth done properly, by accident of the port.** The SVG paints back to
front and its own header admits a pawn can draw over the wall it stands
behind. The GL prisms carry the SVG's sort key as a per-vertex depth
attribute, so the depth buffer applies it per fragment - the painter's
algorithm, done right, for free.

**Found on the way: every probe's "dark" run was light.** The theme key is
`dnd-forge:theme:v1`; the probes have written `dnd-forge:theme` since the
key gained its version suffix, and the app ignored it. Nothing any probe
asserted was theme-dependent enough to notice - until the GL palette, which
genuinely diverges per theme, came out identical in both screenshots. All
eight probes now write the right key, and §66's dark run is actually dark.

**Recorded rather than fixed: the WALL_STEPS quirk.** A painted wall draws
two steps higher than it hit-tests, because the pointer inverse iterates
elevation values only. That predates §66; the extraction reproduced it
byte-for-byte (66.1's promise was a move, not a rewrite), a test pins it by
name, and the fix - now a both-views-at-once change in one module - is a
ROADMAP item. One more inherited behavior got the same treatment: an
interior pit's floor hit-tests as the flat square that visually covers it,
which was first written as a test expecting the pit to win; the projection
knew better, and the test now documents why the covering square is the
right answer.

**The environment fact the probe settled first**: headless chromium at the
pinned build provides WebGL2 through SwiftShader with no launch flags at
all, so the GL leg launches bare and the fallback leg has to *disable*
WebGL (`--disable-webgl --disable-webgl2`) to prove the SVG answers - which
it does, with the Classic toggle honestly absent.

**Print and a11y, stated.** The tactical SVG printed before this;
the canvas prints its last preserved frame (`preserveDrawingBuffer`), the
Plan view stays the blessed print target, and Classic look is the vector
escape hatch. The canvas carries `role="img"` and the same aria-label; the
per-token titles exist only in the SVG, so Classic look is the accessible
tactical mode - offered honestly rather than promised as parity.

**Gates.** 2103 tests / 98 files, tsc, oxlint, build in budget with the new
`TableTab: 320_000` alarm (154.8 kB actual - and the "no chunk emitted"
check now also pins that TableTab *stays* lazy). `run66.mjs` green in both
themes plus the no-WebGL leg; `run63.mjs` and `run65.mjs` re-run green.
One self-caught bug worth its line: `onDead` was an inline closure and a
mount-effect dependency, which would have torn the renderer down on every
parent render - stabilised before it shipped.

## 67. The classes get bodies: sprites with stances

*"design vague assets / sprites for the classes, have various poses for in /
out of battle or stealth etc"*

The §66 renderer drew every character as the §37 card - a face or two
initials on cardboard. This gives the seventeen classes actual figures, and
the figures actual stances.

**Pixel art as data, because this repo ships no binaries.** A sprite is rows
of palette indices in `pixelart.ts` - `'..OSSO..'` - which is diffable in
review, tested in node, themeable by swapping the palette, and free of any
provenance question: authored here, deliberately *vague*. A silhouette, a
stance and two class colors - never enough detail to argue with anyone's own
image of their character, which is also why the skin tone is one fixed piece
color: these are game pieces, and a piece is not a claim about anybody.

**Nobody draws seventeen characters four times.** A sprite composes: a
shared base body (four poses - at ease, battle with the weapon hand raised,
a hooded crouch for sneaking, flat on the ground for down) + a prop overlay
(ten of them: sword, axe, bow, dagger, staff, orb, mace, lute, banner,
wrench, drawn for the two standing poses) + a class palette. That economy is
also the aesthetic - PS1 party sprites read as a set because they shared
bones and swapped gear. Sneak and down go unarmed on purpose: a crouched
silhouette with a sword sticking up is not sneaking, and a dropped weapon
reads better as absence. A wizard and a druid share a staff and part at the
palette; the Forge four are first-class citizens of the table.

**The stance is derived, not stored.** The token already knew everything the
pose needs: at zero hit points → down, hiding → sneak, the fight running →
battle, otherwise at ease. TableTab computes `stance` where it computes
everything else about a token, and the sprite is an atlas entry keyed
`sprite:{class}:{stance}` - *shared*, so five portraitless fighters are one
raster, not five. The atlas rect is always the grid's own size times an
integer scale, whatever the placement measures, because a 12×18 grid
squeezed into a fractional rect shears its pixels into unequal columns.

**Two precedences, recorded.** A character's own portrait outranks the house
silhouette - somebody's uploaded face keeps the §37 card, poses and all
their absence included, because their art beats ours. And monsters keep
their cards entirely: the ask names the classes, a goblin has no class, and
`spriteFor('goblin', …)` returning null is a tested contract, not a gap.

**What the tests can and cannot say.** Whether a sprite is *good* only the
screenshots can say. What the 30 new node tests pin: every grid is exactly
12×18, every pixel a legal palette index, every class resolves in every
pose, all four poses genuinely differ per class, every class pair differs in
prop or paint, sneak stays low and down stays flat as *silhouettes* (the top
rows are empty, not merely different), and the unarmed poses equal the bare
base. The probe adds the half only a browser stitches together: the same
board, same camera, hashed at ease and again after "Start the fight" - the
hashes differ, so stance-on-token → key-in-placement → raster-in-atlas
repaints end to end. Sneak and down ride the identical chain and are pinned
by the unit tests; a probe that had to win a Hide roll to see a crouch would
hang on dice, which §65's probe already declined once.

**Gates.** 2133 tests / 99 files, tsc, oxlint, build in budget - the
sprites, being strings, cost the TableTab chunk ~5 kB (154.8 → 159.8
against the 320 alarm). The Classic SVG view is untouched and the probe
checks it still stands its cardboard pawn.

## 68. The little animations: lunge, flinch, flash

*"add little animations for attacking and being attacked"*

The §67 sprites stood still. Now an attacker steps toward their target and
back, and whoever got hit shakes and flashes red before settling. Two
motions, both under half a second - at 240p a whole animation language would
smear, and the two things a table actually reads off a board are "who swung"
and "who got hit".

**Pure functions of elapsed time, never accumulation.** `engine/gl/motion.ts`
answers "where is everybody at t": the lunge is a half-sine out and back
(direction normalised inside, so a lunge at a target eight tiles away does
not fly eight tiles), the flinch a deterministic decaying alternation, the
wash a linear fade from 0.75. Determinism is what makes them testable in
node and a paused frame reproducible; `motionFor` folds every live animation
into one offset per token, and a counter-attacked attacker simply sums both.
The figure moves; **the shadow stays grounded**, which is what makes a lunge
read as a step rather than the whole piece sliding.

**Two signals, two provenances.** Being hit was already derivable - the
HP-drop watcher that feeds the SVG's flash covers every damage source
(strikes, hazards, saves, the cockpit's own −5) - so the GL clock just
watches the same seq. Swinging is not derivable from state at all, so the
three places an attack resolves (`resolveStrikes`, the plan runner, the
opportunity-attack loop) now call `noteLunge(attacker, target)`, and the
token carries `lunge: {seq, toward}` the way it carries `flash`. Both views
read the same token; the SVG simply ignores the field it has no use for.

**The clock lives in GlSurface and puts itself down.** New seqs are detected
against a seen-map (a token's *first* appearance records without animating -
loading a saved fight must not open on a flinch), each animation gets a
`performance.now()` start, and a rAF loop redraws only the sprite layers -
the terrain meshes stay uploaded - until `pruneAnims` empties, at which
point the loop stops and the board is provably at rest. With a motion map
the hit wash's opacity belongs to the fade and ends with it; without one
(the SVG-less unit-test path) the §67 static wash stands.

**What the probe can and cannot drive.** The hit leg runs end to end in the
browser through the cockpit's own −5: the frame differs mid-animation from
its before-frame, *keeps changing* after the click with no further input -
the one thing the old static wash could never do - and then two late hashes
match, proving the loop retired. The lunge's browser leg would need a real
attack to land through real dice, which §65's probe already declined once as
a coin flip; its geometry, timing and the summed counter-attack live in
`motion.test.ts`, and all three `noteLunge` sites feed the same
seq-detection path the probe exercises via flash.

**Gates.** 2144 tests / 100 files, tsc, oxlint, build in budget (TableTab
161.5 kB against the 320 alarm). Classic SVG untouched: its flash stays the
CSS remount animation it has been since §18.

## 69. The walk: tokens march between tiles

*"add walking animation when tokens move between tiles"*

§68 gave the board its swings and its flinches; movement still teleported.
Now a token marches the route it actually walked - tile by tile, with a
little hop landing on every square it crosses - and forced movement (a
shove, being dragged by a grappler) glides flat, because being pushed is
not walking.

**The route, not the chord.** By the time the store commits a walk, only
the destination survives - but the route (the one that stepped *around*
the fire, §23.2's whole point) is what the animation should trace. So the
walk joins the lunge as reported state: `walkInto` calls
`noteWalk(mover, route)` at the moment it commits, the shove and the
grapple drag report two-point slides, and the token carries
`walk: {seq, route, slide?}`. Setup placement and deployment stay instant
on purpose: nothing is walking before the fight, and a DM arranging a
room should not watch pieces stroll. In `motion.ts` the walk is the same
idiom as everything else - a pure function of elapsed time over the
projected polyline, constant pace per tile (no easing: PS1 pieces
marched), a ceiling so a twelve-tile dash fits under a second, and a
`sin` hop that is zero exactly at each tile boundary.

**The ground moves with the walker - and only the walker.** §68's
grounded-shadow rule was the right call for a lunge and would be wrong
here: a figure three tiles from its own shadow reads as flying. `Motion`
therefore splits into figure offset and *ground* offset (`gdx`/`gdy`/
`ddepth`); a walk carries both (the hop lifting only the figure), a lunge
or flinch carries only the figure, and the tests pin each contract. The
depth shift matters as much as the shadow: the body must sort behind a
wall it is walking behind *now*, not where it will stand a second from
now. A new walk seq supersedes a walk still in flight - one body, one
route - and a hit taken mid-walk simply sums, the same additive frame
`motionFor` has had since §68.

**The probe walks for real.** Unlike the lunge, a walk needs no dice:
run69 arms Move through the cockpit and clicks a tile. The geography
comes from the Classic SVG (run66's trick - `data-at` on tiles and
tokens, one shared projection, one fitted camera), which also supplies
the proof at the end: Classic agrees the fighter genuinely stands on the
clicked square, so the frames hashed mid-flight belonged to a real move.
The hashes show the §69 signature - different mid-walk, different again
at rest (a teleport is already still by the first hash), then two late
hashes equal. run68 re-run green on the same build.

**Gates.** 2149 tests / 100 files, tsc, oxlint, build in budget (TableTab
162.6 kB against the 320 alarm). Both SVG views ignore the new token
field, the way they ignore the lunge.

## 70. The death: fall and flicker at nought

*"add a death animation when a token drops to 0 hp"*

The last of the §68-§69 set. Dropping to nought used to swap the pose and
the tint in one frame; now the body falls onto its tile - a quadratic drop
from just above it, fastest at first - while its opacity flickers with a
decaying depth, the old JRPG dissolve, settling into the §67 down pose
under the §67 down tint. Six hundred and fifty milliseconds, and the
killing blow's flash and shake ride along on the same additive frame.

**Fully derived, no wiring.** Unlike the lunge and the walk, death needs no
reporter: the token's `down` flag flipping false-to-true IS the death,
whatever caused it - a strike, a hazard, a failed save, the cockpit's −5 -
and it covers monsters' cards exactly as it covers character sprites,
which matters because the SVG has had its own death fade since §18.2 and
the GL view owed parity. The seen-map guard from §68 already handles the
load case: a saved fight that opens with a dead goblin records the flag
without replaying the funeral.

**The flicker is a multiplier, and only the figure's.** `Motion` gains
`alpha`: the death dims the figure and its hit wash (a red glow should not
outshine a body mid-dissolve) but never the shadow - the square is still
taken, and the solid shadow under a flickering body is what sells the
fall as landing somewhere real. Multiplicative, so a death over anything
else still dims it; deterministic, so a paused frame is reproducible; and
the flicker's envelope decays to zero so the fade ends exactly at rest,
with the tint owning everything after.

**Proof.** The probe kills the fighter with ten of the cockpit's own −5
clicks - nine to reach 4 hit points and settle, the tenth hashed as the
kill. Same signature as §69: different mid-death, different again at rest
(the pre-§70 instant swap would already be still by the first hash), two
late hashes equal, and Classic confirming `is-down` on the pawn so the
dissolve belonged to a real death. The unit tests pin the fall's landing,
the flicker's bounds and decay, determinism, the ground staying zero
through a death, and the shadow's tint staying solid.

**Gates.** 2153 tests / 100 files, tsc, oxlint, build in budget. Also this
section: main fast-forwarded to §69 (43 commits) at the user's ask - the
Pages deploy publishes from main, and had been standing at §38 since the
ninth.

## 71. The depth buffer that was never cleared twice

*"tactical view has a rendering bug if you move the map"*

Moving the camera shredded the board: ragged holes in the terrain, whole
corridors gone dark, worse with every pan or zoom step - and never at the
fitted view you started from. A day after the GL view reached the live
site, and as old as §66 itself.

**The mechanism, run to ground.** `render()` ends every frame with
`depthMask(false)` for the overlay pass, and `glClear` *respects the write
mask* - so the depth clear at the top of the next frame was a no-op on
every frame after the first. The bug wore camouflage: a still camera looks
perfect, because the same geometry re-lands on its own stored depths and
LEQUAL lets equals through. The moment the camera moves, fragments arrive
on pixels holding some older frame's nearer depths and are silently
rejected. Nothing errors: the state dump showed a complete framebuffer,
sixteen depth bits, LEQUAL, every draw call clean.

**The chase, kept honest.** The diagnosis went through four wrong theories
- vertex-snap cracks, atlas UV bleed, z-fighting, depth precision - each
killed by an experiment rather than argument: a GL-error tally (clean), a
draws-per-frame census (one draw call - no washes involved), magenta
skirts (the holes were *clear color*, not misdrawn faces), and a
verified-snapless build (identical corruption; the first snapless test
had silently tested a stale bundle, which is its own lesson - verify the
build you think you are testing). The kill came from a standalone harness
driving `createRenderer` directly: a fresh renderer's *first* frame at the
corrupt camera is clean, the *second* frame at any other camera is not,
and pushing every z toward the far plane on frame two draws nothing at
all - the signature of testing against yesterday's depths.

**The fix is one line** - `depthMask(true)` before the clear - plus a
cousin found on the way: the mount effect's `onFrame` and resize closures
held the mount render's camera, so a portrait decoding late or a window
resize would repaint the board at wherever the camera stood at mount.
Both now read a ref that always holds the current view.

**The probe pins the exact failure.** Hash the fitted frame, zoom twice,
wander six tiles right and four down, refit with 0: the frame must hash
*pixel-identical* to the first. Run against the unfixed build this fails
by construction - the corruption accumulated en route is still standing
when the camera comes home - and it was run against the unfixed build
first to prove it fails for the right reason. run69 and run70 re-run
green: the animations ride the same render loop and lost nothing.

**Gates.** 2153 tests / 100 files, tsc, oxlint, build in budget.

## 72. Beyond twentieth: the cap moves to 30

*"lets allow for beyond level 20 capping at level 30 for time being"*

The printed game stops at 20; a long campaign now keeps going to 30, with
an honest split in what a level past 20 means. Everything driven by a
**formula** keeps climbing: proficiency reaches +7 at 21, +8 at 25 and +9
at 29 (the existing `2 + floor((level−1)/4)` already said so - nothing
was changed, only uncapped); hit points and hit dice accrue per level as
ever; per-level resources like a monk's focus keep pace. Everything
driven by a printed **table** holds its level-20 row: no new class
features, spell slots, ASI slots, known spells or prepared counts,
because there are no printed rows to read and this app does not invent
rules content. "For the time being," as asked - if the table ever adopts
house rules for epic boons, they belong in the originals machinery with
provenance marked, not smuggled in here.

**The engine needed almost nothing.** The audit found every table lookup
already clamped at 20 (slots, pact magic, cantrips and spells known, the
2024 prepared columns) or read "the highest entry at or below this level"
(class resources, features, ASI schedules) - §21's read-from-the-table
discipline paying out eight months later. The cap lived in exactly two
UI inputs. `LEVEL_CAP = 30` now lives in `engine/character.ts` with the
split documented on it; the Builder's per-class level input caps at
whatever the other classes leave (the *character* caps at 30, not each
class at 20), the Progression planner plans to 30, and a past-20
character's DPR curve extends to their actual level.

**Pinned.** Unit tests: the proficiency formula's epic values by name; a
level-30 Fighter derives with more hit points than at 20 but the same ASI
slots; a level-30 Wizard holds exactly the level-20 slot row; planning to
30 invents no slots past the printed schedule. The probe drives the
Builder's own input: 40 clamps to 30, the +9 shows up on the laid-out
page with no NaN or undefined anywhere, and stepping back to 20 restores
the printed +6.

**Gates.** 2157 tests / 100 files, tsc, oxlint, build in budget.

## 73. Custom rooms: the Dungeon builder stops being generator-only

*"The Dungeon builder should allow for custom rooms. Instead of just a
random generator."*

The Dungeons tab could paint terrain over a generated map but never touch
the architecture: rooms were consequences of a seed. Now they are values.
`DungeonLayout` holds rooms, corridors and doors directly; the first
architectural edit materialises the generated layout into the draft
(`layoutOf`), and from then on the generator is just how the map started.
Every consumer goes through one constructor - `dungeonFrom(seed, size,
rooms, layout?)` - where a hand-built layout wins and the seed generates
only in its absence, which is what keeps the editor, the battle screen
and the deployment planner reading the same architecture.

**Four tools, one gesture language.** Room and Corridor drag from corner
to corner - the map gained `onPaintEnd`, so a stretch commits on release
and a ghost zone previews it mid-drag. Door clicks a square (refused in
the void: a door needs a wall). Erase takes a door first, then the room
under the click, then any corridor through it. The edit helpers are pure
layout-in/layout-out functions in `engine/dungeon.ts`, holding the
generator's own invariants: room ids stay 1..n west-to-east, and a
hand-drawn corridor doors itself at the threshold square exactly as a
generated one does - same `doorsFor`, not a copy.

**The layout travels.** It persists in the dungeons drawer
(`DungeonMapFields.layout`, hydrated whole-or-nothing like everything
else), crosses onto the live encounter when the battle loads the map
(`EncounterState.mapLayout` via `applyDungeon`), and survives a refresh
through the same storage hydration the seed does. While a layout stands,
the seed inputs are disabled rather than lying - "Back to the generator"
drops it deliberately. Both the panel and the battle's Field drawer say
"Hand-built · N rooms" instead of quoting a seed that no longer applies.

**Pinned.** Unit tests: corner normalisation and grid clamping, the
1-square closet, west-to-east renumbering across add and erase, orphaned
doors dropped with their room, the corridor's auto-doors landing inside
rooms, door-in-the-void refused, layout-beats-seed and the
materialise round-trip, and whole-or-nothing hydration. The probe drags
real rooms onto the real map in both themes, watches the panel flip to
hand-built and lock the generator, erases one back out, saves the map,
and loads it on the battle screen - one room, not a regeneration.

**Gates.** 2164 tests / 100 files, tsc, oxlint, build in budget.

## 74. Denizens: the monsters live in the dungeon

*"The dungeon builder should allow to save layout of were enemies /
monsters are already placed. Or set a list of possible monsters to
encounter and then have them randomly placed in rooms / hallways."*

Both authoring styles, one field: `denizens` on the saved dungeon is a
list of monster ids, each optionally standing on a square. An entry
*with* a square is a body placed by hand; one *without* is a wanderer -
loaded off-map and scattered across the rooms by the same §22 deployment
that seats everyone else, farthest-room-first, which is exactly the
"randomly placed in rooms" the ask describes and machinery the app
already trusted.

**Authored where places are authored.** The Dungeons tab gains a
Denizens panel over the battle's own merged catalogue - your bestiary
first, SRD after. Pick a monster, and Place arms a stamp: each map click
stands one on that square, drawn as a monster token on the editor map.
Wander adds it placeless. The panel lists both kinds in plain words
("standing at 12,8" / "wandering — placed on deploy"), Erase takes a
standing denizen before the architecture under it, and the saved drawer
counts them.

**Loaded through the battle's own front door.** `applyDungeon` gained a
resolver - the battle passes its merged bestiary - and spawns each
denizen through the same `addMonster` every other monster enters by:
real hit points, rolled initiative, the letter-labelling that makes the
third goblin "Goblin C". Placed ones stand on their squares; wanderers
wait for "Put everyone on the map". An id the catalogue cannot answer
(a bestiary monster deleted since the map was saved) is skipped whole
rather than spawned broken.

**Pinned.** Store tests: placed spawn standing and wanderers placeless
with distinct ids and true hit points; unknown ids and missing resolvers
spawn nothing and throw nothing; denizens survive the save drawer with
corrupt entries dropped on the way in. The probe authors the whole chain
in both themes: search, stamp, wander, save, load on the battle screen -
the standing goblin arrives placed, and deploy seats the wanderer.

**Gates.** 2167 tests / 100 files, tsc, oxlint, build in budget.

## 75. The UI pass: fewer doors, each in the right wall

*"Anything to help with UI. any menus that dont need to exist or can be
bundled together. or possible the opposite if there are menus that need
to be split" - then "go through and fix the issues you found."*

The audit measured before it moved anything: the battle bar had grown to
ten shrink-only buttons, which below ~860px pushed the tenth off the
edge - the earlier report that "there is no longer a place on field
button" was this, the bar clipping, not the button gone. The fixes are
merges where two doors led to one errand, one split where a control sat
in the wrong drawer, and a demotion where the hub advertised a
subordinate screen.

**The bar is eight buttons.** Party and Bestiary merged into
**Fighters** - both were "who is in this fight", and every add-a-monster
test opened them as a pair anyway. The Sheet and Builder exits merged
into **Character** - the sheet already carries "Edit in Builder", so two
bar slots bought one click. And the bar itself learned `overflow-x:
auto`, so whatever width remains, a button can scroll into reach rather
than vanish.

**The group save moved in with the areas.** DC, damage and "Roll the
room" lived in Order; the fireball that calls for them is drawn in
Areas. They now share the drawer with the zone shelf - the room rolls
right after the hazard lands - and Order is initiative, hit points and
conditions, whole.

**The camera dodges the drawer.** An open drawer owns the left edge
where the camera cluster lives; the §70 probe had to close a drawer to
press Classic look, and a probe fumbling for a button is a user fumbling
for it. `.btl-stage:has(.btl-drawer) .hud-cam` slides the cluster to the
drawer's right edge, with a transition so it visibly steps aside.

**The Field drawer leads with its verbs.** The dungeon picker and
"Put everyone on the map" come first; the house-rule toggles moved below
them; a note says plainly that rooms, corridors and denizens are drawn
in the Dungeons tab.

**Species × Class left the hub.** It is a Builder satellite, not a
destination - it now hangs off the Builder's game bar, with "Back to the
Builder" as its one exit, and the hub's Create group is the shorter for
it.

**Pinned.** The test helpers translate the old drawer names, so four
thousand lines of suite state intent ("open the Party") and one map
states the wiring. The probe walks the whole pass in both themes: eight
buttons whole at 820px, party and bestiary in one drawer, the save form
in Areas and gone from Order, Classic look pressable while a drawer is
open, Character landing on the sheet, and the pairings screen reachable
from the Builder but absent from the hub.

**Gates.** 2167 tests / 100 files, tsc, oxlint, build in budget.

## 76. The safety net: asked-for destruction, honest failure

*The §75 audit's second tranche: "go through and fix the issues you
found" - this section is the safety findings.*

The app had grown two rules about destruction and applied them unevenly.
Deleting a character or a bestiary monster asked "Really delete / Keep"
on the row; clearing a whole encounter, deleting a saved dungeon, wiping
every painted square, and deleting a campaign - party, ledger and
chronicle entire - all fired on the first click, unguarded and with no
undo behind them.

**One confirm, everywhere.** `ConfirmButton` in shared.tsx is the
Characters idiom made reusable: the first press arms it, "Keep"
disarms, "Really X" goes through. The battle's Clear, the dungeon's
Delete and Clear all, and the campaign's Delete all wear it now.
CharactersTab keeps its own copy on purpose - its confirm is armed from
inside the row's ⋯ menu - and stands as the reference implementation.

**Clear keeps what it took.** The encounter is the most
un-reconstructable state in the app - combatants, positions, the log,
the loaded dungeon - so confirming Clear stashes it in memory and the
setup row offers "Restore last encounter" until something new joins the
table. Memory only, the same stance as the Builder's undo: a refresh
forgets. A general undo outside the Builder stays deferred; this covers
the loss that hurt.

**Clear all takes off the brush costume.** It sat in the tool rail
styled as one more brush to try. It is a plain button now, held apart
from the rail, and it asks.

**Small honesties.** The campaign's "Start one" disables until named -
an empty press used to invent "A new campaign" on your behalf, where the
dungeon's save already knew better. Saving a dungeon answers "Saved" for
a beat, the way "Copy share link" answers "Link copied"; a clean import
names who arrived instead of looking exactly like nothing happening; the
export button answers "Downloaded". The lazy-tab "Loading…" carries
role="status" and readable contrast. And the error boundary recognises a
failed chunk load - a network problem - and offers "Reload the app"
instead of confidently proposing to delete a character to fix it.

**Pinned.** ConfirmButton's machine in shared.test.tsx; Clear's
ask-keep-restore round-trip in the battle suite; the dungeon and
campaign confirms and the no-name guard in theirs; the chunk-error
branch in the boundary's. Deliberate pin changes: the clear-and-reload
prep test clicks twice now, and two campaign tests name their campaign
first. The probe walks Clear/Keep/Restore, Clear all, Saved, and
Delete/Really delete in both themes.

**Gates.** 2174 tests / 101 files, tsc, oxlint, build in budget.

## 77. Doors and first steps

*The §75 audit's onboarding tranche.*

**"Show me an example" shows you the example.** Both first-run answers
used to drop you on the main menu - after the setup screen had promised
the damage curve, the feat rankings and the sheet. `chooseStart` now
lands both answers in the Builder, where the answer points; the wordmark
chip is one press from the menu. The App tests that pinned the old
landing were changed deliberately, and the hub-and-spoke helper walks
home through the wordmark the way a person now would.

**The hub stops greeting strangers with their own name.** The roster is
never empty by construction - `loadRoster` seeds a starter and
`removeCharacter` refuses to return nothing - which made the title
screen's "start with a character" welcome unreachable dead code: a
brand-new visitor read "Unnamed character · 1 saved" before making
anything. `isPristine(roster)` (storage.ts) tells the untouched starter
from a real character; pristine shows the welcome and no count.

**The empty battle pitches.** The hub's primary button led to an empty
board, six unexplained drawer names and a cockpit asking you to pick
from an empty order. The board now carries the campaign screen's
`.empty-pitch` idiom, floated on the glass: what a battle is, and two
buttons that open the right drawers - "Add the fighters" and "Load a
dungeon". It leaves the moment anybody joins the fight.

**Dungeons has a door to the fight.** The flagship loop - draw a place,
save it, fight in it - ended at a note saying the battle screen has a
picker, four screens away. Saved rows now carry **"Use in a battle"**:
App hands the id to the battle screen, which applies it through the same
`applyDungeon` write the Field picker uses, once the bestiary is loaded
so denizens resolve, then reports done so a later visit does not reload
the map over a live fight.

**Words that matched the app three redesigns ago.** Ten user-facing
strings still said "tab" - including the campaign's chronicle sending
you to "the Play tab's debrief", a screen renamed twice since. Swept to
the current names; the stale "seven destinations" claims count six now;
and the Dungeons camera comment stops claiming a parity it does not
have.

**Pinned.** isPristine's edges in storage.test.ts; the new landings in
App.test.tsx; the pitch and its drawer-openers, and the handed-in
dungeon load, in the battle suite; the "Use in a battle" callback in the
Dungeons suite. The probe splits the first-run flows across its two
themes - blank lands in the Builder and the hub greets a pristine
roster; example lands on the example - then walks the pitch and the
door in both.

**Gates.** 2181 tests / 101 files, tsc, oxlint, build in budget.

## 78. Tablet reach: nothing unreachable, everything pressable

*The §75 audit's responsive tranche, scoped to what the table actually
uses: a DM's laptop and the tablets beside it. Phones stay a non-goal.*

**The game bar stops clipping its own navigation.** `.app` is
overflow: hidden and the gbar sits outside the scroll region, so
anything past the viewport edge simply vanished - no scrollbar, no
hint. The Builder's five actions plus the wordmark ran ~725px, which is
how "Battle →" disappeared on a tablet in portrait: the same defect
class §75 fixed on the battle bar, one floor up. The bar and its action
cluster wrap now; a second short row beats a clipped one anywhere.

**§75's camera dodge learns where the drawer went.** Below 900px the
drawer bottom-docks, but the `:has()` offset still fired - shoving the
camera cluster ~250px right, half off a portrait screen, to dodge a
panel that was not on the left edge. Nulled inside the same media block
that moves the drawer.

**Fingers get finger-sized targets.** The `pointer: coarse` branch
§38 gave the sheet's pips now has an app-wide sibling: `.btn-sm` (the
only button style in the gbar, the initiative rows and the saved-map
rows, ~24px tall), `.chip-btn`, the subtabs, the camera segments and
the battle commands all grow to ~40-44px hit targets under touch, via
padding and min-height so a mouse sees exactly what it saw before.

**The Builder's rail leads the single column.** Below 940px the rail -
"At a glance" and the "Next choices" jump links, the readouts the whole
design leans on - stacked *after* the form, three screens down. `order`
on the grid child puts it first; the jump links then make the form one
tap away. CSS order rather than a markup move because `.columns` is
shared with Import and the Bestiary, where the natural order is already
right.

**The theme goes where you are.** The toggle lived on the title and
setup screens only; switching from a desk screen meant a trip home. It
rides the gbar on every desk screen now, and the battle's command bar -
which wears no gbar - carries it at the far end.

**Pinned.** The App suite asserts the toggle on the Builder and the
battle. The probe grows the harness: alongside 1360×900 both themes, a
1024×768 context and an 834×1112 touch context (device emulation makes
`pointer: coarse` real) assert every gbar button inside the viewport,
finger-sized buttons, the rail leading the column, and the camera
cluster staying on the left edge with a drawer open. §77's new landing
also meant every older probe that navigated from the hub after "show me
an example" gained one wordmark step home - eighteen probes patched,
run75-77 re-run green.

**Gates.** 2181 tests / 101 files, tsc, oxlint, build in budget.

## 79. Heard and seen

*The §75 audit's accessibility tranche - the app played fair with eyes
and mice, and with nothing else.*

**The fight is announced.** Every attack, save, death and turn was
written to the log and told to nobody: the on-board tail was
aria-hidden and no live region existed anywhere. The tail *is* the live
region now - `role="log" aria-live="polite"`, one copy of the text,
visible to everyone, each prepended line announced as it arrives. It
stays mounted before the first line (a region born with its first
message is often never announced) and CSS hides the empty pill.

**The keys are findable.** The only documentation of the battle's
shortcuts was a floating legend marked aria-hidden with pointer-events:
none - invisible to assistive tech and untouchable by a finger, for
exactly the users guaranteed to need it. A visible **Keys** button and
the `?` key open a real dialog: labelled, focus in on open and handed
back on close, Esc dismisses without waking the map's Escape chain, and
the bindings arrive as data. The glass keeps a one-line reminder; the
Dungeons brush legend, which is guidance rather than keys, is simply no
longer hidden and announces as the brush changes.

**Stillness reaches the GL board.** `prefers-reduced-motion` lived in
one CSS block and never touched the canvas - lunges, hit shake, damage
flashes, walks and the death dissolve all played at full amplitude for
the people who asked for none. A `useReducedMotion` hook (live, jsdom
guarded) gates the one door every animation enters through: nothing is
enqueued, so tokens snap to their end states and the pure motion module
never learns about user preferences.

**The maps speak.** The SVG board's `role="img"` was pruning every
per-token `<title>` from the accessibility tree - the names, the zone
labels, the condition lists, silently discarded; it is a labelled group
now, and Classic look's tooltip finally says in the UI what HISTORY
recorded in §66: it is the keyboard-and-reader tactical mode. The GL
canvas, one opaque box that used to answer with a seed number, carries
a visually-hidden board summary - who stands where, who is down -
derived from the same tokens the pixels draw. Full keyboard play on the
GL board stays honest future work.

**Contrast, tested where it is painted.** The theme test's loop had
checked text tokens against `--panel` alone for a year while the app
painted them on four grounds - `--text-faint` passed on the panel by
0.07 and failed on the raised strip tiles. The loop now covers every
ground; the failures it immediately found (parchment's faint text,
accent and orange on the page; dark's faint text and red on raised
tiles) were lifted to 4.5:1 with minimal moves. Six rules that put
`var(--bg)` on the accent fill - 4.13:1 in parchment - now wear the
`--on-accent` token the test has always guaranteed.

**Smaller honesties.** The species screen's four mode buttons said
which was on only through a colour class - identical to a screen
reader; they carry `aria-pressed` in a labelled group. The pop-out
float's `role="dialog"` finally honours the contract it claimed: focus
in on open, back on close, Esc closes; a full trap stays deferred
because the float deliberately lets the DM keep working the board.

**Pinned.** The tail's announcement rides the attack test; ? and the
focus contract in ShortcutsHelp.test and the battle suite; the hook's
three states in useReducedMotion.test; the widened contrast loop is
itself the pin - it failed first, then the tokens moved. The probe
opens the dialog with the real `?`, watches focus land back on Keys,
reads the computed accent ink, finds the live region and the canvas
summary, and runs the board under emulated reduced motion.

**Gates.** 2187 tests / 103 files, tsc, oxlint, build in budget.

---

## 80. One row, one hand

*The §75 audit's last tranche: the battle screen answers a DM who has one
hand on the dice and the other on the mouse.*

**One way to spend hit points.** The app had four dialects for the same
operation. The character card took a typed amount and Damage/Heal; the
monster cockpit offered ±5 and nothing else; an initiative row gave
monsters a raw hit-point field and characters a read-only number. A DM who
rolled 17 pressed −5 four times and swallowed the difference, or typed into
a box that set the total rather than subtracting from it. The card's idiom
won: `DamageField` is shared, it lives in all three places, it clamps and
clears itself, and the row's hit points are a readout. One number, one
gesture, wherever you are looking.

**Nine buttons behind one door.** The initiative row grew a button per
feature for ten sections and reached nine per combatant - the exact wall
`CharactersTab` tore down in its roster, whose comment is this one's design
brief. What every turn touches stays out: damage, Delay while the fight
runs, and `⋯`. The rest - Roll init, Pop out, Surprised, Dormant, Hide,
Remove - moved into the row menu, reusing the roster's markup and CSS
unchanged. Remove arms **Really remove / Keep** on the row, which closes
the one item §76 deferred rather than churn this row twice. What those
buttons used to say by existing, three badges now say directly: *hidden 14*,
*surprised*, *dormant* were legible only inside button labels before, so a
hidden monster read as an ordinary row until you went looking.

**The whole log, and the fight so far.** The bar hint said "the whole log"
over a list sliced to twelve; the panel scrolls now and the hint is true.
The After drawer returned null while a fight was running - pressing it
mid-fight opened an empty frame, which reads as a broken drawer rather than
a deliberate wait - so a running fight gets running totals: the round, who
is up, and who is dealing the most damage, above the note that the debrief
arrives when the dust does. Every drawer's explanation was a `title=`
attribute, which is to say invisible to touch, to keyboards and to anyone
who does not hover and wait; the hints are visible text inside the drawer.

**The Builder's two empty slots.** Scrolling into Abilities or Feats
visibly *lost* a rail block where every other section gained one. Abilities
now says what the class wants - its priority order, every score measured
against it. Feats says where a half-feat's +1 would actually land, since an
odd score is the difference between +1 and a whole modifier.

**A wall answers where it is drawn.** §66.1 extracted the tactical
projection with one recorded reproduction: a wall drew `WALL_STEPS` higher
than it hit-tested, so a click on its painted cap landed on the square
visually behind it. That pin was written with instructions to replace it
the day the inverse was taught about walls deliberately. `squareAtPoint`
iterates the heights things are *drawn* at now, not the heights the ground
has, so the cap answers as the wall - in both renderers at once, because
both consume this inverse - and the skirt still answers through the z = 0
fallback. The by-name quirk test is gone; two tests of the correct behaviour
stand in its place, and the ROADMAP item is closed.

**Two layout bugs the work exposed.** `input.pcard-amount` had specified
`width: 60px` as a bare class since §10.2, which the global
`input[type='number']` rule outranked at `width: 100%`; the play card's flex
row shrank it to sanity anyway, so the dead rule passed for a working one.
The Order drawer's wrapping row had no such accident - the field took a
whole line and squeezed the combatant's name to zero width. And on a
portrait tablet the command bar read its height from `--hud-bottom`, which
the ≤900px block inflates to `52% + 54px` to reserve room for the docked
drawer and cockpit: the bar took that whole area, at z-index 12, and covered
both panels it had just opened. The Fighters drawer opened underneath its
own scrim - the party on screen and untouchable. The bar is a 54px row
again, and where the drawer and cockpit now share a box, the drawer wins it.

**Pinned.** `rowDamage` and `rowMenuClick` beside the drawer helpers, and
the row-action call sites swept through them in one pass; the name-button
queries moved to the row's real accessible names, since a regex for "Basher"
now also matches "More for Basher". The two Builder panels are pinned in
BuilderTab.test - the Feats one only there, because §33.7's scroll-spy
cannot give the last section the band in a real browser. The probe asserts
the row's shape, types damage on the row and in the cockpit and checks they
agree about the same goblin, walks the ⋯ menu including the Hide badge and
the Remove confirm, finds the mid-fight After panel and the visible hints,
and asks the document what is on top of an open drawer on an iPad.

**Gates.** 2190 tests / 103 files, tsc, oxlint, build in budget; run80 both
themes at 1360×900 plus the iPad Pro 11 touch context, with run68 and run70
re-pointed at the shared field and re-run green.

---

## 81. Dungeon furniture

*Locked doors, hidden rooms, traps — designed alongside §73/§74 and held back
until the reveal question had an answer.*

**Why it waited.** ROADMAP carried these three as a sketch for two sections,
not because the fields were hard but because each needed a decision the map
had never had to make. The battle screen is one screen both sides of the
table look at. "The players cannot see this yet" has to mean something
concrete when the thing not to be seen is drawn on a board everyone is
leaning over, and *drawn faintly* is not it — faint is still seen. The three
answer it differently, and the differences are the design.

**A locked door has no reveal problem at all.** Everyone can see a door is
barred; whether it opens is a pick, a break or a key, and every one of those
is a ruling with a DC set against a character the app cannot see the far side
of. So `Door` gains `locked?`, the map draws the bar, and the app stays out of
it — the line §42 drew around lair actions and §62 around starting wealth.
The Door tool became a cycle rather than a toggle (none → door → locked →
none), because barring a door is a property of *that door* and belongs to the
click that made it; `toggleDoor` changed name to `cycleDoor` to say so.

**A hidden room is absent, not faint.** `seen(dungeon, revealed)` removes it
from the architecture outright — and its doors and its traps with it, because
a door into rock is not a door. The battle screen resolves hiding *once*,
where it builds its dungeon, and every consumer downstream reads the result:
both renderers, `groundCells`, the sight model, the pathing, the deployment.
None of them learned a new rule, which is the point — a renderer that had to
remember to skip hidden rooms is a renderer that will forget, and §32.1
already paid for one drawing disagreeing with one hit test. The tactical
views need no change at all: the floor simply is not there.

**A trap is invisible until it is sprung**, which is a thing that happens to
a walk, so it rides the same walk-settlement hook §23's hazards use — before
them, because the architecture was here first. What it *does* is the DM's,
deliberately: there is no licensed trap table to read damage out of, and a
number this app invented would be a number a table believed. The trap carries
the DM's own words instead ("scything blade, DC 15 Dex"), springing announces
them, and the square is marked for everyone from then on. That is a departure
from the ROADMAP sketch, which had a sprung trap becoming a §23 zone; a zone
needs effects, and effects would have meant inventing the numbers.

**Where the state lives is the other half.** Which rooms this party found and
which traps it sprang are on the *fight*, not the map. Reveal a room and the
saved dungeon still hides it, so the same map runs again next month for
somebody else — which is what makes a dungeon a thing you keep. The reveal
itself is a button in the Field drawer rather than something the walk does by
itself: a secret room is found by a search, a description, a lever nobody
told the app about. What the app can do is make the moment one click and then
be honest everywhere at once.

**Pinned.** `engine/furniture.test.ts` owns the rules — what `seen` removes
and gives back, that it is the same object when nothing is hidden, the trap
that does not fire for the square a walk started on, the one that does not
fire twice, the flags a hydrator refuses to believe. The editor's three tools
are pinned in DungeonsTab.test by what they leave on the drawing, including
the round trip through the drawer. The battle suite pins the two things only
it can see: the hidden room absent from the board until the DM's button, and
a walk across a trap that logs the DM's words once. The probe authors a map
in the editor, saves it, carries it into a battle through "Use in a battle",
and checks the room, the door and the trap are all missing over there before
revealing brings them back.

**Gates.** 2218 tests / 104 files, tsc, oxlint, build in budget; run81 both
themes at 1360×900.

---

## 82. The small and optional

*The two items ROADMAP §3 had carried as `[ ]` **XS each** since the survey —
done, and one of them was a question rather than a task.*

**Roll 4d6, drop the lowest.** The oldest way to make a character, and the
last of the four this app was missing: point buy, the standard array and
typing a total you rolled elsewhere have all been in the Builder since it had
an Abilities section. `rollAbilityScores` seats the six by what the class
wants — the courtesy `assignStandardArray` already does, and for the same
reason: a player who rolls a 17 and a 9 knows which one the Fighter wants in
Strength, and dragging numbers around to say so is a chore rather than a
choice. The scores stay editable afterwards, so a table that rolls in order
down the sheet can move them.

The dice come back too, in the order they were rolled, and are printed under
the scores — "what did I actually roll" is the question a table asks next,
and seated scores cannot answer it once they are sorted. They live in
component state rather than on the build: the *scores* are the character, and
what the dice said on the way to them is a fact about the minute they were
rolled in. Storing it would put a number on every saved sheet that nothing
reads and that a hand-edit would turn into a lie.

The rng is a parameter, as it is everywhere else in this app, which is what
lets the tests assert dice rather than ranges — including the one that would
have caught the obvious bug: a filter rather than an `indexOf` drops *every*
copy of the lowest, so four sixes would score zero instead of eighteen.

**The appearance boxes, and the question attached to them.** ROADMAP listed
age, height, weight, eyes, skin and hair with a hedge: "the PHB sheet has the
box; this app has a portrait instead. Probably a decision to record rather
than work to do." Resolved in favour of building, on two grounds. The
machinery was already there — `CharacterDetails` has held free-text boxes
beside Bonds since §54, the paper sheet already renders them, and six more
fields is a grid and a hydrator default. And the premise was wrong: a
portrait shows a face, while "how tall is he" is a question asked at a table
about a person standing next to a door. Both, and each cheap.

All six are strings, deliberately. The box on the page holds `6'2"` and
`13 stone` and `180 lb` and *unknown — she does not say*, and a number field
would have to pick one of those and refuse the rest. They sit three across in
one grid above the personality prose, because six full-width rows is how a
one-page sheet stops being one page.

**Pinned.** `engine/pointBuy.test.ts` is new and drives the roller from a
fixed rng: one die dropped and only one, four sixes scoring eighteen, the
seating putting the best roll where the class wants it, and the rolls handed
back unsorted. The Builder test checks the wiring — six scores in range,
nothing beating a Fighter's Strength. The sheet test checks all six boxes
exist and that a written height survives with its apostrophe. The probe rolls
in a real browser, checks the printed dice are the same six numbers as the
seated scores, rolls again to prove the rng is not stuck, and types a height
on the sheet before reloading the whole app to see it come back.

**Gates.** 2230 tests / 105 files, tsc, oxlint, build in budget; run82 both
themes at 1360×900.

---

## 83. The toast layer

*The first of the eight §76–§80 deferred, and the one the rest of them want:
§84's undo says "Undone — Redo" through this.*

**§76 was right, and half-right.** It wanted acknowledgement and shipped
label flips rather than a toast layer — "Save this map" becomes "Saved" for a
moment, the `CharactersTab` idiom from §44. That is the better answer whenever
the control is under your eye: it needs no machinery and cannot be missed,
because you are already looking at the button you pressed. It says nothing at
all when the button has gone. So the rule this section writes down is not
"toasts replace flips":

> If the control that caused it is under the user's eye, flip its label. If it
> is not, say it in the toast layer.

All three flips §76 shipped are on buttons the user is watching, so **all
three stay** — the plan for this section said to retire them and the plan was
wrong; looking at where each one fires is what settled it.

**The defect that proved the layer.** `CharactersTab`'s "Copy share link"
acknowledged itself by flipping that menu item's label to "Link copied" on a
2.5-second timer. The item lives inside `{menuFor === entry.id && …}`, and the
same click runs `setMenuFor(null)`. The menu was unmounted before the flip
could render: **nobody has ever seen that acknowledgement**, and the state and
its timer were dead code wearing the shape of a feature. No test caught it,
because a test can only pin what somebody thought to look at. It is a toast
now, and the toast is pinned.

**`toast.ts`, and time as a parameter.** A pure store — push, dismiss, hold,
release, expire — where `expire(toasts, now)` takes the clock rather than
reading it, the same choice `undo.ts` made about coalescing and for the same
reason: a lifecycle you cannot fast-forward is one you test by waiting. Newest
first, capped at three (a fourth means the app is narrating rather than
answering), and each toast may carry exactly one action, because two buttons
on a strip that runs away from you is a dialog.

`expire` returns **the same array** when nothing is due. It runs on a timer,
and a fresh array every tick would re-render the host for ever.

**The host is the live region, not a second one.** §79 learned this when a
visually-hidden mirror of the combat log made `getByText` find two of
everything: the visible element carries `role="status"` itself, so there is one
copy of the text, announced once. `status` rather than `alert` — these answer
something the user just did rather than interrupting them.

**Held while you reach for it.** A toast under the pointer, or with focus
inside it, does not expire, and its clock restarts when released. The oldest
bug this kind of component has is vanishing as the click lands, and §84's
"Redo" is precisely the toast people will reach for.

**Where it says things.** Four call sites, each one where the control is gone
by the time there is news: the share link above; "Use in a battle", which
leaves the screen the button was on; loading a dungeon, and seating everyone,
which both happen on the board *behind* the drawer holding the button that did
it — the seating says how many, which is the part the board does not answer at
a glance.

**Pinned.** `toast.test.ts` drives the whole lifecycle from a clock it owns,
including the four-sixes-shaped bug: a held toast that survives ten times its
life, and a released one that gets a full life rather than expiring instantly.
`ToastHost.test.tsx` pins the region contract and that the action runs before
its toast is cleared. The probe copies a share link in a real browser, watches
the menu close on the same click, finds the news anyway, and waits out the
expiry.

**Gates.** 2246 tests / 107 files, tsc, oxlint, build in budget; run83 both
themes at 1360×900.

## 84. Undo everywhere

`undo.ts` has been generic since §48 — `History<T>`, `record`/`undo`/`redo`,
nothing in it Build-shaped — and it served exactly one screen for thirty-six
sections. This section spends it: the battle, the dungeon editor and the
campaign each get a way back, and the engine needed one addition to make that
honest.

**Wrap the setter, do not sweep the call sites.** Each screen renames the
setter it already writes through and defines a recording one under the old
name — `onChange: writeRoster` in `TableTab`, `[draft, writeDraft]` in
`DungeonsTab`, `[file, writeFile]` in `CampaignTab`. Every existing write
becomes undoable at once, none can be forgotten later, and what each component
hands upward is unchanged. Twenty call sites in the battle alone, none of them
touched.

**The battle records the whole roster, not the encounter.** This is the point
rather than an accident. A walk moves a token (encounter) *and* spends
movement (play); a hit moves hit points (play) and writes the log (encounter).
Recording either half would undo half a thing. `setEncounter` is one line on
top of the roster write, so the funnel was already there.

**`recordStep`: the recorder for screens where speed is not one gesture.**
`record`'s 700ms coalescing is right for the Builder — a nine-letter name is
one step back, not nine — and it was wrong in the battle the first time it ran.
Seating a fighter and clearing the table half a second later are two
decisions, and merging them meant the first Undo threw away the fighter as
well as restoring nothing. A test caught it, then the same shape turned up
twice more: Clear all in the editor, and delete-a-campaign after any press.

What coalescing was actually protecting against there is narrower: one handler
writing twice records the *same* previous value twice, costing two presses to
walk back one change. `recordStep` handles exactly that — identical
consecutive states collapse, nothing else does — and leaves the window to the
surfaces that need it.

So the split is per *kind of write*, not per screen, and two screens use both:

| Write | Recorder | Why |
|---|---|---|
| Battle, everything | `recordStep` | Every write is a press or a resolved action |
| Editor, brush strokes | `record` | `paintAt` fires on every pointer-move; a drag is one act |
| Editor, Clear all | `recordStep` | A press is not part of the stroke before it |
| Campaign, presses | `recordStep` | Start, play, delete, tick somebody in |
| Campaign, notes | `record` | The one typing surface on the screen |

**§76's stopgap retires.** "Restore last encounter" was a single snapshot held
until a new combatant arrived, offered only when the table was empty — the
best a section without undo could do. It is gone: Clear now walks back through
the same forty-step stack as everything else, and its test presses Undo
instead.

**What it says.** Every undo pushes a §83 toast carrying Redo, because a stack
that moves silently is one you cannot trust — and this is why the toast layer
was built first. The battle names the head count when it changes
("Undone — 5 in the fight.") and says the plain word when it does not: a
number is what people undo *about* on that screen, and "Undone — 14 hit
points" for one tick of damage is narration.

**Ctrl+Z on both maps.** The battle folds it into the handler that already
owns WASD and Escape, above that handler's modifier bail-out — undo is the one
command there that *wants* a modifier, and the camera's guard would have eaten
it. The editor gains its own listener, since the rail buttons are a long way
from the square you just painted. Both bow out when a text field has focus:
Ctrl+Z there belongs to the browser's own text history.

Neither listener has a dependency array, matching the battle's existing one. A
stale closure here steps back to a map two strokes old.

**Three stacks, not one.** Each history is component state, so it dies with
the screen and cannot reach across into another — the probe checks that the
editor arrives with an empty stack after an undo on the campaign screen.
`undo.ts` argues the memory-only stance for the Builder and it holds here:
forty copies of a fight is a strange thing to keep for ever to serve one
afternoon.

**Pinned.** Five new `undo.test.ts` cases on `recordStep` including the pair
`record` merges; six on the editor (a stroke is one step, Ctrl+Z, the text
field exemption, Clear all); five on the campaign (both recorders, and the
deleted campaign coming back); four on the battle, plus §76's rewritten test.
`run84.mjs` drives all three screens in both themes and reads the toast's own
Redo.

**Gates.** 2267 tests / 107 files, tsc, oxlint, build in budget; run84 both
themes at 1360×900, with run80, run81 and run83 green as the regression net.

## 85. Every map, without a mouse

Four deferred items that turned out to be one subject: the app can be driven
without a pointer. Two of them close notes earlier sections wrote down as
open questions rather than as omissions, which is the whole reason they were
findable at all.

### The board cursor

§79 looked at the GL canvas, found a surface that cannot be reached without a
mouse, and shipped the honest workaround — a line saying Classic was the
keyboard-friendly map. This is the real answer, and the shape of it is
**§66.1's, not a new idea**.

The tempting fix was to teach the canvas its own keyboard: a second
implementation of "where am I pointing", drifting from the SVG one inside a
section. Instead the cursor is *one square in `TableTab` state*, and both
renderers draw it through the `cursor` prop they have shared since §63.
Neither knows a keyboard exists.

- **Arrow keys move it**, and the *first* press summons it rather than moving
  it — onto whoever is up, so the walk starts where the fight is rather than
  in the corner of a forty-square map. Pressing an arrow to find the cursor
  and having it already gone a square is how you lose track of it.
- **Enter takes the path a click takes** — `tokenClick` if somebody is
  standing there, `paintAt` if nobody is. So every mode the board already has
  (aiming, moving, shoving, placing a light) answers the keyboard for free,
  and none of them can answer it differently.
- **Space stays the end-turn key.** A key that meant "act here" with the
  cursor down and "end my turn" without it is one a DM presses at the wrong
  moment exactly once.
- Escape drops it, after every armed tool and before the drawer: a cursor is a
  place being pointed at, not a thing in hand.
- The camera follows it through `focus`, which already existed for the turn.
  Arrowing off the edge of a zoomed board was the one way to lose it entirely.

**And the board can now be read, not only driven.** One line names the square,
whoever is on it and their hit points, or the ground and its elevation — built
from the *encounter* rather than from either renderer, which is why it is true
in both views. It IS the live region, per §79's rule, so it is announced once.
This is the half of the canvas problem §79 could only work around; the Classic
tooltip now claims only what is still true of it — screen readers and printing.

### The editor's camera

`DungeonsTab` carried a comment saying its zoom-only cluster was a subset of
the battle's, and that full parity was "a roadmap question, not a fact this
comment gets to claim". Answered: WASD pans, `+`/`-`/`0` zoom and fit. **Not Q
and E** — rotation belongs to a view with depth, and the editor is one
top-down drawing surface with nothing to rotate. The comment now says what is
true and what is deliberately absent.

Typing bows out first in both handlers: a W in a dungeon's name must not slide
the map sideways.

### `useRovingTabs`

Three rows of buttons wore `role="tab"`, and a screen reader announced "tab, 1
of 10" for the Builder's spell levels. The user pressed the arrow key that
announcement promises and nothing happened; Tab walked through all ten
instead. The role was a claim the markup did not honour.

Thirty lines, **no state and no effect** — the DOM already knows which tab has
focus and which is selected. It also learns no screen's selection setter:
moving to a tab focuses it and then *clicks* it, so each tablist's existing
`onClick` selects exactly as it does for the mouse. That is what makes three
call sites two props each rather than three wirings. Automatic activation,
because all three switch between views of things you already have.

### Two dialogs, two answers

`ShortcutsHelp` gets a real focus trap — the one `aria-modal="true"` had been
promising since §79. `PopOut` keeps its non-trap, and its header now says that
is **a decision rather than a gap**: a pop-out exists so a DM can keep a stat
block open *while working the board behind it*, and several can be open at
once. Trapping Tab there would forbid the only thing it is for. It carries
`role="dialog"` without `aria-modal`, and the two differ for that reason.

**Pinned.** `useRovingTabs.test.tsx` owns the tablist rule (wrap, Home/End,
one tab stop, disabled tabs skipped, other keys untouched) with one wiring
assertion at a real call site; seven cases on the board cursor; four on the
editor's camera keys; one on the trap. `run85.mjs` does the part jsdom cannot:
jsdom has no WebGL, so every component test of the cursor runs against the SVG
board — only the browser can show the *canvas* being walked by the arrow keys,
which is the claim this section is actually making.

**Gates.** 2290 tests / 108 files, tsc, oxlint, build in budget; run85 both
themes at 1360×900, with run78, run80, run81, run83 and run84 green as the
regression net.

## 86. The narrow pass

Sub-480px, scoped by the user's decision: the player screens work on a phone,
and the two board screens say plainly that they want a tablet. Before this
section the whole stylesheet held exactly one rule below 480 - the update
prompt - so the honest first step was an audit at 380×820, not CSS.

**The audit mostly closed the section on its own.** The hub, the Builder -
ability grid, spell levels, wizard steps and all - and the Characters screen
already walk clean at 380 with no sideways scroll and every game-bar button
in reach: §78's single-column work carried further than the plan predicted,
which had named the ability grid and the `.cs-look` block as likely
offenders. Both fit. The plan was written from suspicion and the audit from
measurement, and where they disagreed the audit won - `.cs-look` keeps its
three columns because three columns *fit*.

**One real defect, found and fixed.** The sheet's character-name input had no
width rule, so it kept its intrinsic twenty-character size, escaped its
banner grid cell and clipped mid-name - at 380 and equally in the 480-720
band, where the banner's phone columns have been live since §54's era.
`width: 100%; min-width: 0` - the input filling its cell is what the design
already believed it did.

**The narrow gate.** At ≤480 the battle's command bar crushes to single
letters over a map nobody can hit, and the editor's brush rail floats over
the drawing; §31.3 built both as full-screen two-handed boards deliberately.
Each now shows a short notice naming itself - "The battle screen wants a
tablet or wider" - with two honest sentences: nothing is lost, and the way
back is right here. A `.narrow-gate` div rides with exactly those two tabs;
**CSS decides, not a resize listener**. The screen behind is hidden, never
unmounted, so rotating the phone to landscape brings the board straight back
mid-fight. The one trap: the boards address their own `main` as
`.app.battle > #content`, and an id outranks any pile of classes - the gate's
hiding rule carries `main#content` to win, and says why in place.

**Nothing above 480 moved.** The probe holds the boundary at 481px - one
pixel over the line, the battle is a battle with its command bar - and the
whole regression net (run78's tablet contexts through run85) stayed green.

**Pinned.** Three App tests ride the gate with the right two tabs and keep it
off the player screens; `run86.mjs` runs a 380×820 context in both themes -
no sideways scroll on hub, Builder (walked end to end) and sheet, the name
input measured inside its cell, both gates with their words, the rotation
round-trip, the gate's button walking home - plus the 481px boundary check.

**Gates.** 2293 tests / 108 files, tsc, oxlint, build in budget; run86 both
themes at 380×820 plus the 481 boundary, with run78, run80, run81, run83,
run84 and run85 all green as the net.

## 87. Two refactors, and the audits that shrank them

The last two items on the deferred list, both filed as "no behavior change" -
and both turned out to be smaller than filed, for the same reason: the audit
that each one's plan demanded came back saying most of the premise was wrong.
Recording that is the work; §87 is the section where two suspicions retire.

### Identity → ChoiceRow: audited, ruled out, recorded

The plan expected a partial conversion - background and class pickers into
ChoiceRow rows, name and ruleset left alone - and instructed reading
ChoiceRow's header first because it states a rule the conversion had to
honour. The header decided it, against the plan's own prediction:

> Your character is always visible. The catalogue of things you have not
> taken is not.

Name, rules, species, background and class are the *first half* of that rule
- they ARE the character - and every choice in the panel is made through a
`Select`, which is already a closed catalogue costing one field of height.
Wrapping those fields in collapsible rows would add a click to reach the
things the rule says must stay on screen; converting the Selects into
ranked-card catalogues would be a redesign wearing a refactor's name. §33
measured this panel at 754px and called it "deliberately the one thing never
compacted", and §87's audit confirms §33 rather than overruling it.

**Zero code moved, and that is the deliverable**: the ruling now stands as a
comment at the panel itself in `BuilderTab`, where the next survey will trip
over it, instead of only in a HISTORY entry nobody re-reads. The §83-87 plan
called the honest partial conversion the success case; the honest number of
catalogues in the Character panel is zero.

### The pill, written once

The survey kept re-filing "pill/pip CSS consolidation", and the §83-87 plan
already cut it down: `.pip` is a 15px circle, `.hud-pip` a clip-path HUD
button, `.tag` a rectangular mono label - they share a word, not a shape.
The audit added `.crow-chip` to the leave-alone list (a deliberately quieter
12px pill on the raised ground) and confirmed the one real duplication:
`.chip` and `.chip-btn` have carried the same four-declaration pill recipe -
sunken fill, 1px border, full radius, 13px - as copies since each was born.

The recipe now lives once, on a grouped `.chip, .chip-btn` rule, with the
whole leave-alone ruling written above it where the next consolidation
attempt will start. What stays separate stays for a reason: display, padding
and colour differ because a remove-button-inside and a press-me are
different shapes, and `.chip-btn`'s `.is-on` accent state and coarse-pointer
size bump are its own.

**Proven equal, not asserted equal.** `check87.mjs` measured the computed
styles of a real `.chip` (a taken feat) and a real `.chip-btn` (a seat
toggle in the Fighters drawer) against the pre-§87 build's measured values -
padding, radius, fill, border, font, and the colour difference that has to
survive. One reading was educational: the chip computes `display: flex`
despite declaring `inline-flex`, before and after alike - it is a flex item
inside `.chips`, and CSS blockifies a flex item's inline-level display. The
check pins the measured truth rather than the declared intention.

**Gates.** 2293 tests / 108 files, tsc, oxlint, build in budget; no probe of
its own beyond `check87.mjs` - "no behavior change" means the existing net
is the test, and run78 through run86 all stayed green.

## 88. The board tells the future

The first section after the deferred list emptied, and the first of the
identity work: two ideas borrowed from the two tactics games that trust
their players with information, chosen because almost everything they need
already existed. Fire Emblem's **danger zone** - every square an enemy could
reach and strike on its next turn, washed red. Into the Breach's
**telegraphs** - what each enemy will actually do when its turn comes, drawn
on the board before it happens. A VTT shows you a map; this shows you the
next thirty seconds.

**One new engine function.** `walkMap` already priced the walk, `planTurn`
already decided the turn, `expectedDamage` already weighed the round, and
§18.1's odds chip already floats a number over a head in all three
renderers. `engine/foresight.ts` adds the one missing piece: `threatened` -
a breadth-first flood turning "the squares it can stand on" into "the
squares it can hurt", stepped like the walk, stopped by what blocks sight.

**Deliberately not a line-of-sight test.** The flood turns corners more
generously than a ray and subtracts no cover, and that is the right kind of
wrong for a warning: FE's wash over-warns and players plant their healer by
it; a wash that under-warned would get somebody killed by a square it called
safe. The shot, when it comes, is still priced by `lineOfSight` exactly as
before. Danger also uses ordinary movement only - a square reachable only by
Dashing is a square arrived at with nothing left to swing (`planTurn`'s own
rule 2, honoured by the wash that predicts it).

**The telegraphs are the cockpit's own planner, told to everyone.** §25
built `planTurn` to propose the active monster's turn; §88 runs it for every
monster that will act - alive, on the map, awake - against the board as it
stands. The walk to where it will stand draws dashed, the strike from there
solid (the GL renderer, having no dash, dims the walk instead - the grammar
survives the medium), and each target's incoming expectation lands on the
§18.1 chip over their head as `~9`. The actor flattening was extracted from
the cockpit's memo into one `battleActors` builder, because two copies of
"who is out of the reckoning" is how two forecasts start disagreeing. An
armed aim owns the chip channel outright; two numbers over one head is noise.

**A forecast, not a promise.** Every turn taken before a monster's changes
the board, so the lines re-form as the fight moves - which is exactly what
ItB's telegraphs are. Budgets are fresh-turn (full speed) because both
futures answer "when its turn comes"; the active monster mid-turn is the
cockpit's business and its proposal already prices the remaining feet.

**Rendering rode existing channels.** The danger wash is a synthetic zone in
the map props - squares, precomputed, tinted red, empty label - so all three
renderers drew it with zero renderer changes, and it lives only in props,
never the encounter: it cannot leak into pathing, hazards or a save (a test
pins that). The telegraphs are one new `intents` prop mirroring the sight
lines in each renderer, plus an `intentLines` builder, two palette inks and
one more line buffer on the GL side.

**Offered before the fight starts, on purpose.** The wash is at its most
useful while the party is still being placed - the deployment phase every
tactics game runs - so the toggles (beside the camera, since they answer the
same "how am I looking at this board" question) gate on nothing but monsters
standing on the map. A sleeping pod is excluded from both futures: a monster
that will not act is not a threat yet, and the wash saying so is what §19.2's
pods are for.

**Pinned.** Seven `foresight.test.ts` cases on the flood (radius in feet,
diagonals, walls, the corner turned the long way at its true cost - the
first draft of that test had the arithmetic wrong, not the flood); five
component tests (toggles, deployment-time wash, telegraph + chip, view-state
purity, the sleeping pod); `run88.mjs` in both themes, including the GL
canvas taking both futures without a console error - jsdom never runs that
renderer. The probe relearned §80's lesson the hard way: SVG `<text>` has no
`innerText`, and the chip must be read through `textContent`.

**Gates.** 2305 tests / 109 files, tsc, oxlint, build in budget; run88 both
themes at 1360×900, with run78 through run86 and check87 green as the net.

## 89. Objectives: what the fight is for

Every fight the app has run had the same unwritten objective - kill
everything, open the After drawer. That is one mission type, and it is the
one tactics games use least: X-COM extracts and escorts, Fire Emblem defends
gates and seizes thrones, Into the Breach counts the turns the grid has to
survive. §89 lets the DM author the mission: **Hold the line** for N rounds,
**Reach the mark** painted on the board, **Protect** a named combatant. The
rout stays the default and stays implicit - the After drawer has been its
judge since §29 and needs no help.

**The judge is pure and the stance is the house stance.** `engine/objective.ts`
is a verdict function over facts the encounter already holds:
`judgeObjective(objective, {round, standing, party, wardStanding})` returns
open, wavering, won or lost - and *nothing ends a fight*. The app notices,
the DM rules, exactly as flanking never added the advantage. Three rulings
inside carry the argument: a fight at round 0 judges nothing, because
deployment is deployment; a loss is never latched, because every loss here -
the party down, the ward down - is a state a Revivify can walk back, and
refusing to notice the recovery would be ruling; protect is never
engine-won, because it is a constraint the fight ends under, and *wavers*
rather than loses while the ward is at nought - dropping to zero is not
dying in fifth edition, and the table rules on the corpse case.

**Standing and mapped are two facts.** The first draft derived the party
from tokens and a map-less fight read as a wipe. `FightFacts` now carries
`standing` (living characters, mapped or not - the tracker has run map-less
fights since §12) beside `party` (squares, which only the mark consults).

**Only the win latches, through the front door.** A component effect watches
the derived verdict and writes `wonAt` plus a log line through the ordinary
encounter write - so the announcement lands in the log, survives a reload,
and un-latches under §84's Undo like any other write. The toast says it out
loud for the eye that was on the board. A win latched stays won when the
rogue steps off the mark: an announcement should not flicker.

**Authoring rode Prep; rendering rode the channels.** The objective lives on
`EncounterState` - saved, cleared and undone with the fight - and is authored
in the Prep drawer: four kind buttons, a rounds count, a ward picker, and a
paint-the-mark tool that toggles squares exactly as the terrain brushes do
(Escape drops it, drawer-close does not). The mark draws as a synthetic
green zone in the map props - all three renderers for free, §88's trick -
and the flag flies on the turn strip: what the fight is for before it
starts, where that stands while it runs (`round 3 of 5`, `the mark waits`,
`Sera is down!`). The debrief opens with the chronicle clause
(`Hold the line for 3 rounds — done in round 4`), and the campaign chapter
remembers it - a chronicle that says what the fight was *for*, not just what
it cost.

**Pinned.** Fifteen `objective.test.ts` cases on the judge (the latch is the
caller's, the answer is the engine's; the map-less hold; the ward healed
back up), five component tests (author + paint, the latch firing once into
log and toast, the flag counting, protect wavering, the chronicle), and
`run89.mjs` in both themes: paint two squares, watch them draw green, reload
mid-deployment and find mark and party both back, stand on the mark, start
the fight, and read the won flag, the toast and the log line. The probe's
lesson: a mid-fight drag is §22.5's armed, budgeted move - the probe walks
onto the mark during free placement and lets round 1 begin on it, which is
exactly the semantics the judge documents.

**Gates.** 2325 tests / 110 files, tsc, oxlint, build in budget; run89 both
themes at 1360×900, with run78 through run88 and check87 green as the net.

## 90. The Delve

The identity work's centrepiece, and the cheapest big feature the app has
ever shipped - because every load-bearing piece already existed. Deployment
has seated the party in room 1 and spread the monsters far-first since
§22.2; fog has remembered what the party has seen since §19.1; a dormant
monster has waited to be found since §19.2; short rests have restored the
right resources since §51; the chronicle has taken a chapter per fight
since §30. What no section had done was *name and pace the loop*: pick a
drawn place, enter it at the door, survive it room by room, and have the
record written. That is the whole of §90 - the roguelite run structure,
X-COM's and every dungeon crawler's, composed out of parts on the shelf.

**One press at the door.** "Begin a delve" sits beside §77's "Use in a
battle" on every saved dungeon: the venue is applied, the campaign's party
is seated without a walk through the drawers, the fog comes down, every
monster on the table goes dormant, and the encounter takes the run's name.
Seating happens one commit later through the ordinary deployment - the map
memos the plan reads must describe the new ground, and this two-step is
pinned by a component test that had to grow a stateful harness to see it
(a synchronous rerender inside an effect-dispatched callback re-enters
React's work loop; App holds the roster in state, so the harness does too).

**Almost everything is derived.** `engine/delve.ts` stores three things -
the name, the rests taken, who fell where - and computes the rest from
facts the encounter already holds: a room is *unseen* until the fog
remembers a square of it, *held* while a living monster stands in it
(sleeping counts - a dormant guard still holds the guard room), *cleared*
otherwise, so an empty room clears by being walked through. A hidden room
is not on the panel until found, and finding one grows the total - exactly
what finding a hidden room should do to a delve. A derived fact cannot
drift from the board; only the three persisted fields could, and they are
records, not states.

**The pacing is offered, never enforced.** `breathTime` - no living monster
awake - is the moment between rooms every crawl is made of, and it puts a
"Catch your breath" button on the turn strip; pressing it is §51's party
short rest with the delve counting it. Whether the party gets ten quiet
minutes is the table's economy: the app notices, the DM rules, nothing
limits the count. The strip itself is one mono line beside §89's flag -
`1/8 rooms · 1 rest` - counting rather than narrating.

**The fallen are a record, not a state.** A character at nought during a
running delve is latched once - name, room, round - through the ordinary
write path (§89's pattern: logged, reload-proof, undoable), and healing
them back up does not un-fall them, because the chronicle keeps moments.
Dropping to zero is still not dying in fifth edition; the line says
"falls", and the table rules on the rest.

**The chapter says what the run was.** At payout the chronicle's clause is
the whole delve in one line - `The Sunken Vault — 6 of 8 rooms cleared,
2 short rests; Sera fell in room 3` - in the debrief, in the campaign's
chronicle beside §89's objective clause, written from the same derived
facts the strip was counting all along.

**Pinned.** Ten `delve.test.ts` cases (standings, the sleeping guard, the
walked-through empty room, the breath, the words, one memorial per name);
five component tests (the one-press door with campaign seating, the strip,
the counted breath, the fallen latch surviving a heal, the debrief and
chapter); `run90.mjs` in both themes driving the real loop - author a
goblin denizen on the Dungeons screen, press Begin a delve, read the
counters, watch the goblin stay unseen under fog, take the breath, reload
mid-run and come back mid-run.

**Gates.** 2340 tests / 111 files, tsc, oxlint, build in budget; run90 both
themes at 1360×900, with run78 through run89 and check87 green as the net.

## 91. The Fallen

The last name on the identity list, and the smallest: Fire Emblem's
permadeath *culture* without its rule. What makes a loss land in that game
is not the mechanic - it is the roll call afterwards, the space where a
name used to be. This app already had every fact a memorial needs; what it
lacked was the page.

**Nobody dies by app.** The stance §89 and §90 sharpened gets its hardest
test here and holds. Dropping to nought is not dying in fifth edition;
three failed saves is, and even then the table holds a Revivify, a bargain,
a retirement. So the battle's After drawer *notices* - whoever is at
nought is listed, with "dead by the dice" appended when the failures say
so, and the room they fell in when the delve knows it - but the app writes
no memorial on its own. The button is the DM's pen: "Lay to rest" copies
the name, the where and the date onto the campaign's roll, says so in the
log and the toast, and then stands down ("on the roll") so a second press
cannot double a grave. A component test pins the hardest half: three
failures on the dice and the roll still empty, because noticing is not
ruling.

**A memorial edits nobody.** Laying someone to rest touches no roster
entry and no combatant - the name is *copied* onto the memorial precisely
so the roll survives the roster forgetting them, the same reasoning that
keeps a deleted character's id in the party list. The Campaign screen
carries the roll, oldest first the way a roll is read, each name with its
where and its date, an **epitaph** field for the DM's own words (typing
coalesces under §84's recorder, like the notes), and a **Strike** behind
§76's confirm - for the mistaken press, or the Revivify that landed after
all. Striking the last name takes the empty graveyard with it: a campaign
with nobody dead does not carry one around.

**Uncapped, unlike the chronicle.** Fights are routine and their record
caps at fifty; deaths are not, and a roll of honor that forgets its oldest
names is not one.

**Pinned.** Four store tests (the roll in order, the words written and
taken back, the strike and the empty roll, hydration dropping only
garbage); three battle tests (the offer and the press, dead-by-the-dice
noticed but never written, no campaign no offer); three campaign-screen
tests (no empty graveyard, the roll with its where and epitaph, the
two-press strike); `run91.mjs` in both themes - a campaign started, a
fighter dropped in a real fight, the memorial offered and pressed, the
epitaph typed on the Campaign screen and still there after a reload.

**Gates.** 2350 tests / 111 files, tsc, oxlint, build in budget; run91 both
themes at 1360×900, with run78 through run90 and check87 green as the net.

## 92. Seats and intents: the table's bones

The first section of the multiplayer arc, and deliberately the one with no
network in it. The destination is phones at the table - every player
holding their own sheet, queueing their move while somebody else's turn
runs - and the bones of that are not a transport, they are a data model
and an authority rule. Both are settled here, and the section ships useful
on its own: pass-the-tablet play, today, on one device.

**The authority rule is the house stance, structural at last.** The DM's
device is the table. A player holds a *seat*; a seat never writes the
fight - it writes an *intent*, a proposal in the command menu's own
vocabulary, and the DM runs it. That is §25.4's "the cockpit proposes,
the DM runs it" with a person doing the proposing, and it is what makes
the eventual sync trivial rather than terrifying: one writer means no
merge to resolve, ever, so §94's transport can be a dumb relay instead of
a database. `src/seats.ts` is all of it as pure data - one seat per
character (re-claiming is a phone rejoining, never a doubled chair), one
plan per combatant (your latest plan is your plan), and `describeIntent`
saying it back, with `other` deferring wholly to the player's note because
a table's plans are bigger than any enum.

**Ephemeral by design, and the design is the argument.** Plans live in
component state beside the encounter, never on it - the user's own call,
and the right one. A proposal is not fight state: it must not survive in
a save, land in the log unrun, or be a step Undo walks back through. It
exists exactly until the turn it was for ends, and `advance` takes it
along. (Locally the state answers to `plans`, because §88's telegraph
channel already took the name `intents`.)

**Two faces of one block in the cockpit.** While somebody else is up, a
selected character composes: what they will do, who they will do it to
(the target list wears the same fog veil as the aim chips - no planning
around what the party cannot see), and their own words. On their turn the
strip flies ✋ and the block turns accent-bordered with the §25.4 buttons.
**Run it is wired for the attack** and takes exactly the path a click
takes - `maySwingAt`, extracted from §22.6's tokenClick, guards both, so
a plan can never do what a click could not. Every other kind is a stated
intention with Done and Decline: wiring Dodge or a spell through the
command menu is real work §93 can take up, and a plan the DM performs
with the ordinary controls is already the whole payoff at a table.

**Pinned.** Three `seats.test.ts` suites on the model; three component
tests (the composer refusing the active character and replacing plans;
Run it spending the action through the click's own path, initiative set
by hand so the order cannot surprise; the plan dying with its turn);
`run92.mjs` in both themes - compose during the goblin's turn, watch the
strip flag it, read it back words and all, run it, and find the dice
rolled against the goblin's real AC.

**Gates.** 2356 tests / 112 files, tsc, oxlint, build in budget; run92
both themes at 1360×900, with run78 through run91 and check87 green as
the net.

## 93. The player's seat

The second section of the multiplayer arc: the screen a player will hold.
§92 settled the bones - seats, intents, the DM-runs-it rule - and this
gives them a body sized for the hand: one character's view of the table,
proven at 380 pixels wide, still on one device, with §94's transport left
to slot in underneath.

**The seat is the hand; the board stays with the DM.** `SeatTab` shows
what a player at a real table holds: their own sheet's play surface (the
same `PlayCard` the cockpit uses, taking only the three props it needs),
where the fight stands - "Basher is up — 2 turns to yours", counted by
walking the initiative order - and §92's composer for what they will do
when their turn comes. What it deliberately is not: a second battle map.
It cannot move a token, roll an attack, or end a turn, because the §92
authority rule is enforced the strongest way there is - by having no
button for any of it. On their turn it reads the plan back with "It is
in the DM's cockpit — the table runs it."

**One queue, at last actually one.** §92's plans lived in the battle
component and died with it; §93 lifts them to App, so the seat and the
cockpit write the same array and a plan survives the DM stepping out to
another screen. The lift kept §92 intact: the battle takes the queue as
an optional prop and falls back to its own state, so every §92 test and
any standalone embedding is untouched. Still ephemeral - in memory beside
the stores, never in them - which is the §92 argument carried forward
unchanged.

**Three doors in.** A hub entry beside Run a battle ("Take a seat"), a
picker on the screen itself, and `#seat=<rosterId>` in the address bar -
§45's fragment discipline, read synchronously at boot and stripped after,
so a link can hand a phone its chair the moment §94 gives phones a way to
listen. Claiming re-claims (a phone rejoining is not a second chair), and
leaving empties only the seat, never the character.

**One honest shortcut, recorded.** The composer's target list wears the
fog's *memory* (`explored`) rather than the party's current sight - the
seat has no sight engine, and shipping one there would be a second copy of
the §19 model waiting to disagree with the first. A hidden monster stays
unnameable either way; the gap is a monster standing on ground the party
has seen but cannot see now. The cockpit's own veil still governs what
Run it will actually do.

**Pinned.** A seat-fragment suite in `share.test.ts`; five `SeatTab`
tests (the picker claiming a chair, the truth told when you are not in
the fight and when it has not started, the turns-to-yours count and a
plan queued into the shared array, the your-turn read-back with no Run
it button anywhere); `run93.mjs` in both themes - queue from the seat,
find the same plan flying on the DM's strip with the §25.4 buttons under
it, then shrink to 380×820 and find the seat legible, up-to-date, and
free of sideways scroll.

**Gates.** 2362 tests / 113 files, tsc, oxlint, build in budget; run93
both themes at 1360×900 plus the 380-wide pass, with run78 through run92
and check87 green as the net.

## 94. The wire

The multiplayer arc's third section, and the one where two screens first
talk: `src/sync.ts` puts a transport behind an interface - `send`,
`onMessage`, `close`, nothing else - and ships exactly one real
implementation, **BroadcastChannel**. Every tab of this browser, this
origin. That is not a placeholder: it is a second screen at the table
today - the DM's laptop hosting, a tab handed across as a player's seat -
and it proves the entire protocol end to end with no server, no accounts,
and no new way to fail. §95 swaps the implementation for a networked one
and nothing above the interface changes: persist.ts (§24) played this
exact trick on storage, and it held.

**The protocol is the §92 authority rule with message names.** One host -
the tab showing the battle - and everything flows through it. Down the
wire go `state` (the whole roster, the encounter riding on it) and
`plans`; up come *operations* - queue this intent, withdraw that one,
here is my own play state - and `hello`, which a host answers with the
truth. A seat never sends state, so there is never a merge; a host never
takes dictation about state, so a second host or a §95 relay echo cannot
overwrite the truth source; a seat never applies an operation it
overhears on the broadcast bus. Those three sentences are `hostApply` and
`seatApply`, pure functions the tests pin without a channel in sight -
the React wiring in App is plumbing around them, reading the current
world through refs because the wire opens once and outlives every render.

**The seat now speaks only in operations.** §93's SeatTab handed back
whole plan arrays and roster writes; §94 narrows its props to `onQueue`,
`onWithdraw`, `onPlay` - and the component cannot tell whether App
applies them locally (one device, no wire, exactly §93's behaviour) or
also sends them to a host whose echo confirms what the optimistic local
apply already showed. Convergence needs no cleverness because the host's
broadcast is always the last word.

**Two guards worth their comments.** A tab applies incoming state only
while its *seat screen* is up - a tab editing a character in the Builder
must not have the host's broadcasts land on a half-typed name. And
`state` carries the whole roster, portraits and all, which structured
clones make free in-process and a network will not - slimming it is
recorded here as §95's first job, where §95 will trip over it.

**Pinned.** Five `sync.test.ts` suites - the host applying ops and
refusing dictation, the seat taking truth and ignoring overheard ops, the
paired in-memory wires delivering without echo; SeatTab's tests reworked
to the op-shaped props; and `run94.mjs`, the arc's first two-page probe:
a 1360-wide DM tab and a 380-wide phone tab in one browser, the phone
queueing "Attack Goblin — from the cheap seats", the plan flying on the
DM's strip when the turn arrives, "You're up!" arriving back on the
phone, and Run it clearing both ends.

**Gates.** 2367 tests / 114 files, tsc, oxlint, build in budget; run94
both themes, with run78 through run93 and check87 green as the net.

## 95. The relay

The multiplayer arc closes: the table meets over an actual network. The
§94 interface takes its second implementation - `relayWire`, JSON on a
websocket - and the repo grows a `relay/` directory holding the server
side twice over: a Node room for the laptop at the table and a Cloudflare
Worker for the cloud, interchangeable because both are the same sentence -
*forward every message to every other member of the room, store nothing*.
A relay is a networked BroadcastChannel, so the §92-§94 protocol rides it
without a line changing; the room code is the whole secret, minted
unguessable from an alphabet with no 0/O or 1/I/L to squint at across a
table.

**Chosen over WebRTC, deliberately.** The §94 write-up left the transport
open; the deciding argument was what phones do at a table - they lock,
and a locked phone's WebRTC pairing is a QR dance to rebuild, per player,
per drop. The relay's reconnect is invisible by construction: the socket
reopens with a capped backoff, `onOpen` fires, a host re-says the truth
and a seat re-says hello, and the room converges - behaviour §94 already
shipped and tested. A message sent while the socket is down is dropped,
not queued: state and plans are re-broadcast whole on reconnect, and a
stale op replayed late is worse than one retyped.

**The invitation is one link.** §93's fragment grew into
`#seat=<id>&table=<room>&relay=<url>` - parsed as the query parameters it
now is - so the DM's **Prep drawer → The table** mints the room and lists
a per-character link that hands a phone its chair, its room and its door
in one paste. Select-on-focus instead of a copy button, because a copy
button needs a clipboard permission and this needs none. The config
persists, so the phone that reloads bare and the DM who closed the lid
both walk back into the same room; without a relay configured the wire
stays §94's BroadcastChannel, zero-config as ever.

**The state travels slim.** §94 recorded the whole-roster broadcast as
this section's first job, and it was: `slimRoster` strips the §24.4
portraits before the wire (a roster of five can carry a quarter-megabyte
of faces, free as a structured clone, rude on every hit point typed), and
`mergePortraits` lets a seat keep the faces it already knew - a device
that never knew one shows none, exactly the share-link rule (§45).

**Pinned.** Room codes (shape, no lookalikes, fifty distinct), slim and
merge (the untouched entry stays reference-equal), both invitation
fragments (both halves or nothing); and `run95.mjs`, the arc's strongest
probe yet: a real `node relay/server.mjs` process, the DM in one browser
context, the phone in a **separate** context with separate storage - a
different device in every way the app can measure - joining by the
pasted link, receiving the entire fight on hello, queueing "Attack
Goblin — over the wire", and watching Run it clear both ends. (The probe
also caught `npm install ws` pruning the ad-hoc playwright-core; both are
honest devDependencies now.)

**Gates.** 2371 tests / 114 files, tsc, oxlint, build in budget; run95
both themes, with run78 through run94 and check87 green as the net.

## 96. The Jackbox join, and the roster that stays yours

Two asks from the table, one section. **Joining should feel like Jackbox**:
a code on the DM's screen big enough to shout, typed on a phone, and an
honor system of friends picking their own chairs. And **a player's changes
should live on their phone** - which turned out to be half feature, half
bug fix.

**The bug first, because it was real.** §95 applied incoming state through
the ordinary roster write, which persisted the host's roster straight over
the joining device's own. Harmless on the fresh phones the §95 probe used;
data loss on a phone that had characters of its own. The fix is the
feature: **the table's roster is its own store on a seat device**
(`dnd-forge:table-roster:v1`) - the synced fight lands there, survives a
reload and a dead relay (the player's hit points and slots are on their
phone, as asked), and never touches the characters they built for
themselves. On the same-browser broadcast wire the tabs already share one
roster and keep sharing it; the split exists exactly where two devices
exist.

**The join is a code.** The seat screen grew the Jackbox door: a six-fat-
character room code field, the relay URL remembered from the last table
this device sat at (typed once, or never - a seat link still carries it),
and a name for the lobby. The DM's table panel now leads with the room
code set like a title card - readable across a physical table - and lists
who sat down: the protocol grew `sit` up and `seats` down, so every lobby
shows "Basher — Alex". **An honor system on purpose**: a taken chair still
sits, because rejoining IS re-sitting; the label is the whole lock, which
is exactly how a table of friends actually works.

**The seat survives everything a phone does.** The chair is persisted
beside the room, and a device that held both boots straight back into its
sheet - a mid-session reload (or the browser evicting the tab) lands the
player where they were, with the table roster already local and their
queued plan restored by the host's echo on hello.

**Pinned.** hostApply takes `sit` and refuses `seats` dictation; the seat
takes `seats` truth and ignores overheard sits; six SeatTab tests cover
the door, the waiting lobby, the taken-by labels and the name on the sit
op. `run96.mjs` runs the whole story across two isolated contexts and a
real relay: the code read off the DM's Prep drawer and typed on the
phone, the lobby naming Alex on both screens, the plan queued and then -
the phone reloading cold - seat, table, fight and plan all walking back
in, with the phone's own roster verified byte-identical through
IndexedDB (where §24 actually keeps it; the probe's first draft read
localStorage and asserted on two empty strings - a false PASS in dbg and
a false FAIL in the run, both from the same wrong key).

**Gates.** 2374 tests / 114 files, tsc, oxlint, build in budget; run96
both themes, with run78 through run95 and check87 green as the net.

## 97. The dead spot: kept marks and an honest line

§95 wrote the rule and §95 wrote the cost, in the same comment: a message
sent into a dead socket is dropped, not queued, because a stale op
replayed late is worse than one retyped. For operations that call stands -
the turn a plan was queued for may already have run by the time the line
returns. But the drop was eating two things that are not operations: a
player's `play` marks and their `sit`. Each carries the sending device's
own current truth (§92's rule - a player owns their hit points and their
chair), and the reconnect made losing them worse than silent: the host,
answering the rejoin hello, broadcast its own stale copy of the fight, and
the player watched the damage they had marked in the dead spot get undone
by the screen in front of them.

**The pocket.** The wire itself now keeps what it could not say -
`noteUnsaid` folds a failed send into an `Unsaid` record, latest per
character, and its default case is where §95's decision survives the
feature that softens it: an intent, a `state`, a `hello` offered to the
pocket comes back refused. On reconnect the held messages go out *after*
`onOpen` - hello first, so the host knows someone is back before their
marks arrive - and said is said: the pocket empties on the way out, so a
second drop re-says nothing stale. Two pure functions, tested with no
socket in sight, same as `hostApply` before them; the wire test walks a
fake WebSocket through the whole dead spot - drop, pocket, reconnect,
hello-then-marks, op still gone.

**Rejoining is re-sitting, said as well as meant.** §96 made the claim;
§97 makes the seat's `sayAgain` send its own chair after every hello. The
case it heals is the host reloading while a phone was in the dead spot:
the lobby comes back empty and stays empty until the chairs speak up,
which they now do without being asked.

**The honest line.** `relayWire` grew `onStatus`, App keeps `linkUp`, and
the seat shows a strip when the answer is no: the line is down, the marks
you make are kept and re-said, and the one thing that does not travel - a
plan - is named, with what to do about it. A strip, not a lock: the sheet
stays usable because the pocket makes it safe to use. The same-browser
broadcast never shows it, having no line to lose, and the wire closing on
purpose says nothing - a status callback firing into an unmounting
component was the one new failure mode this could have shipped.

**Found on the way.** `npm run build` had never worked on Windows: both
post-build scripts resolved `dist/` through `new URL(...).pathname`, which
on Windows is `/C:/...` - a path fs cannot open - so build-sw reported "No
dist/" over a dist that existed. CI never saw it because Linux pathnames
survive the idiom. Both now use `fileURLToPath`, the form
`scripts/audit/refresh.mjs` already had.

**Gates.** 2380 tests / 114 files, tsc, oxlint, build in budget.

## 98. A spell is not `other`

The seat §92 built speaks the command menu's vocabulary - attack, move,
dash, dodge, disengage, help, hide - and half of every party casts for a
living. Their whole turn arrived as `other` plus free text, which the DM
read, interpreted and retyped: exactly the round trip the plan queue
exists to remove.

**`cast` is an IntentKind now**, and the plan names the spell: picked
from the caster's own castable list - `spellcasting.castable`, the same
list the sheet prints, granted spells included - never typed. The name
rides the intent beside the id, so every screen can say "Cast Fireball
at Goblin A" without a lookup, and a plan that lost its name (an old
save, a foreign wire) still reads as "Cast a spell" rather than
crashing into the gap. The target is optional, because Fireball lands
on a square as often as a person; whoever it is for, the composer's
"nobody in particular" is a real answer. Both composers grew the same
control - the phone's seat and the cockpit's pass-the-tablet block -
and only a caster is offered the word: a fighter's menu is exactly as
long as it was.

**Run it does not run a cast, and that is a decision, not a gap.** §92's
rule is that a plan can never do what a click could not, with `maySwingAt`
as the shared guard - and the Table has no single click that casts a
spell. A cast is a resource choice the plan does not carry: which slot,
upcast or at level, pact magic or the ordinary grid for the Warlock who
has both. Automating it would mean inventing answers the player never
gave. So the slot and any upcast ride the note - a table conversation,
not a field - and the DM runs the cast with the ordinary controls that
sit beside the plan: the action pip, the slot pip, Done. The §92 comment
already said it: everything a plan cannot automate stays a stated
intention the DM performs.

**Pinned.** describeIntent's cast lines, name-and-all and nameless; the
wizard composing Fireball by name from her seat; the fighter never
offered the option.

## 99. Housekeeping a fresh clone found

Three small things §97's fresh clone tripped over, fixed in one pass
rather than re-found in three.

**A `.gitattributes`.** The repo had none, so autocrlf on Windows checked
files out with CRLF and the regression snapshot showed as modified with
an empty diff on every clean clone - dirt that never washes. `* text=auto
eol=lf` ends it, `*.png binary` says what the screenshots are, and the
tree was renormalized under the new rules (a no-op for content - every
file was already stored with LF).

**The scratchpad probes, documented.** `scratchpad/` is one `runNN.mjs`
per shipped section - Playwright driving the built app, screenshotting
what the section built, PNGs kept as the record the Gates lines cite -
and development.md said not one word about it. Now it does, including
the honest operational note: the Chromium path at the top of each probe
is per-machine, and each expects the preview server on the port it names.

**"Which screens", untrue since §93.** development.md still said phones
were out of scope by decision. The two-handed screens keep their tablet
floor and §86's gate says so on screen - but the player's seat is
*designed at* 380px, and the doc now says both halves instead of the one
that stopped being the whole story.

**Gates.** 2382 tests / 114 files, tsc, oxlint, build in budget.

## 100. The wire types its input

Asked directly before the relay went to the cloud: can a stranger who
reaches this pwn the phones at the table? The audit's answer was no - no
HTML sinks anywhere in src, React escapes what it renders, §96
quarantines synced state away from a device's own roster, and the worker
stores nothing - but it also named the two cheapest places the answer
relied on luck rather than a check. Both are now checks.

**A frame bigger than a message is not a message.** One megabyte - the
worker platform's own per-message ceiling - and the wire drops it before
JSON.parse, so a stranger who found the room cannot make a phone chew a
frame no honest sender would produce.

**A frame not shaped like the protocol is not a message.** `isTableMessage`
gates the network wire: every kind the protocol speaks, checked shallowly
- the discriminant, the fields each kind stands on, intent kinds against
the real enum - and everything else dropped before hostApply or seatApply
see it. Shallow on purpose: the deep defense is that hostile data has
nowhere to go, and a schema pretending otherwise would be a second place
to keep the types. Only the network wire pays the toll - the same-browser
broadcast is this browser talking to itself.

What the boundary deliberately does not try to fix, recorded where it was
decided: the room code admits whoever holds it. That is the Jackbox
model, chosen in §95 - a stranger with the code can grief the fight
(spoof state at seats, rewrite hit points at the host) until the DM
closes the table, and the defense is the same as Jackbox's: don't post
the code, close the room when the session ends. The host still refuses
state dictation and every device's own roster stays its own.

**Pinned.** The guard's accept table - all eight kinds - and its refuse
table; the wire dropping an oversized frame, a misshapen state, an
unknown kind, then speaking the protocol unbothered.

**Gates.** 2384 tests / 114 files, tsc, oxlint, build in budget.

## 101. The invitation in the hand and under the camera

A seat link was a readonly input you select and carry yourself. The ask:
share it the way phones share things, with a QR when that fails. Built
the other way up, because at a physical table the QR is not the
fallback - the DM's screen faces the players, and pointing a camera at
it IS the handout. The share sheet is for the player who stayed home.

**The QR encoder is hand-rolled** (`engine/qr.ts`), §66's reasoning
again: the alternative was a dependency, and the first alternative
anyone reaches for is a QR image API - which would ship the room code,
the whole secret of §95, to a third party to make a picture of it. Byte
mode, level M, versions 1-10 picked by fit (a seat link is ~140 bytes;
version 10 holds 213), Reed-Solomon over GF(256), the eight masks
scored by the standard's four penalty rules, the BCH format and version
words. Too long throws rather than lying with a picture.

**Proven by a decoder it has never met.** `jsqr` (dev-only) rasterises
and decodes every matrix in `qr.test.ts` - a real seat link and one
text per version band, byte for byte - because a structural self-test
only proves the code agrees with itself. The proof was earned: the
first build failed everywhere, and a differential against a second
independent encoder (borrowed for one session, then removed) pinned
both bugs in minutes after an hour of staring at correct-looking
arithmetic - a Reed-Solomon generator built in reverse, and the format
word's fifteen bits laid out in a convention half-remembered from a
different library. The differential harness is the lesson worth
keeping: when a hand-rolled codec fails against its decoder, diff it
cell-by-cell against a known-good peer before re-deriving math.

**On the screen**: each seat row in the Table panel grew a Share button
- `navigator.share`, rendered only where the platform has a sheet - and
a QR toggle that always works, drawing dark-on-white whatever the theme
because a camera is not a theme's audience. Verified in the running app
against the deployed relay: the Prep drawer, a real room, the QR
carrying seat, room and relay in one frame.

**Gates.** 2389 tests / 116 files, tsc, oxlint, build in budget; the QR
cost the TableTab chunk ~5 kB of its 312 kB budget. Verified live in the
preview browser against the deployed relay.

## 102. The build, named on the door

A small ask - a version in a footer - with one real decision inside it:
what is this app's version? Not package.json's 0.0.0, which is a
placeholder nobody bumps, and not a semver invented for the occasion,
which would be a second number to forget. This project's real version
has been on every commit and in every code comment for a hundred
sections: the § number. So the title screen's footer now says which
build it is - `§102 · <commit>` - and both halves are **derived at
build time**, never typed: vite.config.ts reads the newest `## N.`
heading out of HISTORY.md and asks git for the short hash, so shipping
a section IS bumping the version. A build with no git (a tarball)
shows nothing rather than a guess.

Why the title screen: it is the hub (§35), in front of everyone at
boot, and a bug report that starts with what this line says has
already answered "which version are you on". The line sits under the
privacy note, mono like every other number the app shows, dim enough
to be furniture.

**Pinned.** The footer test asserts a `§<number>` renders - through the
same define the build uses, so the test fails if the derivation breaks.
Checked in the running app: `§101 · 5339f8b` before this entry existed,
which is exactly the point - appending this section is what makes it
say §102.

**Gates.** 2390 tests / 116 files, tsc, oxlint, build in budget.

## 103. The session: protocol policy behind one seam

An architecture review asked where the multiplayer arc's complexity
actually lives, and the answer was embarrassing in a specific way:
sync.ts held the tested message algebra, and the entire protocol
*policy* - who answers a hello and with what, what a rejoin re-says,
which roster incoming truth may touch - lived inline in App's wire
effect, threaded through eight refs, with a suppressed lint and not one
test. Every bug this arc has had (§96's data loss, §97's dead spot)
lived exactly there.

**`tableSession` moves the policy behind an interface small enough to
hold**: a role (`host`/`seat`/`off` - the §92 rule as a switch), `say`
for operations, `announce` for changed truth (a non-host announcing is
a no-op, the protocol rule kept where the protocol lives), and `close`.
The caller hands in a `world` of current-value readers and takes events
back; §96's quarantine verdict rides the event as `home: 'own' |
'table'`. App keeps only the React binding - the refs survive, but as
the world adapter behind one construction site rather than logic
threaded through a handler.

**The wire is the session's seam, and it is injectable because three
adapters really cross it**: broadcastWire in a browser, relayWire over
the network, and pairedWires in the tests - which is what finally lets
two whole sessions converse in a test, no browser, no component. Six
new tests do exactly that: the hello answered with the whole truth
slim, the quarantine landing truth in the right home, faces kept from
the table roster, an operation up and the truth back down, off being
off, and the rejoin re-saying hello-then-chair through a fake socket.

`CONTEXT.md` arrived alongside - the multiplayer domain's glossary in
one page, so "session", "chair", "truth" and "dead spot" read the same
in code, HISTORY and reviews.

## 104. The map contract, and the trap the spread ate

The same review found a bug wearing an architecture costume. §66 named
`IsoMapProps` precisely so "a prop added to one renderer can't silently
never reach the other" - and then the top-down map's props stayed an
anonymous inline type, and the battle screen spread one *untyped*
literal into all three renderers. A JSX spread from a variable gets no
excess-property check, so when §81 gave the flat map `sprung`, nothing
said the tactical view never learned the word: **sprung traps were
invisible through FFT's lens**, and had been since §81 shipped.

**The fix is a seam, not a patch.** `mapContract.ts` holds the one
named interface all three renderers answer - `MapCoreProps`, with
`sprung` where it always belonged - plus each projection's declared
extras (`orientation` for the iso pair; `authoring` and `onPaintEnd`
for the top-down map). The caller's literal is typed against the core,
so the next dropped prop is a compile error, not a quiet absence. And
the traps draw: the SVG iso view restates §81's circle-and-cross at the
face centre, the GL view rides the over-everything pass in ruler ink,
and both obey the §81 rule - only the sprung ones, because a trap the
party can see is not a trap. Pinned from both ends: a render test
through the GL component's SVG fallback, and a geometry test on the
line buffer.

## 105. One composer, two chairs

§92's plan composer existed twice - ~115 lines in the seat, ~115 in the
cockpit's pass-the-tablet block - and §98's cast feature was propagated
into both by hand, which is the empirical proof the copies wanted to be
one module. Ten rows of drift had already opened between them, most
accidental (one checked `c.hp`, the other `hpOf()`; one labelled
targets `t.label`, the other `nameOf(t)`).

**`PlanComposer` is the one module**: the kind menu, the cast picker
with its sort and its cantrip labels, the target picker, the note, the
disabled rule and the intent construction. A `perspective` picks the
voice - the seat speaks *to* the player, the cockpit *about* them - so
every aria-label the tests knew survives verbatim.

**What deliberately stays the chair's own**, because the drift there
was recorded, not accidental: the target list (§93's decision - the
seat sees through the fog's memory, the cockpit through live sight - so
the list is an input, and the rule does not live in the module), the
castable derivation, and the commit with its announcement - the seat's
travels a wire, the cockpit's lands straight in the lifted queue.
All 224 existing tests across both screens pass unchanged, which is
the extraction saying it changed nothing but the number of copies.

**Gates.** 2398 tests / 116 files, tsc, oxlint, build in budget - and
the TableTab chunk got smaller, which is what deleting a copy does.

## 106. Hit points get one home, and it is a module

The review's fifth candidate, and the one whose absence was loudest: the
multiplayer design's deepest rule - **a character in the fight is not a
copy of them** - was implemented as two closures in the middle of a
7,500-line component. A monster's hit points ride the combatant because
a goblin exists only for this fight; a character's live in their
`PlayState` because they outlive it and the player owns them (§92).
Reconciling those is what `hpOf` and `applyHp` did, and the only way to
test either was to mount a whole battle screen. `TableTab.test.tsx`
literally has a `describe('hit points have one home')` doing exactly
that.

**`hitPoints.ts` is three pure functions.** `hitPointsOf` reads from
whichever store owns the number, `combatantName` from whichever store
owns the name, and `applyHitPoints` writes - returning **the new
roster** rather than calling a setter, because the encounter folds into
the roster (`updateEncounter`) and the battle screen's own
`setEncounter` was doing that one layer down anyway. So both stores
travel home as one value, one write, one undo step. The one thing the
module cannot know is a character's maximum, which comes from deriving
their build, so it is injected as `maxOf` and the caller - which
already memoises those derivations per render - hands one in.

The bookkeeping came with it, because it is part of the rule rather
than part of the screen: the tally records the hit capped at what was
actually there to take, marks the blow that downed them, and **pain is
an alarm clock** - damage wakes a dormant monster and says so in the
log.

**The call sites did not move.** `hpOf`, `nameOf` and `applyHp` remain
as three-line closures over this render's roster and derivations, so
all 117 uses across the battle screen are untouched. The knowledge
left; the local names stayed. Eight new tests exercise the rule
directly - both stores, the tally cap, the alarm clock, and the stale
token whose character has left the roster, which returns the roster
unchanged rather than throwing and taking the fight down with it.

## 107. The forecast, peeled

The first cut along the drawer registry, taking the region that touches
least: "what will this fight do" is one question with three answers -
the damage model's expectation, a fixed-seed 200-run balance dial, and
a thousand-run distribution on request - and nothing else on the battle
screen reads any of them.

**The simulation state went with it**, which is what makes this a
module rather than a moved block. `sim` and the effect that clears it
when the sides change now live inside `ForecastPanel`, so the screen
above hands in three facts and learns nothing about how a simulation is
run or when its answer expires.

Found on the way, and worth recording because it nearly shipped: the
first draft of the extracted `balanceWord` was **rewritten from memory**
rather than moved, and it invented different bands - a 0.6 boundary
where the real one is 0.55, and "grim"/"a slaughter" where the real one
says "desperate"/"a likely wipe". Nothing would have failed; the app
would just have started describing fights differently. Moved verbatim
instead. The lesson is the one this project keeps relearning about
provenance: a thing that is being *moved* must be moved, not recalled.

**Not done, and why.** The same review proposed folding six
"mutually-exclusive tool booleans" into one union. Read in the code
rather than in the summary, they are not mutually exclusive: the Escape
handler is a deliberate **priority stack** - aim, then grab, then the
light, then the mark, then the move, then the placement - so a DM
holding a placement *and* an aim drops the aim and keeps the placement.
A union makes that unrepresentable. Converting them would be a
behaviour change wearing a refactor's clothes, and it needs a decision
about whether one tool at a time is the rule, not a mechanical edit.
Recorded here so the next review stops finding it.

**Gates.** 2406 tests / 117 files, tsc, oxlint, build in budget;
TableTab down from 7,554 lines to 7,325.

## 108. Four more peels, and the one that stayed

§107 cut the first region off the battle screen; this takes the four the
review said were next, each on the same test: does anything else on that
screen read this state?

- **The encounter library.** The shelf, the name being typed, and three
  verbs. `prepName` went with it - the screen above never had a use for
  a half-typed label. Loading is handed back up, because reseating a
  saved fight against *today's* roster is the fight's knowledge, not the
  shelf's.
- **The table.** The room, the chairs and the invitations (§95, §96,
  §101), with two pieces of typing state: the relay URL being entered
  before a table exists, and which seat's QR is open. It takes a named
  guest list rather than the roster, so the panel never learns what a
  character is.
- **Group saves.** A fireball in three clicks. The *call* - which save,
  what DC, how much, half on a pass - is the panel's own state; the
  fight math stays where the fight is, because applying damage walks
  every combatant and lands in two different stores. So the handlers
  take the call as an argument instead of reading it out of a closure,
  which is the seam that made the split possible at all.
- **The fallen** (§91). **Nobody dies by app**: the panel lists who is
  at nought and offers one button, and that button writes a name into
  the campaign rather than killing anybody. Who is down and where they
  fell are resolved above; what is left is the roll, the list, and the
  one button.

**The fifth stayed, and the survey was wrong about it.** The debrief was
grouped with the fallen as "campaigns-only" work. It is not: it reads
the objective's chronicle line, the delve's progress, the ward, the
round count and the tally - six derived values from the middle of the
fight. Peeling it would mean handing all six down, which is a prop list
as wide as the panel is tall: the shallow trade this whole exercise
exists to avoid. It stays fused, recorded here so the next survey does
not find it again.

**All 2,406 tests pass untouched**, which is the peels saying they
changed nothing but where the code lives - and the battle screen is
7,081 lines, down 473 from where the review found it.

**Gates.** 2406 tests / 117 files, tsc, oxlint, build in budget.

## 109. The housekeeping, finished

Three loose ends, none of them features, all of them the kind of thing
that is never the most urgent item and is therefore never done.

**The deploy came off a deprecated runtime.** GitHub had been forcing
`checkout`, `setup-node` and `upload-artifact` onto Node 24 and warning
about it on every single run - the sort of warning that teaches everyone
to skim past warnings. All four actions bumped to current majors, with
the versions **queried rather than guessed**: the latest turned out to
be checkout v7 and setup-node v5, well past the v5/v6 a good guess would
have written. Release notes read for breaking changes to this workflow's
usage (there are none; checkout takes no inputs and setup-node takes a
version and a cache key). The run after was green and the annotation is
gone.

**The README had not noticed the last thirty sections.** It opened by
describing a character builder, said "four tabs" - a navigation §35
deleted - and contained not one word about campaigns or about the whole
§92-§108 multiplayer arc: no room code, no seats, no relay, no QR. It
says all of it now, in the app's own voice rather than a feature list.
One caveat was worse than stale and worth naming: *"the turn tracker
counts, it does not rule"* was written when it was true and has been
close to the opposite for dozens of sections - the fight runs the action
economy, the movement budget, opportunity attacks, cover, concentration
and components. It now says what is enforced and what is still the
table's call, which is a real distinction rather than a modest one.
`readmeCounts.test.ts` guarded the numbers through the rewrite, exactly
as it was built to.

**The screenshots, weighed rather than solved.** `scratchpad/` is 92
PNGs, about half this repository's history by bytes, growing by roughly
a megabyte a section. Both cures cost more than the disease: Git LFS
puts a setup step in front of every clone, and dropping the screenshots
destroys the record the "Gates" lines cite. At 27 MB this is years from
mattering, so it is a **recorded decision** rather than a task. What was
worth doing is the cheap half - `development.md` now says not to commit
a re-run whose only difference is anti-aliasing, which is where most of
the churn came from.

**Gates.** 2406 tests / 117 files, tsc, oxlint, build in budget; the
deploy green on the new actions, with no deprecation warnings.

## 110. The fight's facts, lifted (§9, step 1)

The first step of the plan ROADMAP §9 lays out, and the one chosen to go
first because the dependency graph said it depends on nothing: twelve
questions the fight asks constantly, none of which needed a single
sibling helper.

What conditions are on somebody and who put them there; how big they
are; who has hold of them and who they are holding; what they notice
without looking; how exhausted they are; which edition they are played
under; what they resist; whether they are dodging; whether their
reaction is gone; what a skill is worth to them. Every one answers from
**whichever store owns the fact** - §106's two-store rule again, applied
to eleven more questions than hit points.

**`FightView` is the shape the rest of §9 rides on**, and this step
exists to prove it carries: the encounter, the roster, a monster lookup
and a build lookup, bundled so a rules module learns one thing rather
than four. `buildOf` is a *function* rather than a map because deriving
a character is expensive and the screen already memoises it per render -
the module never asks twice, and the caching stays where it belongs.

**Nothing at the call sites moved.** All twelve names remain in the
battle screen as one-line closures over this render's view, exactly as
§106 left `hpOf` and `nameOf`, so the ~180 uses across the file are
untouched. The proof the step changed nothing is that **every existing
test passed without an edit** - the plan's own rule is that a step
needing a test rewritten has changed behaviour and should be re-read
rather than re-run.

Eight new tests ask the twelve questions directly: both stores for
conditions, size off a species versus a stat block, exhaustion that only
characters carry, §60's rule that a monster is played under the table's
edition, a grapple named from both ends with no store of its own, and
the honest fallbacks when a stat block is missing entirely.

**Gates.** 2414 tests / 118 files, tsc, oxlint, build in budget;
TableTab 6,988 lines, under seven thousand for the first time since §66.

## 111. What the fight can see (§9, step 2)

Two questions that are really one, which is why they were tangled
together in the battle screen and are lifted together here. **Light is a
fact about a square; sight is a fact about a pair of eyes** - and since
§40 every square is asked both, because the whole point of darkvision is
that the dwarf sees the unlit corridor and the human beside him does
not.

`fightSight.ts` takes the eight: the lights with carried ones stood
where their bearer stands, the ambient level, the per-square lookup, the
gloom map the cameras draw, a creature's eyes, the party's field of
view, whether a watcher's eyes reach a square, whether their line to
somebody is clear, and whether a square sits under Silence.

**What deliberately did not move is the caching.** `litAt` is asked once
per square per pair of eyes and again per drawn square - a party of five
on a 40x30 map is thousands of calls - so the memo that makes it cheap
belongs to the render that owns it. The module hands back a *lookup* for
the caller to hold rather than keeping a cache of its own that would
outlive the fight it described. Same reasoning as §110's `buildOf`: the
expensive thing stays where the invalidation is understood.

Found on the way, and worth the two minutes: extracting `lightsInPlay`
as a function of the whole encounter made the linter point out that its
memo's dependency list had gone imprecise - the callback now read
`encounter` where the deps still named `encounter.lights` and
`encounter.combatants`. Taking the two lists as arguments instead keeps
the memo exactly as narrow as it was. A refactor that quietly widens a
dependency is a performance regression nobody would ever bisect to.

Nine tests, none of which need a browser: the lit map that hands the
cameras an empty object, the dark one that names every square, a torch
standing where its bearer stands, the fog off and on, and the rule that
matters most - **a character at nought has their eyes shut**, so a party
wipe goes dark rather than omniscient.

**Gates.** 2423 tests / 119 files, tsc, oxlint, build in budget;
TableTab 6,951 lines.

## 112. How far somebody can get (§9, step 3)

Speed had been spread across five places - the play state's budget, the
exhaustion ladder, the advantage engine's condition rule,
`engine/movement`'s grants, and the battle screen's own reconciliation
of all four, which carried a comment apologising for it. The survey
flagged that on its own merits, before the §9 plan existed; this step
pays it off.

`fightMovement.ts` holds the ten: the body the pathfinder walks, the
speed, what is left of a turn, what standing up costs, the two-tier
budget a Dash extends, what standing zones do to the ground, the three
walks (the one that measures, the one that avoids fire, and the one
seeded from the whole party), and the route choice between them.

**The order the rules apply in is itself the rule**, and it is now
stated once rather than rediscovered: surprised is nought before
anything else is asked; six conditions say nought outright; exhaustion
halves from rung two and stops at five; hauling somebody costs half of
whatever is left, unless they are two sizes smaller and weigh nothing
worth counting. Eleven tests walk that ladder rung by rung, including
the one nobody would think to check by hand - that a grappler is halved
and the grappled has no speed at all, from the same single condition.

**What stayed behind, deliberately:** the wash of reachable tiles.
It looks like movement and is not - it asks whether a tool is armed and
whose turn it is, which is the screen's business, and §27.2's frightened
refusal is drawn there too. A rule module that knew about armed tools
would be a screen with extra steps.

**Gates.** 2434 tests / 120 files, tsc, oxlint, build in budget;
TableTab 6,854 lines, down 700 from where the review found it.

## 113. Ground that bites, ground that mends (§9, step 4)

The first **write-side** step, chosen small on purpose: three functions,
so the shape gets proven somewhere a mistake is cheap rather than on the
strike resolver.

`fightZones.ts` takes the bite - rolled, defended, saved against, logged
and landed in whichever store owns the hit points, with the
concentration check ground owes exactly as a sword does - the heal that
is the same thing with its sign turned round, and the drop that lets a
new area react with the ones already standing.

**The dice became a parameter, and that is the whole reason this step
has tests.** They were `defaultRng` reached for inline: a bite that
rolls its own damage cannot be asserted on, which is why none of this
was covered before. `defaultRng` is still the default, so not one caller
changed - and eight tests now pin the things that were only ever checked
by eye: two dice of six landing as twelve, a passed save halving the
*post-defence* figure rather than the raw roll, the same save without
its half rider taking nothing at all, overkill tallying only what was
there to take, a dormant monster woken by ground, and a caster losing
Bless to a failed check.

**Something deliberately not tidied**, and this is the more useful half
of the section. This path records damage into the tally *without* asking
whether the fight is running, where §106's `applyHitPoints` gates on
exactly that. The two look like duplicates and are not: folding one into
the other would change what a zone does to the debrief outside a running
fight. That is a behaviour change wearing a cleanup's clothes, and the
plan's rule is that a step which needs a test rewritten has changed
behaviour. So it is written down in the module, where the next person to
notice the resemblance will find the answer before they act on it.

**Gates.** 2442 tests / 121 files, tsc, oxlint, build in budget;
TableTab 6,729 lines.

`saveBonusFor` moved to `fightFacts` on the way - step 1 had missed it,
and it is a fact about a combatant rather than anything to do with
zones.

## 114. Hands on somebody (§9, step 5)

The grapple, the shove, the trip, the escape, getting up off the floor
and hiding - and the step the plan's write-side shape was designed for,
because a shove that pushes somebody off a ledge has to *say* so as well
as write it: the sprite slides.

**`Resolution` earns its keep here.** `fightEvents.ts` holds the union -
walk, lunge, float, flash, banner, say - and the rules return the new
truth plus a list of what happened. The screen plays the list in one
place, `playFightEvents`. That split exists for a concrete reason rather
than a tidy one: a module that called `setLunges` could never be tested
without React, which is the whole point of moving it. The union carries
only what the moved rules actually raise, and is meant to grow a member
at a time - an event nobody raises is an event nobody has to play.

The chain a ledge sets off is the thing worth having a test for, and now
has one: the contest is won, the body is placed five feet back, the slide
is announced, the fall is priced from the elevation difference, the drop
bites through the same zone machinery a wall of fire uses, and **they
land prone** - the part everyone forgets, which is exactly the kind of
thing a tool should remember. Thirteen tests, none of which mount
anything.

**A rewrite caught in the act.** The first draft of `rollHide` reached
for `skillBonusFor`, which looks like the same question and is not: that
one falls back to the raw ability modifier where hide's own lookup falls
back to nothing. Swapping them would have quietly given every
non-proficient character their DEX on a hide - defensible as a rule, and
not a thing a *move* gets to decide. Restored verbatim, with the
reasoning left in the code so the next reader does not re-make it. That
is twice now (§107's `balanceWord` was the first), which is enough to
call it the failure mode of this kind of work rather than an accident.

Also caught by the compiler rather than by review: the first draft
declared its own `GrabMode` with a `shove` member, where the real one in
`engine/grapple` says `push`. An invented type that shadows a real one
is a duplicate definition waiting to drift; the real one is imported.

**Gates.** 2455 tests / 123 files, tsc, oxlint, build in budget;
TableTab 6,530 lines.

## 115. The swing (§9, step 6)

The last and largest step, and the one the review said could not be done
as a component: `strikesInto` is 290 lines and reads thirteen sibling
helpers, so pulling it out as a panel would have traded one fused region
for a thirteen-prop interface. As a **rules module taking the fight as
an argument** it needs a view, three things about the world, and a
roster.

Everything a 5e attack asks before a die is thrown now lives in one
file: the target's armour and the cover between them, the ground both
are standing on, the high ground if the table counts it, the advantage
the conditions on *both* sides add up to, whether either can see the
other and whether there is light to see by, the roll, the crit, the
resistances, the concentration check the damage forces, the ammunition
it spends, and the tally it all lands in.

**It was already pure** - not one setter in 290 lines. The animation
fires in the four-line wrapper above it, which is exactly where it
should be and where it stayed. So this was a move, and after two
near-misses this session where a *rewritten* helper quietly changed a
rule (§107's bands, §114's hide fallback), it was done by scripted
substitution: each closure it read became an explicit argument, and the
compiler plus 209 untouched battle-screen tests checked the result. Two
things the script got wrong and the compiler caught, both worth naming
because they are what a careless hand would have shipped: it dropped the
optional chaining off three `derived.get(x)?.ctx` reads, and it guessed
five import paths that were wrong. Neither could have survived a build;
neither would have been caught by a human eye on a 290-line diff.

`StrikeContext` is deliberately separate from `FightView` - the map, the
light lookup and the house rules are needed by this step and by nothing
below it, and widening the view for one caller makes every other test
fixture pay for it.

**ROADMAP §9 is done.** Six steps, six modules, 2,463 tests, and a
battle screen that went from 7,554 lines to 6,230 - with the fight's
rules now answerable without mounting anything at all.

**Gates.** 2463 tests / 124 files, tsc, oxlint, build in budget.

## 116. What the move got wrong

§115 said the scripted substitution was safer than a rewrite because the
compiler would check it. That was half right, and this section is the
other half: **the compiler cannot see a scope change.**

Asked to look again for anything left to fix, the audit found five
places where the move had quietly swapped which roster a hit point is
read from. `hpOf` in the battle screen closed over *this render's*
roster; the substitution replaced it with the roster **threaded into**
the function. Those are the same value almost always - and different in
exactly the composed multi-write paths these modules exist to support: a
monster that walks through a wall of fire and then swings in one write,
or a `dropZone` jolt that kills somebody before the next jolt checks
whether they are standing. The tally cap and the downed flag would have
moved, and no test noticed, because nothing covers those paths.

All five restored to the original scope. **Not "fixed" to the
consistent one**, which is the point worth writing down: the original
reads combatants off the threaded roster six lines above reading hit
points off the render's, and that inconsistency may well be a latent
bug - but a move is not the place to decide, and a refactor that
silently corrects a rule is indistinguishable from one that breaks it.
It is noted in `fightStrike.ts` where the next reader will find it.

The regression test pinning it was **wrong twice before it was right**,
which is its own small lesson: the first draft struck a monster, whose
hit points ride the combatant so the roster argument never reaches them
- it proved nothing and passed. The second read `play.currentHp`
directly, which is undefined on a fresh sheet because undefined *means*
full. Only the third, striking a character and asking `hitPointsOf` for
the number, actually fails against the old behaviour.

Three smaller things swept up while looking: `maxHpOf` was written out
as the same lambda in five modules and now lives once beside the view
that answers it; `holdOn` was exported to nobody; and `fightZones`
re-exported a type it had no business re-exporting.

**Gates.** 2464 tests / 124 files, tsc, oxlint, build in budget.

## 117. Many tables, one relay

Asked for directly: the relay has to carry independent tables without
bleedover. Both implementations already partitioned - the Node server
keys a Map of rooms and forwards only within one, the Worker gives each
room its own Durable Object - so the answer was yes. **But "I read it
and it looks right" is not an answer to a question about isolation**,
and reading it turned up the one way it was actually breakable.

**The room code is the whole partition, and it was not canonical.** The
join box upper-cases what is typed and `newRoomCode` mints from an
alphabet with no lower case - but `tableFromLocation`, which reads the
code out of a **seat link**, took whatever it found. `idFromName('kwxr7n')
is a different Durable Object from `idFromName('KWXR7N')`, so a link
whose case got touched on the way - a chat client, a QR reader, somebody
retyping it - put that phone in a room of one, watching a lobby that
never fills while the DM shouted into a different room. Not bleedover:
its mirror image, and the same root cause. Canonicalised in three
places, because the fix belongs at every door rather than at one: the
link parser, the Node relay and the Worker.

**The relay is under test now**, which it never was. `relay/server.mjs`
grew a `startRelay` export so a test can run one on an ephemeral port,
and `vite.config.ts` includes `relay/**/*.test.mjs` - shipped code with
a property worth asserting should not be tested only when somebody
remembers to. Seven tests, real sockets: two tables that hear only
themselves, five rooms that leak into none of each other, a message
never echoed to its sender, one code in any case landing in one room, a
socket naming no room refused, a room forgotten when its last member
leaves, and a binary frame ignored because the protocol is text.

**Verified where it actually runs, too.** The CI test covers the Node
relay; the thing at the table is the Worker, and the two share a rule
rather than a line of code. `scratchpad/check117.mjs` opens four sockets
against the **deployed** instance and asserts the same properties - it
passes, including the case rule, which is the half a unit test could
never have caught.

**Gates.** 2472 tests / 125 files, tsc, oxlint, build in budget.

## 118. The security review, and what it changed

A full pass over every untrusted-input surface, done as three sweeps -
the parse paths, the delivery surface, and the dependency chain - with
the multiplayer wire re-checked rather than re-audited, since §100 and
§117 covered it and nothing since bypasses the guard.

**The posture is strong, and mostly by construction.** Two runtime
dependencies (React), zero external CDNs, no CSP-relevant sinks anywhere
- no `dangerouslySetInnerHTML`, no `eval`, no `javascript:` URLs, the
one `target="_blank"` carries its `rel`, the one `window.open` takes no
URL. Every localStorage parse is wrapped and hydrated defensively;
prototype pollution has nowhere to land because every spread copies
onto a fresh template first. The room code - the app's one secret -
comes from `crypto.getRandomValues`; every `Math.random` is dice and
map seeds. CI installs lockfile-exact, and `npm audit` is clean after
one dev-only transitive fix (nanoid via vite→postcss, an advisory
against a usage pattern this project does not have).

**Four things found, four things fixed:**

- **The table roster loaded without hydration** - the sharpest one,
  because it is the wrong store to skip. Every other load path runs
  `hydrateBuild`; the §96 quarantine store, which is written from what a
  *host broadcast over the wire* - the one roster whose author might be
  hostile - was cast straight from JSON. A poisoned copy was a crash at
  every boot until somebody cleared site data. `hydrateRoster` is now
  extracted from `loadRoster` and both stores go through it: a poisoned
  table loads as empty and refills on the next hello.
- **The stored relay config was cast, not checked** - and it is handed
  straight to `new WebSocket` at boot. Shape-checked now.
- **A long seat link crashed the QR to the root boundary.** The encoder
  throws past ~213 bytes and a long self-hosted relay URL honestly gets
  there; clicking QR took the whole battle screen with it. It now says
  "too long - copy it from the box instead."
- **Two unbounded inputs bounded**: a share token is refused past 256 kB
  (a heavy character encodes ~8 kB), and the D&D Beyond import's name -
  the one free-text field that crosses that door, and one that later
  travels state broadcasts and the printable sheet - is clamped to 80
  characters.

**Noted, not done, each with the reason:**

- **No CSP.** Real defence-in-depth, and nearly free for an app with no
  external origins - but it means a meta tag with a hash for the inline
  theme script and `connect-src` opened to `ws:`/`wss:` for user-chosen
  relays, and it deserves its own section with a preview-browser check
  rather than a line in this one.
- **The service worker caches navigations without checking status** -
  mitigated by network-first plus a per-deploy cache name; a cached 503
  only ever shows offline and heals on the next successful load.
- **The sw message listener takes `skip-waiting` from any caller** -
  scope-restricted by the platform, so only same-origin pages can reach
  it, and they could just as well register their own worker.
- **The dev proxy forwards paths verbatim** - dev-only, hardcoded
  target, no credentials attached.
- **Actions pinned to major tags, not SHAs** - all four are official
  `actions/*`, the lowest-risk publisher; SHA-pinning trades update
  friction for supply-chain rigour and is a taste call, recorded here so
  it is a decision rather than an oversight.

**Gates.** 2473 tests / 126 files, tsc, oxlint, build in budget.

## 119. The die the engine already picked

An architecture pass over the half of the app the earlier reviews never
scoped - the character builder and the sheet - and the first thing it
turned up was not friction but a wrong number on the page.

`computeAttacks` settles the versatile die once, and it asks the whole
question: a longsword pays out its d10 only in the main hand, with no
off-hand weapon *and no shield*. Shillelagh short-circuits the same line
to a flat d8. The answer is then stored on `Attack.damage.dice`, next to
the bonus and the type, which is where every other derived number on an
attack lives.

Five places on screen ignored that field and asked the weapon again:

    damageDice(line.weapon, line.hand === 'main' && !ctx.loadouts.offHand)

Half the question. A Fighter with a longsword and a shield had a damage
curve built on `1d8` in the Builder, a sheet that printed `1d10`, and an
Action Tray that rolled `1d10` into the log. A club under Shillelagh
printed `1d4` for the same reason: the copies never learned about the
spell, because the spell is settled upstream of them.

The comment that sat over one of them is the whole story:

    // ... the same call the sheet makes, so a longsword reads the same
    // in both places.

True, and beside the point. The copies were being kept in step with each
other rather than with the rule, and a fact re-derived at the point of
display is a fact with two owners. All five now read
`attack.damage.dice`.

`BuilderTab` keeps its own `damageDice` call and should: the weapon shop
labels a weapon nobody is holding yet, so there is no grip to know about,
and `1d8` is the right thing to print beside a longsword on the rack.

**The test.** Two, both through the sheet, because the engine was never
wrong - only its readers were, so an engine test would have passed
throughout. One asserts a longsword beside a shield reads `1d8` and *not*
`1d10`; the negative half is the one that would have caught this. The
other pins the case that must keep working, both hands free, so the fix
cannot be "always the base die."

**Gates.** 2475 tests / 124 files, tsc, oxlint, build in budget.

## 120. What a character has left

The same review's second finding, and the one it was really about: a
character in play is two stores, and nothing owned the join.

`BuildContext` is the derived side - the caps. `PlayState` is the spent
side, and it holds only the spending. So every read in `play.ts` takes
the cap as an argument, because on its own it cannot know one:

    hpNow(play, ctx.hp.total)
    slotsLeft(play, level, casting.bySpellLevel[level - 1] ?? 0)
    resourceLeft(play, held.key, held.max)
    hitDiceLeft(play, slice.klass.id, slice.entry.level)

That is a fine shape for a reducer and a bad one for four screens, each
of which had to reach into a different corner of `ctx` to find its half
before it could ask anything. The sheet imported forty-five names from
`play`. The awkward pairings drifted the way awkward pairings do: three
places wrote `casting.bySpellLevel[level - 1] ?? 0` out longhand, and
three wrote `heldResources(ctx.slices, entry.build.ruleset, ctx.mods)` -
an argument triple assembled by hand from `ctx` internals when `ctx`
itself was right there and could have been passed instead.

`sheetOf(ctx, play)` is the read side of a character, the way `FightView`
(§110) is the read side of a fight: hit points, slots, pact slots, hit
dice, held resources, ammunition - each with its cap already inside.
Callers ask what is left. They no longer have to know what full was.

Two smaller exports come with it. `resourcesOf(ctx)` is the triple, asked
once. `restoredOn(ctx, 'short' | 'encounter')` is the rest list, which the
battle screen derives for a party and the sheet derives for one character
and which has to come out identical or a Warlock's pact slots come back at
one table and not the other.

**The write side stays in `play.ts`, deliberately.** `damage`,
`spendSlot` and their kin still take the cap they clamp against. Hiding
it would make a reducer that looks total and is not, and the caps are the
part a reducer must be told. What changed is that a caller now has an
honest place to read the number from - `sheet.hp.max`,
`sheet.slots[n - 1].fromTable` - instead of re-deriving it.

**Slots are nine entries, always.** A non-caster gets nine zeros rather
than an empty list, so `slots[level - 1]` is the level and no caller does
the off-by-one itself. It also gives a slot conjured from sorcery points
above the class table a row of its own, which is the case that used to be
paid for and then invisible.

**The test.** Thirteen, none of which render anything - which is the
point. "Does a pact spend leave the sorcerer half's ordinary slots alone"
and "does a spent hit die come off the right class" were previously
questions you could only put to a mounted screen. Every one of the 81
existing sheet and tray tests passed unedited, which is the check that
matters: this moved where a fact is asked, not what the answer is.

**Gates.** 2488 tests / 125 files, tsc, oxlint, build in budget.

## 121. The walk, whole

The third finding, and the one with a lesson in it: the §112 extraction
moved the movement code out of the battle screen but left the *calling
protocol* behind. Five exports had to be run in one order, and three of
`routeChoice`'s four arguments were the outputs of its own siblings:

    const overlays = zoneOverlays(zones);
    const walk     = walkFor(view, sight, who, overlays);
    const safe     = safeWalkFor(view, sight, who, overlays, walk);
    const budget   = walkBudget(view, who);
    const choice   = routeChoice(key, walk, safe, budget);

Nothing checked the order. `walk` and `safe` are the same type, so
handing them over the wrong way round type-checks perfectly and prices
every route against the wrong map - silently, and only in the case where
a hazard is standing.

The tell was in the test file. `walkFor`, `safeWalkFor`, `partyApproach`
and `routeChoice` were the only four exports in the module with no direct
test, while everything around them had one. That is not a gap somebody
forgot to fill: reaching them meant rebuilding the whole chain inside the
test too, so the cheapest thing to do was let the battle screen's own
tests cover it, and the battle screen's tests do not walk into fire.

`walkPlanFor(view, sight, who, zones)` returns the plan: the budget, the
walk, the safe walk, and `routeTo(key)` with the other three already
inside it. The four steps are no longer exports. The screen's five
`useMemo`s are one.

**`partyApproach` stayed out of the plan**, and takes the zones itself
now rather than an overlay somebody else built. It is a full-map sweep
seeded from every living character, and it does not depend on who is
selected - folding it into the plan would have re-run it on every click.
Different question, different lifetime.

**One test was rewritten rather than kept.** `zoneOverlays` is not an
export any more, so the test that called it could not stand. What
replaced it goes through `walkPlanFor` and covers what the old one did
plus the thing nothing had ever tested: that a route prefers the way
round a wall of fire when the budget stretches to it, takes the short way
through when it does not, and will not cross a wall of force at any
price. Both assertions there are flat rather than behind an `if` - a
conditional assertion in a pathfinding test is one that passes by never
firing, which is the failure mode §116 already paid for once.

**`groundFor` came out of the same peel.** The danger wash prices a
monster's reach across the same ground `partyApproach` sweeps, and both
want the blocked-and-difficult pair from the monster's side. That is a
real question with two callers, so it is a named export; the full
overlays, with the party/monster split still to be chosen, are not.

**And the gate itself was wrong.** This landed with a stale name in a
dependency array, and `npx tsc --noEmit` said nothing, because the root
`tsconfig.json` is a solution file - `"files": []` and two references -
so `tsc --noEmit` type-checks an empty program and exits 0. The real
check is `tsc -b`, which `npm run build` has always run and which found
it at once. There is now an `npm run typecheck` so the check has a name
of its own, and `docs/development.md` says which one is which. A gate
that cannot fail is worse than no gate: it was reporting green over 213
broken tests.

**Gates.** 2493 tests / 125 files, `tsc -b`, oxlint, build in budget.

## 122. The lighting, whole

The same shape as §121, one module over. `fightSight` had nine exports
and every single one had exactly one caller - and the battle screen
re-wrapped each of them back to its pre-extraction signature immediately
below the import, which is the tell that the seam was not carrying
anything. Four of them were a chain:

    const lights  = lightsInPlay(encounter.lights ?? [], combatants);
    const ambient = ambientOf(encounter);
    const litAt   = litLookup(lights, ambient);
    const gloom   = gloomMap(litAt, ambient, lights.length, w, h);

`gloomMap` took five arguments, three of which were outputs of its own
siblings. `lightingOf(encounter, size)` returns all four as one value,
and the four steps are no longer exports.

**The cache survives, which was the constraint.** §111 deliberately
handed back a *lookup* rather than a map, because `litAt` is asked once
per square per pair of eyes and again per drawn square - a party of five
on a 40x30 map is six thousand calls - and a cache that lives in the
module would outlive the fight it described. It still comes back inside
the value, and the screen still memoises it on the lights alone. That
narrow dependency list is the point and is now commented as such: widen
it and the cache is thrown away on every hit point.

**`partyVisible` stayed out**, for the §121 reason. It depends on the
roster as well as the lights, so folding it in would have dragged the
lookup's lifetime down to the shortest one in the group. It takes `litAt`
as an argument, which is one sibling's output crossing a seam - but
deliberately, and for a stated reason, which is the difference between a
dependency and a leak.

**Four tests were rewritten**, since they called exports that no longer
exist. They assert the same facts through `lightingOf` and gained two:
that the lookup answers the same square twice, and that a bearer standing
under their own torch is not in the dark - the carried-light case had
only ever been checked at the light's own position, never at what it lit.

`lightSees` and `canSeeFrom` stay exported. `fightStrike` is a second
caller, so that part of the seam is real.

**Gates.** 2494 tests / 125 files, `tsc -b`, oxlint, build in budget.

## 123. The section is a value

The Builder's rail down the side is five sections, and "which section"
is a real concept in this app: the Level Up panel's whole design is that
each step points at the section that already knows how to make that
choice rather than reimplementing the picker.

It was not a type that crossed the seam. `Section` and `SECTIONS` were
private to `BuilderTab.tsx` - one file, one export - so `LevelUpPanel`
declared its own idea of a section id, which was `string`, and its own
copy of three of the five labels. `'Skills & options'` was written out in
both files. The Builder cast the value back on the way in:

    onGoTo={(next) => setSection(next as Section)}

That cast is the bug that had not happened yet. Renaming a section id
would have been a silent no-op in the panel: the link would still render,
still point at nothing, and nothing would have failed to compile.

`sections.ts` holds the type, the list, the labels derived from the list
rather than written twice, and `openChoicesBySection`. The panel imports
the type. The cast is gone. Two type errors fell out of doing it, which
is the point - both were the seam being checked for the first time.

**The badge counts got their own test.** They were previously reachable
only by rendering the whole 2,985-line Builder and reading
`getByTitle('N still to choose')` off the rail, so the counts themselves
were asserted through three layers of markup. The rule the badges carry -
an unfinished choice is a badge, not a build-review finding - only works
if the counts are right, and the two 2024-only choices were missing for a
while precisely because nothing could say so directly.

**What was deliberately not moved.** The section-to-panel relation is
still JSX nesting and the section-to-rail-readout relation is still five
`section === '...'` conditionals. Both are one component's own layout with
no second reader, and a table of React nodes to make them declarative
would trade something legible for something clever. What crossed the
seam was the part another module already had a wrong copy of.

**Gates.** 2501 tests / 126 files, `tsc -b`, oxlint, build in budget.

## 124. A value that survives a reload

`App.tsx` holds thirteen unrelated concerns in one scope, and the review
that found §119-§123 proposed lifting three of them. This is the one that
turned out to be carrying something.

Three values are saved and re-read at boot: the seat, the table roster,
and the relay. Each was written out longhand - a `useState` initialiser
with a try/catch around a read, an effect with a try/catch around the
matching write, and a key literal appearing in both halves and nowhere
else. Same shape, three times, agreeing only because somebody kept them
in step. Two things were wrong beyond the repetition.

**The guard was optional.** §118 hardened two of the three. The table
roster is written from what a host broadcast over the wire - the one
roster whose author might be hostile - so a poisoned copy has to load as
an empty table rather than as a crash at every boot. The relay config is
handed straight to `new WebSocket`, so a malformed one has to load as no
relay. The seat was not hardened, because nothing made it obvious there
was a third. In `useStored` the hydrate is not an option: it is the only
way in, so the next stored value cannot be added without one.

**They bypassed the store.** `persist.ts` exists because `localStorage`
is one five-megabyte budget for the whole origin, and a roster with
portraits in it does not fit twice; `engine/portrait.ts` is a file of
careful work spent buying that headroom back a kilobyte at a time. These
three read and wrote `localStorage` directly, which put a *whole
broadcast roster* into the budget that module was written to escape. They
go through the store now. So does the boot check that decides whether a
phone lands on its seat, which read the same two keys raw and would
otherwise have started disagreeing with the values themselves.

**A seat written before this existed still counts.** The seat id used to
be stored with a bare `setItem(key, seatId)` - a raw `c3`, not `"c3"` - so
the reader falls back to the string when the JSON parse fails. Without
it, everyone currently sitting at a table would have been put back on the
character picker by this commit. It costs nothing afterwards: everything
written from here is JSON and parses on the first attempt.

`aRelay` moved to `sync.ts`, beside the shape it checks, so the guard
travels with the type rather than living in whichever screen reads it.

**What did not move, and why.**

- **The session binding.** Roughly ninety lines of relay, seats, refs and
  effects. `tableSession` (§103) already owns the protocol - this is only
  the React binding to it, current-value readers in and state setters
  out - so lifting it would move glue rather than concentrate a decision,
  and the five ref-mirrors it keeps exist precisely because they must
  live in the component that renders. Deleting it would not concentrate
  complexity; it would relocate it.
- **The undo keydown effect**, which has no dependency array and so
  re-binds a window listener on every render. That reads like an
  oversight and is not: it is what keeps `stepBack` and `stepForward`
  fresh, and the ref indirection that would let it bind once buys nothing
  a user could notice. Recorded here so it stays a decision.

**Gates.** 2512 tests / 127 files, `tsc -b`, oxlint, build in budget.

## 125. One bench for the fight modules

Six test files each carried their own copy of `viewOf`, and five of the
six carried `charOf` and `monsterOf` as well. Byte-identical apart from
one string literal - the ruleset - which is the shape duplication takes
when nobody has anywhere to put the thing.

It matters more than tidiness. `FightView` is the read-side seam every
one of those modules answers through (§110), and there is exactly one
production caller that builds one. Six hand-written copies of how to
build the same value are six chances for a test to be exercising a view
the app never actually constructs - and the copies had already started to
drift in the small way that precedes the large one: each had its own
fixture load, its own `byId` map, its own `!` on the lookup.

`src/test/fight.ts` holds the bench: the SRD lookup, `viewOf` with the
ruleset as its one parameter, `charOf`, `monsterOf`, and `fixtureMonster`,
which throws rather than returning undefined - a fixture that has gone
missing should fail loudly rather than turn into a confusing assertion
three lines later.

**Each file's own `table()` stayed local.** They look alike and are not:
one takes a fog flag, one takes an elevation map, and they stand their
combatants on different squares because different rules need different
geometry. A shared `table()` would have grown a parameter per caller,
which is the same duplication wearing a hat.

Not one assertion changed. That is the check that matters for a test-only
refactor: if the bench built a different view than the copies did,
something in those sixty-four would have said so.

**Gates.** 2512 tests / 127 files, `tsc -b`, oxlint, build in budget.

## 126. Two things encounter.ts was not about

`encounter.ts` had forty-seven exports across six unrelated sub-domains,
and the only property they shared was the argument type: nearly every one
was `(EncounterState, ...) => EncounterState`. That is cohesion by shape
rather than by concept, and it makes a file a place things get put rather
than a module that answers something. Twenty-five files import it.

Two clusters came out. Both were already nouns.

**`monsterInstance.ts`** - what happens to one monster during a fight.
Hit points, conditions and who caused them, limited uses, recharges,
legendary actions, movement and reaction, stance, dormancy, hiding,
surprise, and the round-timer that expires the timed ones. §106 named the
read side of this rule - monster hit points ride the combatant, character
hit points live on the roster - and this is the write side of the same
one. Seventeen writers and the two readers that go with them.

**`encounterLights.ts`** - what a DM does to a light during a fight. Four
writers, and the concept was already split three ways with two of the
three named: `engine/light.ts` owns what a light is, `fightSight.ts`
(§111, §122) owns what it means for a square, and this was the unnamed
third.

`encounter.ts` is 695 lines and 26 exports, down from 1,059 and 47. What
stayed is the fight itself: the state, the turn order, the lifecycle, the
map, the log and the damage tally.

**Moved verbatim, and checked.** §107, §114 and §116 each record a move
that quietly became a rewrite, and the last of those cost a real
regression no type could see. So every body was carried across by
substitution rather than retyped, and then all twenty-three were diffed
against `HEAD` character by character before the tests were run. Not one
differs. `clamp` travelled with them, because its only remaining callers
went too.

**What was not attempted.** `EncounterState` is still twenty-three
fields, about fifteen of them owned by a module somewhere else that
imports the type back. Splitting the state is a much larger job with
twenty-five importers and no obvious seam, and doing it badly would be
worse than leaving it - so it stays recorded as the thing this section
deliberately did not do.

**Gates.** 2512 tests / 127 files, `tsc -b`, oxlint, build in budget.

## 127. The argument that was allowed to be forgotten

The review that produced §119-§126 kept a second list of smaller things.
This is the one that was a defect rather than a tidy.

`armorProficiencies` took the ruleset with a default:

    ruleset: Ruleset = '2014',

which reads like a convenience and is not. It feeds `subclassLevelFor`,
which answers **3** under 2024 and **the class's own level** under 2014 -
1 for a Cleric, whose Life domain grants heavy armour. So a caller that
left the argument off was not saying "2014"; it was saying nothing, and
getting 2014's answer for whatever character it was actually holding.

One caller left it off: the Builder's Defenses panel. `computeAc` always
passed the real one. So a **2024 Cleric at level 1 or 2 with a
heavy-armour domain** was shown "Chain mail — AC 16" with no "(not
proficient)" marker, sitting directly above an armour class that had
declined to credit the proficiency. The panel and the number under it
disagreed.

**The fix is the signature, not the call site.** The parameter is
required now, on `armorProficiencies` and on `weaponProficiencies`, which
had the identical default for the identical reason. Making it required
turned every omission into a compile error, which found the Builder and
five places in `defense.test.ts` that had been quietly asserting against
the default rather than against a ruleset. A default that changes the
answer is not a default; it is a guess with a friendly face.

**Two tests, at both levels.** One in `defense.test.ts` pins the rule:
the same Life Cleric is proficient in heavy armour at level 1 under 2014
and not until level 3 under 2024. One in `BuilderTab.test.tsx` renders
the panel and reads the label, which is the half that was actually wrong
- and it fails against the old behaviour, checked by putting the bug
back and watching it go red before putting it away again.

**Gates.** 2523 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 128. Three copies of two facts

Two derived facts had grown a copy per screen.

**The saving throw.** `ctx.mods[a] + (proficient ? ctx.proficiency : 0) +
ctx.itemEffects.saves`, with the proficiency set built from
`ctx.slices[0]?.klass.saves` - written out in the sheet, in the play card,
and in `fightFacts`. Only the third had a name, and it lived in the
battle-screen half where the character half could not see it. Nothing
asserted the three agreed.

The reason they were copies is visible in the type: `BuildContext` has a
`proficiencies` field covering skills, tools, languages and expertise, and
saves are the one category not in it, so every consumer reached past it
into the slices. `saveProficiencies(ctx)` and `saveBonusOf(ctx, ability)`
now live in `engine/character.ts`, beside the context they read, and all
three call them. The new test asserts the fight and the sheet give the
same number for all six abilities - which is the thing three copies could
never promise.

**The hit-point pair.** `hitPointsOf(c, view.roster, maxHpOf(view))`
appeared verbatim **eight times** across four modules, twice inside a
filter that rebuilt the lambda per element. Worse, `maxHpOf` - whose own
doc comment says "five modules were each writing this lambda out; it
belongs beside the view" - was still hand-inlined at two more places,
including inside `fightStrike`, which did not import it.

`hpOf(view, c)` and `hpNowOf(view, c)` replace all eight. The roster read
is `view.roster` deliberately: that is §116's rule, learned the hard way,
and a caller that genuinely needs the threaded roster still has
`hitPointsOf` and has to say so out loud. The battle screen's own two
inline copies now use the closure it already had.

**Gates.** 2523 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 129. What dpr.ts exports, and why

The review flagged thirteen exports in `engine/dpr.ts` with no production
caller, and reported seven of them as having no reference at all. That
second half was wrong, and checking is what found it: all seven are used
*inside* the module. They were over-exported, not dead.

So they are private now - `critChance`, `typicalSaveBonusFor`,
`attacksPerAction`, `critRangeFor`, `weaponDiceAverage`, `spellDamageAt`,
`bestSpells` - which takes the module from 25 exports to 18 and changes
no behaviour at all.

The other six stay, and the module now says why. `averageWithReroll`,
`withAdvantage`, `failChance`, `expectedSaveDamage`, `cantripMultiplier`
and `typicalAcFor` are the probability arithmetic, exported deliberately
as a test surface. Advantage is `1-(1-p)^2`; getting it slightly wrong is
a rounding error nobody would ever see in an end-to-end damage number,
and you can see it at four decimal places. That is a real reason, and it
is written in the file so the next review reads them as intentional
rather than as leftovers.

**The other half of the report's claim was also wrong.** It said the
400-line `computeDpr` has no direct test. It has no test that names it -
because nothing names it, including the app: it runs as part of
`deriveBuild`, and fifteen assertions across the suite reach it the same
way, through `deriveBuild(build).dpr`. That is the honest interface. No
gap, and nothing invented to fill one.

**Gates.** 2523 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 130. Two exports that existed for a test

`knockProne` and `setHeld` were exported from `fightGrapple.ts` with no
production caller anywhere. They were the *arrangement* half of five
grapple tests: the state each test needed before it could assert
anything - somebody already held, somebody already down.

That is backwards. It meant the setup ran code the battle screen never
runs, so the state being tested against was a state only the test knew how
to build. The setups go through `resolveGrab` now, which is the door the
app uses, and both functions are private. It costs a helper and buys the
guarantee that every grapple test starts from a position a real fight can
reach.

One assertion got sharper on the way. "Prone added rather than toggled"
used to knock a prone creature down again and check they were still
prone; it now checks they carry **one** `prone`, not two, which is what
"added rather than toggled" was trying to say.

**`fightEvents.ts` has a test now**, and it is a small one on purpose.
The event union is checked by the compiler at every emit site - a test
that builds one and reads its `kind` back is testing TypeScript. What is
worth pinning is `nothingHappened`: it returns the *same* roster by
identity, not a copy, and an empty list rather than null, so no caller
has to special-case a mis-click. Somebody could undo that to "save an
object" and twelve call sites would stop checking. The union itself gets
an inventory rather than a behaviour test, which is what a reviewer wants
to diff against when a new `kind` appears.

**Gates.** 2523 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 131. How a number reads, and what a feat is called

Two presentation bugs from the same list.

**Feat ids reached the printed sheet.** The Features & Traits box
rendered `[...ctx.featIds].join(', ')`, so a paper character sheet said
`great-weapon-master` - two lines below `ctx.features`, which has always
rendered `.name`. The set holds ids and joining a set of ids is the
shortest thing that compiles, which is how it survived. It reads names
now, through `featById` so a 2024 character gets 2024's record, sorted,
falling back to the id if a feat ever goes missing from the table: a
kebab-case word on the page beats a blank.

**Seven copies of the sign.** D&D writes modifiers with their sign -
`+3`, `-1`, and `+0` rather than `0`, because a sheet says "you add
nothing" out loud rather than leaving the reader wondering whether the box
got filled in. Six modules had the identical ternary and a seventh had it
written the other way round. Nothing had gone wrong, which is the only
good time to fix it: the copies were not being kept in step by anybody,
and the first one to be improved - trimming `+0` to `0`, say - would have
made two printouts of the same character disagree. `src/format.ts` holds
it once.

Not folded into `Delta` (`components/shared.tsx`), which looks like the
same thing and is not: that is a component, it rounds to one decimal, and
it carries a colour class for a comparison readout. This is a string.

**Gates.** 2523 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 132. Which roster a swing reads from

Decided, after two sections of deliberately not deciding it.

§115's scripted move changed which roster hit points are read from inside
a composed write; §116 changed it back, on the principle that a refactor
is not where a rule gets settled. It is settled now, and it goes the way
§115 accidentally had it: **hit points come off the roster the write is
building**, the same one the combatants are already re-read from.

The case that shows it: a goblin at 7 walks through a wall of fire for 5
and then swings, all in one write. Positions were already read off the
threaded roster - the goblin is where the walk left it - while its hit
points came off the render's, so it was 7 in one half of the same
creature and 2 in the other. A maul landing on it was tallied against 7
(too much damage credited) and never flagged as the blow that dropped it.

Five sites move, the same five §116 catalogued: two in `fightStrike`
(the living-ally filter and the `hpBefore` cap) and three in `fightZones`
(`biteZone`'s cap, `healFromZone`'s test for "hurt but not down", and
`dropZone`'s jolt chain, which hurts somebody and then asks whether they
are still standing).

**Two helpers, not one.** `hpIn(view, roster, c)` reads a roster you hand
it; `hpOf(view, c)` reads the view's. §128 had folded them into one, which
was the right shape for the rule as it stood and the wrong one for this.
The three call sites with no write in flight - the movement budget, the
fog's living-eyes filter, `partyApproach` - genuinely are only looking,
and they keep `hpOf`.

**The §116 pin became the §132 test.** It asserted the old behaviour on
purpose, so it had to be rewritten rather than kept: a maul landing on a
character at 1 hit point now tallies 1 taken and 1 drop, where before it
tallied fourteen and no drop.

**Gates.** 2530 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 133. The room gets the credit

A wall of fire deals damage and nothing was accountable for it. The tally
recorded what the target took and, with no `by`, credited the damage to
nobody - so a party could walk out of a room having lost half its hit
points and the debrief would show the loss with no account of where it
went.

`ENVIRONMENT` is a reserved tally key, deliberately not a combatant id -
the alphabet ids are built from cannot produce it. `biteZone` credits it,
and the debrief renders it as a row of its own below the ranking, ruled
off, called *The room*.

**Never the MVP.** The ranking skips it, because "the dungeon did the
most damage" is true more often than a table would like and is not the
compliment that line is for. A fight where only the room dealt damage
gets its own subtitle rather than a nonsense one.

**Still ungated on `isRunning`, and now on purpose.** §113 recorded this
as an inconsistency with `applyHitPoints` and left it. It stays, because
the two paths are different things: a hazard biting during setup *is* an
event and the recap is the only place it is ever said, while
`applyHitPoints` is also how a DM nudges a number by hand, which is
bookkeeping. Two tests pin it, one of them explicitly on a fight that
never started.

**Gates.** 2530 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 134. One tool in hand

The battle screen can arm six tools - aim, grab, the light, the mark
brush, the walk, and a zone placement - and until now only three of them
knew about each other. Aiming put the walk down; grabbing put the aim and
the walk down; the light and the mark brush put down nothing at all. So
arming the light while aiming left both live, and Escape's priority stack
existed partly to unwind states nobody had chosen to allow.

`putDownTools()` is called by every arming site, so arming any tool puts
every other one down. Pressing the same tool again still toggles it off -
"I meant the other thing" and "I meant nothing" are both things a DM
means, and the light and the mark brush were already toggles.

**Escape keeps its order** even though at most one tool branch can now
fire. It also unwinds the things that are *not* tools - the board cursor
(§85), the save results, the drawer - and those still stack behind
whatever is in hand: a DM pressing Escape mid-aim means "put the bow
down", not "close the bestiary I opened a minute ago".

**This unblocks ROADMAP §8's tool union**, which was decided against with
a stated condition: *"Reopen only with a decision that one tool at a time
is the rule."* That is now the rule, and the six flags are genuinely
mutually exclusive - the state a union would have made unrepresentable no
longer exists. The union itself is not done here; making the rule true is
the part that needed deciding, and folding six pieces of state into one is
a separate change that should stand or fall on its own.

All 209 battle-screen tests passed unedited, which is the useful signal:
no existing flow depended on holding two tools at once.

**Gates.** 2530 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 135. What the relay refuses

The room code is the whole secret (§95), and that stays: auth would mean a
second secret the app has to carry, which buys little when the first is
already unguessable at ~30 bits. What the relay can do without the app
knowing anything about it is refuse traffic no table ever produces.

Three limits, in `relay/limits.mjs` so the Node relay and the Worker
cannot drift - two implementations of the same room disagreeing about what
is allowed is the kind of difference that only shows up at somebody's
table.

- **The code must be shaped like one**: six characters from the alphabet
  `newRoomCode()` mints from. This is the cheap half and the valuable one.
  The Worker called `idFromName` on unfiltered input, so anyone scanning
  the URL could spin up a Durable Object per guess against this account's
  quota; a regex is the whole defence. It also turns a mistyped code into
  a refusal rather than a silent room of one, which is the failure §117
  spent a section chasing.
- **Twelve sockets per room.** A table is a DM and their players. The
  number is generous because the cost of being wrong is a real person who
  cannot join, and what it defends against is not a thirteenth friend but
  a script opening ten thousand.
- **A megabyte per frame, dropped rather than closed on**, matching the
  cap the app already applies on the way in (§100). That guard was
  one-sided: a client refuses to *read* a frame this big, but the relay
  would push one at every phone in the room first. Dropping rather than
  closing means an oversized broadcast costs the broadcast, not the table.

**Rate limiting per IP is left to Cloudflare's dashboard rules**, not to
code. It is a control the platform already has, and a counter in the
Durable Object would cost storage this relay deliberately does not use.

**The alphabet omits `0`, `O`, `1`, `I` and `L`** so nobody has to squint
at a code across a table - and two of this repo's own test fixtures
(`EMPTY1`, `BINARY`) turned out not to be valid room codes when the check
went in. So did the first fixture I wrote for the capacity test. That is a
fair illustration of why the check is worth having, and it is recorded
rather than quietly renamed.

`scratchpad/check117.mjs` draws its throwaway codes from the alphabet now
instead of from base36, which produces exactly the characters the alphabet
omits.

**Gates.** 2530 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 136. The limits, checked against the thing that runs them

§135 added three refusals to the relay, and `relay.test.mjs` covers all
three - against `server.mjs`. The Worker is a *second implementation* of
the same room, and it implements the same limits differently: it counts
members with `this.state.getWebSockets().length` where the Node relay
counts a `Set`, and caps a frame on `message.length` where the Node relay
reads `data.length`. Two implementations that have never been compared
are two implementations that can disagree, and the disagreement shows up
at somebody's table rather than in CI.

That is the argument §117 already made for room isolation, which is why
`scratchpad/check117.mjs` exists: real sockets against the deployed
Worker, run by hand after a `wrangler deploy`. It now covers the limits
too - twelve sockets seated and the thirteenth refused, and an oversized
frame dropped while the socket carrying it stays up. The second half of
that last one is the half worth checking: a frame cap that closed the
connection would end a session over one large roster.

Both numbers are imported from `relay/limits.mjs` rather than typed in,
so the script cannot drift from the rule it is checking.

Run against the live worker after deploying §135: nine checks, all
green. The malformed-code case answers 400 now where it answered 426
before, which is the shape check refusing to name a Durable Object at
all.

**Gates.** 2530 tests / 128 files, `tsc -b`, oxlint, build in budget.
Plus `node scratchpad/check117.mjs` against the deployment, which is not
a gate CI can run and is recorded here instead.

## 137. One tool, one union

ROADMAP §8's last open item, and the one §134 unblocked. The battle
screen's six tools were six pieces of state; they are one now.

    type Tool =
      | { kind: 'aim'; attacker; attackerId?; strikes }
      | { kind: 'grab'; byId; mode }
      | { kind: 'light'; lightKind }
      | { kind: 'mark' }
      | { kind: 'walk' }
      | { kind: 'zone'; label; shape; feet; rounds?; effect?; from }

Seven `useState` calls became one. `aimFrom` folded into the zone member,
where it belongs: it is the first of two clicks for an aimed shape, it is
meaningless without a zone in hand, and it had been sitting beside
`placing` as an equal.

**The order this was done in is the point.** §107 declined this union with
a sound reason - the tools were not exclusive, so a union would have made
a reachable state unrepresentable - and wrote down the condition for
reopening. §134 met that condition by changing the product rule. Only
then was the type honest. Doing it the other way round, folding the union
to tidy the state and discovering the behaviour change afterwards, is the
mistake ADR-0001 exists to stop somebody making in reverse.

**Tests first, because the gap was measured.** §134 landed with all 209
battle-screen tests passing unedited, which proved no flow depended on
holding two tools and pinned nothing: every test in that file exercises
the tools one at a time, and the axis a union restructures is the
transitions between them. Seven tests went in first. Five passed
immediately - characterisation of §134's rule - and two failed, which is
the behaviour this section adds.

**Then six compiler-driven passes.** The union went in with six derived
aliases keeping the old names, so every read site still compiled; then
the aliases were deleted one at a time, and `tsc -b` listed exactly the
sites that had used each. That turns "find the hundred and thirty places"
into six rounds where the compiler enumerates them and refuses to build
until each is handled, with a green suite between rounds.

It earned its keep three times over.

**What the scaffolding caught.** The first draft aliased
`setMoveArmed(false)` to `setTool(null)` - shorter, and a different app.
It drops *everything*, so it turned the turn-change test green for the
wrong reason and would have emptied the DM's hands at the two sites that
deliberately drop one named tool. Each setter drops only its own now.

**What the audit caught.** Three conditions had been quietly widened from
a named set of tools to "anything in hand". All three compiled:

- `enemyPlan` suppressed the danger wash for any tool, not the three that
  named it, so a light in hand would have blanked it.
- `tokenClick` would have stopped a token click being an attack while the
  mark brush was held.
- **`boardClick` would have broken walking entirely.** `moveSelected(at)`
  sits directly beneath it, so returning early with the walk in hand
  means map clicks stop moving anybody.

That last one is not a subtle wrong number, and it is exactly the shape
this fold was warned about: two of the six tools are booleans, so a
check for a *specific* tool collapsing into truthiness on the shared
variable type-checks perfectly. The first grep for it missed the third
case, which wears `||` rather than `if`; widening the search to every
bare `tool` is what found it. All three name their tools explicitly now,
each with a comment saying why it is not `!tool`.

**Three behaviour changes, all chosen.** A turn ending, a fight ending
and the table being cleared now empty the DM's hands rather than dropping
only the walk. The first also fixes a latent case: an aim carries the
combatant it was armed for, so surviving into somebody else's turn meant
pointing at the last one.

**And one guard deleted rather than translated.** The grab banner
rendered on `grab && !aim`; the `&& !aim` existed solely to cope with
holding both. It is not a condition any more, because it is not a state.

**Gates.** 2537 tests / 128 files, `tsc -b`, oxlint, build in budget.

## 138. The flow moved onto the sheet

A design handoff, not a defect: "rethink the screens themselves" rather
than reskin them. The direction chosen was a **fusion** - the guided flow
runs *on* the character sheet, filling its boxes as you answer, rather
than being a wizard beside a readout and a sheet on another screen.

Being landed in phases, each one green before the next starts. This
section grows as they do.

### Phase 1 - the foundation

**One token added, `--ring`.** Not a fourth entry in the tint group: the
three tints there wash a *meaning* over a surface (this is bad, this is a
warning), and this one carries none. It marks the thing the screen and
the reader are currently talking about - the box the flow is filling, the
skill the DM just called, the chip that landed a second ago - and it is
`--accent` at low alpha because "we are here" is the accent's job
everywhere else too. Four points more alpha on dark, because the same
wash reads weaker over a near-black panel than over cream.

**The dark panel deepened**, `#241f1c` → `#1c1917`. The redesign puts a
character sheet on a panel rather than on paper, and at the old value the
sheet's own cards (`--bg-raised`) sat 1.15:1 off their ground - the same
defect the palette comment has described for the page since §79. Every
text ratio on that palette only *gains* contrast as the panel darkens, so
`theme.test.ts` passed unedited, which is the whole reason that suite
reads the values out of the stylesheet rather than keeping a copy.

**Four readings, one character.** Builder and sheet were two tabs with a
door each way, because they were two activities. They are not any more,
so the two one-way buttons became one segmented control in the bar:
Guided / Sheet / Paper / Dense page. The tab is *derived* from the view
rather than tracked beside it - a view that disagreed with its tab is a
state the app should not be able to hold - and every other way into those
screens (the menu, a share link, accepting a shared character) snaps the
view back to that screen's first reading, in one effect rather than at
each of those call sites.

§35's rule is unchanged and this is not a tab strip: it switches what you
are *reading*, never where you are. The menu is still the only navigation.

**The rail became a band.** §33.4's rail of anchors down the side of the
Builder, and §33.5's "Next choices" panel pinned in the readout column,
were the same list of the same five sections read from the same
`openChoicesBySection` - one badged, one named. They are one thing now,
`PendingBand`, one line across the top of the column, because the flow
and the sheet both need it and neither should own it.

What survived: the anchors (§33.4 argued them - keyboard behaviour, the
back button, a shareable URL, and no `scrollIntoView` for jsdom to not
implement), the sticky position (§33.4's argument again: a table of
contents you can only read from the top is one you read once), the count,
and the mark on where you are.

What did not: the numerals. "1, 2, 3, 4, 5" said the sections were a
route you had to walk, and you have not had to since §33.4. The order is
still the order a character is made in, and that is what the test pins
now.

Done sections stay in the band reading `done ✓` rather than dropping out
of it. A band that shortened as you worked would move every remaining
pill under the cursor each time you answered one.

**One figure rides along**: sustained damage per round. It is the only
number a choice three sections away can move, and the card that holds it
is at the foot of a page you are standing at the top of.

**Gates.** `tsc -b`, oxlint, and the suite green with the seven touched
tests repointed rather than deleted.

### Phase 2 - the step card, on the sheet

The Builder's guided reading is now one column: the band, one step card,
and the character sheet underneath it. The card asks; the sheet is the
thing being asked about, on screen while it asks.

**The card is not sticky, and that took two attempts.** Every instinct
says pin the thing you are working in. Pinned, it covered the sheet's own
head on the first scroll - which is precisely what the fusion exists to
keep visible, and a card that hides the sheet while asking about it is
§31.4's wizard with a picture of a sheet behind it. The band above is
sticky; that is enough.

**Every step names the box it fills.** `WaitingChoice` carries a `target`
- "Feats & ability increases", "Skills", "Pact magic" - and the card sets
it beside the title rather than under it, so a reader who takes only the
heading takes both halves of the sentence. A step that cannot name where
its answer lands has not been fused with anything, and `sections.test.ts`
now refuses one.

**The list is derived, which is what advances the flow.** `stepIx` indexes
a list rebuilt every render from what is still waiting. Answer the step at
index 2 and the list is one shorter, so index 2 *is* the next question -
there is no `setStepIx` in the apply handler, and adding one would skip a
step. A stored step id would have needed a rule for what happens when the
step it names stops existing; this needs none.

**One card draws four engines.** Feats (`recommend.ts`), class options
(`classOptions.ts`), skills (`skillValue.ts`) and spells
(`spellRecommend.ts`) already returned the same shape: a score, signed
reasons, the strongest of them as a headline, and whether the thing can be
taken. Nobody designed that and it is the whole reason this is one
component rather than four. What differs is only how you *apply* one,
which is three lines of `Build` patching each and lives in
`guidedPicks.ts`.

**Reasoning at rest.** `SuggestionCard` is a `<details>`: the name, a
source tag and a fit bar, with every reason behind the disclosure. So the
ranking was visible and the argument was not, which makes a ranked list a
leaderboard - you take the top one because it is the top one. The
strongest single reason is now always visible and the ±working is one
click away. Same information, opposite order.

**Refusal at the choice, which had to be put back deliberately.** Every
one of those four engines filters what you cannot take *out* of its
ranking, correctly - a recommendation that recommends the impossible is
broken. But a step is not a recommendation, and a list that quietly drops
what you cannot take teaches nothing: you go looking for Perception, do
not find it, and never learn that it is already yours. So each adapter
asks for the refusals separately and puts the highest-scoring one back on
the end, dimmed, with the reason where its score would be. One, not all
of them - the point is that the refusal is reachable where the choice is
made, not that the card becomes a list of things you cannot do.

A probe of a Warlock 6 / Sorcerer 4 is what caught this: eight steps,
four ranked, and not one refusal on any of them.

**Two grains of one fact.** `openChoicesBySection` used to count five
numbers directly; it is a sum over `waitingChoices` now. The band's counts
and the flow's steps are the same facts read at two grains, and the only
way to stop them drifting is to have one derive the other. Four tests hold
the sum across six characters.

**What is a form, and says so.** Six ability scores, a background, what
you are wearing, which spells you prepare - the engine holds no opinion
about any of these, and ranking them would mean inventing the scores as
well as the ranking. Those steps say so and carry the way through to the
section that answers them, on the dense page where that picker already
exists and already works. Reimplementing it in the card is exactly what
§31.4's wizard did.

The same probe caught `prepared` mislabelled as a ranking: preparing is a
checklist over spells you already know, not a ranking of a catalogue.

**Gates.** `tsc -b`, oxlint clean (the two fast-refresh warnings this
introduced were fixed by splitting `flowSteps.ts` and `levelUpText.ts` out
rather than left standing), `index` 114.2 kB against a 175.8 kB budget
with the sheet now eager, and the suite green.

### Phase 3 - two readings of a sheet, and the palette that split them

The handoff asked for both sheet readings to follow the theme. The comment
above `.cs`'s palette has argued the opposite since it was written: the
sheet is ink on cream in *both* themes, because the promise it makes is
that the screen and the printed page are the same document, and the print
block is four rules long precisely because there is nothing to invert.

Both are right, about different readings. The argument was always about
print, and there are two readings now - so the conceit stayed on the one
that earns it.

- **paper** (`CharacterSheet`) keeps `--ink` on `--paper`, is the sheet of
  record, and is what the print block targets. Its corner went from the
  app's 8px `--radius` to 4px: there are two readings now and the corner
  is the fastest thing that tells them apart, because a card rounds and
  paper does not.
- **sheet** (`ScreenSheet`) is new, on the app's own palette, in the app's
  own card shell, and never prints - `@media print` hides it outright.

`.mc` and `.dmap` are untouched, `theme.test.ts`'s ink suite passed
unedited, and no token moved.

**The palette split is not a style preference.** The step card says "this
fills Feats & ability increases" and the box has to answer in the accent
the card is using. It cannot from cream: `--accent` on `--paper` is a
different colour relationship from `--accent` on `--panel`. The fusion
needed one palette across the card and the sheet underneath it, and that
is what this buys. `--ring` plus an inset accent rule, on the box the
current step names, and nothing else.

**Abridged on purpose.** Eight skills rather than eighteen, no conditions,
no death saves, no inventory - what you read *between* decisions rather
than during a fight. Everything left out is on the paper reading, one
click away. A test holds the eight, because a reading that quietly grew
back to eighteen would have become a second sheet of record with two
places to fix anything wrong with it.

**The contract test, and what it caught immediately.** Every *ranked*
step is answered inside the flow, so the box it names must exist on the
screen underneath; every *form* step is answered on the dense page, where
its box is the section. The test asserts the first half against real
`waitingChoices` for five characters rather than against a hand-kept
list - and failed on the first run for a Fighter 1, whose fighting-style
step pointed at a "Class features & options" box that only rendered once
something had been chosen. The box exists the moment the flow can point
at it now. That is a typo no amount of reading catches.

Two boxes were added to make the other targets land: `Spells` carries the
slots *and* what is recorded, and `Class features & options` carries the
style, the boon and the invocations.

**Build summary moved.** It sat on the Sheet tab behind a toggle reading
"Character sheet / Build summary", which put a question about *which
document* inside a control about which sheet. It is not a sheet - it is
the Builder's output on paper, the plan and the damage model and the
review, all three of which are on the dense page in their live form. It
is at the foot of that page now, behind a `ChoiceRow` for §33's height
bound, with its own print button. The Sheet tab's sub-toggle is gone; the
switcher in the bar is the only control that says which reading you are
on.

**Gates.** `tsc -b`, oxlint clean, and the suite green with ten new tests
on the screen reading.

## 139. The number that moved twice as far as the change

`index` grew 40.9 kB in one commit and I reported it as bundle growth.
Measured against a clean build of the parent, that was wrong.

Thirty of those kilobytes were two shared chunks - `analyze` and `sheet` -
being **inlined**. Both were emitted separately because two chunks
imported them; §138 moved `PrintSummary` out of the lazy `SheetTab` and
into the eager Builder, each was left with one importer, and Rollup folded
them in. Those bytes were already fetched on first paint. They stopped
being separate files, and nothing about what a visitor downloads changed.

Real growth across the three §138 phases: **22.3 kB**, first paint 1014.1
kB to 1036.4 kB.

So the per-chunk number moved twice as far as the change did, in a
direction that says nothing about what anyone pays. That is exactly the
defect §59.5 named on `data` - an invariant "proxied by a number I keep
editing" - and it is why raising `index` on its own would have made this
file *weaker*: it would have restored the alarm margin and left the alarm
still measuring the wrong thing.

**Two changes, and the second is the point.**

`index` is 256 kB, up from 180 kB, where the app sat at 82% of its ceiling
- close enough that ordinary growth fires it, which is how §59.5's four
reactive raises began. 256 kB restores the margin `data` (60%) and
`TableTab` (58%) have.

And first paint is now checked as itself: the entry chunk plus every chunk
it statically imports, read out of `dist/index.html`, which is where Vite
writes that set as the module script and its `modulepreload` links. That
file *is* the browser's instruction - whatever is listed is fetched before
the app runs - so it is the measurement rather than a proxy for it, and it
is immune to re-chunking, because moving a module between two chunks that
are both on the list does not change the total. 1.3 MB against 1.04 MB
today.

Ceiling only. A chunk leaving that list is a chunk that became lazy, which
is the direction this check wants, so there is nothing to floor.

**Both failure paths were fired before the commit**, because a guard
nobody has seen fail is a guard nobody knows works: the ceiling with the
limit temporarily lowered, and the "this check has stopped working" branch
with the emitted HTML's script tags mangled. Both exit 1 and name what
they mean.

`vendor` sits at 90% of its ceiling and is deliberately left there. It is
React; it only moves on an upgrade, and a major bump firing this is the
right outcome.

## 140. The dense page, and what the rail became

§138's last two readings. The Builder's one page stopped being a form
column beside a pinned rail, and the two readouts that belonged to every
section found a home that is not a column.

### The rail dissolved into the sections it was keyed to

§33.4 hung the contextual readouts in a rail and showed each one when you
scrolled to the section it belonged to - Attacks while you were in
Equipment, "What a Fighter wants" while you were in Abilities. The rule
was right and the mechanism was a workaround: §33's own words are "the
readouts its own edits move, **beside** the edit", and a rail that swaps
its contents when you scroll is beside the edit only while you are looking
at it.

They are *inside* their sections now. Attacks is in Equipment because it
is about what you are holding, not because you scrolled somewhere. The
test that used to assert "Attacks appears on Equipment and goes when you
leave" asserts "Attacks is in Equipment and is not in Abilities", which is
the stronger claim and the one §33 was making.

What was left of the rail is four readouts that are not about any one
section - At a glance, the progression plan, the damage panel and the
build review. They sit at the end of the one measure, in a
`.flow-analysis` block that is deliberately **not a sixth section**:
§123's five are what a character is made of, and none of these is one.
That is also the order you use them in - make the choices, then read what
they came to.

### A section is a row that says what it holds

Label, a summary of what is in it, and a count of what it is still waiting
on. The summary is what makes the page a *reading*: five rows naming only
their sections would be a table of contents, and you would learn nothing
the band had not already told you.

The waiting state is on the left edge, in the same accent as the band's
pills at the top of the page. One fact drawn twice rather than two things
to keep in step - and 2px rather than 3, because the findings in the foot
use 3px for severity and two meanings at one weight read as one.

### The foot, on every reading

Damage per round and the build review, as a glance rather than a panel.
Both were in the rail and the rail was right that they belong to every
section; what §138 took away was the pinning, not the argument.

They ride the sheet readings too. "Is this build actually all right" is
the same question asked from a different chair, and having the answer only
on the Builder would mean it vanished exactly when you went to look at
what you had built. Each finding is the way to the section that fixes it,
because a review you cannot act on from where you are reading it is a list
of things to remember.

Which section a finding belongs to is decided in `FlowFoot`, not carried
on `Finding`. `analyze.ts` is about the character, not about the screen
showing it, and a rules module that knew the Builder's five sections would
be the wrong module knowing it.

The full `DamagePanel` stays on the dense page with its two charts and its
assumptions. The foot is the figure and the shape of the curve; the panel
is what you open when the glance raises a question - the same relation the
pending band has to the sections.

**Twenty derivations, once.** `dprByLevel` derives twenty whole builds and
both the foot and the panel want it, so the page memoises it and hands it
to both rather than each memoising its own.

### Three animations became one

`just-landed` fires on a chip that has just arrived on the screen reading,
which is the fusion's claim made visible: a choice in the card appears in
a box below, and a figure that changes silently in a page of figures is a
figure nobody saw change. It seeds its "what was here before" on the first
render and marks nothing, because arriving at a sheet is not the same as
watching something land on it - a sheet that lit everything up on arrival
would teach you to ignore the tint.

The other two were **written and then deleted before they shipped**.
`called-flash` belongs to the DM check-call, which arrives over the wire
from the DM's screen rather than from anything on this one. `overlay-in`
was for a menu overlay this redesign turned out not to need, because §35's
menu is the title screen and not a panel that slides over the work. Both
were sitting in the stylesheet as keyframes nothing referenced, which is
dead CSS that reads as a feature. Each goes in with the thing that fires
it.

### What the new budget check saw

`index` went 143.7 kB to 119.4 kB across this section while first paint
rose 3 kB - `analyze` became a shared chunk again the moment `SheetTab`
imported it. The per-chunk number moved 24 kB in the *opposite* direction
from the change, which is §139's point demonstrated a second time and
from the other side.

**Gates.** `tsc -b`, oxlint clean, first paint 1039.4 kB against 1269.5
kB, and the suite green with twelve new tests across the page, the foot
and the tint.

## 141. The DM asks the table

The last piece of §138's handoff, and the only one that is not a screen
change. "Who has the highest Perception" is the commonest thing said at a
table that this app had no answer for: six people leaf through six sheets,
read out six numbers, and the DM does the comparing out loud.

**It travels one way, and that is the design rather than a shortcut.** The
DM's screen names a skill; every seated phone lights that row on its own
sheet and says whether to raise a hand. Nothing comes back over the wire.

I argued for a round trip when scoping this - the DM needs to know who has
answered, so send the rolls back - and the handoff's design is better for
a reason I had missed. The answer is a hand going up in the room. Sending
it over the wire would put a roll button on the seat, and the seat screen's
own docstring says it "can not move a token, roll an attack, or end a turn,
which is exactly the §92 authority rule enforced by having no button for
any of it". One-way keeps that rule intact instead of carving an exception
into it, and needs no results channel, no roll button, and no new data:
the comparison wants the party's modifiers, and §96's table roster already
carries them.

**Truth, not an operation.** §92 splits these and the difference decides
one case: a phone that blipped while the DM was asking. As an operation it
would be dropped at the dead spot (§95's rule, which is right for plans),
leaving that player on a blank sheet while the table waits on the one
person who does not know they were asked. So the host holds the current
call, `announce('call')` re-says it on every rejoin, and a `hello` is
answered with four messages rather than three.

**The comparison is the part that can be quietly wrong.** A verdict reading
"raise your hand" for the second-best character looks exactly like a
correct one. So `checkCall.ts` is a module with twelve tests and no
rendering, and two of them are the cases that would have shipped wrong:
ties raise - two characters on +5 should both put a hand up, because the
DM asked who is best and they equally are, and a tie broken silently by
roster order is a lie told by a sort - and the speaker is filtered out of
the comparison **by roster id, not by name**, because two players calling
their fighter Bram is a real thing that happens and matching on the name
would drop the other Bram and hand this one an unearned hand-raise.

**A called skill is on the list whether or not it earned a place.** The
screen reading keeps the eight skills you are best at (§138), and the whole
point of the DM asking is that somebody might be short - so a Perception
the character has no proficiency in is exactly the row they need, and it is
appended rather than left out.

`called-flash` goes in with the thing that fires it, which is the rule the
§138 comment set when it deleted the keyframe for having no feature behind
it. It washes the row three times and settles holding `--ring`, because a
player who looked up a second late would otherwise have missed the entire
answer. The `← called` mark carries it for everybody the animation never
reaches: printed sheets, and reduced motion.

**Where the DM presses it.** Beside `GroupSaves`, which is the other panel
that puts a question to the whole party - and not folded into it, because a
save resolves damage and belongs to the fight while a check is a question.
That panel turned out to live in the **Areas** drawer rather than Prep,
where I said it was when scoping; the adjacency argument was about the
panel and holds either way, and the drawer's hint now says so.

**Gates.** 2592 tests / 130 files, `tsc -b`, oxlint, build in budget.

## 142. The seat gets the sheet it promised

§141 shipped a check-call that a player could not see, and this is the
part of it that was missing.

`roleOf` makes the session a **seat only on the Seat tab** - every other
screen is `'off'`, deliberately, so a tab editing a character never has
broadcasts land on a half-typed name (§103). But the call renders on the
*sheet* readings, and the seat had no sheet: a join panel, a chair picker,
a plan composer and a play card. So the call reached the one screen that
could not show it, and the one screen that could show it was not
listening. It worked only by accident - be on the seat when the DM asks,
then navigate to the sheet.

Every §141 test passed throughout, because each exercised one layer on its
own: the comparison with no screen, the wire with no screen, the sheet
with the answer handed straight to it. Not one of them went through the
screen a player is actually holding. That is §116's lesson arriving from a
new direction - every piece correct, the composition untested - and the
fix is a test that renders the seat and looks for the lit row.

**The seat's own subtitle already promised this**: "A player's view: your
sheet, the fight as it stands, and your next move." There was no sheet. A
player at a table looks things up - what a skill adds, which spells are
left, what a class feature does - and every one of those was a tab away
from the screen whose whole job is being the hand they are holding.

`ScreenSheet` goes **below** the play card, because hit points are what
you touch and the sheet is what you read: most-used first. Both name hit
points, which is the one thing this duplicates - and a play tracker and a
sheet both showing hit points is what every sheet in this app already
does, so it is accepted rather than special-cased away with a prop that
would have one caller. Two existing assertions moved from `getByText` to
`getAllByText` for it, each saying why.

**No `onBuildChange` on a seat**, and that is the interesting constraint.
At a relayed table the seat reads §96's quarantined *table* roster - the
host's copy of the character - so a rename there would live until the next
broadcast and then vanish. The prop is optional now, and without it the
name reads rather than types: the honest presentation of a sheet somebody
else holds the master of.

**The seat answers the call itself.** §141 resolved it in `App` and passed
the answer down; that worked for the builder's own sheet and not for this
one, because the roster to compare against differs - the table's copy at a
relayed table, this device's own on one browser - and `App` would have had
to reach for the seated character's derivation to do it. The seat holds
both halves already, so it takes the question and answers it.

**Gates.** 2597 tests / 130 files, `tsc -b`, oxlint, build in budget.

## 143. The save, asked rather than rolled for them

Checks and saves are the same two dice at a table - a d20 and a modifier
against a number - and asking whether they should work the same way is a
fair question. They should not, and the reason is what the table does with
the answer rather than what the dice do.

A **check** asks *who to ask*. Nobody has rolled, nothing is resolved, so
nothing needs to come back: the answer is a hand going up (§141). A
**save** is an event everybody answers, and the answers change the fight -
so the totals have to come back, and a one-way call cannot carry them.

**That is the objection §141 raised against itself, and it does not
apply.** A seat sending "I rolled 17" is not the seat writing to the
fight. It is the seat answering a question the DM asked, and the DM's
screen still decides what it means. That is the shape of a plan (§92): a
proposal the host resolves. So the save-call fits the authority rule
rather than carving an exception into it, and the seat gets exactly one
button - for the one thing on that screen that resolves anything.

**It does not replace `GroupSaves`, and the choice is the feature.** §108
rolls every save on the DM's screen and applies the damage: a fireball in
three clicks, which is the right trade when six players are chatting. This
is the other trade - slower, and the roll belongs to the player. A
save-or-die is worth waiting for; a wall of fire ticking is not. The DM
picks per question rather than per campaign.

**A save is not a competition**, which is the one place the shared code
had to part company. A check compares this character against the party and
says whose moment it is; doing that for a save would tell a player "Bram
has this one" while the fireball lands on them too. So the comparison is
skipped outright for a save and the verdict says what you add and what you
are beating.

**One roll per question.** The button becomes the record of what was
rolled rather than an invitation to roll again - re-rolling a save until it
passes is not a feature - and the total clears when the question changes.
The `useState` for it sits with the other hooks at the top of the seat
rather than beside the thing it draws, because the seat returns early when
nobody is sitting and a hook after that branch does not run in the same
order every render. oxlint caught that, not me.

**Answers clear when the question changes.** An answer to a question
nobody is asking any more is a number with no meaning, and leaving it up
would have the DM reading last round's saves.

**Gates.** 2607 tests / 130 files, `tsc -b`, oxlint, build in budget.

## 144. Leaving a chair, which had nowhere to go

A feature review, asking of every screen and every export whether the app
can actually reach it. Most of it came back clean: all nine wire message
kinds are declared, sent and handled; all nine screens render and are
reachable; of thirty-nine optional handler props exactly one is never
passed. What it did turn up is a bug.

**`releaseSeat` existed, was tested, and nothing called it.** "Leave the
seat" ran `setSeatId(null)` and stopped there - the chair was forgotten on
that phone and nowhere else. Nothing was said up the wire, and nothing
removed the seat from the list the table shares. A player who left stayed
in the DM's lobby for the rest of the session, and there was no way to
empty a chair at all: `sit` could only ever *replace* one, by the same
player sitting somewhere else.

So `leave` is the counterpart `sit` never had, and it travels the same way
- seat → host, an operation the host applies and broadcasts.

**It has to beat the dead-spot pocket.** §97 keeps a `sit` when the line is
down and re-says it on the reconnect, so a player who sat, lost the line
and then left would have been put straight back into the chair they had
just given up - by their own phone. `leave` clears the pocketed `sit` and
takes its place, and sitting again clears a pocketed `leave` for the same
reason: the last thing a device did to its chair is the only one worth
re-saying.

**The test took three attempts, and the first two were worthless.**

The first asserted through `SeatTab` alone, which is the §142 mistake
again - a layer test cannot see whether anything wired the layer up. The
second went through the whole app but asserted that the chair was
*offered* again, and passed with the bug still in: the picker returns
whenever the device holds no seat, so the button says nothing about
whether the seat was released. What distinguishes released from forgotten
is the "· taken" marker beside the name, which is drawn from the shared
seat list. The third asserts that, and goes red when the fix is removed -
checked by removing it.

**And a note on how nearly this was lost.** Reverting that temporary
removal with `git checkout src/App.tsx` took the real fix with it, because
the fix was not committed either. Nothing was lost - it was three lines and
they were in the transcript - but the lesson is the ordinary one: a
destructive command aimed at a temporary change hits everything else that
is uncommitted in the same file.

**Recorded, not fixed.** The same review found dead weight that is not a
defect and should not be swept up in a bug fix: seven exported functions
with no reference anywhere, eleven more reachable only from their own
tests, `ChoiceRow.onRemove` which nothing passes, and `recommendExpertise`
- a recommender that scores which skills are worth *doubling*, written and
tested, while the Builder ranks expertise picks with the general skill
scorer instead. That last one is a product question rather than a bug.

**Gates.** 2612 tests / 130 files, `tsc -b`, oxlint, build in budget.

## 145. Flanking, applied rather than only noticed

The first of three tactics-game borrowings, and the one the codebase had
already written down. `houseRules.ts` said it in a comment:

    so the next optional rule - flanking is the obvious one, and grants
    advantage rather than a bonus - is a row here plus its arithmetic

That is exactly what this is. The geometry has been detected since the
tactics module existed - `flanked()` checks that an ally stands directly
opposite, the shot chip says "flanked", the log says the word - and
`engine/tactics.ts` was explicit that it stopped there: *"nothing adds the
advantage for you."*

Now it can, behind a switch. Off by default, because the DMG makes it
optional for a reason: flanking makes melee swingy and rewards whichever
side brought more bodies, which is a trade a table should opt into rather
than discover.

**One flag at the seam, not two.** `Exchange` gains `flanking?: boolean`,
meaning "the attacker is flanking *and* this table plays the rule". The
advantage engine does not look up house rules and does not know where
anybody is standing - the map knows the geometry, `houseRules` knows the
table, and the caller is the only place both are in hand. Absent means "no
flanking model here", the same refusal `canSee` and the light pair already
make, rather than "definitely not flanking".

**The word is said either way.** With the rule off the log still reads
"flanked" and the die is straight. That is the point rather than an
oversight: a DM deciding whether to adopt the rule wants to see what it
would have done, and high ground already works this way.

**The geometry is computed once now.** It used to be written out inline in
the rulings list, where the odds engine could not see it - which is
precisely why the rule could be *named* and never *applied*. Both readers
take it from one place.

**A test had to change, and the reason is the nicest thing here.** The
house-rules smuggling guard - a stored file from a later version must not
turn on a rule this one cannot apply - used `flanking` as its example of a
future rule. §145 made it a present one, so the fixture now names a rule
that genuinely does not exist. That the test had to be rewritten is the
guard working, not a nuisance.

**Gates.** 2619 tests / 130 files, `tsc -b`, oxlint, build in budget.

## 146. The Ready action, fired rather than narrated

X-COM's overwatch is in the SRD already. "You can hold your action and
take your reaction when a trigger occurs" is the Ready action, and this
app has offered the button since the command menu existed — with a hint
reading *"the reaction spends when it fires"* and nothing anywhere that
could fire it. `generic('Ready')` wrote a sentence into the log and
recorded nothing at all. An entire action, bought against a rule the app
did not enforce, which is the same complaint §28 made about Disengage.

**A stance, not a new store.** Ready is the third value of the `stance`
field that already holds Disengage and Dodge — an action you took that
persists until your next turn, cleared at turn start in both stores by
code that already existed. That is the whole state change.

**`readiedFor` is the mirror of `provokedBy`.** One asks who the mover is
*leaving*; the other asks whose reach it is *entering*. The rest of the
rule is the same four parts, and the tests are mostly the opposite of the
test above them — a step *inside* a reach fires nothing, where for an
opportunity attack a step inside is exactly the case that provokes.

**One part deliberately does not carry over.** Disengage turns opportunity
attacks off and does *not* turn this off. It buys safe passage out of a
reach; it does not make you invisible to somebody standing there waiting
for you.

**The trigger is fixed rather than free text.** "An enemy comes within my
reach" is what the app can see. A trigger typed as a sentence is a trigger
only a DM can adjudicate, which is what the button already was — and
naming one specific trigger is the difference between a rule and a note.

**It fires at the other end of the step.** An opportunity attack resolves
*before* the move, because "right before the creature leaves your reach"
is when its rule fires. A readied attack resolves after, as the mover
arrives. Both compose onto the same write, so a walk past a guard and into
an ogre is still one undo step.

**Firing costs two things**: the reaction, and the readied action. A
creature whose held swing has gone is not holding one any more, so
`clearReadyOf` sits beside `spendReactionOf` rather than inside it —
an opportunity attack spends only the first.

Monsters can Ready too. An ogre by a door is the commonest readied attack
at any table, and the monster tray had the same two stance buttons and
the same gap.

**Gates.** 2628 tests / 130 files, `tsc -b`, oxlint, build in budget.

## 147. Monsters that break

The third tactics borrowing, and the one that changes how a fight *ends*
rather than how a round is rolled. Most fights stop being interesting
several rounds before the last goblin is cornered, and the DMG has a rule
for exactly that which this app has never had: morale.

**Off by default, like the other two.** A DM who wants monsters to run
usually wants to make that call themselves, and a monster that runs on a
die roll takes the call away. The switch is for tables that would rather
the dice decided.

**One trigger of the book's three.** At or below half its hit points is
the one the app can *see*. "No way to harm the opposition" is a judgement,
and surprise is already spent by the time a turn begins - both belong to
the DM, so neither is guessed at.

**Rolled where the death save is rolled**, at the top of the turn, and
composed into the same write as the turn advance - so it is one undo step
rather than two, the same reason §7's death save sits there.

**Once, not every turn.** A creature that has broken does not re-roll each
round to see whether it is still frightened. It runs until it is cornered,
and `planTurn` decides that rather than a second saving throw.

**`broken` is not a stance.** A stance is what you did with your action
and is cleared when your turn comes round again; being routed is neither.
It sits beside the stance on the combatant and outlasts it.

**Fleeing is the same planner read backwards.** `planTurn` already scores
every reachable square by how close it leaves you to the party, and
running wants the furthest rather than the nearest - the same measurement,
the same walk-based distance, the same rule about squares somebody is
already standing on. One flag rather than a second planner, and it is
answered before any routine is scored, because a creature that has broken
is not choosing between attacks. It is choosing a direction.

**Cornered turns it back**, which is what stops morale making a chase of
every fight. When no reachable square is further from the party than the
one it stands on, it turns and fights - the DMG's own rule, and the reason
this ends fights sooner rather than lengthening them.

**The Dash is allowed**, for exactly the reason Rule 3 already allows it
when a monster cannot reach anybody: there is no attack to protect.

**Gates.** 2632 tests / 130 files, `tsc -b`, oxlint, build in budget.

## 148. A room nobody has entered is not on the map

Fog of war was a wash, and a wash at nine-tenths opacity still shows the
tenth. The outline of a room the party had never been near, its number, its
doors and the corridor joining it were all faintly but plainly readable
through the dark - which is not atmosphere. It is the map answering a
question the party has not earned: how big is this place, and where does it
go.

**Removed rather than dimmed.** Every projection now *omits* what the party
has not explored instead of tinting over it. That is not a stronger version
of the same fix; it is the only fix available in two of the three views. A
wall in an isometric projection is a standing prism whose cap paints above
the floor beside it, so no amount of wash on a tile top could ever have
hidden the room behind it. The bug looked like a flat-map problem and was
not.

**One seam per projection, not one filter per layer.** The iso views share
`groundCells`, which is the single place all three iso callers agree on what
the ground *is*; the explored set became a parameter there and both
renderers and the GL scene builder were fixed by the same line. The flat map
took a clip path over the dungeon's fabric - corridors, rooms, doors, traps,
terrain and height in one group - so a layer added later inherits the
honesty for free. Six separate `.filter(explored)` calls would have been six
chances to forget the seventh.

**The DM's own tools stay outside the clip.** Sight lines, zones, the ruler
and the reach wash are the DM measuring, not the party seeing, and a
measurement that stopped at the fog would be a worse lie than the one this
section fixes.

**Omitting the set means "draw everything"**, which is the editor, the
printed page and every table not running fog - so nothing changed for the
dungeon workshop, where seeing the whole map is the entire point.

**One path, not a rect per square.** Adjacent rects in a single SVG path
fill as one region, so there is no hairline seam where two explored squares
meet. An empty clip is legal and says exactly the right thing: before
anybody has been anywhere, there is no map.

**Gates.** 2684 tests / 133 files, `tsc -b`, oxlint, build in budget.

## 149. Every monster in the book gets a face

§67 gave the seventeen classes pixel-art sprites and said, in as many
words, that monsters keep their cards. They had been carrying their initials
in a disc ever since. This is the other half, and it is a different problem:
a class varies by *prop* - same body, different tool - but a goblin and an
owlbear are not one silhouette holding different things.

The bestiary is 334 stat blocks and nobody is drawing 334 monsters. So the
same trick as §67 with different axes:

    fifteen bodies  x  a colour per monster  x  a scale per size

**The dragons are the proof this is the bestiary's own structure** rather
than a convenience. A dragon's id is `{age}-{colour}-dragon` or
`{colour}-dragon-wyrmling`, so the colour falls out of the string and the
age falls out of the size line. Ten colours and four ages give all
forty-three dragons off one body, and nothing anywhere is a list of
forty-three dragons.

**The type line already is a statement about shape.** That is what "ooze"
means. Two exceptions earn a conditional: a *swarm of Tiny beasts* is a
cloud however the type reads, and a winged serpent filed under celestial is
a dragon to anyone looking at the table.

**Three tones from one colour.** `D` and `L` are not authored - they are the
monster's own primary, shaded and lit, computed at raster time. Author the
form once and every recolour keeps its shading for free, instead of ten
hand-shaded dragons that drift apart the first time the body is edited.

**Keyed by kind, not by combatant.** Five goblins on the board are one atlas
entry and one raster. `pawnArt` is keyed by combatant because a card carries
a name and two goblins have different names; `beastArt` is keyed by monster
id because a *look* has no name.

**Size is the cheapest thing on the board to read**, and it was free. An
ogre that is physically bigger than the goblins around it says more at a
glance than any amount of detail in the sprite, and Large and up overflow
their square on purpose - a creature that takes four squares should look
like it does. The contact shadow grows with the body, because a dragon
standing on a goblin-sized smudge floats.

**The flat map stays a plan drawing.** It is the default view, so art that
lived only in the tactical one would be art most tables never saw - but a
plan drawing that turned into a cartoon would cost more than it gained. It
gets the simple version: a family outline from `{sides, turn, star}`, the
monster's own colour, the size line, and the initials still on top, because
two goblins are two goblins. An ooze is a circle, because an ooze has no
corners.

**Two colours of ink.** A goblin's green and a skeleton's bone are both
legal fills, and initials in the map's own dark ink vanish on one of them.
Rec. 601 luma picks between the page's ink and the page's paper - the
question is only which of two, and the answer has to be the same on every
device.

**`.pawn` rather than `circle` in the stylesheet.** Every state rule - the
active stroke, the dashed outline at nought hit points, the hit animation -
moved with it. A selector left saying `circle` would have quietly stopped
applying to two thirds of the board.

**Nothing new is stored.** The art is derived from the stat block a table
already has, so a homebrew monster with a type line and a size gets a body
for free, and no save file grew a field.

**The rage poses are checked for changing the outline**, not just the
colours - and that check caught three families whose battle overlay only
repainted pixels that were already ink. A monster that brightened its eyes
and nothing else would read as the same picture from across a table, which
is the same as not having drawn it.

**Gates.** 2684 tests / 133 files, `tsc -b`, oxlint, build in budget.

## 150. Walls that look like walls

The terrain mesh has sampled a texture atlas since §66 - every cap and every
skirt carries UVs, and the fragment shader is `tex * vColor`. It had only
ever sampled the white texel. Every surface on the board came out a flat
palette colour, and the seam for fixing that had been sitting open, unused,
for eighty sections.

**Greyscale that multiplies, not colour that replaces.** What lives in these
textures is where the mortar runs and which stones catch the light; what
lives in the palette is what colour any of it is. Painting coloured tiles
would have frozen the palette into the art and quietly killed the themes -
a theme swap still recolours the whole board, and a shaded face is still
shaded, because none of that moved.

**All levels at or below one**, which is a constraint rather than a taste. A
texel cannot brighten a surface past the colour the palette already chose,
so relief is carved *down* from the lit tone and the base sits a little
under it so a highlight has somewhere to go. The board reads a shade darker
than the flat colours did, which is what having a surface looks like.

**A wall got its own face.** `side` was one rock texture shared by every
prism whatever stood above it - fine when the difference between a wall and
a raised floor was a cap colour, and the reason walls read as coloured
blocks. The vertical face of a wall is the surface a player is actually
looking at in this projection, so it is coursed masonry now, staggered, lit
along the top of each block and shadowed under it. Broken rock and built
stone are not the same material, and the skirts still get the rock.

**The textures are not packed.** Every other atlas entry is packed on demand
and re-packed after a reset, which is fine because the thing that wants it
is looked up by key at the moment it is drawn. The terrain mesh is not like
that: it is built by the component, once, with UVs baked into a vertex
buffer, and it outlives any number of atlas generations. UVs that moved when
the atlas filled would smear the floor with somebody's damage float - green
in every test, and an hour into a session on the night.

So the six live in a reserved strip along the top at addresses arithmetic
computes, and the shelf packer takes a `reserved` offset it honours on reset
as well as at creation. `TERRAIN_UVS` is a constant derived from the same
`slotOf` the painter uses, which is what lets the component bake UVs without
a renderer in hand and without caring how many generations it outlives.

**White moved from packed to painted.** `WHITE` in `types.ts` is a
degenerate UV at the atlas origin and every untextured wash in the app
samples it; with the packer now starting below the strip, packing white
would have put it somewhere else. It is painted at (0,0) with the rest of
the fixed strip instead.

**Every grid tiles.** Column fifteen meets column zero and row fifteen meets
row zero, because a texture that did not would draw a seam down every square
edge - the one artefact a player would notice immediately and never stop
seeing. That is a test rather than a comment now, and it is measured
against each texture's *own* worst interior step rather than a number
somebody picked: the claim is that the join is no more of a discontinuity
than the material already contains, which is what "it tiles" means for art
like this.

**And the flat map's walls are hatched**, because it is the default view and
"more detail on the walls" that only existed in the tactical one would be
detail most tables never saw. A solid rect and a hatch over it rather than
one rect with a patterned fill - two elements because the fill belongs to
the theme and the hatch to the ink, and a single patterned rect would have
had to choose. The pattern is named per drawing: an id is a document-wide
name, and two maps on one page sharing one would have the second silently
painting with the first's.

**Gates.** 2700 tests / 134 files, `tsc -b`, oxlint, build in budget.

## 151. The QR beside the room code

"Add the QR code next to the room code." Both halves already existed - §96's
room code set like a title card, §101's hand-rolled QR encoder drawing seat
invitations behind per-character toggles - but the front door was still
typed. At a physical table the DM's screen faces the party; the code should
be scannable from where each player sits, not just readable.

**One QR, no name on it.** The per-seat QRs each carry `seat=<id>` - scan
the wrong one and you are holding somebody else's character. The QR beside
the room code encodes the *unnamed* invitation instead: `tableUrl` in
share.ts, which is `seatUrl('')` - the bare-seat form §93 has parsed since
before tables existed. Everyone scans the same screen; each phone lands on
the picker, already at this room and relay, and chooses its own chair. The
honor-system lobby (§96) does the rest.

**Always showing, never a toggle.** The seat QRs hide behind buttons because
ten of them at once is a wall of noise and each is one player's business.
This one is the party's front door, so it stands beside the code whenever
the table is open - a `.room-join` row holding both, the QR sized at 132px
to be caught by a camera from a seat away, white-on-dark whatever the theme
because §101 already settled that a camera is not a theme's audience.

**`data-encodes` on the drawing.** The SVG now says in the open what its
modules say. It hides nothing - the same link sits in a copy box on the
same panel - and it lets a test scan the code the way a phone would: read
the attribute, go where it points. The probe does exactly that: the DM
opens a table, a phone context navigates to what the QR encodes, and lands
on the picker naming this room with the chairs open. The panel also grew
its first test file on the way - TablePanel.test.tsx, covering the door,
the QR's cargo, and the named links.

**Gates.** 2705 tests / 135 files, `tsc -b`, oxlint, build in budget; probe
green both themes, DM screen and scanned phone; §92-§96 multiplayer net
re-run clean.

## 152. Seven numbers the book disagrees with

A rules audit of the engine, asked for and acted on: read the core maths
end to end against the SRD and fix what disagrees. Most of it held -
slots, HP, AC, proficiency, movement, exhaustion all match the printed
rules, edge cases included. Seven things did not, and none of the seven
was covered by a test, which is its own lesson: all 2705 tests were green
around every one of them.

**Half casters prepared one spell too many.** "Half your paladin level,
rounded down" - and the Artificer's sentence matches - but the code
rounded up, so every odd-levelled Paladin and Artificer over-prepared by
one. The trap is that the *slot* table genuinely rounds up
(`soleCasterLevel`), so the wrong rounding looked like consistency.

**Divine Smite outran its own slots.** The nova model read a Paladin's
highest slot as half their level: a Paladin 9 smote at 5d8 (real: 4d8)
and a Paladin 10 at 6d8 - past the 5d8 cap the rule states outright. A
half caster's ceiling tracks a quarter of their level, and the cap is now
written where the dice are.

**Great Weapon Fighting rerolled a longbow.** The style reads "a melee
weapon that you are wielding with two hands", and the check read
"two-handed or versatile" - so a longbow qualified and so did a longsword
carried beside a shield. Both halves fixed in both places (the attack
line's note and the damage model), with the versatile grip read off the
die actually being rolled.

**Duelling stacked with the two-handed grip.** A lone longsword was
modelled at d10 *and* +2, a grip that satisfies neither rule. The style
wins - +2 flat beats the die step - so Duelling now keeps the weapon in
one hand.

**The multiclass spell ceiling was shared.** One combined "highest slot"
opened every list: a Wizard 1 / Cleric 9 was offered 5th-level Wizard
spells. The rule is per class - "as if you were a single-classed member
of that class" - so each list now carries its own ceiling from its own
table, and the shared pool stays what it always was: where the spells are
cast, not where they are learned.

**2024 surprise was 2014's.** The lost first turn is a 2014 rule; 2024
rewrote surprise as disadvantage on the initiative roll and nothing else.
Now branched per combatant the way exhaustion is (§60): the ambush sweep
logs each edition its own bill, the initiative rollers (per-row and
roll-all) take the disadvantage when the flag is up, and a surprised 2024
creature keeps its feet and its turn.

**2024 grapples were contests.** 2024 made grapple and shove an Unarmed
Strike option: the attacker rolls nothing, the target saves - STR or DEX,
its choice - against 8 + STR + proficiency, and escapes against the same
DC. `grabDc`, `saveAgainstGrab` and `escapeCheck` sit beside the 2014
contest functions, and the fight resolves by the attacker's edition, the
hold's way out by the edition that made it. Ties split too, and both
splits are printed: a save that meets its DC succeeds, a contest that
ties stands still.

**Gates.** 2719 tests / 135 files (14 new pinning each fix), `tsc -b`,
oxlint, build in budget; battle probes §89, §90, §96 re-run clean.

## 153. The seat speaks more of the menu

"More player options for their sheets on their phones." The seat's plan
vocabulary grew four words, each one chosen because the app already knows
how to run it: **Grapple** and **Shove** name a target the way an attack
does, **Ready** carries its trigger in the note - the placeholder asks for
one, because a Ready action IS its trigger - and **Use an item** picks
from the character's own inventory lines, so "I drink the potion" stops
arriving as free text. The composer is §105's shared module, so the
cockpit's pass-the-tablet block grew the same words for free.

**And the cockpit can run three of them.** Run it stopped being
attack-only: a grapple or shove plan runs through §114's `resolveGrab` -
the same reach rules, refusals and one-write composition the grab tool
uses - and a Ready plan spends the pip, sets the stance and logs the
trigger in one write. An item plan keeps Done/Decline: what a potion does
is the table's business.

**The probe caught the bug the tests could not.** Every unit test passed
with the plan still silently dead: `sync.ts`'s boundary guard kept its own
hand-copied list of intent kinds, so the first new kinds since it was
written were queued on the phone, validated away in transit, and never
seen by the DM. The list now lives beside the type (`INTENT_KINDS`,
`satisfies` making omission a compile error) and the guard derives from
it. The lesson is §46's again, in protocol form: two copies of one fact,
and the copy you forgot is load-bearing.

**Gates.** Suite green, tsc, oxlint, build in budget; run153 proves the
round trip over the real relay both themes - phone queues a Ready with its
trigger, the DM's cockpit runs it, the log says why the fighter is waiting.

## 154. The first question moved into the flow

"Merge the class × species into the main character builder - it should be
the first step in making a new character instead of having it split into
2 parts." It was: the pairings screen was its own tab behind a gbar door,
and the Builder's guided flow opened on the background of a character
whose species and class it had never asked about.

**Now the flow opens on Who you are.** A new first waiting choice, open
exactly while the sheet is untouched - the same all-eights
no-false-positive rule the abilities step uses - and its card holds the
whole explorer: ranked lineages per class, classes per lineage, the full
matrix, backgrounds under 2024. Loading a pairing calls the same hand the
old screen did (scores, weapons and armor arrive with it), which is what
closes the step: the flow advances because the sheet moved, §138's own
rule. The dense page's selects still answer it by hand, and the card says
so.

**The timing answers the old objection.** The lazy-load note had it right:
`loadPairing` resets scores and equipment, so it belonged on a screen you
visit *before* building. An untouched sheet is exactly that screen. The
step only exists while there is nothing to wipe - so the merge costs
nothing the separation was protecting.

**The separate tab is gone** - union member, labels, gbar door and back
button - and the explorer lazy-loads inside the Builder instead, keeping
the ratings engine off first paint. run75's superseded door assertions
were brought up to date (along with two others that had drifted sections
ago: the bar outgrew eight buttons on purpose, and §138's switcher
replaced "edit in Builder").

**Gates.** 2724 tests / 135 files, tsc, oxlint, build in budget; run154
walks Start blank → Who you are → load a pairing → the flow moves on,
both themes; §92-§96 wire probes and run75 re-run clean.

## 155. A name and a curtain call

Asked whether the Builder's flow makes sense next to the creators players
already know - Elder Scrolls, Cyberpunk, Baldur's Gate - the honest answer
was: the decision arc matches them and in places beats them, but the games
nail two emotional beats this flow lacked. You could finish a whole
character called nothing, and the flow ended on "What is wrong with this
build" - an audit where every game puts a confirmation. Mechanically right,
emotionally a cold ending.

**The naming, asked last on purpose.** A new waiting choice, open while
`build.name` is blank, pushed to the end of the walk: by then the player
knows who they built, and a name chosen after the choices is a christening
where one chosen before them is a placeholder. The card is one field set
like a small ceremony - typed locally and committed on the button, because
the step list is derived and a controlled input writing the build per
keystroke would close the step on the first letter and yank the card
mid-word.

**The curtain call.** A `done` step that exists only when nothing is
waiting - it cannot lie, and since the name is itself a waiting choice,
the card always has a name to announce: "Sir Probe is ready · fills a
chair at the table." Under it, the confirm-screen summary (species, class
and level, AC, hit points), a plain note when the review holds findings -
notes do not stop a christening, but they are said - and two doors:
Read the sheet, and To the table. The review stays one step back as the
last check; the done step is the birth after it.

**Gates.** 2727 tests / 135 files, tsc, oxlint, build in budget. run155 is
the flow's definitive probe now: Start blank → Who you are → every choice
answered (ranked steps by their top pick, forms on the dense page, the
naming in the card) → the curtain call by name → the sheet door, both
themes. run75 and run154 re-run clean.

## 156. Your calling

The audit behind §152 asked whether the flow makes sense; this batch closes
what it found. First the genuine hole: **the subclass was never asked.** No
waiting choice, no badge, no review finding - a Fighter 3 with no archetype
walked every step, the band said all answered, and §155's curtain call
pronounced them ready, having skipped the biggest decision of the level.

Now a step, "Your calling", per class that owes one - a multiclass
character can owe two - appearing the moment the class level reaches its
subclass level (1 for a 2014 Cleric, 3 for everyone in 2024) and standing
between Who you are and the background, because that is where the question
lives. **Offered, not ranked**: no engine scores subclasses and inventing
numbers would be inventing the opinion, so every option stands at
`score: null` with the data's own curated note as its headline - the list
still argues, it just does not pretend to arithmetic. Its target box is
Class features & options, which the ScreenSheet contract test enforced
before any human read the card: a ranked step must name a box the sheet
can light, and the features are what a calling actually delivers.

## 157. A face and a name to offer

The two halves of the identity ritual games spend most of their creator on.

**The face, where the character is announced.** The portrait system had
existed since §24.4 - uploads, the sheet, the battle map - and nothing in
the flow ever offered it, so §155's curtain call announced a name over an
initials monogram. The same `Portrait` the sheet prints now sits on the
done card: a face beside the announcement, or an empty frame with the
upload buttons in it, which is exactly the invitation a curtain call
should make.

**The dice by the name field.** `engine/names.ts` composes names from
syllables, flavoured by lineage - a dwarf and an elf do not sound alike,
and a homebrew species falls through to a broad family rather than a
crash. Generated, not listed: nothing in it is anyone's published name
table. The button fills the draft, never the sheet - re-roll until one
lands, or type over it - and the probe kept what it was offered: the
walk's cleric shipped as "Roays".

## 158. The kit, the dice, and the story

Three smaller finishes from the same audit.

**The class kit moved into the loadout step.** `StartingEquipmentPanel`
already limits itself to a fresh 1st-level single class - exactly who is
standing at that step - so it now renders inside the card, one click from
equipped, with the dense-page door still below it for everyone else. The
biggest remaining detour became a beat.

**Surprise me.** The dice button every creator opens with, on the who
card: a random class, one of its top-five-rated lineages, scores and gear
in tow through the same `loadPairing` hand a deliberate pick uses. The
ratings engine loads on click, staying off first paint (§154's rule,
kept). The fastest road to a table-ready character, and every choice
stays editable.

**The story, acknowledged.** Personality, ideals, bonds and flaws have
had boxes since the details landed, and printed on the paper sheet, and
no part of the flow ever said so. The curtain call now does, in one line.

**Gates for the batch.** 2735 tests / 136 files (11 new), tsc, oxlint,
build in budget. run158 walks a blank sheet to the curtain call as a 2014
Cleric - the class whose calling is due at level 1 - taking the suggested
name, past the kit in the loadout step and Surprise me on the who card,
to a done card with a face frame and the story line, both themes. run154
and run155 re-run clean.

## 159. Wiring the loose ends

A review for anything not fully wired up found three half-built features
and a drawer of dead code. The multiplayer protocol, the house rules and
the character details all checked out whole: every message kind has a
sender and a handler, every rule toggle has a reader, every story field
has an editor.

**Monster notes had a setter and nothing else.** Combatants carried a
`note` field and `setMonsterNote` wrote it, and no screen did either. The
cockpit now has a note line under a selected monster's per-turn facts -
"wounded, fleeing", "holds the key" - and the initiative strip carries it
with a ✎, so the DM reads it without selecting anything. It rides on the
combatant, so it saves, undoes and leaves with the fight.

**Expertise was ranked by the wrong engine.** `recommendExpertise` was
written for doubling - it favours skills you already roll well - and
nothing called it. The guided flow and the Builder ranked expertise with
`recommendSkills`, which answers "which skill should I become proficient
in", a different question. The flow's expertise step now uses the
doubling engine, and the Builder's 2× buttons gained a "double this" tag
on its top picks where before they had no guidance at all. The test was
made to discriminate: its fixture is a Rogue the two rankers disagree on,
it asserts the disagreement, and it fails against the old wiring.

**The ready card's table door did not seat anybody.** §155's card says
the character "fills a chair at the table", and the door only switched
screens. It now adds them to the active fight at initiative 0 for the
player to roll; joining is idempotent, so pressing it twice is safe.

**Dead code removed**: `bestWeaponFor` and `fightsUnarmed`,
`hasProperty` and `PROPERTY_LABELS`, `subclassFeatureIds`, `paletteFor`,
`sameTerrainInputs` with the interface only it used, and `QUAD_INDICES` -
none called anywhere, tests included.

**Gates.** 2737 tests / 136 files, tsc, oxlint, build in budget. run159
walks a blank sheet to the ready card and through the table door to a
battle screen with the character in the turn order, both themes; run155
and run158 re-run clean.

## 160. Keeping what was made

A quality-of-service pass found the app healthy where it is usually weak -
no sideways scroll or undersized buttons at phone width, a usable first
screen in about three seconds on throttled 4G, saves flushed on every tab
hide, offline through the service worker - and four places where a
player's work could vanish or a phone could drift off the table.

**A refused save is said out loud.** `persist.ts` swallowed every failed
write: right to keep the session running from the cache, wrong to tell
nobody. A full quota or a private window looked exactly like saving until
the reload that proved otherwise. Failures are now reported (`onSaveTrouble`)
and App says so in a toast, once per kind - "saving failed, storage is
full, download a backup" or "this browser is keeping nothing" for the
memory-only fallback. The refused keys stay dirty, so the next write burst
retries them and freed room lands them.

**The browser is asked to keep the data.** Without `navigator.storage
.persist()` an origin's storage is best effort: Safari clears it after
about a week without a visit, Chrome under disk pressure - so a character
saved on a player's phone (§96) could be gone by the next game night. It is
asked once, after the first real save rather than at boot, because Firefox
puts the question to the user and a prompt is only fair once there is
something to keep.

**A backup of everything.** Export was one character at a time; campaigns,
custom monsters and saved dungeons had no copy at all. Characters & bestiary
→ Import / Export now downloads every store in one versioned file and
restores it. The device's own session - its seat, its room, the table's
copy of the roster - is left out, because restored onto a new phone it
would sit it at a table long closed. A restore describes the file before it
writes, replaces store by store, leaves alone what the file lacks, and
reloads.

**A seated phone stays awake.** A locked phone drops off the relay; it
rejoins on its own (§95), but the player unlocks to a stale screen every
time somebody else takes a turn. While seated at a relayed table the seat
now holds a screen wake lock - retaken each time the tab returns, since
browsers drop it on hide - behind a "keep this screen awake" toggle that is
on by default, remembered per device, and only offered where the browser
can do it.

**Gates.** 2747 tests / 136 files (10 new), tsc, oxlint, build in budget.
run160 makes real IndexedDB refuse every write and sees the toast; sees
the browser asked exactly once; and downloads a full backup, wipes
IndexedDB and localStorage, restores, and finds the party back in storage
and on the hub - both themes. run96, run153 and run159 re-run clean.

## 161. A reminder the backup needs

§160 made a full backup possible, and a backup nobody downloads protects
nothing. `backup.ts` keeps three timestamps on the device - the last backup,
when it first held work worth keeping, and when it last reminded - and at
open, with two weeks of real work and no backup, a toast says so with a
"Back up now" button that is the backup. Gentle on purpose: nothing for the
first fortnight, and a reminder snoozes the next for three days, so it can
never become a toast every visit. Only a backup resets the clock. The
Import / Export panel now says when the last backup on this device was.

**The probe found a bug older than this section.** The reminder fired - its
snooze was written - and nothing appeared. The hub and the first-run setup
screen rendered without the toast host, so any toast raised there was lost,
and most sessions open on the hub. That included §160's save-failure
warning, whose probe passed only because its failure happened to fire
inside the Builder. Both first screens carry the host now, and run161 also
makes IndexedDB refuse the boot-time write and sees the warning on the
setup screen itself.

**Gates.** 2755 tests / 137 files (8 new), tsc, oxlint, build in budget.
run161, both themes: a fresh party is not reminded; fifteen days on it is;
the toast's button downloads the backup; the next open is quiet and the
panel reads "today". run155 and run160 re-run clean.

## 162. The dice in the player's hand

A seated phone could roll exactly one thing - a save the DM called (§143) -
and the sheet it showed had no dice at all. Every attack and check went
back to the physical table or the DM's screen, and every initiative was
typed in by the DM. Now the phone rolls.

**What a player can roll** (`seatRolls.ts`): initiative; every attack's
to-hit, damage and critical damage (dice doubled, bonus not); all six
saves; every skill; all six ability checks - one picker grouped the way a
sheet reads, an advantage switch sized for a thumb, and the result set
large with its working (`d20: 9 +2 = 11`) so it can be checked across the
table. Before a fight starts, a character in it with no initiative yet
gets one tap: "Roll initiative +2".

**Said, not done - §92's rule, the way a called save already followed
it.** The phone sends a `roll` up the wire; the host writes it into the
fight's log by name, and every screen sees it with the next state. The one
roll the host acts on is initiative before the fight starts - the number
is the player's to roll, and typing it for them was the DM's busywork. A
late initiative, once the fight is running, is only logged: reordering a
live fight is the DM's call, not a phone's. The roll is said and never also
applied on the phone, because on a same-browser table the tabs share one
roster and it would land in the log twice. The boundary guard admits only a
well-formed roll - finite total, bounded label and working.

**The called-save tests had to learn the difference.** They looked for any
button whose name began with "Roll", and the dice panel always has one now;
they are scoped to the called-save prompt, which is what they always meant.

**Gates.** 2766 tests / 138 files (11 new), tsc, oxlint, build in budget.
run162, over the real relay, both themes: the phone rolls initiative and
the DM's order and log take it; the fight starts, the initiative button
goes, and the phone's attack roll lands in the DM's log by name. The
§92-§96 multiplayer net and run153 re-run clean.

## 163. Scores past 20

Every ability score stopped at 20, so a level 20 Monk read four points low
in Dexterity and Wisdom, and a level 20 Barbarian four low in Strength and
Constitution. The capstones that say otherwise were text on the feature list
and nothing else.

**Three ceilings, applied in order.** Species, background, half-feats and
improvements still stop at 20. Then the Epic Boon in the level 19 slot,
whose +1 goes to 30 (`FeatAsi.max`). Then a capstone that carries a
`scoreRaise`: the 2024 Monk's Body and Mind (+4 DEX and WIS, to 25) and
Primal Champion (+4 STR and CON, to 24 in 2014 and 25 in 2024). Then any
boons awarded past 20th level. Each tier only raises a score, so a capstone
never pulls back what a boon put there.

**Awarded boons.** The 2024 rules end class levels at 20 and hand out
further Epic Boons as rewards, so a "level 25" table is a 20 with more
boons. `Build.awardedBoonIds` holds them: no slot, their +1 past 20 like the
level 19 one, their ability choice in `featAsiChoices`. The Builder shows
them under the feats at level 20 in 2024.

**Boon data.** Boon of Fortitude was missing (+40 hit points). Combat
Prowess, Skill, the Night Spirit and Spell Recall carried no increase,
though every 2024 Epic Boon has one. Giving Combat Prowess its +1 moved the
level 19 pick in two 2024 Fighter plans from Irresistible Offense to Combat
Prowess; the snapshots were updated for it.

**An Ioun Stone no longer lowers a score.** A +2 to a maximum of 20 used to
take a 22 down to 20; it now adds nothing to a score already past its
ceiling.

**Gates.** 2773 tests / 139 files (7 new), tsc, oxlint.

## 164. The 2024 bestiary

A 2024 table had been given the 2014 monsters since the bestiary was built,
and told why on the page: the 2024 endpoint carried three creatures. It carries
all 341 now, so a 2024 table gets SRD 5.2's and the apology is gone.

**Ids say which edition.** 294 monsters have the same index in both, and a
saved fight stores a monster's id and nothing else about it. The 2024 ones are
prefixed `2024:`, so an encounter or dungeon saved before this keeps the stat
blocks it was built with. What a table is *offered* is its own edition; what it
can *look up* is either, which is why both files load together.

**Three things the source could not be trusted to say.**

- *Damage.* Upstream flattens every number in an attack's sentence into one
  list, and everything downstream adds that list up. A goblin's extra 1d4 "if
  the attack roll had Advantage" would have landed on every hit, and a chimera
  would have dealt both halves of an either-or. The distiller reads the
  sentence instead: the first clause, and whatever a bare "plus" joins to it.
  That also found the flat damage upstream drops - a rat's bite had none.
- *Multiattack.* About a third are a choice. Each option made of attack rolls
  is kept as a whole round, so the turn planner can pick a scout's longbow over
  its shortsword; an option with a condition on it (a clay golem's third Slam)
  is not offered.
- *Initiative.* 2024 monsters can be proficient in it and dnd5eapi does not
  print it. Open5e does. Being a second transcription of the same document it
  is also a check: a disagreement about armor class, hit points or challenge
  rating stops the refresh. There were none.

**What is left to the DM.** Conditional damage stays in the prose, not in the
roll. So does an attack replaced by a spell or a breath. The forecast reads
the first round a Multiattack allows, not the best one.

Three stat blocks write "reach 5 feet" where the rest write "ft.", which would
have left an eagle's talons with no reach; `rangeOf` reads both now.

## 165. The 2024 spell list

The app had one spell table, the 2014 one, and gave it to everybody. A 2024
Cleric's Cure Wounds healed half what it should, Counterspell was an ability
check, and Chromatic Orb and Starry Wisp did not exist.

**An overlay, not a second table.** `spells2024.ts` is the 2014 list with three
things laid over it: the structural facts that moved, generated from SRD 5.2 and
audited against it; the spells whose effect changed, rewritten by hand from its
text; and thirteen new ones. Ids are kept where a spell was renamed, so a saved
2024 character's Feeblemind is now called Befuddlement and is still on the sheet.
`spellById` takes the edition as a required argument and falls back to the other
one, so a name saved under either always resolves. All 339 were compared with
Open5e's separate transcription and agreed.

**Dice in one place.** What a spell rolls was worked out inside the forecast and
nowhere else. `spellEffects.ts` does it now, for the forecast and the cards both,
and the table can say more than one dice expression: Ice Storm's two damage
types, Disintegrate's +40, Magic Missile's darts that simply hit, Spiritual
Weapon's modifier. The forecast had been leaving all of those out.

**What the wider audit found in the 2014 table.** Checking dice against the text
rather than only school and range turned up errors that had been there since the
table was written. Chain Lightning and Finger of Death gained damage per slot,
and neither does. Earthquake had damage the book does not give it. Forty
concentration spells gave their duration without saying "up to".

**A dropped die was deciding hits.** Found while reading the attack code for the
next section. With two d20s on the table, `strikesInto` looked up the natural
roll by using the kept *face* as a list index, so it usually found nothing and
fell back to the first die, kept or not. Under advantage a dropped 1 was an
automatic miss; under disadvantage a dropped 20 was a critical hit. The new
tests fail against the old line.

## 166. Spells that land

Casting Fireball in a fight spent the slot, wrote "casts Fireball" in the log
and left the table to do the rest by hand, on a screen that had resolved every
sword since §18. The dice, the DC and everybody's saves were already in the app.

**Casting is now a tool in hand.** A spell that rolls to hit goes through the
strike resolver, one ray or beam at a time or all at one target. A spell with an
area puts its shape under the pointer; a click places it, whoever it catches is
picked, and anybody can be added or dropped before it resolves. Walls stop it.
Damage is rolled once for everybody, half on a passed save where the spell says
so, through resistances, onto hit points and into concentration checks. Healing
lands the same way. A slot tag beside a spell casts it from that slot. It is all
one write, so one undo takes it back.

**A breath weapon is the same thing.** `saveAttack.ts` reads a monster's area
and save off its stat block, and refuses anything conditional or delayed, such as
Swallow, rather than half-doing it. Whether a passed save takes half comes from
the prose: the API's own `onSuccess` field is wrong for some of them, the 2014
Adult Red Dragon's among them.

**One saving throw.** Ground that bites, the group save and now a spell each need
one, and the first two added a bonus to a straight die. So a stunned ogre dodged,
and Magic Resistance was prose no roll had ever read. `fightSaves.ts` answers
for all three: helpless creatures fail Strength and Dexterity saves, and restraint,
dodging, exhaustion, Magic Resistance and Gnome Cunning tilt the die.

**What reading for it turned up:**

- A +N spell focus never raised spell attacks, and its DC did not reach the
  battle menu. The wands that help attack rolls only were raising the DC instead.
- Agonizing Blast was missing from the damage forecast.
- The menu's "vs…" button dropped a weapon's magical flag, its ammunition and its
  range on the way to the resolver.
- The log covered the left end of the target row, which is where it says what is
  being aimed. It had been doing that to weapon attacks too.

**Not done**, and listed in the roadmap: a failed save does not apply its
condition, and cover does not help a Dexterity save.

Gates: `scratchpad/run166.mjs`, both themes.

## 167. Conditions that spells cause

Hold Person spent its slot and did nothing. No save was rolled, nobody was
paralyzed, and the save at the end of every turn after that was the table's to
remember. A spell that hurt *and* blinded did only the hurting.

**A table of what each one does.** `spellConditions.ts` has a row per spell and
edition: the save, the conditions, when they save again, what damage does, how
many creatures, and who is out of its reach. SRD prose has no structure to diff,
so the audit asks for the words each claim is made of, and that they are absent
where the claim is.

**The reason is kept, not only the condition.** The condition still goes where
conditions live, so every rule that reads one already worked. `fightAfflictions.ts`
keeps whose spell it was, against what DC, and what ends it. A turn's edge rolls
the repeat save and runs the clock. After any other write, the roster before is
compared with the roster after: the caster let go, or the creature was hurt. That
way a hit point typed by hand wakes a sleeper too, and no door that deals damage
had to learn about spells. Two blows in one write are two saves, so the tally
counts hits as well as hit points. Flesh to Stone counts to three; 2024's Sleep goes from
incapacitated to unconscious; being incapacitated costs a caster their
concentration. Taking the condition off by hand always works.

**Every save, finished.** Cover now helps a Dexterity save against a spell, from
where it bursts, and Sacred Flame ignores it. Zones and group saves can say they
are a spell, so Magic Resistance answers them, and both know about Evasion. Traits
that resist one condition are read from their own words: Brave, Fey Ancestry, a
hydra's many heads. The group save now rolls a caster's concentration as every
other source of damage did, where it had only named the DC.

**On the screen.** Two young dragons both read "Young ..." in the turn order; names
take two lines. The boxes for hit points and rounds say what they are. The
targeting row's label was brown on black in the light theme.

**A second model read the first draft** and found twenty-five things wrong with
it, nearly all with a test that failed. Most were about order: a spell cast again
on the same creature let go of it, a caster at 0 hit points kept holding, and
concentration lost at the end of one turn still bit at the start of the next.
Delay and removing whoever was up had never opened the next creature's turn at
all, so no action came back and no death save was rolled; both do now. Undo puts
down whatever was in hand. The rest was small print the table had missed, from
Flesh to Stone's permanence to who can see through Animal Friendship, and the
audit now asks for each.

Gates: `scratchpad/run167.mjs`, both themes.

## 168. The 2024 classes, checked

Every 2024 class feature had been written from the books and compared with
nothing. SRD 5.2's own list is a fixture now, and the audit runs both ways: each
feature it prints is in the app at its level, and each 2024 row is in it or in a
table of exceptions, where a stale one fails. Numbers in a summary have to appear
in the feature's text or its class table.

**It was wrong in about thirty places.** Bard Expertise came a level late,
Reliable Talent four levels late, and Sorcerous Restoration at 20th instead of
5th. Metamagic and Eldritch Invocations were counted by the 2014 table, and a pact
was a separate choice where 2024 makes it an invocation. About sixty features
were missing. A 2024 Draconic Sorcerer's armor class used the 2014 formula, and a
2024 Ranger never got Roving's ten feet.

**One use back.** Rage, both Channel Divinities, Second Wind and Wild Shape give
back one use on a short rest in 2024. The app gave back all of them or none, and
`Recharge` had no word for it; it is `'one-short'` now. That was what kept 2024
Wild Shape off the sheet, so it is tracked: two uses, three at 6th, four at 17th.

A Warlock saved with a 2024 Pact Boon keeps it, and it takes an invocation slot.

## 169. Held means held, and features that count

**A paralyzed creature was still offered its turn.** §167 could hold a bandit, and
the bandit's own tray went on listing its attacks, the plan went on proposing
one, and the map went on taking the click. `cannotAct` names the condition that
stops a creature, and all of them ask it. The tray says why it is empty, and
keeps what is still allowed: movement if the condition leaves any, letting go of a
grapple, and a monster's recharge rolls. Player characters get the same.

**Features that were only text now change the sheet.** Divine Order and Primal
Order are choices with their armor, weapons, cantrip and skill bonus. Primal
Knowledge adds its skill. Diamond Soul, Disciplined Survivor, Slippery Mind and
Elegant Courtier add their saves. Spells a class always has prepared are on the
list and do not count against it.

**Resilient never gave its saving throw.** The feat asked which ability, raised
it, and left the save alone, in both editions. Writing one function for every
source of a save proficiency is what found it.

**Counters for the small uses.** Fifteen or so features that run out until a rest
had nowhere to be spent. A test now reads the feature table for anything that
sounds like a use and fails if nothing counts it.

**A licence.** There was none, which legally means nobody may reuse it. The code
is public domain under the Unlicense; the SRD text keeps CC-BY-4.0.

Gates: `scratchpad/run169.mjs`, both themes.

## 170. The shared board

The goal has a name now: a whole virtual tabletop, one a group in five houses
can play on. The first thing in the way was that a player had no map. §93 kept
it off the seat because the board was on the table in front of everybody, and
that stops being true the moment somebody is not in the room.

**What players may know is worked out before it is sent.** The host used to
broadcast its whole roster over the relay: the map's seed, the hidden rooms, the
trap notes, every monster's hit points. The seat did not draw them, and they
were in its memory all the same. `playersView.ts` builds a second fight out of
named fields, so a field added later is private until somebody says otherwise.
A half-seen room is cut to the part that was seen. Monsters are healthy, hurt or
down. A turn taken by something unseen says only that. Until the battle screen
has worked this out, a relay is sent nothing at all.

**Two pairs of eyes.** One message goes to every phone, so the secrecy line is
what the *party* knows. What each character sees is computed on the true map and
sent with it, and a seat opens on its own character's view.

**A step is asked for, and the DM's screen takes it.** §92's rule stands: one
device writes. A player's walk goes through the same `walkInto` as the DM's
click, so it provokes, springs and burns the same way, and it is priced from the
player's feet whoever the DM has selected. The lit squares and the squares
accepted come from one function. A creature the player cannot see leaves no gap
in them; walking into it is refused with "Something is in the way." Outside a
fight players roam wherever they have been. The DM can switch all of it off.

**Two taps, not one**, because leaving an ogre's reach costs a swing.

**Found on the way.** A phone that joined from another screen had its hello
answered while it was not listening, then waited on "the DM's table to answer"
until something changed. It asks again on sitting down.

**The relay can live on a server.** It pings, so a phone that vanished stops
holding a chair, and it can listen on localhost behind a proxy. `relay/README.md`
has the service file and the proxy lines.

Gates: `scratchpad/run170.mjs`, two devices over a real relay, phone and desktop.
It searches every frame the player receives for what should not be there.

## 171. The board in three dimensions

The tactical view is a drawing of depth. This is the thing itself: walls with a
far side, light, shadows, miniatures, and a camera that goes anywhere.

**It is one more map.** `Board3D` takes the same props and handlers as the plan
and the tactical view, so nothing behind it knows which is up. three.js (MIT)
does the drawing. It is its own 553 kB chunk, loaded by whoever first presses 3D
and by nobody else. With no WebGL, or a lost context, the tactical view takes
over.

**Everything is made here.** The plan was public-domain models. The ground,
furniture and miniatures turned out to be small enough to build in code, and that
leaves no licence to track, no downloads and an app that still works offline.
Every class has a figure. Two thirds of the monsters have a shape of their own and
the rest share their family's, coloured from the
palette of their pixel sprites and sized by their size.

**The camera is not React's business.** A turn is sixty small changes a second,
and rendering the battle screen for each would be a slide show. It lives in refs,
and a board nobody touches draws nothing. Near walls drop to a curb as the camera
comes round, the way a doll's house has no front.

**A click acts and a drag looks.** Since any press on the ground may turn out to
be a look, it lands when the button comes up. On a phone one finger turns, two
slide, pinch and twist.

**Fogged ground is never built.** Not dark, not behind a wall: absent, as in the
tactical view. The probe still found a hole. The reach and zone washes were drawn
from the fight, not from the ground, and lit the outline of a room nobody had
opened.

Gates: `scratchpad/run171.mjs` and `run171-figures.mjs`, both themes.

## 172. Table feel

A group in five houses can now see the same map. They still could not point at
it, talk over it, hear a die land or hear where they are.

**Everything goes through the DM's screen.** A seat asks to ping, to speak or to
roll, and the host checks the ask before it says anything: known sender, sane
lengths, a square on the board, not too many too fast. It rolls the seat's dice
itself. The relay is unchanged and stays a plain forwarder.

**Pointing.** Alt+click, or the Point button and then a tap, puts a ring on the
square for three seconds with a name on it, in every view. The tactical one
washes the square instead. Arrow keys and Enter work too. A player cannot point
at ground the party has not found. The DM can, and it stays on the DM's screen,
because sending it would show them the place.

**A whisper is private on screen only.** The relay hands every frame to every
device in the room, so the panel says exactly that. A DM's secret roll is the
other case: it is never sent at all. A player who joins late gets the chat so
far, without whispers or secret rolls.

**Dice you can watch.** d4 to d100, drawn as real solids in SVG, with no 3D
library. The number is decided first and the tumble only delivers it. Someone
who asked for less motion gets the dice already at rest.

**The sound of the place.** The DM picks a mood: tavern, dripping dungeon,
forest, rain, battle drums or fire. Each device that has turned sound on makes
it itself with WebAudio, so there are no files to fetch. It is off until
somebody presses the button, and each device remembers its own volume.

**None of it is saved.** Talk changes no store. A reloaded DM screen starts with
an empty chat and silence.

Gates: `scratchpad/run172.mjs`, a real relay, a phone and then a desktop. It
reads the player's frames for the DM's secret roll and finds nothing. No probe
can say whether the sounds are any good.

## 173. A turn from the seat

Since §170 a player could walk. Everything else they wanted to do was still a
sentence in a queue that the DM read and carried out. Now, on their turn, a
player can attack, cast and end it, from a phone or a desktop.

**The DM's screen says what can be done.** The board that goes to the players
carries a `turn`: the attacks and spells of whoever is up, and for each one the
tokens it can reach. The phone has no rule in it. It shows the list, sends back
one thing from it, and the DM's screen works the list out again before doing it.
`seatActs.ts` is that side, `seatTurn.ts` is what crosses the wire.

**The same rules, not a second set.** An attack goes through the `strikesInto`
the DM's click uses, a spell through the same `arrive`, and ending the turn is
the DM's own button. What a cast is offered and what it costs lived inside the
command menu, so it moved to `casting.ts` and both ask there. Paying for a spell
and landing it is one write, so it is one Undo.

**Stricter than a click, in two ways.** A DM who clicks a goblin sixty feet away
with a sword has decided to allow it. Nobody has decided anything when an ask
arrives, so a seat's targets must be in reach and in a clear line. Reach means
normal range: the fight does not roll the disadvantage of a long shot, so that
stays with the DM.

**What the players are told.** The log says "22 vs AC 15". The seat is told "22:
hit, 7 bludgeoning to Goblin". The line is written beside the log's, not cut
from it, so nothing has to be found and removed. A spell that something shrugs
off says "unaffected" and not why. A target that is hidden and a target that was
made up get the same refusal, because a different one would say somebody is there.

**One tap, once.** Every ask has its own id and names the turn it was made in. A
repeat is dropped without a word, and one left over from an earlier turn is
refused. Walks and acts wait in one line, because each has to start from the
fight the last one left.

**Two taps, as for a step.** Choose the thing, then who: a lit token or a name in
the list. A second tap or the button sends it. Rays and darts are all aimed
first, and two may go the same way. Ending the turn asks once more.

**Hands too full to cast** is said, not hidden. A default wizard holds something
in both, and an empty spell list with no reason looked broken.

**Found on the way.** A press on a token never reaches the ground under it, so
the first build could not be aimed by tapping the goblin. The component test
tapped the bare map and passed; the browser did not.

Not here yet: spells that need ground put down, Extra Attack, and everything
else on the action menu.

Gates: `scratchpad/run173.mjs`, two devices over a real relay. A cleric on a
phone attacks, heals and ends the turn, a wizard on a desktop sends three darts,
and an ask out of turn, sent twice, is refused once.

## 174. A table that keeps itself

A player can come back after the DM has closed the lid and see where the party
stopped. The relay keeps the same state §170 sends to every seat. If the live
table has been quiet for about three seconds, the seat asks for that copy. It
says the DM is away, and there are no moves to ask for. The next live state takes
its place.

The DM has a second copy to keep. **Keep this table on the server** saves the
roster, the fight and the custom bestiary. On another device, enter the relay
address, room code and DM key. The app asks before replacing the table there, and
Cancel leaves it alone.

**Two keys.** The room code opens the players' view. The DM key opens the private
copy and lets the DM write or delete either one. The key lives on the DM's
device, and the relay keeps only its hash. Whoever runs the relay can still read
what is stored.

Keeping starts off. Run the Node relay with `--data DIR` to turn it on. Writes go
through a temporary file and a rename, and rooms expire after 90 days without
one. The Worker still only forwards live play.

**Found while merging.** Behind a proxy every caller has the proxy's address, so
one busy table would have used up everybody's rate limit. The relay reads the
forwarded address now, and only when the connection comes from its own machine.

Not kept: campaigns, saved dungeons and map pictures. A lost DM key cannot be
recovered.

Gates: a real relay through restart and expiry, the same player state on both
transports, a seat waiting for live state, and the DM's chance to cancel a
restore.

## 175. The building kit

**Eighteen new things to put on a square**, and three drawers to keep them in:
ground (planks, grass, earth, stairs), obstacles (a statue, a well, a cart, a
fence) and furniture. Each says what it does to a fight. Low furniture and
undergrowth are difficult ground, which are the SRD's own examples. Stairs waive
the cost of climbing. In 3D a bed finds its wall, a bench finds its table and a
fence joins its neighbour, because a square stores one word and has nowhere to
keep a facing. For the same reason a table takes its floor from next door.

**Build in 3D.** The editor's tools work on squares and never cared who drew
them, so the board from §171 went in behind the same handlers.

**A picture under the map.** Most tables already own battle maps. One goes under
the grid on the plan and on the 3D board, where painted walls stand up out of it.
The width is read off the file's name when the name has it. The fight only names
the picture, because a fight is saved on every hit and the picture is megabytes.

**Players are sent the parts they have found.** A battle map shows every room, so
the DM's device cuts it into pieces and paints out what is unknown before
encoding them. A piece goes again only when its found squares change. Rooms
marked hidden are left out even with the fog off. The probe draws the undiscovered
half in magenta and looks for that colour in everything the phone was sent.

**Found on the way.** The editor's side column shrank its panels to fit, and with
one more of them the buttons of two lay over each other. It scrolls now.

Not here: more than one storey. A square is a column and row all the way down,
through pathing, sight, fog and the wire, so a second floor is a change to what a
square is. The tactical view keeps its own floor and does not show the picture.

Gates: `scratchpad/run175.mjs`.

## 176. The rest of a turn

§173 left the seat with half a turn: no fireball, one swing a round whatever the
level, and no way to dash out of trouble without asking.

**Ground goes down on the seat's own map.** Tap where a fireball should go and
its footprint is drawn there, with the names of who is in it, on all three
boards. Tap again and it is cast. A cone starts at the caster and only wants
pointing. The names do the same job as the map for a keyboard. The shape, where
it may go and who it catches were closures inside the battle screen. They are
`castGround.ts` now, and the DM's screen and the seat both ask it.

**Fire does not ask who is visible.** A fireball burns whoever is standing there,
so it finds somebody hiding. The player is told only of the ones they know about.
A blast that caught one hidden goblin reads word for word like a blast in an
empty room, and a test holds the two next to each other. The DM's log has it all.

**Extra Attack is counted.** The first swing takes the action and leaves the rest
of them in it. A Loading weapon still gives one shot. The DM's own click on a
token counts the same way, so a level 5 fighter gets the second swing there too,
where it used to select the monster.

**Dash, Disengage, Dodge, Hide, Help and Ready**, by the action, and by the bonus
action for whoever has Cunning Action or Nimble Escape, or a 2024 monk's free
versions. Standing up and breaking a hold are there when they are needed. Each
leaves exactly what the DM's menu leaves. Hide is not offered while a monster
they know of can see them, and it says which one. If the only watcher is one
they do not know of, it is offered, because a refusal would give the watcher
away.

**Help does something.** It was a line in the log. Now it names somebody within
five feet, and the next attack an ally makes on them has advantage: one roll, and
gone when the helper's next turn begins. The DM's menu asks who, as well.

**Found on the way.**

- Two classes with Extra Attack added up. A fighter 5 / ranger 5 was given three
  swings in the damage curve and the comparison. The rule is that they do not
  add together, so it is two.
- A rogue who dodged and then disengaged stopped dodging, because a turn had room
  for one stance.
- Hiding in 2024 needs a 15. The roll was recorded whatever it was.

Not here: spells on "each creature you choose", grapples and shoves, potions, and
long range, which are still the DM's. A 2014 monk's versions cost ki, so they are
too.

Gates: `scratchpad/run176.mjs`.

## 177. The rest of the shelf

§174 kept the roster, the fight and the bestiary. A DM who picked the table up on
another device found the fight with no picture under it, and none of the places
they had drawn for next week.

**Keep this table on the server** now takes the campaigns, the saved dungeons, the
saved fights, the house rules and every map picture any of them names.

**A roster is replaced, and a drawer is added to.** The roster is this table's.
The dungeon drawer on the other device may belong to a second table, so what comes
down joins what is there. Where both have the same one, the later is kept, which
for a campaign is the one with the newer line in its chronicle.

**Pictures travel on their own.** Each is a file beside the room's, because the
room is written again every few seconds of a fight. Only what the relay lacks goes
up, and what no map names any more comes off. They are read with the DM key and
nothing less: the players' copy still has only the squares they have found, and a
whole battle map behind a room code would undo that.

**The limits.** 9 MB a picture, 40 a room, and 2 GB for the whole relay, since
anybody may claim a room. A room's pictures go when the room does. An expired code
can be claimed by a stranger, and they are gone before that claim is written.

An older relay has no place for pictures. It keeps the rest, and the app says how
many did not go. An older copy has no shelf, and picks up as it always did.

Not here: the Worker, which still keeps nothing. Characters outside the table's
roster and the app's own settings are what the backup file is for.

Gates: `scratchpad/run177.mjs`, two devices and a real relay.

## 178. More than one floor

A dungeon was one sheet of paper. A tower, a cellar or a mine had to be drawn as
islands on the same grid, or as two saved dungeons with the fight carried across.

**A square still has a column and a row, and the floor is part of the column.**
Floor 2 starts at column 1000 and floor 3 at 2000. The other way was a third
number on every square, which is every key, every saved token, every message and
some hundreds of places that build a square by hand, each of them a place to
forget it. This way they carry it already. No map is wider than 64, so an aura, a
torch or a sword on one floor is thousands of feet from the next without being
told. An old save is a map with one floor.

**Two rules had to be taught.** Sight stops at a floor. A flight of stairs joins a
square to the same square on the next floor, for one step, and stairs are not a
climb. Reach, the ruler, a monster's plan for its turn and a player's lit squares
all come from that one walk, so they all take the stairs.

**The three views were not.** `mapStorey.ts` hands the plan, the tactical view and
the 3D board one floor slid back to column nought, and slides their answers out
again. None of them has heard of floors.

**In the workshop**: *Add a floor* lays one out from the seed with the stairs to
it already in, *Add an empty floor* gives open ground, and *Floor stairs* joins
two. Up or down is the DM's to say, since no rule asks.

**At the table** the board goes to whoever is up or picked. Each floor's button
counts who is there, and lights when somebody points at a square on it. Page Up
and Page Down change floor.

**What a player is told.** A floor exists for them once they have seen stairs to
it. Then they know the landing and nothing round it, which is enough to be
offered the first step. A floor beyond that is not on their device.

The party starts on the first floor, and wandering monsters fill it before any
other.

Not here: a picture lies on the first floor only. Nobody can fall, fly or shoot
through a hole from one floor to the next, and a fight across the stairs means
taking them.

Gates: `scratchpad/run178.mjs`, the workshop, then a DM and a phone over a real
relay.

## 179. A picture for each floor

§178 left a battle map lying on the first floor whatever floor was on the table.
The roadmap said each piece sent to players would have to say which floor it was
for. It already does. A picture lies where its floor does, so floor 2's starts at
column 1000, and so does every piece cut from it.

**A map now holds a list**, at most one to a floor. A save with one picture is read
as a list of one. A margin puts a picture's corner before its floor's, so the floor
is the nearest one and not the one the corner is in.

**In the workshop** the picture panel is about the floor on screen. A floor taken
away takes its picture along.

**What a player is told.** The name that says which map a piece belongs to used to
spell out the picture and where it lay. For several that would count the floors for
them, so it is boiled down to a few letters. They are sent one square of a floor
they have only seen the stairs to: the landing, which they already knew.

A picture missing from the DM's device costs its own floor and not the others, and
is sent if it turns up. One is open at a time, because an open one is some sixty
megabytes.

**The relay in Docker.** `relay/compose.yaml` runs it beside a proxy that is in
Docker too, with keeping on and no published port. The limit on requests counted
callers by address, and there every caller had the proxy's. `--proxied` tells it to
believe the proxy.

Gates: `scratchpad/run179.mjs`, with everything a phone must not see painted magenta.

## 180. The last of a seat's turn

A player could attack, cast on most things and take the plain actions. Grabbing
somebody, drinking a potion and a spell on "each creature you choose" still meant
asking the DM out loud.

**Grapple, Shove back, Knock down and Let go** are offered while there is a swing
left, on foes within 5 feet the seat can see and no more than one size larger. A
grapple needs a free hand, and the seat says so when there is none. The DM's screen
rolls the contest or the save. The player hears who won it and none of the numbers.

**A grab used to cost the whole action**, on the DM's screen as well. It replaces
one attack, so a fighter with Extra Attack lost the rest of them. It now takes a
swing, the way a sword does.

**Potions.** Anything in the pack that is a potion can go to the drinker or to a
character within 5 feet, somebody at 0 hit points included. It is an action in 2014
and a bonus action in 2024. Healing is rolled and applied. Any other potion is used
up and its text is said, for the DM to apply.

**Each creature you choose** has no cap now where the spell has none. Two spells had
one that nothing enforced, on either screen: Acid Splash's second creature is within
5 feet of the first, and Chain Lightning's bolts leap 30 feet from its first target
(SRD 5.1). Wall of Ice, Fire Storm and Storm of Vengeance are shapes no seat can lay
out, so they are listed as the DM's to place.

Gates: `scratchpad/run180.mjs`, a grab and a splash on a phone, a potion on a desktop.

## 181. A whisper only its reader can open

§172 said it plainly: a whisper was hidden on other screens and still delivered to
every device in the room. The roadmap's answer was a relay that could address one
device. That would have meant new code on every relay anybody runs, and the relay
itself could still have read them.

**So the relay learned nothing.** Each page makes a key pair when it loads and tells
the table the public half. A whisper is sealed on the device it is typed on and goes
to the whole room like everything else, and one device can open it (`whisper.ts`,
the browser's own ECDH and AES-GCM). Boxes are padded, so a length says little. An
old relay carries them without being updated.

**It is sealed or it is not sent.** With no key for the reader, the words stay in the
box they were typed in and the screen says why. An older copy of the app that still
whispers in the clear is told to reload, and what it said is not repeated. An app
opened over plain http from another machine has no encryption to use, so it cannot
whisper.

**Two faults the check found.** A DM's page that reloaded had an empty lobby until
each player's line happened to drop, because nobody told them to sit again. They do
now. And when the person picked under "Who hears it" left the table, the box went
back to Everybody, so the next whisper was open chat. Now it will not send until
somebody is picked.

**What it does not do.** The others can tell that a whisper went by. And it does not
prove who anybody is: the room code is still the only lock, so somebody who sits in
Odo's chair, or poses as the DM, hears what is whispered to them.

Gates: `scratchpad/run181.mjs`, two players, a DM who reloads, and a bare socket in
the room reading every frame.

## 182. Three 2024 features that were only text

§169 counted the uses and left what they did to the table.

**Innate Sorcery is switched on.** It takes the bonus action from the DM's menu or a
player's own turn, or a button beside its uses on either sheet. For ten rounds of the
fight's clock a Sorcerer's spells are one harder to save against and have advantage to
hit, and the log names it. Another class's spells do not get it. From 7th level
Sorcery Incarnate buys another with 2 sorcery points, once the uses are gone (SRD
5.2). A rest ends it.

**Primal Knowledge is a second roll.** Acrobatics, Intimidation, Perception, Stealth
and Survival each gain a "(Strength, raging)" beside the ordinary one, where Strength
is the better number. It rolls with Rage's advantage. It is offered whether or not
they are raging, because the app does not know.

**Tireless is part of the short rest.** One level of exhaustion, from the sheet's
button and from the party's.

**What that turned up.** Rage is counted, and in a fight it does nothing: no bonus
damage, no resistance, no advantage. The README claimed only the smaller gap. It says
this one now, and it is on the roadmap.

Gates: `scratchpad/run182.mjs`, a sorcerer on a phone, a barbarian's seat and a
ranger's short rest.

## 183. Rage, in the fight

§182 found that a rage was a pip crossed off and nothing more. Now it is on or off,
in both editions, from the DM's bonus menu, a player's own turn, or a button beside
its uses on either sheet.

**While it is on.** The weapon's damage has the bonus in it wherever it is printed or
rolled, and the log names it. Bludgeoning, piercing and slashing are halved from every
source that says its type: a blade, a spell, burning ground. Strength saves, checks and
grapples roll twice, for the DM's dice and the player's. Spells are refused with the
reason, and concentration is let go. In 2014 the bonus is for melee weapons; in 2024 it
is for any Strength attack.

**What keeps it going is where the editions part.** 2014 ends it with a turn on which
you have neither attacked nor been hurt since the last one. 2024 gives you the turn you
start on, and after that wants an attack or a bonus action on your own turn, which the
menus offer as Keep raging. The end of a turn asks, and the log says when it ran out.
Being knocked out ends either, being stunned ends 2024's, a rest ends both, and heavy
armor stops one from starting.

**Three features came with it**, because they only mean something once a rage is known.
Relentless Rage rolls its save when a blow would drop them, five harder each time until
a rest. Persistent Rage stops the turn's end from asking. Mindless Rage clears charm and
fear and lets neither in; 2014 only suspends the ones already there, and the app takes
them off, so a DM who wants one back puts it back. Primal Knowledge's rolls are offered
while raging and not otherwise, and hiding uses them.

**Left to the table.** Frenzy in either edition, Instinctive Pounce's free movement, and
the DM's group save, which takes a number and not a type of damage.

SRD 5.1 for 2014 and SRD 5.2 for 2024.

Gates: `scratchpad/run183.mjs`, a 2024 barbarian on a phone and a 2014 one in the DM's
menu.

## 184. Invocations and subclass spells, per edition

**A 2024 Warlock was choosing from the 2014 list.** One row served both editions, so
Ascendant Step asked for level 9 where 2024 asks for 5, and Agonizing Blast could be
taken at level 1. SRD 5.2 drops nine of the old ones and has five the app did not. Each row now carries what 2024 prints differently, and every reader asks for it by
edition. Six that SRD 5.1 has and the app lacked are in as well. A 2024 character holding
one that 2024 dropped has it taken off, with a line saying so. Invocations from Xanathar's
and Tasha's have no SRD to check against and stay on both lists.

**The pact weapon is a weapon now.** Pact of the Blade made a Warlock no better with a
longsword. In both editions it is proficiency, and in 2024 it attacks with Charisma when
that is the better score. Thirsting Blade was a line of text, so a bladelock swung once in
the sheet, the damage curve and the fight; it is two, and three with Devouring Blade. It
does not add to another class's Extra Attack. The weapon in the main hand is taken to be
the pact weapon, so the picker no longer calls it untrained and the Builder no longer tells
that Warlock to raise Strength.

**2024 subclass spells had a source.** The code said the SRD 5.2 API returns an empty list,
which is true of that field. The tables are in the text of the feature that grants them.
Life, Devotion, Draconic and Fiend have theirs, checked against it. Circle of the Land
picks one of four tables each long rest, and stays out as it does in 2014. The guided
sheet lists what is granted, in both editions; it said "Nothing recorded yet" over ten
prepared spells.

**What the audit holds.** Every invocation's name, level, pact and the one it builds on, in
both editions, and every number in its summary. The four spell lists, and that no other
subclass claims one.

**Left to the table.** Lifedrinker, Eldritch Smite, Eldritch Mind, Lessons of the First
Ones' feat, spells cast at will, and Agonizing Blast on a cantrip other than Eldritch Blast.

SRD 5.1 for 2014 and SRD 5.2 for 2024.

Gates: `scratchpad/run184.mjs`, a 2024 bladelock in the Builder and on the sheet.

## 185. What a Warlock adds to a hit, and a type for the group save

**Eldritch Smite is asked for after the hit.** The rule is "once per turn when you hit", and
the time to want it is when the die says 20. So the fight remembers the last hit with the
pact weapon for as long as that turn runs, and the DM's menu and the player's own turn both
offer the smite while it does: the pact slot's force damage, doubled if the hit was a
critical, with knocking a Huge or smaller target prone as a second button. It costs the slot
and no action. A miss, an empty slot or a dead target offers nothing.

**Lifedrinker differs by edition.** 2014 adds Charisma in necrotic to every hit. 2024 adds a
d6 to the first hit of a turn, and the app picks whichever of its three types the target
resists least. The Hit Die that heals is offered afterwards, to somebody who is hurt. The
"turn" is whoever's is running, so an opportunity attack gets its own. Both are in the damage
curve, the smite in the nova.

**The group save can say what kind of damage.** With a type picked, resistance, immunity and
vulnerability are applied after the save, a raging Barbarian's included, and the log says who
shrugged off what. Left at "not said", the number lands as it always did.

Smites are not on the menu for an opportunity attack made from a player's own phone, because a
seat has buttons only on its own turn. The DM's menu has them.

SRD 5.1 for 2014 and SRD 5.2 for 2024.

Gates: `scratchpad/run185.mjs`, a warlock on a phone, one on the DM's menu, and a slashing
group save on a raging barbarian. It misses on a natural 1, so a rare run wants repeating.

## 186. The flow of a fight

Nine changes from looking at the screens rather than the code, all of them about reaching the
next thing to press.

**A player's turn is pinned under the map on a phone.** Attacks and End turn were below the
map and its controls, so every turn began with a scroll. They are a bar at the foot of the
screen now, a row to each kind of thing, with the feet left beside the action. When the turn
arrives the map is brought up above it, unless somebody is typing. The bar lets go while a
text field has the keyboard. End turn sits beside the state of the turn on every screen.

**A fight opens on the fight.** The DM's board opened on the whole map, which for a room in a
corner was a corner. It closes in on the party, the rooms they stand in and any living
monster within sixty feet of them, in all three views. Not on every monster: a stocked
dungeon would frame as the dungeon. It is worked out from what is being drawn, so it cannot
point at something the screen is keeping quiet about. After that the camera is the DM's, and
follows whoever is up only once they leave the window, as it always has. Fight, or F, comes
back to it.

**The view controls are beside the board.** §34 floated them over the top left corner, which
is where rooms start. The right-hand column already had the board's leave to be there.

**A spent action dims what it paid for.** Dimmed and still pressable: the pip gives itself
back, and a table with a ruling of its own should not have to argue with a menu. A swing still
owed keeps Attack, Shove, Trip and Grapple lit. Monsters are not counted this way, because
nothing records that one has acted. What a hit can add is in a strip of its own, on the DM's
menu and in the seat.

**An open drawer is clear.** The log covered the bottom of it and the hint covered its close
button. Both stand to its right. On an upright tablet the board was centred behind the
cockpit, and is above it now.

**Smaller ones.** A monster's Run it is the main button on its turn. A seat's chat is one line
until there is something in it, and a line that arrives while it is folded is read aloud from
the bubble. On a phone the desk bar is one row with the rest behind a button, and the
Builder's sections are one row that slides. The score bar is under a name rather than over
it. Next choice goes to each waiting choice in turn.

**A second model read it before it shipped, and it was right to hold it.** GPT-6.3 Astra was
given the commit and asked for faults. Three stopped the release, two of them older than it:

- *A player could take a spent action back.* A seat sent its whole play state and the DM's
  screen took it, pips and all, so a phone could Dodge, press the pip and attack. In a fight a
  seat's turn only goes one way now (`spentTurn`): what is spent stays spent, and a Dash or a
  stance counts only when the same write paid for it. Hit points, slots and conditions are
  still the player's to write.
- *Private things crossed the relay.* The DC of a called save went out with the call, and every
  phone was sent every character's notes. Neither is sent now. The seat says what it rolled and
  the DM's screen says what that came to, and a player reads their own notes on their own sheet.
- *The camera went to monsters nobody could see.* The board follows whoever is up, and in the
  fog that centred an empty square on the exact spot. The camera, the floor and the keyboard's
  cursor go only to somebody the board is drawing.

And the rest: the fight's frame takes in whoever is up and waits for the party to be placed;
feet left are the DM's count, so somebody restrained has none; a 2024 potion is under Bonus on
the DM's menu as it was in the seat; a phone on its side has the turn beside the map; the
keyboard stays in the turn when its button goes; Next choice finds languages, and each field
that is not a row; the phone's menu fits 320 pixels; a roll is read aloud once. The plan shows
the squares of a room, and the bar on a tablet shows whole words.

Gates: `scratchpad/run186.mjs`, a phone, a DM at a desk and on a tablet, and the Builder on a
phone.

## 187. Two views, not three

The Tactical view is gone: the PS1 renderer of §66, its pixel sprites, and the vector board under
it that was its fallback and its Classic look. It was the only way to see height until §171 built
a real 3D board, and since then it has been a third place for every change to the map to be made,
tested and photographed. The plan and the 3D board are what is left.

Where 3D cannot run - no WebGL, a lost context, a library that would not load - the board is the
plan now. A table that had Tactical open comes back to the plan. Q and E still turn the 3D board.

Three things were shared and moved rather than went: which squares are ground at all
(`engine/ground.ts`, with §148's rule that ground nobody has found is never built), the small
difference in shade between squares, and the test of whether a browser can draw in 3D.

About seven thousand lines, a quarter of them tests of the thing itself. Earlier sections describe
it as it was and are left alone.

Gates: `scratchpad/run178.mjs` and `run186.mjs`, which no longer look for it.

## 188. What a player did, not what it came to

A seat used to send its whole play state, and the DM's screen kept it. That was a copy, as old as
the last thing the phone had heard. Tick off a spell slot while the DM was writing down a wound
and the wound was gone. A phone that had lost its line was worse: it kept its copy in a pocket and
put it down on top of everything when the line came back.

**A seat sends the change now** (`playMark.ts`): five damage, one 1st-level slot, Prone. The DM's
screen makes it to the character as it has them. Damage and healing are sent as they were typed,
because ten damage at three hit points is not three. What was marked while the line was down is
said again in order, each on top of whatever happened meanwhile, but for what it did to the turn,
because that turn is over.

**And it can be turned down.** No slot left, an action already spent, a rage nobody has: the phone
is told the truth and then the reason. In a fight spending goes one way, slots and class resources
as well as the turn, so the pips on a player's own sheet do not press back while one is running.
Out of a fight they do. Hit points and conditions are still the player's to mark both ways, since
half of them are the DM saying so out loud, and in a fight each is a line in the log.

A rage and Innate Sorcery are asked for and not described. The DM's screen starts them, so what
they cost and how long they last are not the phone's to say.

**What this does not stop.** The relay passes messages on without saying who sent them, so someone
with the room code and a console can still mark damage on a character that is not theirs. They can
no longer hand back a whole character of their own making. It is in the roadmap.

A phone still running the older app is told to reload rather than ignored.

**A phone waits to be answered.** This was missed when §188 first went out, and lost the marks it
was written to keep. A relay forwards to whoever is there and keeps nothing. When one restarts the
phone and the DM's screen come back in either order, and a phone that was first said its marks to
an empty room. It holds them now until the DM's screen has spoken. The probe passed by luck, and
has the phone come back first on purpose.

**Two faults found on the way.** No phone on a relay had been asked for a called save: the check on
what may cross wanted the id of a skill, and a save has not got one. And with the turn pinned to
the bottom of a phone (§186), typing a number and pressing Damage could do nothing. The turn stood
aside for the keyboard and came back as the finger went down, so the press landed on it. It waits
for the finger to come up.

Gates: `scratchpad/run188.mjs`, which stops its relay in the middle of a fight and joins the table
as a stranger.

## 189. Scenes that keep

There was one map. Loading a dungeon laid it over the last, and with that went everything the
party had uncovered, whatever had been painted, and the goblins they had walked past. A table that
went down to the cellar could not come back up to the same hall.

**A scene is a map put to one side as it is** (`scenes.ts`): who is on it, what has been found,
zones, lights, a fight in its third round. The Field drawer lists them. A new one is made of new
rooms, a blank grid, a saved dungeon or a saved fight, and waits until it is gone to, so a DM can
make Saturday's four on Friday. The one on the table stays where it always was, on the roster's
`encounter`, and has no copy in the list, so nothing that reads a fight had to change.

**The party comes along, or does not.** Coming, they stand where they stood last time they were
there, with the initiative they had, and somebody new to it is seated as a deployment would seat
them. A torch goes in the hand that holds it and a lamp stays on its hook. What a spell on this map
was doing to them ends as they leave, by the rule that already covered taking somebody out of a
fight, and so does a grapple. Not coming, they stay where they are and the DM has gone ahead: which
is also how a party that has split up is run.

One undo takes back the whole move, the seating included. A fight that was left goes on from
whoever was up.

**None of it reaches a phone.** The list is on the roster, and the players' view was sending the
roster with the fight swapped out, so every map the DM had ready would have gone to every player,
by name. The view names what it sends now, as the board has since §170.

"Use in a battle" on the Dungeons screen makes a scene once a table has more than one, and still
lays the map over the only one when it has not. Taking the last token off a map used to throw the
map away as well. It does not now.

Gates: `scratchpad/run189.mjs`, a DM with two maps and a phone that hears of one at a time.

## 190. Ways out

Scenes (§189) were changed from a list. A party that walked down the cellar stairs stood on them
while the DM opened a drawer, and came back up in the middle of the hall, where they had been
standing an hour ago.

**A way is one thing with two ends** (`ways.ts`), a square on each of two maps. "Way there" beside
a scene in the Field drawer, then a click on the square it leaves from. Only the near end has to be
said: the far one is where the party first comes in, and it is there to go back by. The DM can move
either.

**The DM is asked.** When one of the party stands on it the board says who and where to, with a
button that takes everybody. It does nothing by itself, because one of them on the stairs is not
all of them gone down. They arrive beside the other end, nearest first and never through a wall,
and not on it, so nobody is asked to go straight back. One undo is the whole of it.

It is kept on the roster beside the scenes and not on either map. Two markers that named each other
could disagree, and a saved fight would have carried the name of a scene the next table has not
got. An end remembers which ground it was put on, so a map that is replaced has no stair hanging
over the new one, and an undo that brings the map back brings the stair.

**A phone sees the way and not where it goes.** It is sent the squares they have found and nothing
else, and a player standing on one is told that the DM takes them through. A secret way is one the
DM puts down when it is found.

The party still goes together. Some going and some staying would be two maps in play at once, and
there is one table.

Gates: `scratchpad/run190.mjs`, down and up again with a phone watching.

## 191. A journal the party can read

A campaign had one box of notes and it was the DM's. A letter found in a drawer was read aloud and
gone, and the name of the miller lived in whoever's memory was best.

**There is a journal now**, of handouts, quests, people, places and notes, on the Campaign screen
and in a drawer of the battle. An entry has a title, words, a picture if it wants one, and a box of
the DM's own that is never sent. It is the DM's alone until they give it to the party, and can be
taken back. One that has been given can be held up, which opens it on every player's screen.

**A player can write in it.** A line from a phone goes to the DM's device and comes back to
everybody under the character's name. The words stay in the box until they do, so a line said into
a dead spot is still there to say again.

**What goes is named, field by field**, as the players' board is, so the next field added is
private until somebody decides otherwise. An entry goes when it changes and not with every other
one. A picture goes to a phone that opens it: a journal of thirty maps is thirty titles to somebody
who has just sat down. It is made small enough for one message first, and a phone asks for it by
an id that only counts if it is in something handed over.

With a relay that keeps the table, the words are there between sessions too. The pictures are not,
because the DM is who gives them out.

It belongs to the campaign, and a table that never started one gets one called "Our campaign" when
the first thing is written down. Somebody noting a name is not asking to be sent to another screen.

A note is signed with the character it was sent for and nobody checks who sent it, like everything
else a seat says. Entries given are given to all: there is no handing a letter to one of them.

Gates: `scratchpad/run191.mjs`, both ends, with a reload in the middle.

## 192. Keeping on the Worker

A table on the Worker used to go away with the DM. A Worker with keeping
turned on now answers the same HTTP requests as the relay on a laptop.
The room code opens the public view. The first DM key claims the room,
and its hash guards the private table and its pictures.

The room claims and the picture budget live in one SQLite-backed Durable
Object. A big table or picture is written in several chunks so it fits
under the limit for one stored value. An alarm clears rooms after 90
days without a room write, along with the pictures they held.

Keeping starts off. A lost DM key still needs the DM's own backup, and
moving a table between relays still goes through the app.

## 193. Whose chair it is, and a mark nobody was there to hear

Two things §181 and §188 left open. A relay passed messages on without saying who sent them, so
anybody with the room code could wound, walk or act as any character. And a mark made while the DM's
page was reloading was lost: the phone's own line was up, so it did not know nobody was there.

**The relay says which device is speaking.** A device keeps a secret and tells it to the relay when
it joins. The relay puts a name on everything it passes on from that device: a one-way hash of the
secret and the room. The name is outside the message, behind the listener's own secret, which only
the listener and the relay know, so nothing inside a message can pass for it, on an old relay or a
new one. The relay still stores nothing and still does not read what it carries.

A connection's number was the other way to do it, and would have been a new stranger after every dead
spot. Signing with a key on the device would have kept the relay out of it, and needs encryption that
a browser does not offer to a page opened over plain http, which is how a laptop at the table is
often reached.

**The first device to sit in a chair holds it** (`chairs.ts`) until it leaves or the DM gives the
chair away. A dead spot, a reload and a DM's reload change nothing, because the name is the same and
the DM's browser remembers who holds what. Anybody else's mark, step, act, roll, answer, plan, chat or
whisper key for that character is turned down, and the device that tried is told why. The player in
the chair is not bothered with it.

**A second device asks the DM**, who sees it over the board: let it in, or no. The chair does not open
by itself when the first phone goes quiet. Phones go quiet every time a screen locks, and that would
have given the chair to whoever was waiting for it.

**A mark is kept until it is answered.** Each has an id. The DM's screen says it heard it, whether or
not it was allowed. When it comes to the table, from a reload or from another of the app's screens, it
says so, and every phone says again what was not answered, oldest first and without what it did to a
turn, as after a dead spot. The ids already dealt with are kept in the DM's browser, so a mark heard
twice is made once (`heardMarks.ts`).

**Old copies.** A relay that has not been updated gives no names, and nobody is turned away: it is the
table as it was, though marks are kept all the same. An older app on a new relay can sit in an open
chair but does not hold it, and cannot speak for a chair that is held. A DM's screen that does not
answer marks is never told one twice.

**What it still does not do.** The first to sit is believed, so a stranger who gets to an empty chair
before its player has it until the DM says otherwise. The names guard the DM's screen only: a stranger
can still pose as the DM to the phones, with a false board, a false whisper key, or a false "heard"
that makes a phone forget a mark. The name on a sealed whisper to the DM is still the writer's word.
Whoever runs the relay sees the secrets and could use them. Clearing a browser's data, a private window
or a DM on another computer starts again with nobody known. A phone that reloads forgets the marks it
was holding. If the DM's machine loses power in the moment between answering a mark and saving it,
that mark is gone.

Gates: `scratchpad/run193.mjs`, a DM who reloads twice, a phone that marks meanwhile, and a second
phone that wants its chair. `scratchpad/run188.mjs` ends with a stranger marking damage on a seated
character, which is now refused.

## 194. A potion drunk from the seat’s own card

The phone’s card rolled the healing, spent the pip and handed back a pack with one fewer potion. The seat only sent the change to the play state, so the DM got the healing and the spent pip and still had the potion. A scroll read from the card stayed in the pack too.

The card now says which item was used and how much it rolled. The DM’s screen takes one from the pack as it stands, checks the roll against the potion’s dice and applies it to the hit points it has. It says why if the item is gone or the pip is already spent in a fight. Scrolls of the same level are told apart by the spell written on them.

A use made while the line is down stays out of the reconnect pocket. The pack, the healing and the pip go together, and the turn that could pay for them may have passed.

## 195. A long spell list on a phone

The spells of a turn (§173) were one row of chips that slid sideways. A level 9 wizard has
dozens, so finding Fireball meant dragging past everything before it, and nothing said how
many slots were left to cast it with.

**By level, with what is left.** Cantrips come first, then each level with its slots, and pact
magic counted beside them or on its own. The DM's screen sends the counts with the turn, since
the phone is told what can be done and works nothing out. From eight spells up the list is a
short box that scrolls, under a search. Below that it is the same single row, with the levels
named inside it, and one level alone gets no heading at all.

**Searching goes down the page.** The turn still stops being pinned while something is typed
(§188), because a phone's keyboard would cover a bar at the foot of the screen. The page
follows the search box to the top, what is found is all shown under it, and choosing one
brings the map back.

Gates: `scratchpad/run195.mjs`, a wizard and a warlock on a phone and a wizard by keyboard on
a desktop. The keyboard itself is only stood in for: no probe has one.

## 196. Reactions from a seat

A player could do everything on their own turn from a phone and nothing on anybody else's. When a
goblin walked away from the fighter the swing took itself. Nobody was asked, and a reaction somebody
was saving was gone.

**What there was to ask.** The battle screen models two reactions, the opportunity attack and the
readied one, and both come out of a creature walking. Shield, Counterspell, Uncanny Dodge and the
rest are words on a sheet that no fight acts on. So there are two questions, and no new rule.

**The walk waits.** When a monster's walk would give a swing to a character whose player is sitting
down, nothing moves and nothing is rolled. The phone is asked and so is the DM, and the first answer
settles it. Then the walk is taken once by the code that always took it, and a turn started with
"Run it" goes on to its attack. It is still one write and one undo. The DM can also call the move off.

**A phone in a pocket holds nothing up.** The DM's own buttons are there from the start, whether the
phone is locked, offline or gone. For a character nobody is sitting as, with no phones listening, or
with players' turns switched off, the swing takes itself as before.

**Answered once.** An answer names the question and not the turn. One that comes late, for another
walk or for a turn that is over is told "That moment has passed". Somebody else's question is not
theirs to answer, and a reaction spent while it was being asked is not waited for. A readied attack
that is let go is still held, because nothing has fired.

**What the phone is told.** Who is leaving, and what they would swing. Somebody the party cannot see
as it is asked is "Something". One they would not see even then is not asked about at all, because
the question would give it away, and that swing takes itself. What came of it is told without the
armour class, as on their own turn, and without the turn's key, which would have carried the
monster's id.

**At the top of the screen**, over whatever they were reading, with two buttons for a thumb. The
bottom is where their own turn goes. It buzzes, flashes three times and leaves the keyboard alone.

Not here: an iPhone cannot be made to buzz by a page, and a locked phone shows nothing until it is
picked up. Everybody asked about one walk has to answer, or be answered for, before it is taken. The
swing is the first melee weapon on the sheet, as it was. Reactions that are not swings need the
fight to know about them first.

Gates: `scratchpad/run196.mjs`, on a phone and a desktop: a swing, one let go by the DM at something
coming round a corner, and one with the phone gone.

## 197. Whether a monster has acted

The monster's menu counted feet. Now it also counts the action and the bonus action, and the commands dim and say what was spent. The DM can still press them, or give a spent action back. The count lives on the monster in the fight, comes back with Undo and clears when its turn comes round.

A Multiattack pays on its first swing, even when the DM looses the swings separately. Nimble Escape pays from the bonus action. The reaction and the legendary tally keep their own clocks, and the two new counts stay at the DM's screen.

## 198. Frenzy, concentration, and the Warlock's cantrip

Concentration saves from weapon hits and other damage now ask the same rule. Eldritch Mind and War Caster each carry the grant on their record, so having both still rolls just two dice. The fight log names the advantage.

A 2014 Berserker can choose Frenzied Rage when starting a rage. The bonus menu and the seat offer a melee swing on later turns, and ending the rage costs one level of exhaustion. In 2024 the player declares Reckless Attack before the first attack roll. While raging, a Berserker's first Strength hit on their own turn adds the Rage damage bonus in d6s. A miss leaves the dice for the next hit, and a critical doubles them. The dice go through the same defenses as the weapon's damage. Loose damage rolls still leave the hit rider to the table.

Agonizing Blast adds Charisma to the cantrip chosen on the 2024 build, in the damage curve, the fight and the spell lists on the sheets. Each distinct pick costs one invocation. Older builds with the invocation and no choices keep Eldritch Blast. The choices travel with a share link.

SRD 5.2 supplies the wording for Eldritch Mind, Agonizing Blast and Reckless Attack. SRD 5.1 supplies the earlier Agonizing Blast. The subclass fixtures list Frenzy by level and omit its prose, so the code uses the existing feature summaries and the edition mechanics in the brief. War Caster's concentration grant comes from the existing feat record.

## 199. The Circle of the Land's spells

The Circle of the Land said it gave spells, but there was nowhere to tell it
which land. The 2014 Builder now asks when a Druid takes the circle. The land
is part of the build. The 2024 land lives with the rest of the character's
play state. A long rest on the paper sheet or at the battle table can choose
one, and another rest keeps it unless a different one is chosen. Old 2024
characters start on temperate land.

The spells go straight onto the prepared list, outside the usual count. The
sheet and the fight read the same thing, and a spell from the circle casts
through the Druid even if a second class could teach it. The phone shows the
current land. Its choice is made by the DM at the table, so it comes back with
the rest of the table's state.

The seven 2014 tables and four 2024 tables are checked against dnd5eapi's SRD
records. Acid Arrow is already in the app under Melf's name. The fight reads
the 2024 Nature's Ward resistance from the land and applies the 2014 ward's
poison damage immunity. The wards keep Poisoned off when a spell would
apply it. Natural Recovery's slot-free cast and the shared ward in Nature's
Sanctuary are still for the table to adjudicate, as are disease and the 2014
ward against charm and fear from elementals and fey.

## 200. Claws that paralyze

A ghoul hit, the hit points came off, and the rest was the DM's: call for the Constitution save,
tick Paralyzed, and remember to ask again at the end of each turn. A save attack was worse off. It
knew its damage and not its condition, and one with no damage, a gorgon's breath or a dragon's
Frightful Presence, did not aim at all.

**A hit now brings what it says it brings** (`fightHits.ts`). The save is rolled as a spell's is,
for a character or a monster, and a failure is an affliction like any other (§167): the same
repeats, clocks and ways out. A save attack puts its condition on whoever fails. A grapple keeps
the DC the stat block prints and is escaped against it. Whoever a block says is immune for a day
once they have got over it is left alone. Ray of Sickness and Conjure Fey do theirs too, in 2024,
which is the edition that says so.

**It is read off the block or not at all** (`engine/monsterHolds.ts`). Everything after the damage
has to be accounted for, sentence by sentence, or nothing is read, because a wrong condition in a
fight is worse than none. Of the 369 abilities in both SRDs that name a condition, 228 are read and
141 are left as text. `monsterHolds.test.ts` pins both numbers and every reading, so a change to
either shows in a diff.

Among those left: a condition that depends on a charge, or on failing by five or more; poison that
only matters at 0 hit points; swallowing; disease; escapes at disadvantage; and the 2014 metallic
dragons, whose two breaths share one line of the block with no save to read. A vampire's Charm is
read without its second save, which is for harm from the vampire's side only, and a hit does not
say whose side it came from.

**A grapple off the map is not made.** The screen lets go of one as soon as nobody is beside the
other, so the log says it is the DM's to keep. A monster also grabs no more than it has claws for.

Still by hand: damage that comes round each turn and healing that is lost while poisoned; waking a
sleeper, leaving line of sight, holy water and cutting a web; and reactions, which have no button,
so what is read off them waits for one. A save attack that both hurts and
spares somebody, a ghost's face against the undead, keeps the condition off them and leaves the
damage to whom the DM aims at.

## 201. Hit points, standing ground and a second look

§167 taught spells to put conditions on people, and listed what it left out. Power
Word Stun spent its slot and stunned nobody. A Web was the DM's to draw and to
remember: whoever walked into it next walked out again. Fear held until somebody
remembered that it should not.

**The ones that count hit points.** Power Word Stun lands at 150 or fewer with no
first save, and 2024's stops anything bigger where it stands for a turn. Power Word
Kill kills at 100 or fewer, past temporary hit points and death saves, and 2024's
does 12d12 to the rest. Divine Word reads its table. 2014's Sleep and Color Spray
roll their pool and spend it on the lowest first, skipping who the text skips.
2024's are saves and stay saves. A player is told that somebody was unaffected, and
the DM's log says why.

**Ground that asks.** Web, Stinking Cloud, Sleet Storm, Grease and Black Tentacles
are put on the map as spells, and ask when somebody walks in or starts or ends a
turn there, as each edition words it. A web stops a walk at its first square. Where
the text says "the first time on a turn", walking in is counted once and starting a
turn there is its own question. 2024's Tentacles say one save a turn, and get one.
Fire burns a web and catches 2014's grease, and what the web held goes with it.

**Nobody is given an escape button.** Breaking out of a web or the tentacles costs
an action and a check. Rolling that is left to the table: the DM takes Restrained
off with one click, and a creature still in the web saves again when its next turn
starts.

**Fear asks again** at the end of a turn spent where a wall is between them and the
caster, and not otherwise.

**Still not done.** Only a walk or a shove in a running fight counts as walking in,
not placing a token by hand. An opportunity attack is judged on the square that was
clicked, even when a web stops the walker short of it. A walker stopped on a square
an ally holds shares it. Stinking Cloud tests the square a creature stands on, not
all of a large one, and wind does not move it. Webs burn all at once, not five feet
at a time, and do not have to be anchored. Line of sight for Fear means walls, not
darkness. Divine Word's banishment is the DM's to do.

## 202. Damage that comes later

Hex and Hunter's Mark spent their slot and added nothing, so the extra die was the player's to
remember on every hit. Spirit Guardians was a shape the DM put down and then dragged about. A
dragon's Wing Attack spent its legendary actions and rolled nothing, and an Evoker's two damage
features were a line of text each.

**A mark is kept with the fight.** It lasts while the caster concentrates, and every attack that
hits the marked creature carries its die. 2014's Hunter's Mark is weapon attacks only, in the
weapon's own type; 2024's is force on any attack roll; Hex is necrotic. When the creature drops,
the mark can be moved with a bonus action: at once for 2024's Hunter's Mark, and on a later turn
for the others, which is what each text says.

**An aura follows its caster.** Spirit Guardians, and 2024's Conjure Woodland Beings, are cast by
choosing who is spared. In 2014 Spirit Guardians bites a creature that enters it or starts a turn
there, so walking the cleric onto somebody does nothing. In 2024 it bites when it reaches them,
when they enter and when they end a turn there, once a turn. 2014 limits only entering to the
first time on a turn, so starting there is counted apart. It halves the speed of whoever it was not
told to spare. It goes when concentration does, and bites nobody once the caster is down or
incapacitated. Somebody the caster is dragging travels inside it and does not walk into it.

**Sculpt Spells** asks, on either screen, which creatures in an evocation's area to spare: up to
one more than the slot's level. They save without rolling and take nothing. **Empowered
Evocation** adds Intelligence to one damage roll of a wizard's evocation: the one roll of a burst,
the first ray that lands, the first dart. The app does not ask which. Nothing else had been adding
it.

**A legendary save is an ordinary save attack.** The button still spends the actions, and now puts
the save in the DM's hand, with the area or the range read from the row. Where the row has no
damage, the save is rolled and said. What §200 can read off the row comes with it, so a 2014 dragon's
Wing Attack knocks down whoever fails, and a Lich's gaze frightens.

The SRD fixtures carry the wording for both marks, both auras and the monsters' rows. They have
only the names and levels of Sculpt Spells and Empowered Evocation, so those two follow the books
as remembered. 2014's Hex is not in SRD 5.1 and is treated as 2024's.

**A walk that is stopped stays stopped.** Reading §196 to this section together found what no one
of them could see. A frog's bite took hold of a fighter who then walked off out of it. A wolf caught
in a web bit somebody fifteen feet away. The second swing of a walk did not know what the first had
done, and a character dropped on the way out finished the walk, which was older than any of this.
All four now read the fight as it is being written. A Frenzied Rage or a Reckless Attack from the
phone's own card reaches the table as what it is.

Not done. The dragon's flight after its Wing Attack is the DM's, and so is what a row says that is
not a condition: a halved speed, a penalty to AC, a demiplane. The rows that bite later, Ink Cloud and Radiant Teleport,
are still by hand, and 2024's "not again until its next turn" is not held to. An aura does not
bite at the moment it appears. Two casters' Spirit Guardians over one creature both bite, where the
book would count one. Hex's disadvantage on a check, Hunter's Mark's advantage on tracking and
Woodland Beings' bonus Disengage are the table's.

Gates: `scratchpad/run202.mjs`, one fight with all of it and §200's claws, in both themes.

## 203. Who the DM is

§193 gave the DM's screen a name for every phone, and gave the phones nothing. Anybody with the room
code could send a phone a fight that was not happening, and the player's own character went off the
screen. They could give it a key and read what it whispered to the DM, or say "heard" to a mark the DM
never got.

**A phone knows its DM's device** by the name the relay gives it (`dmAt` in `chairs.ts`), and takes
what only a DM may say from no other. That is asked before the wire acts on a message, because the
wire itself forgets marks when it is told they were heard. What counts as a DM's word is everything
not known to be a player's, so a message added later is guarded without anybody remembering to.

**It learns the name from the DM's link.** The relay tells each device its own name, and the seat
links and the QR code carry the DM's. The phone takes it out of its address bar once it has it, since
a reload would otherwise undo whatever the player has said since. A phone that typed the room code
goes by the first DM it hears once it is at the table. A link pasted into an open app is read as if
the page had just opened.

A relay greets a device with a frame that has nothing in it, and passes on an empty frame from anybody
looking just the same. The review found that a stranger could so have put their own name on the DM's
invitations. Only the first frame on a line is a greeting now.

**When another device speaks as the DM, the player is asked**: has your DM changed devices? Yes
follows it, drops the last one's map, chat, journal and key, and says again the marks that were never
answered. If the last one speaks again after half a minute, that is asked too, so a wrong yes can be
taken back. No is not asked again of that device, and after three the questions stop until the page is
opened again, because a stranger can have as many names as they like.

**Old copies.** A relay that has not been updated gives no names, and any DM is believed, as before.
A DM on an older app has no name: phones listen to it as long as they know no other, or once
the player says to.

**What it still does not do.** With a typed code, a stranger who is there before the DM is believed
first, and the question is then about the real one. The DM's link or QR settles it. The question
cannot say which device is the true one, only that there are two. A DM who clears their browser or
uses a private window is a new device, and every phone asks. A mark a false DM has already answered,
once followed, is gone. Whoever runs the relay sees the secrets and could be anybody (§193).

Gates: `scratchpad/run203.mjs`, a stranger on a bare socket who tries each of these, and a DM who
really does change computers. With the check taken out, the phone loses its character.

## 204. A hit that waits for an answer

§196 let a walk wait for a reaction, because a walk can be stopped before anything has been rolled.
Shield comes after the roll. SRD 5.1 has it cast "when you are hit", and by then a Multiattack may
have written two other blows, spent a rider and broken somebody's concentration.

**So nothing is written until everybody has said.** `attempt` runs the whole thing, and where somebody
has to be asked it gives the whole thing up and keeps three things: how to do it, the dice it had
rolled, and the answers so far. The next answer does it again from the start with the same dice
(`taped`), on the fight as it is by then. A dragon's three blows with a Shield after the second are
still one write and one undo, and no rule had to learn to stop half way. While it waits, the turn does
not end, nothing else is rolled, and the DM can call it off.

**Who is asked.** Whoever was hit, on their phone if somebody sits there, and always the DM. The first
answer counts. The question carries the attack's total and what it was, as a DM would say across the
table, and never the armour class.

- **Shield** is offered only when five more would turn the blow, so a slot is never spent on finding
  out that it would not. It stays up till their next turn, answers Magic Missile once a casting, takes
  the cheapest slot, and needs a free hand and no Silence. A monster's comes out of its own slots.
- **Uncanny Dodge** halves the whole blow before resistances, from somebody they can see.
- **Parry** costs a monster nothing but the reaction, so it takes itself, as its opportunity attack
  always has.

A creature surprised under 5.1 has no reaction until its first turn has ended. That was true of none of
the reactions here, and is now true of all of them.

**What the review found.** The rerun played the walk and the lunge twice, and showed the phones a walk
that had not happened. A rogue already dropped by the first claw was asked about the second. A Shield
from the last round of one fight was still up at the start of the next. The phones were told how many
Shields a mage had left. A phone whose spell was answered lost the rest of its own news.

Not done: Hellish Rebuke, Deflect Missiles, Defensive Duelist, Riposte and the other reactions of a
subclass. The answers are matched to the questions in the order they were asked, so a DM who takes an
attacker out of the fight between two questions of one turn may find the second answer moved up.

## 205. A spell that can be stopped

A Counterspell needs something to counter, and a monster's spells were a line in the log.

**Monsters cast what their block lists** (`monsterSpells.ts`): 5.1's by the slot or by the day, 5.2's
"At Will" and "2/Day Each", the mephits' one spell in a sentence, and the higher level a 5.2 dragon
gives in its Multiattack. They land with the block's own DC and attack bonus, by the same code as a
character's, and spend the slots on the block. One this app cannot resolve is announced and paid for.
A monster also concentrates now: being hurt rolls for it, dropping ends it, and a second spell lets
go of the first.

**Counterspell is asked for on either side** within sixty feet and in sight of the caster. 5.1 stops a
spell no higher than the slot and rolls against 10 + its level for one above, so both the cheap slot
and the sure one are offered. 5.2 has the caster make a Constitution save, and a character who fails
keeps the slot. A spell cast with no components cannot be seen being cast and is not asked about.

The players hear that a mage tried and whether it was enough, not what it rolled. One they cannot see
is "Something".

Decided: nobody is asked about a cantrip, which the rules allow, because a question for every Fire
Bolt near a mage would cost the table more than it is worth. The question names the spell, which some
tables make a check.

Not done. Nobody counters a Counterspell. "Run it" still only swings. A 5.2 legendary action or
special action that casts one named spell is a line in the log. A block that gives no DC, for a spell
that needs one, is too.

Gates: `scratchpad/run204.mjs`, one round on a phone and on a desktop: a Cone of Cold stopped by the
player, a Hold Person stopped by the DM's mage, and a goblin's hit turned by a Shield.

## 206. "Run it" casts

A mage walked up to a fighter and hit them with a dagger, because the planner had only ever seen
weapons. Since §205 a monster's spells land for real, so the plan can weigh them.

**It is the same question `planTurn` always asked**, by the average and the chance of it: drop
somebody if you can, then do the most damage, then walk the least. `bestCast` (`fightMonsterCast.ts`)
asks it of every damaging spell with uses left, from every square the monster could reach without a
Dash, for every place the ground of it could go. A smaller slot wins a tie, a weapon wins one against
any spell, and nothing is counted past the hit points there are to take, so a goblin's last hit point
does not cost a Cone of Cold. A long walk takes a little off, so nobody crosses the room for one point.

**What it will not do.** It never catches its own side or itself. Whether a fireball is worth a goblin
is the DM's to say. It cannot speak in a Silence, and steps out of one. It plans no Hold Person, Fear,
healing, wall, or spell that stays on the ground, because what those are worth depends on the table.

The card says which spell, on whom, at what level and what is left, and names anybody down or hidden
who would be caught as well. One press walks, pays, asks whoever could counter it (§204) and lands it,
as one undo. The danger wash and the intents count spells too, so a mage's wash is most of a room.

`payMonsterCast` came out of the battle screen, so the menu and the plan pay in one place.

**What the review found.** A burst could be centred inside a wall and reach the room behind it.
Magic Missile went on hitting somebody its second dart had dropped, and each one was a failed death
save. The plan flinched from a shot at close quarters, which the dice here do not punish. Produce Flame
was a touch spell.

Not done. A dragon's breath is still pressed by hand. A 5.2 dragon may trade one attack for a spell,
and the plan has it do one or the other. Resistances are not looked at, for spells or for weapons. A
cornered creature still turns to fight without being told how.

Gates: `scratchpad/run206.mjs`, a mage run twice with the player on a phone and on a desktop: a cone
let through and shaped around the goblin beside its target, and a spell countered.

## 207. "Run it" breathes

§206 left a dragon walking up to the party to bite one of them, with its breath ready.

**A breath is weighed with the spells**, by the same `bestCast`: the average, by the chance of it, on
everybody it can catch from any square it can reach, and never on its own side. So is any other action
that burns or crushes an area at once: an ankheg's Acid Spray, a planetar's Holy Burst, a storm giant's
lightning, a giant ape's boulder. Where the text says "each enemy", its friends may stand in it. The
card says "Uses Fire Breath on Vex (recharge 5-6)". Nobody is asked to counter one, and Magic
Resistance does not help against it.

**The recharge rolls itself.** The rule is a d6 at the start of each of the monster's turns, and it was
a button the DM had to remember. Ending the turn before now rolls it and logs the number, inside the
same undo. The button is still there. The danger wash counts a spent breath, since it may be back by
the time it matters.

**5.1's metallic dragons have two breaths in one ability**, with the save and the dice only in the
prose, so pressing it did nothing but spend it. `breathsOf` reads each of them. The menu shows two
buttons, and either spends the use they share.

**What the review found.** A 2024 ghost went on hurting somebody whose save had made them immune to its
visage: the immunity was kept, and only the condition looked at it. That was so from the menu too. And
a sphinx whose roar reaches 300 feet took most of a second to decide it could see nobody.

Not done. A breath that only paralyzes, slows, blinds or puts to sleep stays on the menu, as a Hold
Person does. So do Whelm, Engulf, Fling, 5.1's kraken storm and the sphinx's Third Roar, which each
want a choice. A save against one creature, such as a naga's spittle, is not planned. A chimera or a
5.2 metallic dragon may breathe in place of one attack, and the plan has it do one or the other. The
2024 half-dragon's breath is of a type its block does not say. A line ten feet wide is drawn five wide.

Gates: `scratchpad/run207.mjs`, a red and a silver dragon against one sorcerer, with the player on a
phone and on a desktop: a breath landed and spent, a 4 that does not bring it back, a 6 that does, and
the silver one's two buttons. Every block in both editions was also run once and its choice read.

## 208. Out of the web

§201 left breaking out of a web to the table, on the ground that it is an action and a check. So is
escaping a grapple, which has had a button since §39.

**Whoever is held gets one**: "Break free of Web" on a player's phone, in either of the DM's menus, and
in "Run it", which has a held monster try it when it can hit nobody from where it stands or wants to
run. Entangle has it as well. The action goes on the try, and nobody is offered a second one.

**Each text asks for its own check**, against the caster's spell save DC. 2014's web and vines want
plain Strength, and its tentacles Strength or Dexterity, whichever is better. All three want Athletics
in 2024. Rage helps, poison and exhaustion hurt. The player hears whether they got out and the DM's log
has the numbers. Somebody who gets out of a web and stays in it is asked again when their next turn
starts, which is what the spell says.

**What the review found** was older. A 2024 Champion has advantage on Athletics and never got it, for a
grapple or anything else. A 2014 Champion's Remarkable Athlete rounded down where the text rounds up,
and it was being added to Arcana and every other skill, where the text says Strength, Dexterity and
Constitution.

Not done. A web a giant spider or an ettercap shoots is an attack with no damage, which the battle screen
does not aim, so both it and the way out are read off the block. Ensnaring Strike still restrains nobody by
itself. Fright is not counted against the check, and the grapple's own escape still ignores poison and
exhaustion. A fight saved with somebody already in a web has no button until they are caught again.

Gates: `scratchpad/run208.mjs`, a player failing and then getting out from a phone and from a desktop,
a fighter freed from the DM's menu, and a wolf by "Run it".

## 209. A spider's web, and the way out of it

A giant spider's or an ettercap's web is an attack that hurts nobody. The battle screen only aimed
attacks with damage in them, so in 2014 the web was a line to read out.

**It can be aimed now**, from the monster's Attack menu, and whoever it hits is restrained. The text gives
its own DC to tear free, 11 or 12, and the button from §208 uses it. 2024's web is a save and could already
be used, but nobody could get out of it: that edition has no check, and says only that the web has AC 10
and 5 hit points.

**So a web can be cut.** Whoever is in one, or a friend who can reach them, takes a swing at it from a
player's phone or the DM's menus. It costs one attack out of the Attack action. The app picks the melee
weapon that does most to it, counts what the web is immune to, and remembers what is left. Being held in
it still means disadvantage. A player hears that they cut through it or into it and gets no numbers. One
with only a staff, against a web that shrugs off bludgeoning, is told so.

**"Run it" shoots it** when the spider can hit nobody this turn, at the likeliest of them to be caught
who is not held already. It would sooner bite.

**Thirteen monsters had a main weapon with no damage.** 5.1's guard, gnoll, hobgoblin, gladiator, veteran,
tribal warrior, merfolk, sahuagin, wight, druid, drider, werewolf and half-dragon veteran carry a spear, a
staff or a longsword that does more in two hands. The source writes that as a choice, and the import
dropped it. They could not aim the weapon, "Run it" left it out, and the danger wash and the encounter
forecast counted them as harmless or nearly. All have the one-handed number now, in the data and in the
script that makes it. An erinyes' longsword and a salamander's spear had only the poison and the fire.
The veteran also had one shortsword too many in its Multiattack.

**A monster that can throw its weapon had no opportunity attack with it.** A guard has a spear and nothing
else, so walking away from one was free. A spear or a dagger is in the hand until it is thrown.

**What the review found.** The erinyes and the salamander, above. "Run it" offered the web again once the
action was gone. Cutting one kept a rage going, which takes an enemy, and did not give a hidden
character away or count as a Reckless Attack, which any attack roll does.

Not done. A Fire Bolt at a web is the DM's to rule. So are the other attacks with no damage: a guardian
naga's spittle, a lamia's touch, a roper's tendrils. The ettercap's 2024 Reel is not on a button. Which
foe to web does not weigh cover.

Gates: `scratchpad/run209.mjs`, 2014 with the player on a phone and 2024 on a desktop: a spider run by the
app webs Vex, who cuts through it from their own screen, then cuts Ash out from the DM's menu, and a guard
hits with its spear.

## 210. Harm that comes round

A pit fiend's bite poisons, and the poison takes 6d6 at the start of each turn and lets nothing heal. §200
put the poison on and left the rest to be read out.

**The damage comes by itself now**, at the edge of the turn the block names: a pit fiend's bite, a vrock's
spores, a 2014 chain devil's chain and a 2024 shambling mound's Engulf. It goes through resistances, asks
a caster to hold their concentration, and stops when the poison or the grip does.

**So does fire.** A fire elemental's touch and a magmin's set somebody alight, which is no condition in either
edition, so they have a state of their own: burning. Nobody burns twice over. Putting it out takes an
action and no roll, from a phone or the DM's menus. In 2014 a neighbour can do it. In 2024 it is a roll on
the ground that leaves you prone, for 1d4 a turn and not the block's own dice. The 2024 number is the Rules
Glossary's, which neither feed carries, so it was not checked against one.

**Nothing heals somebody who can't regain hit points**: the pit fiend's poison, a bearded or a bone devil's,
and a mummy's rot. It is held to in one place, after any change on the battle screen, so a potion, a
spell and the DM's own Heal button all come to nothing and the log says why. Every effect on a creature
has an "End it" beside it now, for holy water and a lesser restoration.

Not done. A healer's phone still says how much they healed, and the log's next line that it did nothing.
The paper sheet away from the battle does not hold to it. A 2014 mound's Engulf, a kraken's Swallow, a
djinni's whirlwind and a rug of smothering are still read out, as is a hit point maximum that falls by the
day.

A review found four things, now fixed. Two vrocks' spores bit twice a turn, and now the worse of the two bites
once. Somebody the DM had already marked as poisoned kept taking the damage after the poison was cured.
Healing ground still healed somebody cursed if a wall of fire had burned them in the same turn. The dead went on
burning, which the dying still do.

Gates: `scratchpad/run210.mjs`, 2014 with the player on a phone and 2024 on a desktop: lit, burned, put
out from their own screen, and a cursed friend who does not heal until the DM ends it.

## 211. More to answer with

§204 stopped a hit and asked whoever was hit what they would do about it. A monk and a duellist were not
asked.

**A monk deflects.** In 2014 that is Deflect Missiles, against a ranged weapon. In 2024 it is Deflect Attacks,
against any attack that deals bludgeoning, piercing or slashing damage, and from 13th level any attack at
all. The d10 is rolled once they have said yes, and what it takes comes off before resistance does. Neither
edition says which kind of damage goes first when a blow deals two, so it goes in the order the attack lists
them.

**Defensive Duelist** is offered when it would turn a melee hit into a miss, and not otherwise. In 2024 the
bonus stays up against melee attacks until their next turn, and is taken down where a Shield is. The feat is
in neither SRD, so its wording comes from memory and was not checked against a source.

Not done: throwing the missile back, and 2024's redirected blow. Hellish Rebuke, Riposte and a counter to a
Counterspell still wait.

Gates: `scratchpad/run211.mjs`, a monk on a phone turning an arrow in 2014 and a fighter on a desktop
parrying a scimitar in 2024.

## 212. One spell, cast twice

**Two clerics' Spirit Guardians no longer both bite the same creature.** Two castings of one spell do not add
up, and the most potent one applies. The app takes the higher average damage as the more potent, then the
higher save DC. Once one has got a creature, the other leaves it alone for the rest of that turn. Conjure
Woodland Beings, Web, Grease and Black Tentacles follow the same rule. Ground the DM drew by hand does not,
whatever it is called.

In 2024 the weaker of the two can still be the one that bites, if it reaches the creature first.

**A Circle of the Land druid's Natural Recovery is counted**, from 2nd level in 2014 and 6th in 2024, the way
a wizard's Arcane Recovery is: the use is tracked, and the slots are handed back on the slot tracker. The app
does not check the total or the 5th level limit. The free Circle spell 2024 adds is not done, since nothing
here can pay for a spell with a use in place of a slot.

Gates: `src/spellStack.test.ts` and `src/engine/resources.test.ts`. Neither was tried in a browser.

## 213. Slowed

Slow was cast, the save was rolled, and then the table had to remember four separate things about whoever
failed it. None of them is a condition, and a condition was all the app could put on anybody.

**A failed save can now take things away without one.** Half their speed, points off their AC, points off
their Dexterity saves, and their reactions. The app holds to all four: the move they are offered is shorter,
a strike's log line says "−2 AC", and nobody slowed gets an opportunity attack or a Shield.

It reads Slow in both editions, a stone golem's Slow, a copper dragon's Slowing Breath, a green dragon's Noxious
Miasma, and the same words where a 2014 aboleth, a 2024 dretch and a 2024 brass dragon use them. A golem picks
who it slows, so its own side is no longer caught in it.

Two rules here are not in either feed. One effect's AC penalty counts once however many put it there,
and different effects add up. Two halvings of speed do not stack.

Not done. "An action or a bonus action, not both", one attack a turn, and what Slow does to spells are said in
the rail and on the player's turn list, and nobody enforces them. Slow's 40-foot cube is not checked. "Run it"
does not know what slowing is worth. A Dexterity save rolled from the player's own sheet leaves out the −2. A
balor's Lightning Blade and the 2014 dretch's cloud are still read out.

Gates: `src/fightHampers.test.ts` and `scratchpad/run214.mjs`, which covers this section and the next.

## 214. Answering with fire

**A warlock who is hurt is asked whether to answer with Hellish Rebuke.** The question comes on their phone or
on the DM's screen, the way Shield's does, once the damage is in. It names who hurt them and offers each slot
that could pay. It is not asked of somebody who has used their reaction, has been slowed, cannot act, cannot see
the attacker, or is more than 60 feet away.

**A Counterspell can be countered.** When a player tries to stop a mage's spell, a mage with a Counterspell of
its own may stop theirs, and the first spell lands. It goes one deep: nobody is asked about the third. In 2024
the caster whose spell was stopped keeps the slot, and that includes a stopped Counterspell.

An opportunity attack or a readied one now spends its reaction before the dice, so being hurt back partway
through does not find the reaction still there.

**A monster's spell on a recharge is cast from its menu.** The browser run found this one. The 2024 stone golem
casts Slow as a bonus action on a recharge of 5 or 6, and the menu only wrote a line in the log, though §213 said
both golems were covered. It now casts, spends the charge, and offers the recharge roll after. The 2024 drider,
ice devil and vampire gain the same. A pit fiend casts Fireball twice in one go, so its ability stays a log line.
"Run it" does not pick any of them.

A review of §213 and §214 found two bugs, both fixed. A mage that countered a rebuke in the middle of somebody's
walk still made its own opportunity attack, with the reaction it had just spent. A monster killed by a rebuke
between two swings of its Multiattack still had the second one to aim.

Two older faults came up at the same time. "End the fight" left short effects running, so a breath's last round of
slowness was waiting in the next fight. It now ends whatever is timed at ten rounds or less, and leaves
concentration, curses and anything longer alone. The card beside the map showed a character's armor class from
their sheet, so a slowed warlock read 12 while being hit at 10. It now shows the number an attack has to beat.

The licensed data does not print the trigger of Hellish Rebuke, or of 2014's Counterspell. Those two are from
memory and not checked against a source.

Not done. Damage from ground, guardians, a poison that comes round, or a pact smite does not raise the question.
A volley raises it once, at the end. A monster with Hellish Rebuke in its stat block is not asked, a rebuke
cannot itself be rebuked, and a tiefling's free casting is not counted. The 2024 limit of one slot a turn and the
2014 limit on bonus action spells are not enforced anywhere. Riposte and throwing back a deflected missile still
wait.

Gates: `scratchpad/run214.mjs`, a 2014 table with the warlock on a phone and a 2024 one on a desktop, and
`TableTab.walks.test.tsx` for what the review found.

## 215. The roadmap, rewritten

The roadmap had grown to 779 lines, and nearly all of them described finished work.
Every item under the virtual tabletop was ticked, so the plan no longer pointed at
the goal. `ROADMAP.md` now holds open work only, led by the tabletop.

The tabletop list came from searching the code for ten or so things TaleSpire and its
kind offer. Two stale claims went as well: that the 2024 feats and backgrounds were
blocked on reaching Open5e (§50 checked them), and that the app's own classes were
parked (§58 built them).

What follows is the finished part of the old plan as it stood, with its own numbers. A
code comment that says "ROADMAP §9" means the ninth part below.

Gates: none. No code changed.

### 1. 5e core mechanics — `[~]` **not complete, and cannot be ticked yet**

The one section that matters, and the one that stays open. Grappling,
shoving, cover and surprise are not features deserving a heading each; they
are *basic mechanics*, and the only honest question is whether the set is
finished. **It is not.** This section is done when the "still missing" list
below is empty or every line on it is a recorded decision.

**Modelled and enforced** — the fight runs these rather than mentioning
them: the action economy; movement as a spent budget with difficult ground
and opportunity attacks; advantage/disadvantage as one non-stacking rule;
cover at both degrees; grapple, shove and trip with the escape and the
drag; light, darkness, darkvision and the magical darkness it cannot beat;
surprise; the fifteen conditions, with the six that stop movement actually
stopping it; concentration checks with real DCs; death saves; damage through resistances; areas of effect
that bite; reactions; stealth, fog and activation; elevation, falling and
high ground; rests, hit dice and every class resource.

**Still missing, each with its reason** — this is the list that keeps the
box unticked. Surveyed against both SRDs on 2026-08-09; every line below was
checked in the code, not recalled.

- `[x]` **2024 exhaustion** — done in §51. `engine/exhaustion.ts` answers
  the whole question per edition, and all four consumers read it: the
  sheet's effect list, the movement budget, the advantage engine and the
  attack roll.
- `[x]` **2024 condition text** — done in §60. `Condition` gained
  `summaryIn2024`, and `conditionText(condition, ruleset)` is the only way
  any screen reads one, so the sheet, the play card and the Table all answer
  per edition. Eight of the fourteen carry a 2024 line; the six without one
  are a claim rather than an omission, and `srdAudit.test.ts` checks each
  written line against the clause in SRD 5.2 it rests on.

  Two things found on the way, both recorded rather than quietly folded in:
  the fixture diff that says "all fourteen changed" is measuring 2024's new
  *prose format*, not its rules - read rather than diffed, five rules moved;
  and `TableTab`'s `rulesetOf` defaulted a monster to `'2014'`, which is the
  same defect one layer down but **mechanical** - a 2024 table's monsters
  were running the 2014 exhaustion ladder. Fixed here because leaving a
  known wrong rule in place to keep a section's scope tidy is not a trade
  worth making.
- `[x]` **Darkvision, wired from every source** — done in §63. It had one
  source (a species trait) and read the range out of that trait's *display
  name*, which §61 flagged and could only afford to pin. Now every record
  that grants a sense carries a `SightGrant` - species, class and subclass
  features, invocations, feats and worn items - and `engine/senses.ts`
  resolves them, including the "60 feet, or 60 further if you already have
  it" rule that Goggles of Night and Umbral Sight both use and that a
  best-wins resolver gets wrong in both directions.

  **Magical darkness** came with it: a fourth light level that nonmagical
  light cannot lift and darkvision cannot see through, placeable on the map
  and carried on a held object the way the spell is actually cast. Devil's
  Sight is the one thing that beats it, and it beats it *generically* - the
  engine reads a field, so a feat that says otherwise is a line of data.

  Four things recorded rather than guessed, each an absence that is a claim:
  three of the seven subclass features mentioning darkvision actually grant
  it (the rest cast it for ki, summon it, or offer it as one option of
  several); a monster's devil's sight has no structured home on a stat block
  and stays the DM's ruling; the 2024 lineage whose trait is "darkvision *or*
  initiative" is recorded as the darkvision half because the build model has
  nowhere to store the choice; and Daylight dispelling a lower-level Darkness
  is a spell-versus-spell interaction the light layer cannot see, so it is
  one click for the DM instead.
- `[x]` **2014 starting wealth** ("ignore the package, roll for gold") —
  done in §62, as the *rule* without the *table*. Checked
  `/api/2014/classes/{id}` first as this line asked: it carries no wealth
  field at all. Nor does the 2014 rule-section index, nor
  `srd-2014-text.json`, nor open5e's Equipment sections. **Starting Wealth
  by Class is Player's Handbook content, not SRD 5.1** — the same call
  §42 made about the DMG's encounter thresholds, reached the same way.

  So the mechanism is built and the number is asked for: a 2014 first-level
  character gets a "forgo the kit and buy your own gear" control, types what
  they rolled or were granted, and the coin lands in the purse with the kit
  cleared. 2024 needs no such control and deliberately does not get one —
  all twelve of its SRD classes print a coin alternative inside the
  equipment choice itself, so it is already a radio button carrying the
  book's own number. A data test pins that split, so an SRD refresh which
  moves it fires rather than quietly making the free-hand path wrong.
- `[x]` **Spell components (V/S/M)** — done in §64, and unlike starting
  wealth this one *is* SRD data: `/api/2014/spells` carries `components` and
  `material` for every spell, so all 319 records were generated from the
  fixture and are diffed by `srdAudit.test.ts` on every run rather than
  typed by hand. Distribution: 174 V/S/M, 105 V/S, 26 V, 7 M/V, 4 S, 3 M/S;
  184 carry material text.

  Three rules a tool can actually check, in `engine/components.ts`: a verbal
  component needs a voice (Silence is now a zone that carries `silences`, and
  the battle tray disables the spell and says why); a somatic one needs a
  free hand, which War Caster and nothing else answers; a material one needs
  a hand too, and the SRD says the *same* hand serves both, which is why one
  free hand clears both blocks. Subtle Spell removes V and S outright. The
  Builder's review counts the spells a full pair of hands is costing you, the
  sheet prints the "V, S, M" line, and a costly-material check and the
  holy-symbol-on-a-shield question are stated rather than ruled on.

  The twenty-five spells the app carries that SRD 5.1 does not have no
  components recorded, and the engine leaves the rule *unapplied* for them
  rather than guessing "none" — the same refusal the light and sight models
  make. A test pins that count so it cannot drift.
- `[x]` **Jumping, climbing, swimming, crawling as movement costs** — done in
  §65, and verified against SRD 5.1 `rule-sections/movement` and
  `movement-and-position` rather than written from memory: climbing and
  swimming cost 1 extra foot per foot (2 in difficult terrain) unless you
  have the speed; crawling costs 1 extra always; standing from prone costs
  half your speed; a long jump is your Strength *score* in feet and a high
  jump is 3 + your modifier, halved from standing.

  `engine/movement.ts` owns the arithmetic and `MoveGrant` puts the sources
  on the records — species traits, class and subclass features, feats,
  invocations and worn items, the same shape §63 gave sight. The walk charges
  it: water became swimmable ground rather than plain difficult ground so a
  swim speed is worth something, **going up an elevation step became a
  climb** (elevation had been on the map since §26.2 and cost nothing to
  gain, so high ground was free), and a prone token crawls. Standing up is a
  command in the battle tray that spends the feet, which is what finally
  makes a Trip worth an action.

  The sheet prints the jump distances and the Builder's Speed figure explains
  them. Two absences are recorded rather than fixed: Bestial Soul and
  Revelation in Flesh each offer a movement mode as a *choice* the build
  model has nowhere to store, the same shape as §63's four darkvision
  features. SRD 5.2 moves these rules to a Rules Glossary neither licensed
  feed carries, so the 2024 numbers are unverified; what is verified there is
  that difficult terrain is unchanged and that all four remain ordinary
  movement.
- `[x]` **Spells and breath weapons resolve** — §166, and what it left: conditions on
  a hit and on a monster's save (§200), by hit points and on standing ground, and
  Fear's second save (§201), damage that comes later, Sculpt Spells, Empowered
  Evocation and legendary saves (§202), Shield, Uncanny Dodge and Parry (§204),
  monsters' own spells and Counterspell from both sides (§205), "Run it" casting them (§206) and breathing (§207), breaking out of a Web, an Entangle or the Tentacles (§208), a spider's web shot, torn and cut (§209), poison and fire that come round each turn (§210), a monk's deflecting and Defensive Duelist (§211), two castings of one spell and Natural Recovery's slots (§212), Slow and whatever else a failed save takes away (§213), Hellish Rebuke and a counter to a Counterspell (§214), and which cantrip Agonizing Blast is for (§198).
- `[–]` **Four rules ruled out on purpose** — mounted and underwater combat,
  chases, and massive damage. Listed once, under **Decisions on record**;
  they count toward "every line is a recorded decision" rather than toward
  work left.
- `[–]` **Suffocation, lifestyle expenses and downtime** — absent, and
  deliberately: none of them happen in a fight or on a character sheet, which
  is what this app is. Recorded here so the next survey stops finding them.

**Checked and already done** — kept so the same items are not "found"
again, which has now happened twice: concentration DCs, death saves,
temporary hit points, level-20 capstones (all thirteen classes have one;
the Paladin's is the Oath's, which is where 5e puts it), falling, Ready,
sneak attack / divine smite / rage in the damage model, attunement,
encumbrance with the variant thresholds, and the frightened movement
clause.

### 11. The 2024 import — `[~]` **monsters, spells and class features done**

Surveyed 2026-12-23: dnd5eapi's 2024 namespace, which had three monsters and no
spells in August, now has 341 and 339, plus class levels and 232 features.
Everything here that said "no licensed source" about those was true when it was
written and is not now.

- `[x]` **The SRD 5.2 bestiary** — §164.
- `[x]` **2024 spells** — §165. Eighteen spells the app carries are outside SRD
  5.2 and keep their 2014 entries; there is no licensed source for the rest.
- `[x]` **2024 class features and Wild Shape** — §168.
- `[x]` **Features that are text and could be numbers** — §169.
- `[x]` **Small limited uses** — §169.
- `[x]` **What those features do in play** — §182: Innate Sorcery, Primal
  Knowledge and Tireless.
- `[x]` **Rage in a fight, both editions** — §183.
- `[x]` **Invocations and subclass spells, checked** — §184.
- `[x]` **Eldritch Smite and Lifedrinker in a fight** — §185.
- `[x]` **The flow of a fight, and the Builder on a phone** — §186.
- `[x]` **Whether a monster has acted** — §197.
- `[x]` **Eldritch Mind, Frenzy and Agonizing Blast** — §198.
- `[x]` **The Circle of the Land's spells** — §199.

### 12. The virtual tabletop — `[~]` **the goal; most of it is in**

A complete tabletop a remote group can play on, in the spirit of TaleSpire.

- `[x]` **The shared board** — §170.
- `[x]` **A real 3D board** — §171.
- `[x]` **A building kit** — §175: furniture, floors, stairs, building in 3D, and
  a picture as the ground.
- `[x]` **More than one floor** — §178.
- `[x]` **A picture for each floor** — §179.
- `[x]` **Attacks, spells and ending the turn from the seat** — §173.
- `[x]` **The rest of a turn from the seat** — §176: spells on the ground, Extra
  Attack, and Dash, Dodge, Hide, Help and the others.
- `[x]` **The last of a seat's turn** — §180: grapples and shoves, potions, and
  spells on "each creature you choose".
- `[x]` **Table feel** — §172: pings, chat, shared dice and ambient sound.
- `[x]` **Whispers that are private on the wire** — §181.
- `[x]` **A table that keeps itself** — §174, on the Node relay.
- `[x]` **Keeping the rest of it** — §177: campaigns, saved dungeons and fights,
  house rules and map pictures.
- `[x]` **Keeping on the Worker** — §192.
- `[x]` **The rest of who may write what** — §188: a seat sends what its player did, and the
  DM's screen makes it to the character as they stand or says why not.
- `[x]` **A mark made while the DM's page reloads, and who is asking** — §193.
- `[x]` **Who is the DM** — §203: a phone knows its DM's device and asks before it follows another.
- `[x]` **A potion drunk from the seat's own card** — §194.
- `[x]` **Scenes that keep** — §189: several maps to a table, each left as it was, a fight half
  way through included, and the party taken from one to another.
- `[x]` **Ways out on the map** — §190: a square that leads to another scene, for the party to
  leave by and come back by.
- `[x]` **Shared journals and handouts** — §191: letters, quests, people and places, given to the
  party when the DM says, and lines of the players' own.
- `[x]` **Reactions from a seat** — §196: the opportunity attack and the readied one.
- `[x]` **A long spell list on a phone** — §195.

### 2. Data provenance — `[x]` **done, and it does not mean what a tick usually means**

All three tables now have a source and a check. The tick is real; what it
certifies is narrower than "the tables are right", and the difference is the
honest part of this item.

- `[x]` **The 2014 class feature table** — §46. Found eight missing features
  and a Barbarian ladder a 2024 character was getting on top of its
  replacement.
- `[x]` **Feats, epic boons included** — §50. Found **Boon of the Night
  Spirit** missing: the app had nine boons where the SRD prints seven, and
  being longer than the source hid being incomplete.
- `[x]` **Backgrounds** — §50. All four SRD rows already agreed on abilities,
  Origin feat and skills.

**What the tick does not cover.** The SRD carries 17 feats and 4 backgrounds
under 2024, 1 and 1 under 2014. The app ships 70 and 16. So fifty-four feats
and twelve backgrounds are 2024 PHB content with **no licensed source** — the
same position as the ~108 non-SRD subclasses. They are labelled in the
Builder by their source badge and counted by a pinned coverage assertion;
they are not, and cannot be, verified. See **Provenance**.

### 3. Small and optional — `[x]` **both done in §82**

- `[x]` **"Roll 4d6, drop the lowest"** for ability scores. `rollAbilityScores`
  seats the six by class priority, the way the standard array already did,
  and prints the dice it rolled underneath - the question a table asks next.
  The rng is a parameter, so the tests assert dice rather than ranges.
- `[x]` **Appearance fields** (age, height, weight, eyes, skin, hair). The
  hedge here - that the portrait made them redundant - did not survive
  contact: a portrait shows a face, and "how tall is he" is asked about a
  person standing next to a door. All six are free text, because the box
  holds `6'2"` as readily as a number. Full account in `docs/HISTORY.md` §82.

### 4. The app's own content — done

Section 9 argued that the missing published content cannot be added and that
**different** content covering the same ground can. Sections 53 and 56 built
both halves.

- `[x]` **9.2 The originals switch** (§53, §56). Built, gated across all six
  catalogues, and - as of §56 - actually reachable: §53 never called
  `loadOriginals()` at boot, so the setting existed and could not be turned
  on. There is a control on the menu now.
- `[x]` **9.3 Original subclasses** (§56). Nineteen of them, sized by the
  roster rather than by a round number: the 2014 spread was 4-14, and the
  additions raise the floor to nine while keeping the 2024 roster flat.
- `[x]` **9.4 Original classes** (§58). Four - the **Reckoner** (the
  Warlock's short-rest clock), the **Harrier** (Favored Enemy named in play),
  the **Marshal** (the non-magical commander 5e never replaced) and the
  **Adept** (psionics as a chassis rather than a subclass) - each with nine
  subclasses under 2014 and five under 2024, so §56's floors hold with
  seventeen classes on the table. `forge/balance.test.ts` measures the
  published band at run time and fails any of the four that falls outside it,
  or that tops it.
- `[x]` **9.5 Original feats** (§59.3). Eight, each naming a hole the printed
  list leaves - no feat improves healing, none helps an ally's saving throw,
  none gives you a second reaction, none rewards standing still. Sized against
  the published catalogue's own spread by `forge/feats.test.ts`.

### 5. The look — `[x]` **two views: the plan, and the 3D board**

- `[x]` **The retro Tactical view** (§66, §67, §80) — taken out in §187. The 3D board
  (§171) does its job, and every change to the map was being made three times.

### 6. The networked table — `[~]` **the spine is built; what is open is what makes it a product**

§92-§96 built the whole spine in five sections: seats and intents (the
DM's device *is* the table; a player proposes, never writes), the
phone-sized seat screen, the transport interface with BroadcastChannel
proving the protocol, the relay (a Node room for the laptop at the table,
a Cloudflare Worker for the cloud), and the Jackbox join with the table's
roster in its own store so a synced fight never touches the characters a
phone built for itself. Open, each sized:

- `[x]` **The dead spot** — done in §97. The wire keeps a player's own
  `sit` and `play` marks when the socket is down and re-says them after
  the reconnect's hello, so the host's rejoin broadcast cannot undo what
  a player marked; the seat shows the line's status instead of silently
  eating taps. Ops stay dropped - §95's decision, kept on purpose - and
  the strip says to queue the plan again.
- `[x]` **A spell is not `other`** — done in §98. `cast` is an
  IntentKind; the plan names the spell from the caster's own castable
  list, target optional, in both composers, and only casters are offered
  it. "Run it" deliberately does *not* run a cast: a cast is a resource
  choice the plan does not carry (which slot, upcast, pact or grid), and
  §92's rule is that a plan can never do what a click could not — there
  is no one click that casts. The slot rides the note; the DM runs it
  with the pips beside the plan.
- `[x]` **The DM check-call** — §141, the last piece of §138's design
  handoff and the only one that touched the wire rather than a screen.
  The DM names a skill; every seated phone lights that row and says
  whether to raise a hand. One way on purpose: the answer is a hand in
  the room, which keeps §92's authority rule whole instead of carving a
  roll button into the seat.
- `[x]` **A relay to point at** — deployed 2026-08-20, and verified: the
  worker answers 426 to a plain request, which is a websocket room saying
  hello. `wss://forge-fate-relay.phatbanana.workers.dev`, pinned in
  relay/README.md, free tier (hard caps, no billing), deployed by
  `scratchpad/setup-relay.sh`'s path. Redeploys stay `wrangler deploy` by
  hand - a 45-line worker that changes once a year does not need CI.
- `[x]` **What the relay refuses** — §135, deployed 2026-08-22 (version
  `63f6dd34`) and verified live by `scratchpad/check117.mjs`, which now
  covers all three limits rather than isolation alone: a malformed code
  answers 400 where it used to answer 426, a full room turns the
  thirteenth socket away, and an oversized frame is dropped while the
  socket carrying it survives. No auth, deliberately - the room code is
  the whole secret, and a second one would be a second thing to carry.

### 8. The battle screen's shape — `[~]` **the peels and the union done, the core left fused**

An architecture review (2026-08-20) surveyed the 7,500-line battle
screen. What was worth doing, and what was not:

- `[x]` **Hit points, promoted to a module** — §106. The two-store rule
  is `hitPoints.ts` now, three pure functions with the write side
  returning a roster rather than calling a setter. The call sites kept
  their names as closures, so all 117 uses were untouched.
- `[x]` **The forecast, peeled** — §107. Expectation, balance dial and
  distribution, with the simulation state and its expiry rule, behind
  three props.
- `[x]` **The other four peels** — §108: the encounter library, the
  table panel, group saves and the fallen. The debrief was on this list
  and stayed: it reads six derived values from the middle of the fight
  (objective, delve, ward, rounds, tally), so peeling it would trade a
  fused region for a prop list as wide as the panel is tall.
- `[x]` **Folding the tool states into one union** — done in §137, and
  recorded as ADR-0001. It was decided against in §107 because the six
  tools were not mutually exclusive: Escape is a priority stack, and
  holding a placement under an aim was a real state. §134 made
  one-tool-at-a-time the rule, which is what made the union honest rather
  than a behaviour change in disguise. Seven `useState` calls are one;
  `aimFrom` folded into the zone member it depends on.
- `[–]` **Splitting the entangled core** (map stage, cockpit, field) —
  each reads 8+ pieces of state and writes handlers defined in the
  resolution regions. Cutting there moves complexity rather than
  concentrating it.

### 9. The fight, lifted out of the component — `[x]` **done, §110-§116**

The battle screen was 7,081 lines and **half of it is not a screen**. After
§106-§108 peeled the panels, what is left before the first panel is 3,620
lines and 113 local helpers that are the *rules of the fight*: sight and
light, the movement budget, pathing, strike resolution, grapple and shove,
zones, hiding, opportunity attacks, defences.

**Why the obvious cut is the wrong one.** Splitting that into more
components fails, and §108 already recorded the shape of the failure:
`strikesInto` is 290 lines and reads **13 sibling helpers** to resolve one
swing — hit points, name, defences, conditions, exhaustion, ruleset,
stance, whether the attacker can see, whether light reaches, the sight
context, the monster table, the build derivations, and the write path. A
5e attack genuinely depends on all of that. Extracted as a component it
becomes a 13-prop interface: one fused region traded for a shallow one.

**What is actually true**, measured with comments stripped: **73 of the
113 helpers are already pure** — no `setState`, no `onChange`, no toast.
They look like component code only because they close over `encounter`,
`roster`, `derived` and `byId` instead of taking them. That is exactly the
shape `hpOf`/`applyHp` were in before §106, and §106 is the proof the
pattern works.

##### The shape

One read-side value threaded through every module, so a call site learns
one thing rather than four:

```ts
export interface FightView {
  encounter: EncounterState;
  roster: Roster;
  monsterById(id: string): Monster | undefined;
  buildOf(rosterId: string): BuildContext | undefined;  // memoised by the caller
}
```

Write-side helpers **return what happened; they do not do it.** The
resolvers currently fire five animation channels (`flashes`, `lunges`,
`walks`, `floats`, `banner`) and toasts from inside the rules, which is
the one thing that would keep them in React. So:

```ts
export interface Resolution {
  roster: Roster;            // the new truth, encounter folded in (§106)
  events: FightEvent[];      // lunge, walk, float, flash, banner, say, log
}
```

The component drains `events` into its setters. That is the seam that
lets a whole attack be tested without a DOM.

##### The order, and it is not negotiable

Taken from the dependency graph — each step depends only on the ones
above it, so no step needs a temporary shim:

1. `[x]` **Combatant facts** — done in §110. `fightFacts.ts`, twelve
   questions, `FightView` proven: the encounter, the roster, a monster
   lookup and a build lookup. Every existing test passed unedited, and
   the twelve names stayed in the screen as closures.
2. `[x]` **Sight and light** — done in §111. `fightSight.ts`, all eight.
   The caching stayed in the component on purpose: the module hands back
   a lookup rather than holding a cache that would outlive its fight.
3. `[x]` **Movement and pathing** — done in §112. `fightMovement.ts`
   holds ten of the eleven and states the order the speed rules apply
   in, which was the thing spread across five modules. `reach` stayed:
   it is the armed tool's readout, not a fact about the fight.
4. `[x]` **Zones** — done in §113. `fightZones.ts`, and the dice became
   a parameter, which is what finally made ground that bites testable.
   The `Resolution` shape was not needed after all: these already
   threaded a roster through and handed one back, so they kept that.
5. `[x]` **Grapple, shove, hide** — done in §114. `fightGrapple.ts`, and
   `fightEvents.ts` with it: the `Resolution` shape earns its keep where
   a shove has to announce a slide as well as write a position.
6. `[x]` **Strike resolution** — done in §115. `fightStrike.ts` holds
   the 290-line resolver, the reach questions and the reaction spend;
   the thin wrappers that fire animations stayed in the screen. Moved by
   scripted substitution rather than retyped, after two near-misses this
   session where a rewritten helper changed a rule.

##### How to do it safely

- **Keep the call sites.** Every step leaves the local name in place as a
  closure over this render's `FightView`, exactly as §106 left `hpOf`,
  `nameOf` and `applyHp`. All ~2,400 tests must pass untouched at every
  step; a step that needs a test edited has changed behaviour and should
  be re-read rather than re-run.
- **Move, never re-type.** §107 caught `balanceWord` being rewritten from
  memory with different bands. Cut and paste; let the compiler complain.
- **One step per commit**, each with its own § and its own gates.
- **Stop when the payoff stops.** Steps 1-4 are worth doing on their own
  merits. Steps 5 and 6 are worth doing when the next fight feature makes
  you open that region anyway — not as a refactor sprint.

**Expected shape at the end:** `TableTab` around 3,500 lines of screen,
six rules modules with direct tests, and the fight testable without a
DOM. **Not expected:** any change to what the app does. If a step
produces a user-visible difference, it is a bug in the step.

### 10. The second architecture review — `[x]` **done, §119-§131**

A review on 2026-08-22, scoped deliberately to what the first one never
looked at: the character-building half (`BuilderTab` at 2,985 lines,
`CharacterSheet` at 1,686), the nine `fight*` modules §110-§116 had just
carved out, and the two files nobody had touched — `App.tsx` and
`encounter.ts`. Eight candidates, all taken.

**Two were defects the table could see**, and both were the same shape: a
fact the engine had already derived, re-derived at the point of display.

- `[x]` **The versatile grip** — §119. Five screens asked the weapon
  again with half the question, so a longsword beside a shield printed
  and *rolled* `1d10` against a damage curve built on `1d8`.
- `[x]` **The proficiency default** — §127. A `ruleset = '2014'` default
  meant the Builder's Defenses panel and the armour class under it
  disagreed for a 2024 Cleric with a heavy-armour domain. The parameter
  is required now, so the omission cannot recur.

**Six were deepenings**, each collapsing a chain or a duplication:

- `[x]` **`sheetOf`** — §120. The join of `BuildContext` and `PlayState`,
  which four screens each performed by hand.
- `[x]` **`walkPlanFor`** — §121. A four-export ordered protocol the
  caller had to obey; the four had no direct test, which was not a
  coincidence.
- `[x]` **`lightingOf`** — §122. The same shape in `fightSight`, whose
  nine exports had nine single callers.
- `[x]` **`sections.ts`** — §123. The Builder's rail step, as a type that
  crosses the seam instead of a `string` and a cast.
- `[x]` **`useStored`** — §124. Three hand-written storage pairs, two
  hardened and one not; the hydrate is the only way in now.
- `[x]` **`src/test/fight.ts`** — §125. Six copies of the `FightView`
  test builder.
- `[x]` **`monsterInstance.ts` / `encounterLights.ts`** — §126.
  `encounter.ts` 1,059 lines and 47 exports down to 695 and 26.

**Four questions the review raised were then decided**, §132-§135: which
roster a swing reads hit points from (the one the write is building), what
credits a wall of fire's damage in the debrief (the room, and outside a
running fight too), whether two tools can be armed at once (no), and what
the relay refuses (a code that is not shaped like one, a thirteenth
socket, an oversized frame).

**And a housekeeping pass**, §128-§131: three copies of the saving-throw
rule and eight of the hit-point pair made one, seven over-exported `dpr`
helpers made private with the six deliberate ones documented, two exports
that existed only for a test removed, feat *names* on the printed sheet,
and one `signed()` instead of seven.

**The gate itself was broken.** `npx tsc --noEmit` type-checks nothing in
this repo — the root `tsconfig.json` is a solution file with
`"files": []` — and reported green over 213 broken tests during §121. The
real check is `tsc -b`, now also `npm run typecheck`. See §121.

**What was looked at and left**, each with the reason in its section:

- `[–]` **The `App.tsx` session binding** — ~90 lines of React glue over
  `tableSession`, which already owns the protocol. Lifting it relocates
  complexity rather than concentrating it. §124.
- `[–]` **The undo keydown effect's missing dependency array** — it is
  what keeps `stepBack`/`stepForward` fresh; the ref indirection that
  would let it bind once buys nothing observable. §124.
- `[–]` **Splitting `EncounterState`** — still 23 fields, ~15 owned by a
  module that imports the type back. Twenty-five importers and no obvious
  seam; doing it badly is worse than leaving it. §126.
- `[–]` **The Builder's section-to-panel and section-to-rail relations** —
  still JSX nesting and five conditionals. One component's own layout, no
  second reader. §123.

### 7. Housekeeping a fresh clone found — `[x]` **done in §99**

- `[x]` A `.gitattributes` — `* text=auto eol=lf`, ending the phantom
  snapshot modification every Windows clone woke up to.
- `[x]` The scratchpad probes documented in `docs/development.md`,
  per-machine Chromium path and all; and "Which screens" updated - it
  still called phones out of scope, which §93's seat made untrue.

### Dungeon furniture: hidden rooms, locked doors, traps — `[x]` **built in §81**

Asked for alongside §73/§74 and held back because each needed a *reveal*
decision the map did not have to make: the battle screen is one screen both
sides look at, so "the players cannot see this yet" has to mean something
concrete. §81 answered all three and shipped them.

- `[x]` **Locked doors** — `Door.locked`; the Door tool cycles door → locked
  → none (`toggleDoor` became `cycleDoor`), and the map draws a bar. Purely
  informational at the table, as designed: the pick or the break is a ruling
  with a DC the DM sets, and this app declines to invent it.

- `[x]` **Hidden rooms** — `Room.hidden`, plus `revealed` on the *fight*.
  `seen()` removes a secret room from the architecture outright, taking its
  doors and traps with it, so both renderers, `groundCells`, the sight model,
  the pathing and the deployment agree without any of them learning the rule.
  The DM reveals from the Field drawer; the saved dungeon goes on hiding it,
  which is what makes a map reusable.

- `[x]` **Traps** — architecture-owned, on the layout, invisible until sprung,
  fired from the same walk-settlement hook §23's zones use. **One deliberate
  departure from this sketch:** a sprung trap does not become a zone. A zone
  needs effects, effects need damage, and there is no licensed trap table to
  read one out of — so the trap carries the DM's own words and springing
  announces them. Same call as lair actions and starting wealth.

Full account in `docs/HISTORY.md` §81.

## 216. Pictures on tokens

**A token with a picture shows it.** A character's portrait used to appear on the DM's
3D board and in the turn order and nowhere else. It is now on the flat map and on every
phone as well. A token with a picture is a disc with a ring in its usual color and its
letters small at the bottom. One without a picture keeps the shape it had.

**A monster can have a picture.** The DM adds it from the stat block, at the table or in
the bestiary, and it goes to every monster of that kind. It stays on the DM's device, in
`src/faces.ts`, beside the map pictures and shrunk the way they are. Copying a monster
in the bestiary copies its picture, and a kept table carries it to another device.

**A phone gets a picture when its player can see the token.** Each one goes once, as a
128 pixel JPEG under a random name, so neither the name nor the timing tells a player
what is coming. A phone checks that what arrived is a small picture before drawing it.
The relay did not change.

The browser run found that giving a monster a picture did not reach the phones until
something else in the fight moved. The players' view now goes out again when a picture
changes.

Three smaller repairs came with it. The bloodied and hiding styles on the flat map were
written for circles, and monsters have not been circles since §149, so no monster ever
showed either. A picture with a clear background used to turn black when it was shrunk,
and now gets paper behind it. And the talk panel loads after the first paint, which
had gone 0.9 kB over its limit and is now 1260.4 kB of 1269.5.

Not done. A picture belongs to a kind of monster, so a boss who should look different
needs a copy in the bestiary. A bestiary saved to a file does not carry its pictures. A
player reading the kept table while the DM is away sees tokens without them.

Gates: `tsc -b` and `oxlint` clean, 4,092 tests, build inside its limit, and
`scratchpad/run216.mjs`, which passes 20 checks across a DM's screen and a phone.

## 217. Dice thrown across the 3D board

**Table dice land on the board.** A shared roll used to be drawn on a card at the top of
the screen. With the 3D board open, the dice are now thrown across it, bounce, and stop
with the rolled number up. The card keeps the name and the total. The throw comes from
the roll's id, so it has the same tumble on every screen, and each screen throws towards
its own camera. A secret roll is dark dice on the DM's board and is still never sent.

**They can always be read.** The dice are drawn over the finished board, so no wall or
ogre stands in front of a number, and they are the same size however far out the camera
is. A die on a table shows its top, which from a low camera is hard to read, so the
rolled face tips towards the eye. It tips far enough that no other face looks more like
the answer. A four-sided die has no top, so its number is on the side facing you.

**They land where the board is clear.** The DM's drawers lie across the board. The dice
go to the middle of the widest part with nothing over it. If there is no such part, or
a phone has scrolled the board away, the card draws the dice as it did before. The flat
map does too. `src/diceThrow.ts` has the throw, `src/diceLanding.ts` the landing place
and `src/board3d/dice.ts` the drawing.

The first pictures showed holes in half the faces of the ten-sided die. Their corners
ran the wrong way round, which the flat drawing never minded. The test for it now
checks the direction.

**The test limit is in the config now.** §216 did not deploy at first. One battle test
took over five seconds on GitHub's machine, which is the default limit, and the local
runs had been passing a longer one by hand. Both now use 30 seconds.

Not done. Attack rolls, saves and rolls from a player's own sheet are still words. Past
eight dice the card says how many more there were.

Gates: `tsc -b` and `oxlint` clean, 4,105 tests, build inside its limit, and
`scratchpad/run217.mjs`, which passes 24 checks with a phone and a desktop. The numbers
on the dice in its pictures were compared by eye with the rolls that were sent.

## 218. A map for each player

**The party can split up.** The fog used to lift for everybody at once, so a rogue
scouting ahead drew the map for the friends who stayed at the door. The DM can now tick
"Each player has their own map" beside the fog. Each phone then shows the ground that
character has seen, the monsters and friends in their sight, and a turn order that names
nobody else. It is off unless the DM asks for it.

**They can compare maps.** A button beside the tick gives every character what the party
has found between them.

**The table keeps to it as well.** On a character's turn, what they may target and where
they may put a spell go by their own sight. A walk goes by ground they know. A player
cannot point at a square they have not found, and does not see a friend's ring on one.

**Each character's map is kept from the first step in the fog**, whether or not the tick
is on, so a DM can turn it on when the party splits. A game saved before this starts
everybody from the party's map. `src/squares.ts` keeps the maps, and `ownBoard` in
`src/playersView.ts` cuts the board down to one character by the rules that made the
party's.

**Undo works in the fog.** What the fog writes down by itself used to be a step of its
own. Undo took that back, the fog wrote it again, and the move before it could not be
undone. It is now part of the move.

Not done. The relay sends one message to every phone, so each phone still receives the
whole party's ground and picks out its own share. Somebody reading their phone's memory
could find what a friend has seen, but none of the DM's secrets. The DM's own screen
shows the party's sight, with no way to look through one character's eyes.

Gates: `tsc -b` and `oxlint` clean, 4,114 tests, build inside its limit, and
`scratchpad/run218.mjs`, which passes 24 checks with two players on phones and two on
desktops.

## 219. Maps from other tools

**A map drawn elsewhere arrives whole.** The picture chooser in the dungeon workshop now
takes Universal VTT files, which Dungeondraft and others write. The picture goes under the
grid, and the file's walls, doors and lights go on it. One undo takes all of it back. On a
map with floors it goes on the floor being shown, and rooms drawn by hand stay.

**Walls on the lines between squares.** Rock used to fill a square, and these files have
walls with no thickness. `src/engine/edges.ts` adds walls and doors that stand between two
squares. They stop sight, steps, reach and cover on the plan, on the 3D board, on the
phones, and for monsters choosing where to go. **Thin wall** draws them by hand: one drag
makes a wall, the same drag again a door, and a third takes it away.

**Slanted walls become steps.** A side is walled when a wall in the file crosses the line
between the middles of its two squares. Any wall that closes a room in the file therefore
closes it here, at any angle. A test walks out from the middle of a diamond to check.

**The DM opens and shuts doors in the fight**, with a tool in the Field drawer that shows
when the map has any. The players' maps follow at once.

**Lights belong to the map now.** They are saved with it. Loading a dungeon puts out the
standing lights of the last place and lights its own. It used to leave the old ones burning
where they stood. A torch somebody carries still comes along.

**Monsters no longer plan shots through walls.** The planner checked distance and not sight.
This changes older maps too: a goblin archer behind rock now moves to where it can see.

The format has no official specification that I could find. This follows two programs that
read or write it, https://github.com/moo-man/FVTT-DD-Import and
https://github.com/arrowedisgaming/uvtt-exporter. It has been tested on files made for the
tests, and not yet on one saved by Dungeondraft itself.

Not done. Players cannot open doors themselves. A door the file marks as not closed may be
a window, and comes in as an open door. Furniture outlines are left out, and the note after
an import says so. A light has one radius in the file, so half is bright and half dim. Light
still passes through walls, as it always has here, though sight does not. The DM has to set
the fight's light to dark for the lights to matter. A door the party has found shows on the
players' map as it is now, even when nobody is there to see it swing. Two doors beside one
square open together.

Gates: `tsc -b` and `oxlint` clean, 4,150 tests, build inside its limit, and
`scratchpad/run219.mjs`, which passes 15 checks in the workshop, on a phone and on a desktop.

## 220. Doors players open themselves

**A button beside the door.** A player standing next to a door in a thin wall gets **Open
the door** or **Shut the door** on their own device. With two doors in reach the buttons
say which way each one is. The DM's device checks the ask and swings the door, and the log
says who did it.

**What it costs.** Before a fight, nothing. On a turn the first is free, the second takes
the action, and after that there is no button. The button says which it will be. This is
the free object interaction of 5.1, and 2024 has the same rule and calls the action
Utilize. I confirmed the wording only from forum posts that quote it, not from an SRD page.

**Locked doors.** The Field drawer has a second tool, **Lock doors**. A locked door is filled
in on the DM's plan. Players are not shown the lock: the button is there, and pressing it says
"It is locked." and costs nothing. Locking writes no line in the log, since players read it. The
DM can still open a locked door, which takes the lock off.

The first run of the probe found that the door was dropped between the player's device and
the DM's, so every press was read as a walk to where they already stood. The unit tests had all
gone round that step. `src/sync.test.ts` covers it now.

Not done. Nobody can pick a lock or force a door here: the DM unlocks it when the roll is good.
A Thief's Fast Hands does not pay for a second door. Drawing a weapon or picking something
up does not use the free one. The square doors of a generated dungeon stay as they were,
always passable. Monsters do not open doors. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,156 tests, build inside its limit, and
`scratchpad/run220.mjs`, which passes 22 checks on a phone and on a desktop.

## 221. A first game

**An evening, ready to run.** A new tab, **A first game**, holds *The Bell Under the Mill*, a
short adventure written for this app. It is for a DM who has never run one and players who
have never played. Three fights, and two of them can be talked out of. **Set the table**
puts both maps, the monsters, the characters and the journal where they belong, in 2014 or
2024 rules. A fight already on the table is set aside with the other scenes.

**Who plays.** Four ready-made characters, or your own from the roster. Under the button are six
steps for running the evening, then the adventure, with the words to read aloud in boxes. It
prints. Somebody opening the app for the first time is offered it beside the other two
ways to start, and choosing it clears the example fighter, who would have been a fifth
character in the party.

**Two faults in the 2024 rules, found by building the characters.** The Builder refused every 2024 fighting
style. And a 2024 dwarf did not get Dwarven Toughness, which is one more hit point a level.
Both are fixed. A 2024 dwarf already saved in the app will show more hit points than before.

Not done. The miller has no token, because he stays behind his door until the hall is clear.
The battle screen does not fit a phone held upright, so the guide asks for a laptop or a
tablet. Turned sideways, a phone gives the map a strip about 90 pixels high. Nobody has run
the adventure with people yet, and no second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,182 tests, build inside its limit, and
`scratchpad/run221.mjs`, which passes 14 checks on a phone and on a desktop.

## 222. Builds from TaleSpire

**Paste a slab.** People share TaleSpire builds as text. The Dungeons tab has a box for it. The build
takes the place of the floor on screen, and one undo brings that back. One TaleSpire unit is one
square. `src/slabText.ts` reads the text and `src/slab.ts` makes a map of it.

**A slab does not say what its pieces are.** It gives each one an id, a place and a turn. The names and
sizes are in an `index.json` in every TaleSpire install, and I found no published copy. So there are two ways in.

- With your own `index.json`, chosen once and kept on the device, walls, doors, stairs, furniture and lights
  are known by name. Upper floors come in, joined by their stairs.
- Without it, only the places are left to go by. Tiles snap to half squares and props hardly ever do. A
  wall is half a square deep, so it sits on a half square in one direction, and that direction turns with
  it. That gives the ground, its height and most walls, on one floor. The note says to check them.

**Tested on.** Ten slabs made by other people, for reading and for the second way. The first way has only met
an index made here, because TaleSpire is not installed on this PC. The probe's first pictures showed
three faults that its checks had passed over: the walls of a house of two floors were lost without an index, a
doorstep counted as five feet up, and a table for two squares covered three.

Sources for the format: Bouncyrock's DumbSlabStats and TaleWeaver-Community-AssetPack-Index-Format, and
the citysmith and SlabelFish projects, all on GitHub. No code or file of theirs is in this repo.

Not done. TaleSpire's models and creatures do not come across, and there is no picture. Anything past 64 by 48
squares is cut, and a board shared as several slabs has to be brought in one at a time. The 3D board
puts its own wall round the edge of the build, also when that is a garden. Railings and roofs are left
out. Nothing goes back out to TaleSpire. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,204 tests, build inside its limit, and
`scratchpad/run222.mjs`, which passes 15 checks in the workshop, on a phone and on a desktop.

## 223. TaleSpire builds, read against a real install

**The first way met a real index.** §222 was tested with an `index.json` made here. TaleSpire is now
installed on this PC, so the same ten slabs were read again with its own files, and three things were wrong.

- A wall's place was taken from its box. The box is often bigger than the wall drawn in it, so the wall landed
  a square off. `src/slab.ts` now takes the edge from the model itself.
- Some tiles are a floor and a wall in one. They came in as one or the other, and now come in as both.
- A piece was sorted by its tags before its name, and the tags are loose. The name now goes first.

Pieces the reader could not place fell from 347 to 317 in the slab with the most. Nothing from the install is in this repo.

**A board link is not a slab.** Pasting a `talespire://` link now says that only TaleSpire can open one, and how
to copy a slab instead. The panel links to Tales Tavern, where people share slabs, and says that each build
there has its own licence. The app does not fetch from the site.

Not done. Tents and long walls set at a slant still fill whole squares. Hatches come in as walls, and a few small
props are left out. No second reviewer has looked at this section.

## 224. Bigger maps

**Two new sizes.** Huge is 96 by 72 squares and Giant is 128 by 96, four times the old largest. They work for generated maps, which
may have 40 rooms, and for TaleSpire builds, Universal VTT files and pictures. Both cameras come closer on a
bigger map, so the nearest look is about the same number of squares on every size.

**What had to get faster first.** Working out what five characters see took 2,041 ms on a generated giant map. It now takes
136 ms, because `src/engine/sight.ts` keeps the ground it has worked out and stops a line at the first wall.

**What had to get smaller.** A board with more than 6,000 painted squares is sent packed. The largest message for a
giant build of twelve inns was 64 kB, and the relay's limit is 500 kB.

**A player with an old copy open.** It refuses the two new sizes, and draws a packed board without its painted ground.
Reloading the page fixes both.

Not done. Shown whole on a phone, the tokens on a giant map are a few pixels wide, so a player has to zoom in to
find their own. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,211 tests, build inside its limit, and `scratchpad/run223.mjs`, which passes
14 checks in the workshop, on a phone and on a desktop.

## 225. Faster, and measured

`scratchpad/run225.mjs` times how long the app is busy after each thing a hand does. These are milliseconds of
main thread a step, before and after, in the minified build on a desktop. The phone rows run at a quarter of the speed.
Giant means 128 by 96 with every square painted, 17 combatants and fog.

| | medium before | after | giant before | after |
| --- | ---: | ---: | ---: | ---: |
| Open the table | 217 | 182 | 1,064 | 255 |
| Hover a square | 1.9 | 1.2 | 19 | 1.4 |
| Pan | 5.9 | 3.0 | 67 | 3.0 |
| Pick somebody | 15 | 7.6 | 207 | 11 |
| End a turn | 64 | 23 | 707 | 39 |
| Undo | 67 | 27 | 730 | 37 |
| End a turn, 3D | 57 | 22 | 567 | 32 |
| Phone: sit down | 393 | 304 | 1,404 | 356 |
| Phone: zoom | 60 | 34 | 292 | 36 |
| Phone: hear a turn end | 73 | 44 | 330 | 55 |
| Workshop: open a map | | | 545 | 17 |
| Workshop: hover with a brush | | | 50 | 1.5 |
| Workshop: paint | | | 76 | 12 |

**The map was one element a square.** A painted giant map was tens of thousands of SVG elements, and React compared
all of them on every mouse move. `src/components/mapGround.tsx` now draws one path for each kind of ground, height, gloom and
fog, with the marks as a repeating tile. Each layer is drawn again only when what it shows is a new object. Old and new
screenshots match, except that the lines between grass squares and between planks are thinner. They used to be drawn twice.

**The rules were worked out again when nobody had moved.** What each character sees, the light, and the party's way to
its enemies are now kept until somebody moves or the ground changes. `src/engine/field.ts` answers "what is
on this square" from an array. A test checks it against the old slow way on 60 random maps.

**A player's phone took every board as a new one.** `useKeptParts` keeps the parts of a sent board that did not change,
so a turn ending no longer redraws the ground.

**Smaller ones.** The 3D board spells out its ground only when it is a new object, and draws its shadows again only when
something that casts one has moved. A floor cut from a map of several is kept with its fog, ways out and reach. A dice string such
as `2d6+3` is read once, where the forecast used to read it thousands of times a turn.

**What was already fine.** A letter typed in the Builder costs 9 ms, and the first words show in about 270 ms with or
without a giant fight saved. Neither was changed.

Not done. The whole board is still sent to each player on every change. No real phone has been timed, only a slowed desktop.
Probes older than this section that count map squares by element need `data-squares` instead. No second reviewer
has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,218 tests, build inside its limit, `scratchpad/run225.mjs` with no console errors, and
`scratchpad/run223.mjs`, which still passes its 14 checks.

## 226. The fight's dice, on the table

Table dice have crossed the board since §217, but an attack was still a line in the log. Now attacks, damage, saves,
concentration, death saves, morale, initiative and everything a player rolls from a sheet are thrown as dice too.

**One change, one throw.** An attack is worked out a dozen calls deep, and all it returns is the fight as it now stands.
Whoever rolls also notes the dice in `src/fightDice.ts`, and the one place that keeps a change picks the notes up. A roll
nobody kept is forgotten before the next change. An attack that waits for a player's Shield throws its dice once, when the
answer is in. Undo and redo throw nothing.

**A monster's dice stay on the DM's screen.** They are grey-blue there and marked "in secret". `openThrow` drops them before
anything is sent, so a phone gets the party's saves against a dragon's breath and nothing of the breath. The label on a
throw is what was rolled, never whom it was aimed at or what it had to beat.

**A player's own roll** shows at once on their screen, and the DM's device passes it to the others under the name it
has for that seat.

**Several rolls are a list.** The first eight dice tumble, and the card lists up to six rolls and counts the rest. The d20
that advantage dropped lies there faded. On a wide screen the card sits at the left. In the middle it covered the
dragon that had just breathed. Clicks go through it to the map.

**A switch for one screen.** "Dice for attacks, saves and sheet rolls, on this screen" in the Table dice panel turns them off
there and nowhere else. Dice rolled from that panel are still shown.

Not done. Shoves, grapples and escapes give back totals only, so they throw no dice, and neither do recharge rolls. The dice to hit
and the dice for damage land together. An old copy of the app at either end ignores these throws. No
second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,233 tests, build inside its limit with 1.4 kB of first paint to spare, and `scratchpad/run226.mjs`
on a phone and a desktop with no console errors.

## 227. Drawing on the map

The Draw button is beside Point, on the DM's screen and on every seat. Drag a line on the plan or on the 3D board, and
the others see it. The DM draws in red. Each player has an ink of their own.

**A line belongs to the fight, not to the chat.** It is saved with the battle, each scene keeps its own, and a player who joins
late gets it with the board. A player's screen asks and the DM's keeps, the same way a step works, but a line waits for
no turn.

**A line must not say what is in the dark.** `lineKnown` in `src/ink.ts` walks it half a square at a time, and a line goes to the
players only when all of it is on or beside ground they know. One the DM draws through a secret room stays behind even with no
fog. The DM sees those lines dashed. A player who draws into the dark is told they do not know that ground.

**Undo leaves drawings alone.** A player's scribble would otherwise be what the DM's next Undo took back. Rub out takes back your
own last line, and so does Ctrl+Z while the DM's pen is down. Clear removes everybody's, and a player has "Clear mine". Each
player keeps 20 lines, the map keeps 60, and the oldest goes first.

**The ink keeps up with the hand.** The line being drawn is written straight to its element, with no render of the map. When the hand
lifts, only the points that change its shape are kept, to a sixteenth of a square. A second finger drops the line and moves the map.

**What the browser run found.** The tests passed at both ends while no player's line ever arrived, because the wire between them in
`src/sync.ts` names each field it passes on and did not name this one. It has a test now. Drawing past a room's number also
selected it as text.

Pointing at a square on an upper storey was refused as too far to the right. That is fixed too.

Not done. There is no drawing from the keyboard, and no switch that stops players from drawing, though the DM can clear it. A player's rubbing out
shows when the DM's screen answers, not at once. All the lines are sent again with every board. A DM on an old copy of the app answers a
player's line with "There is no way there that you know of." No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,255 tests, build inside its limit with 0.4 kB of first paint to spare, and `scratchpad/run227.mjs`
on a phone and a desktop with no console errors.

## 228. Random tables

A new fold in the Talk drawer, on the DM's screen only. Press a table's name and it rolls.

**A table is kept as the words it was typed as.** One row to a line. Rows with no numbers get an even chance each. Rows that start `1-3:`,
`4.` or `96-00` are read as numbered, so a table copied out of a book the DM owns can be pasted as it is. The line under the box
says how it will be rolled, and what is wrong: "Nothing is written for 4 to 5." A row that starts "3 goblins" is not taken for row
three unless the numbers run on from 1.

**A row can roll more.** Dice in it are thrown, so "2d4 wolves" comes up as "6 wolves" and "1d6 x 10 gold" as "40 gold". Another
table's name in brackets is rolled in its place, up to four deep.

**What comes up is the DM's.** It goes in their own log as a secret line and is not sent. "Tell the table" puts the words in the chat,
in as many lines as it takes.

**Three tables to start from**, written for this app. Nothing from a published book is included, and the monsters and
treasure tables of the Dungeon Master's Guide are not in the licensed data. Tables stay on the DM's device and go into its backup.

Not done. No dice tumble for a table. "Tell the table" goes to everybody and cannot be whispered. Any dice written in a row are thrown,
so "make a d20 roll" loses its d20. Tables cannot be sent to another DM except inside a full backup. The battle screen, and so
this, still wants a tablet or wider. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,271 tests, build inside its limit with 0.3 kB of first paint to spare, and `scratchpad/run228.mjs`
on a tablet and a desktop with no console errors.

## 229. Weather on the 3D board

Rain, snow, mist and falling ash. The DM picks one in the Field drawer, beside the light, and everybody who has the 3D board open sees it.

**It belongs to the scene.** It is there when the DM comes back to that map and after a reload. A newly loaded dungeon starts dry.

**Players are sent one word.** The drops are worked out on each device's own graphics card. They fall only over the ground that
board already knows, so the weather gives away nothing about what is hidden. A word this copy of the app does not know draws nothing.

**The board has to keep drawing while it falls.** The 3D board normally draws only when something changes. With weather on it draws about 30
times a second, and with none it goes back to not drawing at all. For somebody who has asked their device for less motion the
weather is there and holds still.

Not done. It falls inside rooms as well as outside, because the map does not know what has a roof. It is not drawn on the plan. No
rule reads it, so heavy rain hides nobody. There is no way to turn it off on one device, and what it does to a phone's battery has not been
measured. The ground does not get wet or white. It does not start the rain sound, which is still its own choice. No second reviewer
has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,278 tests, build inside its limit with 0.3 kB of first paint to spare, and `scratchpad/run229.mjs`
on a phone and a desktop with no console errors.

## 230. Bites that poison, and touches that only curse

A giant spider's bite does 1d8+3 piercing, and then the target saves or takes 2d8 poison. The app rolled the first half and left the
second to the DM. It now rolls both. So do the bites and stings of the wyvern, the assassin, the centipede, the scorpions, the snakes,
the wasp, the purple worm, the nagas, the imp, the quasit and the phase spider.

**The save is rolled after the hit.** A failure takes all of the poison, and a pass takes half or none, whichever the stat block says.
Resistance and immunity to poison count. The assassin's block lists its 7d6 beside the blow's own dice, which the app was adding
without a save. It is now counted once, with the save.

**A spider does not kill.** A character its poison takes to 0 is stable, and poisoned and paralyzed for an hour. A monster at 0
is dead here, as always.

**Attacks that deal no damage have a button.** A lamia's touch, a roper's tendrils, a guardian naga's spittle and a rug's
Smother were missing from the monster's Attack menu, because the app only knew an attack by its damage. The touch gives
disadvantage on Wisdom saves and on every ability check. The tendrils give it on Strength saves and checks. The rug hurts whoever
it holds at the start of each of their turns.

**Poisoned creatures now struggle.** Being poisoned gives disadvantage on ability checks, and so does being tired in 2014. The app
applied that to tearing out of a web and nowhere else. It now counts for grappling, shoving, breaking a grapple and hiding, for whoever is rolling.
In 2024 a grab is met with a save, so there it is restraint or a curse that counts.

Not done. "Run it" uses these bites, but its forecast and the danger wash on the map leave the poison out. It does not use the
roper's tendrils or the lamia's touch by itself. Burning a web with a fire spell is still the DM's. 130 stat block abilities that name a condition are
still read out by the DM. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,287 tests, build inside its limit with nothing of first paint to spare, and
`scratchpad/run230.mjs` on a phone and a desktop with no console errors. Its pictures showed that a stable character still rolls death
saves. That is older than this section, and §231 fixes it.

## 231. Stable means stable, and somebody beside you can make it so

A character with three passed death saves went on rolling one every turn, and a bad enough run of them could still kill. The pictures
in §230 showed it.

**Stable characters roll nothing.** Not when their turn comes round, and not from the sheet or a phone. Hurting one starts their
saves over, with one failure, or two from a critical hit. Failures from before they were stable no longer count.

**A friend can steady the dying.** It is an action, on the player's own screen and in the DM's menu. Nobody is asked how. A
character who knows Spare the Dying and can cast it does that. One with a healer's kit uses the kit. Neither needs a roll. Anybody else
rolls Medicine against DC 10. The cantrip needs touch in 2014. In 2024 it reaches 15 feet, doubling at levels 5, 11 and 17.

**The page opens with 26 kB less.** The starting kits were part of what every visitor downloads first, and only a new 1st-level
character is ever shown them. The Builder now fetches them when it needs them.

Not done. A healer's kit has ten uses and the app does not count them. A monster cannot steady anybody, so an ally run from a stat block
is the DM's to rule on. Spare the Dying cannot be countered. A stable character does not wake after 1d4 hours by itself. The cantrip's 2024 reach
is written from memory. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,293 tests, build inside its limit with 25.8 kB of first paint to spare, and
`scratchpad/run231.mjs` on a phone and a desktop with no console errors.

## 232. A web can be burnt off from across the room

§209 let a character cut a friend out of a web with a blade, from beside them. Burning it was left to the DM.

**A cantrip can be thrown at the web itself.** It is an action, on the player's screen and in the DM's menu, from as far off as the
cantrip reaches. It does not hurt whoever is inside. A web takes double from fire, so a Fire Bolt that hits nearly always finishes it. The
app picks the cantrip that would do most and says which one it is.

**Only the ones that can be aimed at a thing.** In 2014 that is Fire Bolt, going by the spells' own words. In 2024 it is Fire Bolt, Eldritch
Blast, Sorcerous Burst and Starry Wisp. Each beam of an Eldritch Blast is rolled in turn, and the rest are not once the web is gone.

Not done. Spells that cost a slot are not offered, nor are fire arrows, torches and Produce Flame. A Fireball over a webbed friend leaves
the web standing. Only characters can do it. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, unit tests for the web and the seat, build inside its limit, and `scratchpad/run232.mjs` on a phone and
a desktop with no console errors.

## 233. Shooting has its drawbacks, and the helpless are hit hard

An archer could stand toe to toe with an ogre and lose nothing by it. A bow with a normal range of 80 feet was as good at 300. The app knew
advantage from conditions, light, height and flanking, and it had missed the rules that make distance matter.

**A shot with an enemy beside you is at disadvantage.** So is one past the weapon's normal range. The enemy has to see the shooter and
be able to act, so a paralyzed or blinded one does no harm. The player's screen says "enemy beside you" on the button and "long range" on
the name, before the choice is made. It says nothing about an enemy the players have not found.

**The feats that lift those rules lift them.** Sharpshooter, Crossbow Expert, Gunner and Spell Sniper each do what their own edition says,
and the first and last ignore cover. The app has only summaries of those feats, so the details come from memory.

**A hit from within 5 feet on somebody paralyzed or unconscious is a critical hit.** A character at 0 hit points counts as both unconscious
and prone. A Champion crits on a 19, or an 18 from 15th level. The simulator on the sheet already said so, and the board did not.

**Being invisible helps the one who is.** It gave the attacker's target nothing to worry about before. Blindsight and truesight see through it.

**Monsters know all this.** A goblin with somebody beside it now draws its scimitar and leaves its bow alone. It does not walk away first,
because that would cost it a swing from whoever it left.

Not done. A character's dagger, handaxe or javelin still cannot be thrown. Spell Sniper does not lengthen a spell's reach. The app's own
subclasses with a wider critical range are not read. The DM can still click past long range, at disadvantage. A monster run by the app never
takes a long shot. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,318 tests, build inside its limit with 24.7 kB of first paint to spare, and `scratchpad/run233.mjs` on
a phone and a desktop with no console errors.

## 234. Casting twice in a turn, and a hand off the bow

**One slot a turn, in 2024.** The app held everybody to 2014's rule, where a bonus
action spell bars every other spell that turn except an action cantrip. 2024 dropped
that and says something else: one spell slot a turn. A 2024 cleric can now follow
Healing Word with any cantrip, and cannot follow it with Guiding Bolt. A 2014 cleric
is held to what they always were. The button says which rule stopped it. A spell that
a 2024 Counterspell stops gives its slot back, and the turn's one slot with it.

**A two-handed weapon needs two hands to swing and one to hold.** The app counted a
held longbow or greatsword as filling both, so an archer could not cast Fire Bolt or
grab anybody. Now they can. What fills both hands is a shield and a weapon, or a
weapon in each.

Not done. Reactions are left out of the 2024 limit, so a slot spent on a reaction
during your own turn is not counted.

Gates: covered with section 235.

## 235. Sneak Attack, Divine Strike and Divine Smite

The simulator on the sheet has counted these since it was written. The board rolled the
weapon and stopped, so a Rogue's best number was left for the table to add by hand.

**Dice that come once a turn are rolled with the hit.** Sneak Attack asks what the book
asks: a finesse or ranged weapon, and either advantage or an ally of yours beside the
target, and no disadvantage. A Swashbuckler can also duel for it. It works again on
somebody else's turn, so an opportunity attack can carry it. A Cleric's Divine Strike goes
on their own turn only. Both double on a critical hit, and the log says what they added:
"17 piercing (Sneak Attack 2d6)".

**A Paladin's later hits glow without being asked.** Improved Divine Smite and Radiant
Strikes add 1d8 to each melee hit from 11th level.

**Divine Smite is offered after the hit.** That is when the book lets you choose. "You hit"
now shows a button for each slot that could pay, with the dice and the cost on it. The DM
gets the same buttons. 2024 makes it a spell, so there it costs a bonus action, counts as
the turn's one slot, cannot be cast while silenced, and has a free use each day.

**A 2024 player's slot is now counted across the wire.** Section 234 kept the turn's one
slot on the sheet, and a seat never sent it. The DM's copy would have let them cast twice.

Not done. The app's own classes have dice that need a call, a mark or a psi die spent, and
the board tracks none of those. 2024's Blessed Strikes and Colossus Slayer are options the
app does not know the choice of. Cunning Strike is not offered. Players are not told
beforehand which target gives Sneak Attack. A volley with several hits offers one smite.
There are no unarmed strikes on the board. No second reviewer has looked at this section
or at 234.

Gates: `tsc -b` and `oxlint` clean, 4,342 tests, build inside its limit with 23.9 kB of
first paint to spare, and `scratchpad/run235.mjs` on a phone in 2024 and a desktop in 2014
with no console errors.

## 236. The 2024 weapon masteries

The sheet has offered these ranked since the 2024 rules went in, and the simulator counts
them. The board rolled the weapon and forgot them.

**Four happen by themselves.** Graze takes the modifier off somebody a heavy blade misses.
Sap, Slow and Vex go on as effects with a clock, the way a spell's do, so the DM sees them
in the list and can end them. The next roll that uses a Sap or a Vex uses it up. Landing the
same one twice starts it again and does not double it.

**Three are offered after the hit.** Push, Topple and Cleave show under "You hit", on the
DM's screen and the player's, and cost nothing. Push goes up to ten feet and stops at a wall
or somebody in the way. Off a ledge, they fall. Topple rolls the save, and the players hear
whether it worked and not the number. Cleave asks who, lists only those beside the first
target and in reach, and comes once a turn. It still works when the first target drops.

**Nick saves the bonus action.** With a mastered Nick weapon in either hand, the off-hand
swing is part of the Attack action once that has been taken. The button says "(Nick)".

**A push from range goes the right way.** The shove code looked only at which side the
target was on, so somebody nearly straight ahead was sent off diagonally. It now picks the
nearest of the eight directions.

Not done. The extra swing from Nick is offered only after the first one. A monster run by the app does not weigh a
Sap or a Slow before it moves. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,363 tests, build inside its limit with 23.3 kB of
first paint to spare, and `scratchpad/run236.mjs` on a phone and a desktop with no console
errors. The battle screen's own file is 0.7 kB under its limit, so the next thing added to
it has to move something out.

## 237. Thrown weapons

A character's dagger, handaxe, javelin, light hammer, spear and trident counted as melee
weapons and nothing else, so a player could not aim one past five feet.

**Distance decides.** In reach it is a stab. Past that it is thrown, with disadvantage
beyond its normal range or with an enemy at your elbow, and the log says "Javelin, thrown".
The player's list of targets says which ones it has to be thrown at, and which of those are
harder. An opportunity attack is still the stab.

**A throw is not quite the same blow.** A spear held in two hands loses the bigger die when
it leaves them. In 2014, Rage's damage, Reckless Attack and Divine Smite are worded for
melee attacks, so a throw gets none of them, and Sharpshooter does cover it. In 2024 they
ask for Strength or a melee weapon, and a thrown axe has both. Improved Divine Smite's d8
stays in either edition.

**Thrown Weapon Fighting counted when nothing was thrown.** Its +2 was in the ordinary
number for a dagger or an axe. Now the sheet's number is the stab, and a note beside it
gives the throw. A character with that style will see their number go down by two.

Not done. The weapon stays in the hand after the throw, so nobody has to fetch it or draw
another. The DM can still click a target past the long range. The 2014 wording of Reckless
Attack, Divine Smite and Sharpshooter is from memory. No second reviewer has looked at this
section.

Gates: `tsc -b` and `oxlint` clean, 4,371 tests, build inside its limit with 22.4 kB of
first paint to spare, and `scratchpad/run237.mjs` on a phone and a desktop with no console
errors.

## 238. Hit point maximums that fall

A specter's touch did its damage and the rest was read out. Now the maximum comes down too.

**Whose.** The specter, wight, wraith, clay golem, succubus and vampires, in both editions.
Each keeps its own rule. Some allow a save, some do not, and a succubus's kiss takes the
maximum whether or not the save halves the damage. A vampire counts only the necrotic part
and heals by as much. Resistance comes off first, so whoever is immune loses nothing.

**What it does to a character.** Their screen shows the lower maximum, and healing stops
there. At nothing they are dead, with no saves to roll. A long rest gives it back. A 2014
clay golem's needs a Greater Restoration, and "Restore to 44" on the sheet is for that. Their
wounds stay when the maximum returns. Monsters lose theirs the same way.

**The 2014 succubus had no button that rolled its kiss.** The licensed data gives its dice
and leaves the save in the prose. It is now read from there.

**The table panel loads when its drawer opens.** That moved it out of the battle screen's
own file, which was just under its limit and is now 304.9 kB of 312.5.

Not done. The losses that come by the day are still the DM's: a mummy's rot, a death dog's
bite, an otyugh's and a night hag's. The kiss and the bite do not check that the target is
charmed, grappled or willing. "Run it" chooses its blows by the damage and does not value
the drain. When the DM swings, players see the number change and get no line about it. No
second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,381 tests, build inside its limit with 21.2 kB of
first paint to spare, and `scratchpad/run238.mjs` on a phone and a desktop with no console
errors.

## 239. Swallowed

A behir could bite, hold and swallow somebody, and the last of the three was read out. Now
it happens on the board.

**Who.** Behirs, purple worms, remorhazes, tarrasques, krakens, giant toads and giant frogs,
in both editions, and a 2014 shambling mound's Engulf. The numbers come off each stat block:
the size it can manage, how many it has room for, the save, the acid, and how much it takes
to be brought back up. Most of them must have hold of somebody first, and the app checks.

**Three ways of doing it.** In 2014 most of them swallow with a second Bite, and the block
gives no attack bonus because it is the Bite's. So the Swallow button rolls the Bite. In 2024
the big ones ask for a save. A 2024 toad or frog, and the mound, ask for nothing at all, so
the button says "no save" and nobody rolls.

**In there.** The grapple ends. They are blinded and restrained, or restrained only in a 2024
kraken. The acid comes at the start of the monster's turn, not theirs. Total cover works both
ways: nobody outside can strike or cast at them, they can reach only the monster, and no
opportunity attack or burning ground crosses the wall. A player inside is offered the monster and nobody else.
When it walks, their figure goes with it.

**Getting out.** The app adds up what each of them deals to the monster in one turn. At the
number on the block it makes its Constitution save as that turn ends, and a failure puts
everyone it swallowed on the ground, prone. So does its death. A 2024 frog lets go by itself.

**The stat block reader has its own file.** This section put the battle screen's file exactly
on its limit. The part that reads stat blocks is 31 kB of that and now sits apart. It is still
fetched with the fight and not before. The battle screen is 282.0 kB of 312.5.

Not done. A gelatinous cube engulfs by moving, so it is still the DM's, and so are a
darkmantle and a djinni's whirlwind. The grapple a 2014 mound gets for landing both slams is
put on by hand. The app does not stop a 2024 toad or frog biting while its mouth is full, does not
charge the feet it costs to climb out of a corpse, and does not enforce "can't teleport". "Run it" never chooses to swallow.
The tarrasque's legendary Chomp is not joined to its Swallow. No second reviewer has looked
at this section.

Gates: `tsc -b` and `oxlint` clean, 4,398 tests, build inside its limits with 21.0 kB of
first paint to spare, and `scratchpad/run239.mjs` on a phone and a desktop with no console
errors.

## 240. What Slow takes away

Slow halved the speed, took two off the Armor Class and stopped reactions. The rest of what
it says was printed beside the name for somebody to remember.

**An action or a bonus action, not both.** Spending one now spends the other. This covers
characters and monsters. It is the same for a stone golem's Slow, a copper dragon's breath
and a 2024 dretch's cloud.

**One attack a turn.** A slowed fighter has no swing left after the first, from Extra Attack
or from Nick. A slowed monster's menu has its single attacks and no Multiattack. "Run it",
the danger wash and the intents all count one attack too.

**A fumbled spell.** In 2024 a spell with gestures fails one time in four. The app rolls that
as the spell is cast, the slot stays spent, and the log says so.

**A balor's Lightning Blade** stops the reactions of whoever it hits until the balor's next
turn starts.

Not done. In 2014 a slowed caster rolls a d20, and on 11 or more the spell waits for their
next turn. That is still printed for the DM. Action Surge in 2014 still gives another attack.
Cleave's extra swing is not stopped, nor are the extra rays of a spell. An action that a
player marks spent on their own sheet, and not on the board, does not spend the bonus action.
That a 2024 Multiattack counts as the one attack is from memory. A 2014 dretch's cloud is
still not read. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,411 tests, build inside its limits with 20.9 kB of
first paint to spare, and `scratchpad/run240.mjs` on a phone and a desktop, against a fight
with nobody slowed, with no console errors.

## 241. Which one the spell does

Some spells make their caster choose. Hex names an ability, Blindness/Deafness leaves
somebody blind or deaf, and 2024's Eyebite has three effects. The DM could pick for the last
two. A player could pick for none of them, and Hex's ability was not kept at all.

**The player is asked.** A row of buttons sits under the spell, on a phone and on the DM's
cast bar. The first choice is already lit, so nobody has to press one. The choice stays when the
slot changes. The DM's device checks it against the spell before it does anything.

**Hex costs its target something.** The mark remembers the ability and takes it along when it moves
to somebody new. The checks the app rolls have disadvantage: the one to break a grapple or get out
of a web, and the one a 2014 Counterspell asks for. Counterspell's check now also minds poison
and tiredness, which it had ignored. Selecting a creature shows which marks are on it and
who put them there.

**Eyebite reaches.** Its range is printed as "Self" and its 60 feet are in the text. The
app read the print, so a player could only aim it at somebody next to them. Monsters had the
same trouble.

Not done. Hex does not change passive Perception, initiative, or a check rolled from a
character's own sheet. A monster that knows Hex still has it read out. 2014's Eyebite can sicken,
which is disadvantage on attacks and checks, and that is not offered. Players are not shown
the marks on the board. The 2014 wording of Hex is from memory. No second reviewer has looked
at this section.

Gates: `tsc -b` and `oxlint` clean, 4,427 tests, build inside its limits with 20.5 kB of
first paint to spare, and `scratchpad/run241.mjs` on a phone and a desktop with no console
errors.

## 242. Cunning Strike

From level 5 a 2024 Rogue can give up some Sneak Attack dice for something else. The app
rolled all the dice and never asked.

**It is asked before the swing.** On a player's screen the choices are a row of buttons under
the attack, with what each one costs. On the DM's screen they are on the aim bar. Trip and
Withdraw cost a die. Poison does too, and needs a poisoner's kit in the pack. Level 14 adds
Daze, Obscure and Knock Out. From level 11 two can go together. Tapping one too many drops the
one picked first.

**A miss costs nothing.** The dice only go when Sneak Attack lands. The log says what is left
and what the rest went on, such as "Sneak Attack 2d6 + Trip". The save comes after the damage, so
the blow that knocks somebody out does not wake them. The next one does.

**Dazed is one thing a turn.** A dazed creature gets a move, an action or a bonus action.
Moving spends the other two, and acting leaves it no speed. It cannot Dash. "Run it" knows this, so a dazed
monster swings from where it stands or walks up and stops.

**Withdraw is extra feet.** The Rogue gets half their speed at once, on top of the turn's own
movement, and those feet go first. Enemies left behind on them do not swing. One who is still
beside the Rogue when they run out does. The next swing takes away whatever is left.

Not done. An opportunity attack has no choice to make, and neither does the DM's quick swing,
a click on an enemy's token. For those the DM has to aim with "vs…" first. Trip on something
bigger than Large still costs its die, and nothing warns about it. The Thief's Supreme Sneak,
which is another choice at level 9, is left out. A 2024 Hunter's and Cleric's options are
still not asked for. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,447 tests, build inside its limits with 18.9 kB of
first paint to spare, and `scratchpad/run242.mjs` on a phone and a desktop with no console
errors.

## 243. What a Hunter, a Cleric and a Druid pick

Three classes choose between features that add damage. The app printed the choice as one line
of text, never asked for it, and so never rolled it.

**The Builder asks.** A Hunter picks at level 3, in both rulesets. A 2024 Cleric picks Divine
Strike or Potent Spellcasting at 7, and a 2024 Druid picks Primal Strike or Potent Spellcasting.
The pick goes away if the level or the subclass does.

**The dice come with the hit.** Divine Strike, Primal Strike and Colossus Slayer are rolled
with the first hit on your own turn that earns them. Colossus Slayer waits for somebody who is
already hurt, and an earlier hit in the same attack counts. Potent Spellcasting adds Wisdom to
that class's cantrips. Two of them come from the 2014 domains as well, and those now add their
cantrip bonus too.

**Horde Breaker is a second swing.** After an attack with somebody else within 5 feet of its
target, the player and the DM are both offered one more, hit or miss, once a turn. It does not
use up an attack.

**The damage estimate knows about them.** A 2014 domain's Divine Strike was missing from it, so
those Clerics will see their number go up.

Not done. Giant Killer can be picked, but the reaction attack it gives is the DM's to run. The
estimate leaves out Horde Breaker, and it takes for granted that Colossus Slayer's target is
hurt. Horde Breaker only goes on to monsters, and it does not look at ammunition or at whether
a thrown weapon is still in hand. Where Divine Strike or Primal Strike has a choice of damage
type, the app takes whichever hurts the target most and does not ask. The level 14 and 15
improvements to Potent Spellcasting, temporary hit points and a longer range, are left out. The
app has no Wild Shape forms, so Primal Strike only comes with weapons. The Hunter's wording is
from memory, because the licensed data does not name its options. No second reviewer has
looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,463 tests, build inside its limits with 14.7 kB of
first paint to spare, and `scratchpad/run243.mjs` on a phone and a desktop with no console
errors.

## 244. The dice this app's own classes carry

The Reckoner, the Harrier and the Adept are this app's own classes. Each has a die that comes
with a hit, and the sheet printed it, but the fight never rolled it.

**Naming somebody.** A Reckoner calls a reckoning on a monster they can see. It takes a
Reckoning and no action. A Harrier names a quarry with a bonus action. The first hit on that
monster each turn then carries the Reckoning or Quarry die, with whatever the subclass adds to
it. At higher levels they hold two or three at once, and one too many lets the oldest go. Each
has its own first hit. The player does this from the turn bar, and the DM from the
character's menu. The DM's rail says who has named the monster it is showing.

**When the monster drops.** A Reckoner with Collect gets the Reckoning back, and a Harrier names
the next quarry for nothing. A monster taken off the board gives nothing back. From 7th level a
Reckoner's spells are harder to save against for anybody they have called.

**Psionic Strike comes after the hit.** An Adept who hits is offered it once a turn, for a psi
die. Where the subclass allows it, they can pay to make the hit a critical. Dropping somebody
gives psi dice back at the levels that say so.

**What loads first.** The part that notices somebody has dropped is in a file of its own.
Beside the rest it pulled the sight rules into the first load, which cost 11 kB.

Not done. Most of what these classes do besides their dice is still read out. For the Reckoner
that is Passing Strike, Red Ink stopping healing, Kindling's burn, Coat the Blade, Same Target,
Held Word, Called In, Nothing Is Free, The Long Account, Written Off, and Debt Collector's
first save and extra Reckoning. For the Harrier it is Snare Shot, Hamstring, Bottomless, No
Cover, Run Them Down, Cornered, Exhaust the Prey and Sworn Hunter's fright. For the Adept it is
the disciplines a psi die pays for, such as Telekinetic Hand. Ascendant leaves Psionic Strike
at a d6, to match the damage estimate. Only monsters can be named. Psi dice come back only when
a weapon hit or a Psionic Strike does the dropping. Players are not shown the marks on the
board. A reaction that halves a hit does not halve dice added after it. No second reviewer has
looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,480 tests, build inside its limits with 12.7 kB of
first paint to spare, and `scratchpad/run244.mjs` on a phone and a desktop with no console
errors.

## 245. A 2014 Slow holds up a spell

2014's Slow says a creature that casts a spell of 1 action rolls a d20. On an 11 or higher the
spell waits until its next turn, and it has to use that turn's action to finish. §240 left that
to the DM. The app does it now, for characters and monsters.

**The roll.** It comes after the caster has paid. On 10 or less the spell goes ahead and the
log says what was rolled. On 11 or more nothing happens yet, and the slot stays spent. The table
hears that Slow held the spell up. Only the DM's log has the number.

**Finishing it.** On the caster's next turn that spell is marked "finish it" and costs the
action and nothing else. It goes off at the level it was first cast at. The choice of target is
made then. The turn bar says it is only half cast, and so does the DM's rail for a monster. The
turn order carries a note of it as well.

**Losing it.** If the turn ends without it, the spell is lost and the log says so. Slow wearing
off in between changes nothing, because the spell is already half cast. The end of the fight
clears it.

**Counterspell waits too.** Nobody is asked about a spell that has been held up. They are asked
when it is finished.

**"Run it" finishes what it started.** A monster with a spell to finish is offered only that one
out of its spells.

Not done. "Run it" does not weigh the chance of being held up when it picks a spell. A caster who
spends the action on something else keeps the half-cast spell until the turn ends, though it can
no longer be finished. The 2024 limit of one slot a turn may refuse the finish to a 2024 caster
under a 2014 Slow who has already spent a slot that turn. A Slow already running in an old save
keeps its reminder text and does not roll. The 2014 golems' own Slow is a different rule and does
not hold spells up. There is no roll outside a running fight. No second reviewer has looked at
this section.

Gates: `tsc -b` and `oxlint` clean, 4,489 tests, build inside its limits with 12.6 kB of
first paint to spare, and `scratchpad/run245.mjs` on a phone and a desktop with no console
errors.

## 246. "Run it" plays the whole Multiattack

A stat block's round is often more than its attacks. A behir bites and squeezes. A chimera may
breathe in place of one bite. "Run it" used to pick between swinging and casting, and never did
both.

**The 2014 rounds stated only in a sentence.** 34 blocks from 2014 had a Multiattack with no
round recorded, so the app gave them one attack or a guess. They are written out by hand now in
`scripts/audit/rounds2014.mjs`. The 2024 hydra bites five times, and the were-creatures have
their bite rounds.

**A use in place of an attack, or on top of them.** `src/engine/swaps.ts` reads the rest of the
Multiattack sentence: how many attacks the use costs, which ones where the block says, and which
spell. The plan gives up the attacks worth least and compares that round with the plain one and
with the spell alone. More kills wins, then more damage. A creature held to one attack by Slow
has nothing to swap.

**A save against one creature.** Constrict, Shield Bash and the kraken's Lightning Strike are
picked now, inside their reach and their size limit. A constrictor that bites from 10 feet and
squeezes from 5 walks up if doing both is worth more.

**Squeeze first.** When the use leaves its target held or prone, it comes before the attacks, so
they get the advantage. Otherwise the attacks come first, and a spell slot is kept if they were
enough. All of it is one step to undo.

**Poison counts.** The plan and the danger wash add a bite's poison, by the chance of the save.
Spell attacks count disadvantage when an enemy is next to the caster, as arrows have since §233.

Not done. These stay with the DM: anything that holds without doing damage, such as Sleep Breath,
Hold Person and Frightful Presence, heals, ground that stays, bursts for a bonus action, a roper's
tendrils, a planetar's second Holy Burst, a guardian naga's two spittles, a solar's Slaying Bow,
a kraken's Fling, swallowing, a vampire's bite, and rounds of "any combination". A hydra keeps
five bites after losing heads. A manticore's tail spikes are not counted down. The plan does not
count resistances. When a squeeze drops its target, the attacks left over are not turned on
somebody else. The encounter forecast still leaves poison saves out. The refresh script has the
new rounds but has not been run, because it needs the network. No second reviewer has looked at
this section.

Gates: `tsc -b` and `oxlint` clean, 4,504 tests, build inside its limits with 12.6 kB of
first paint to spare, and `scratchpad/run246.mjs` on a phone and a desktop with no console
errors.

## 247. Hitting back, and casting without a slot

**Three more questions.** A Battle Master with Riposte is asked when a melee attack misses them.
It takes the reaction and a superiority die, and the die goes on the damage. A Hunter with Giant
Killer is asked when something Large or bigger next to them attacks, hit or miss. A monk who takes
a blow down to nothing is asked whether to send it on, in both editions: 2014 catches a missile
and throws it, and 2024 sends the force at somebody who then saves. They are asked on the player's
phone and on the DM's screen, the same way Shield is.

**Superiority dice are counted**, with their size, and come back on a short rest.

**Monsters do it too.** The 2024 pirate captain strikes back when it parries. The stone giant
takes some of the damage off a missile and sends it back if nothing is left. That one has
"Recharge 5-6", so it is used up and rolled for at the start of its turn. The roll for recharge
used to skip reactions.

**Spells people are born with.** `src/data/bornSpells.ts` lists the spells that come with a drow
or a tiefling in 2014, and an aasimar, elf, gnome or tiefling in 2024. They are cast off the
race's ability, once each per long rest, and a fighter with no spells of their own can cast them.
In 2014 a slot will not pay for one unless a class knows it as well. In 2024 it will.

**A use in place of a slot.** The same payment covers the 2024 Ranger's Hunter's Mark, the
Paladin's Find Steed, the Warlock's Contact Other Plane, and a 2024 Land druid's free Circle
spell from 6th level. The free way comes first in the list, and a slot can still be picked. In
2024 it does not count as the one slot spent in a turn.

**Hellish Rebuke for a monster is nothing to build.** No stat block in the licensed data has it.

Not done. Riposte, Giant Killer and throwing back are asked after a whole volley, not between its
blows. Hellish Rebuke is not offered against an aura or a burn as a turn starts or ends: that
happens inside End turn, which cannot stop for an answer yet, and tables differ on whether it
counts. The other maneuvers do not spend a die, and Martial Adept's single d6 is not counted.
Throwing back lists only enemies, and the stone giant always picks its attacker. These 2024
reactions are still read out: the mummy lord's Whirlwind of Sand, the goblin boss's Redirect
Attack, the splitting of puddings and jellies, the rust monster's antennae, and those of the chain
devil, nalfeshnee, shield guardian, giant octopus and sphinx of wonder. Races whose magic the app
does not cast: 2014's high elf, forest gnome, firbolg, triton, yuan-ti, genasi and fairy. A 2024
race uses the best of Intelligence, Wisdom and Charisma, where the book has you choose once.
Signature Spells and a free Divine Intervention are not joined up. The sheet shows a race's uses
but not its spells. A spell the board has nothing for, such as Darkness, can be paid for from the
DM's menu but is left off a player's screen without a word, and that was so before this section.
The wording of Riposte, Giant Killer and Deflect, and the lists of born spells, are from memory. No
second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,537 tests, build inside its limits with 10.3 kB of
first paint to spare, and `scratchpad/run247.mjs` on a phone and a desktop with no console
errors.

## 248. Every spell on a player's screen

A player's screen left out every spell the app has no rules for, without saying so. That was not
only Darkness. Bless, Misty Step, Mage Armor, Haste, Invisibility and Mage Hand were all missing,
and a player who had prepared them had to ask the DM to press the button.

**They are offered now**, marked "DM settles it". The player picks a slot, names whoever it is for
or nobody, and casts. The action and the slot go, concentration starts, and a Counterspell is asked
about as for any other spell. The log then says "Bless on Vex, Ash: the app has no rules for this
one, so the DM settles it." One undo takes all of it back.

**Who can be named** is anybody the player knows of, in range and in a clear line. The caster is
on the list too. A spell with a range of Self asks for nobody. The names are only a word to the DM.

**Two are left off** because they already have a button of their own: Spare the Dying, and the 2024
Divine Smite.

**The hands and the silence count for these as well.** A spell that cannot be cast because both
hands are full, or because of a Silence, is now listed with the reason.

**The sheet lists a race's spells**, in a box after the features, with the save DC, the attack
bonus, and which of them can be cast without a slot. It is on the first page because a fighter has
no spell page.

Not done. The app does not work out what these spells do. The DM sees that one was cast in the log
only, with nothing that stays on the screen until it is dealt with. Bless does not go up to four
names by itself, so a player can name more than the spell allows. A spell with a casting time
longer than an action is still not on the list. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,544 tests, build inside its limits with 10.3 kB of first
paint to spare, and `scratchpad/run248.mjs` on a phone and a desktop with no console errors.

## 249. Spells that help

§248 let a player cast the common spells the app had no rules for. Seven of them now do what they
say: Bless, Bane, Faerie Fire, Shield of Faith, Mage Armor, Invisibility and Greater Invisibility.

**Bless and Bane** roll a d4 into every attack and saving throw, concentration and death saves
included. The log names it, as in "Mace 19 vs AC 15 (Bless +3)". Two clerics blessing the same
fighter still give one d4. The chance shown before an attack or a save counts it too.

**Shield of Faith and Mage Armor** change the Armor Class that attacks are rolled against, and the
number on the DM's card. Mage Armor does nothing for somebody in armor, a shield still counts on top
of it, and it never lowers an Armor Class that was already better.

**Faerie Fire** is a 20-foot cube with a Dexterity save. Attacks on whoever fails have advantage, as
long as the attacker can see them, and being invisible stops helping.

**Invisibility** ends when they attack or cast. Only the first swing of several has the advantage.
Greater Invisibility stays. When nobody is left under the spell, its caster stops concentrating.
The probe found that last part missing: the wizard was visible again and still concentrating.

**On a player's screen** the helpful ones offer the party, with the caster on the list, and stop at
the number of people the spell allows. A new test reads each spell's text in both editions and
checks the d4, the bonus, the base Armor Class and what ends it against the app's table.

Not done. Mage Armor lasts eight hours but goes when the fight is cleared, no clock runs outside a
fight, and a player's own sheet does not show the new Armor Class. The app lets Mage Armor land on
a monster that wears armor. A player can only pick characters for these, not a monster fighting on
their side. A spell attack cast while invisible is rolled without advantage, because the casting has
already ended the spell. Tables differ on that one. The percentage beside a target leaves out the
advantage from Faerie Fire. Saves against a 2024 grapple or shove, and attacks on a web, do not get
the d4. "Run it" never casts any of these, and the encounter forecast uses the Armor Class on the
sheet. Misty Step, Haste and Darkness are still the DM's. No second reviewer has looked at this
section.

Gates: `tsc -b` and `oxlint` clean, 4,568 tests, build inside its limits with 9.5 kB of first
paint to spare, and `scratchpad/run249.mjs` on a phone and a desktop with no console errors.

## 250. Darkness, Silence and Misty Step

Three more spells the DM settled by hand. All three are put on the map and ask nobody for a save,
from a player's screen or the DM's.

**Darkness** fills 15 feet around the point with magical darkness, the same kind the DM could
already lay from Lights. **Silence** is a 20-foot area where nobody can cast a spell with a verbal
part. Both leave the map when the caster stops concentrating, and casting either again moves it.

**Misty Step** moves the caster up to 30 feet to a square they can see. A wall, a dark square, being
blinded, being swallowed or somebody already standing there refuses it before the slot is spent.
Nothing between the two squares happens to them, so no opportunity attacks. A grapple breaks if the
step carries them out of reach, webs and similar areas let go, and stepping into a fire counts as
entering it.

Not done. No clock runs on Darkness. It lasts until the concentration ends or the DM takes it away.
Darkness cast on something that is then carried is still laid by hand. It does not put out the light
of weaker spells. Silence does not deafen anybody or protect them from thunder. An attack readied for
somebody coming near does not go off when they step in. Effects that stop teleporting are not
checked. A player who is refused a square learns that something is in it, though not what. On the
DM's screen a refused square does nothing and does not say why. "Run it" never casts any of these.
Haste is still the DM's. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,586 tests, build inside its limits with 9.4 kB of first
paint to spare, and `scratchpad/run250.mjs` on a phone and a desktop with no console errors.

## 251. Haste

The last of the common spells the DM settled by hand. Haste doubles the target's speed, adds 2 to
their Armor Class and gives them advantage on Dexterity saves.

**The extra action** shows up once the ordinary one is spent, on the player's screen and the DM's,
as "Haste: attack", "Haste: Dash", "Haste: Disengage" and "Haste: Hide". It works once a turn. The
attack is a single swing, whatever Extra Attack says, and a crossbow may fire again with it. Slow's
limit of one attack a turn still holds.

**When it ends**, for any reason, they are worn out. They cannot move or act until their next turn
is over. In 2024 that makes them Incapacitated, so reactions and concentration go too. In 2014 they
keep both, because that text only takes away moving and actions.

**The forecast and the saved fights load with their drawer now.** Haste put the battle screen
0.9 kB over its limit. Those two panels share the Prep drawer with the table panel, which already
loaded that way. The battle screen came down from 313.4 kB to 307.6 kB.

The test that reads each spell's text now checks for doubled speed. It also knows that 2024 writes
"Armor Class" where 2014 writes "AC".

Not done. A hasted monster gets the speed, the Armor Class, the saves and the lost turn, but the DM
runs its extra action by hand. Using an object with the extra action is not offered. The extra swing
can be spent on a grapple or a shove, which the rule does not allow. The DM's "Haste: Hide" does not
check who is watching, and the player's does. A creature immune to being incapacitated loses nothing
in 2024. Outside a running fight there is no lost turn. A potion of speed does not use any of this,
and "Run it" never casts Haste. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,607 tests, build inside its limits with 8.8 kB of first
paint to spare, and `scratchpad/run251.mjs` on a phone and a desktop with no console errors.

## 252. "Run it" holds, heals and gazes

"Run it" used to weigh damage and nothing else, so a priest never cast Hold Person and a dragon never
frightened anybody. Now it counts two more things in the same points.

**A hold is worth the damage it stops.** That is what the target does in a round against this
monster's Armor Class, times the turns a failed save is likely to cost them. Paralyzed, stunned or
asleep costs a whole turn. Restrained, blinded, frightened or poisoned costs a third of one. A second
save each turn is counted, and nothing is counted past three rounds or past the first hit if that
wakes them. Somebody already held, immune, or over it already is worth nothing.

**Healing is worth the hit points it gives back**, and goes to whoever on the monster's side is at
half or below, the caster included.

**Bonus actions.** A medusa gazes with its bonus action from where it ends up and then attacks, so
the swings have the advantage. "Run it" says so before you press it, and one undo takes it all back.

**Frightful Presence.** The 2014 dragons, mummies, nalfeshnee and tarrasque use theirs before their
attacks. §246 missed that wording, and the probe caught it. 24 stat blocks use it now.

**Poison in the forecast.** A spider's bite is now counted with its poison, by the chance of the hit
and the party's own saves. The simulator adds the average on each hit. A few blocks list that poison
among the blow's dice, and it is not counted twice there.

The danger wash still shows only where a monster can do damage.

Not done. The third of a turn and the three rounds are my own estimates, not rules. Being prone,
grappled, charmed, deafened, slowed or pushed counts for nothing, so Slowing Breath, Repulsion Breath
and Dominate Person are never picked. Neither are spells that stay on the ground, the ones that go by
hit points such as the 2014 Sleep, a sphinx's roars, or a roper's tendrils. The help a hold gives the
other monsters is not counted. Nobody above half their hit points is healed. The forecast works its
poison out again when somebody's hit points or place in the fight change, but not when only a
condition does. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,618 tests, build inside its limits with 8.8 kB of first
paint to spare, and `scratchpad/run252.mjs` on a phone and a desktop with no console errors.

## 253. What naming somebody does

§244 gave the Reckoner and the Harrier their dice and left the rest of what they do to be read
out. Much of it is not a choice. It follows from having named somebody, so the app now does it
and says so in the log.

**A Reckoner's ledger.** Blood's Red Ink stops a creature healing after a hit with the Reckoning
die in it, until the Reckoner's next turn ends. Blood Answers deals necrotic damage to a called
creature for each hit on the Reckoner. Paid in Full heals the Reckoner when they drop a called
creature themselves, and not when a friend does. The Ledger of Hours takes 10 feet of speed.
In 2014, Ash burns the target once more as its next turn starts and resists fire, and Iron
resists steel from a called creature while a Reckoning is left. From 18th level a Reckoner who
would drop spends a Reckoning and stays up on 1.

**A Harrier's quarry.** It cannot Disengage its way out from 11th level and gets no good of
half or three-quarters cover from 13th. From 15th it saves with disadvantage against being frightened, restrained or knocked prone. A
Harrier walking off is a poor target for everybody except the quarry. At 20th level naming a
quarry can frighten it.

**A Harrier's discipline.** The Net pins the quarry where it stands, and a pinned quarry swings
badly at anybody else. The Poisoner's blade poisons one creature at a time, or two from 11th.
The Siege slows large ones and gets through a hide that resists steel. The Long Shot crits on 19
from somebody who has not moved. The Quiet Mile has advantage in the first round on whoever has
not gone yet. A Warden gives friends within 10 feet half cover from the quarry, and later makes
it swing at them with disadvantage. In 2014, the Cold Trail adds Wisdom to saves against the
quarry. A Storm Runner is a poor target for any opportunity attack.

**One of the Adept's.** An Adept of 18th level who starts a turn with no psi dice gets half back.

**Two files, for the first load.** Who has named whom is in `callFacts.ts`, which speeds and
saves can ask without loading the sight rules. The map's chunk went over its budget, so the
wild shape forms moved in with the stat blocks they are made from.

§244's list put some names under the wrong class. Passing Strike, Coat the Blade and Same
Target are the Harrier's, and Bottomless is the Adept's.

Not done. For the Reckoner: Called In, Nothing Is Free, Debt Collector, and the half of The Long
Account about hiding. For the Harrier: Catch, Requisition, Reel, Passing Strike, Same Target,
Flank, Interpose, Turn It Back, Tangled, Fell the Giant and Wear Them Down, along with Run Them
Down on difficult ground, Cornered on a flyer, and No Grip against a grapple. For the Adept, the
disciplines a psi die pays for. For the Marshal, everything. Written Off says "may", and the app
does it without asking. The hit chance under the crosshair and "Run it" count none of this.
Anticipate is not added to a save against a breath or anything else that covers an area. No
second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,640 tests, build inside its limits with 7.6 kB of first
paint to spare, and `scratchpad/run253.mjs` on a phone, a desktop and the DM's screen with no
console errors.

## 254. Being inside a cube, and what a day costs

§239 put people inside a behir or a giant toad. Two kinds of harm that come round were still
only read out: a gelatinous cube's Engulf, and the diseases and curses that work by the day.

**The cube.** Engulf is under Abilities on the cube's menu. The DM picks who it rolls over and
presses the button once. Each of them saves, and a failure takes the acid and puts them inside:
restrained, unable to breathe, and hurt again as each of the cube's turns starts. It holds four,
none bigger than Large. The player's own screen has "Break free of Engulf", which is a Strength
check in 2014 and Athletics in 2024. They come out on their feet, and somebody swallowed by a
toad still comes out prone.

**By the day.** The battle screen's Long rest button now settles these. A mummy's curse takes
3d6 off the hit point maximum each time, and a diseased rat's bite takes 1d6. An otyugh's bite
and a death dog's ask for a save first, and in most of them a good save is the cure. A 2024 mummy
lord's victim gets nothing from the rest at all. When a disease ends, however it ended, the
hit points it took come back. After a 2024 mummy's or death dog's they
come back at the next long rest, because that is what the page says.

**One wrong line on the player's screen.** Somebody with 0 feet left was told to tap a lit
square to move there. It now says they have no movement left.

Not done. The cube moves by hand, so the DM moves it and then uses Engulf, nobody is pushed aside
on a save, and nothing happens to somebody who walks into it. A Large creature takes one of the
four places, where the page gives it more. A friend cannot pull anybody out. Somebody turned
away because the cube is full still takes the acid. Nobody engulfed is stopped from casting a
spell with words in it. The long rest on the character sheet does not count as a day here, only
the one on the battle screen. After a 2014 mummy's curse is lifted, the DM gives the lost maximum
back by hand, since the page does not say when it returns. A monster that catches one of these
loses nothing by the day. A djinni's whirlwind is still read out. No second reviewer has looked
at this section.

Gates: `tsc -b` and `oxlint` clean, 4,652 tests, build inside its limits with 7.2 kB of first
paint to spare, and `scratchpad/run254.mjs` on a phone, a desktop and the DM's screen with no
console errors.

## 255. Failing badly, and falling to nothing

§200 left 130 stat block abilities that name a condition and are only read out. A good part of
them hang on something the reader did not know: a save missed by 5 or more, a target at 0 hit
points, or whether the monster is in sight. 70 are left. Some of the drop is only better
counting, because breath weapons and swallows were read already and the count missed them.

**Failing by five.** Drow poison puts somebody to sleep when the save fails by 5 or more, and a
mummy's glare paralyzes them. Homunculi and pseudodragons work the same way, and a sprite's arrow
goes by the save's own total. The sleep is kept apart from the poison. A blow wakes somebody drow
poison put to sleep and leaves them poisoned, and curing the poison wakes them too. The blow of a
second dart wakes them as well, and they save against that dart afresh.

**At 0 hit points.** Some poisons do not kill. A 2024 phase spider, a vampire familiar and a 2014
swarm of centipedes leave whoever they take to 0 stable, poisoned and paralyzed.

**In sight.** The save each turn against a quasit's Scare or a tarrasque's Frightful Presence is
at disadvantage while the monster is in sight.

**The rest.** A 2024 mimic's grip is escaped at disadvantage. A water elemental's Whelm holds
and hurts whoever is in it, both editions. An incubus's Nightmare puts anybody with 20 hit points
or fewer to sleep and hurts the others. Also read now are the swarm of crawling claws, the chain
devil's Conjure Infernal Chain, the invisible stalker's Vortex, the lamia's Corrupting Touch, the
2024 gold dragons' Banish, and the sleep breath of the young and wyrmling 2014 brass dragons.

**A sleep nobody could end.** While building this, a second dart that only just beat a sleeper's
save took the record of the sleep away and left them unconscious for good. A test caught it.

Not done. Shaking somebody awake is the DM's, by taking the condition off. A good save makes
somebody immune to that one mummy's glare, and not to every mummy's. Whoever saves against a 2014
Whelm is not pushed out, it counts to two whatever the size, and nobody can pull a friend free.
Vortex and Whelm do not stop spells with words in them or drown anybody. A banished creature
keeps its square and can still be aimed at. The forecast does not count failing by five. Still
read out: every charge, Trample, Pummel and Stomp, the sea hag's Death Glare, the 2024 rug's
Smother, what a cloaker or a darkmantle does once attached, the succubus's Charm, and an
aboleth's. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,672 tests, build inside its limits with 7.1 kB of first
paint to spare, and `scratchpad/run255.mjs` on a phone, a desktop and the DM's screen with no
console errors.

## 256. Charges

A boar that runs 20 feet at somebody hits harder and knocks them down. The app read all of that
out and did none of it, because nothing remembered how a monster had come to stand where it was.

**The run.** Every walk on a monster's turn now adds its squares to a list that is emptied when
its next turn starts. A hit asks whether the end of that list was a straight run of the right
length at whoever was hit. A token dragged by hand or shoved off its last square has not run.
Neither has one swinging on somebody else's turn. Nothing of the list goes to a phone.

**What it brings.** The extra dice join the blow's own dice of that type, so a critical hit
doubles them and a resistance halves them, and the log says "Charge 1d6" beside the number. In
2014 the target then makes a Strength save or falls prone, and a minotaur sends them back 10 feet
as well. In 2024 nobody saves, and the page says how big a target it works on. A 2024 goat and
giant seahorse roll bigger dice in place of their own. All 25 attacks with a charge in the 2014
book and all 19 in the 2024 one are read, each checked against its words.

**One run, one charge.** The first hit uses the run up and a miss does not. Where a lion or an
elephant may make another attack at somebody it has knocked down, the log says so and leaves the
attack to the DM.

**Straight, on squares.** The path finder often takes its diagonals first, so its walks are
seldom straight lines. The rule here is that every step brought the monster one square nearer
and that it ended within a square of the line it set out on.

Not done. Without a map there is no run and so no charge. "Run it" gets the charge if its walk
makes one, but does not look for one, so a minotaur still picks its axe. The
forecast does not count charges. A bend around a pillar can pass for straight. A minotaur always
sends them the whole 10 feet, where the page says up to 10. The 2024 trample that needs somebody
on the ground, the centaur trooper's Trampling Charge and the bulette's Deadly Leap are still
read out. 53 of the stat block abilities §200 counted are left. No second reviewer has looked at
this section.

Gates: `tsc -b` and `oxlint` clean, 4,691 tests, build inside its limits with 6.6 kB of first
paint to spare, and `scratchpad/run256.mjs` on a phone, a desktop and the DM's screen with no
console errors.

## 257. Checked against the book

Two things in one section: what a review by another model found in §217 to §256, and the rules
this project had marked as written from memory.

**The review.** GPT-6.3 Astra read the targeted areas of §217 to §256 and found four faults. All
four were fixed in `c73aeed`. A database that failed to open could be saved over with an empty
one, and an import could stop halfway and say it had worked. A monster moved by hand kept the run
it had made before, and so its charge. A bite that killed a monster could still put a condition on
the body. A TaleSpire slab with many tiles was slow to stack, and a map imported without a picture
kept the last map's. The review did not play the app with several people connected.

**The PDFs.** The two APIs leave out what sets off a reaction. The SRD 5.1 and 5.2.1 PDFs print
it, so the rules marked as from memory were read there. Hellish Rebuke, both Counterspells, 2024's
Spare the Dying, Giant Killer, the monk's deflecting, 2014's Divine Smite, the 2024 born spells,
the 2014 tiefling's, and 2024 Multiattack being the Attack action were all right already. Three
things were not.

- **Resistance and vulnerability together** used to cancel. The book halves first and then
  doubles, so 23 fire is 22 and not 23.
- **Burning ground** took a creature's defenses into account before its save. The save goes
  first. It matters by one point, when an odd number meets a vulnerability.
- **Reckless Attack in 2014** gives its advantage "during this turn". The app also gave it on an
  opportunity attack later in the round, which only the 2024 wording allows.

**Planning a born spell.** The list for "When your turn comes" left out the spells a race is born
with, so a tiefling fighter was not offered any. The DM's version had the same hole.

**The README** still said that Frenzy, Eldritch Mind and the Circle of the Land's spells were not
applied. §198 and §199 had done all three.

Not done. The djinni's whirlwind was on the roadmap as an hour's work. It needs a monster to put
down ground that is not a spell, move it with whoever is inside, and follow two editions that agree
on little, so it is down as a sitting now. Nine rules are in neither SRD and stay from memory, and
the roadmap names them. A Dexterity save rolled from a character's own sheet still leaves out the 2
that Slow takes off. No second reviewer has looked at the changes made after `c73aeed`.

Gates: `tsc -b` and `oxlint` clean, 4,702 tests, build inside its limits with 6 kB of first paint
to spare, and `scratchpad/run256.mjs` run again on the fixed build with no console errors.

## 258. Who a monster may use it on

§200 left 53 stat block abilities that name a condition and were not read. Most of them do not
leave the condition behind. They ask for it: a stomp is for somebody prone, a reel is for somebody
the roper has hold of. 24 are left, and only 16 of those need anything.

**What a target has to be.** `engine/wants.ts` reads the words that choose the target, in both
books, and nothing after them. A stomp on somebody standing is refused, and the log says why.
While the DM is aiming one, nobody still on their feet is offered. Where the book says whose doing
it has to be, it has to be that monster's: a chuul cannot use another one's grapple. A grapple put
on by hand has nobody's name on it, so it counts. A vampire may bite anybody willing. The app cannot
know who is, so the DM is never refused, and "Run it" never counts on it.

**What a grip is worth.** In 2024 a bugbear swings better at somebody it is holding, and a mimic's
bite goes from 1d8 to 2d8 as well.

**What they do.** Ropers and the 2024 ettercap haul their catch in until it is beside them. A sea
hag's glare drops somebody to 0, from 20 hit points or fewer in 2024 and from any number in 2014.
An aboleth gets back what it drained. The tarrasque's footfall breaks everybody's concentration,
including those too big to be knocked down. A bulette's leap lets each target take whichever of the
two saves they are likelier to make. The androsphinx's three roars are three rows, and the harpy's
song, the dryad's charm and the succubus's spare whoever they are not for.

**"Run it"** stomps when somebody is down and gores when nobody is. It counts what a claw will have
done by the time the bite comes round. It also looks for a charge: it adds what the run is worth to
the squares that give one, follows the way the walk would really go, and says "with Charge" in its
reason. The forecast leaves out attacks that need somebody prone, because it cannot tell when
anybody will be.

**The scenes** in the Field drawer now load when the drawer opens, and so do the group saves and the
table's questions in the Areas drawer. The battle screen had gone over its limit twice, and this is
the same move §238 and §251 made.

**What a second reader found.** Astra read the first version and found 14 mistakes. All are fixed.
A monster could stomp somebody standing as an opportunity attack. A reel or a shove pulled people
through walls. An aboleth healed with nobody to drain. A sea hag's glare emptied the hit points and
left out the rest of dropping to 0. The harpy's song took no concentration. An otyugh slammed one
of the creatures it held and not all of them. "Run it" could plan a walk that fear forbids, or a
bite that needed a grab which had just missed. Aiming at somebody the attack cannot be used on spent
the action. Tests written for the fixes showed that two of them, the opportunity attack and the
wasted action, did nothing at first: neither place had been told who the attack was for.

Not done. The 16 are on the roadmap by name. The forecast's damage does not count a charge. Four
things are the DM's to keep: how many creatures one monster may have charmed at a time, a charmed
creature's walk toward the harpy, what an air elemental's whirlwind does with whoever it flings,
and the walking and leaping inside an ability. "Run it" does not choose the 2014 charms, the
roars, or an ability that moves the monster as part of using it. Nobody but
the author has read the fixes to Astra's 14 findings.

Gates: `tsc -b` and `oxlint` clean, 4,733 tests, build inside its limits with 5.5 kB of first
paint and 3.9 kB of the battle screen to spare, and `scratchpad/run258.mjs` on a phone, a desktop
and the DM's screen with no console errors.

## 259. A harpy that thought for too long

§258 passed here and failed on GitHub, so the site was not updated. A test gives every caster in the
book 400 ms to plan a turn, and on GitHub's slower machine the harpy took 685. It took 187 on the PC
this was written on, which is why nobody saw it. No other monster took more than 60.

Its song reaches 300 feet. To find who could hear it, the planner wrote down all 14,641 squares in
that circle, once or twice for each square the harpy might stand on, and then looked for three
people in the list. It now asks each person's square whether it is inside. The harpy takes under 25 ms.
`zoneSquares`, which draws the ground on the map, asks the same question of each square, so the two
cannot disagree. Old and new gave the same squares for 2,048 mixes of shape, size and direction.

Not done. The limit in the test is still 400 ms on every machine, so a plan that is slow only on a
phone would pass. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,733 tests, and the build inside its limits. No browser run, as
nothing on screen changed.

## 260. A reaction between the blows

**Between the blows.** An ogre swings twice at a Battle Master and misses with the first. Until now
both blows were rolled before anybody was asked about a Riposte, so a riposte that would have killed
the ogre came after the second blow had landed. A fighter dropped by the second never got to answer
the first. Now they are asked before the next blow is rolled. If the answer kills whoever was
swinging, the rest of the volley does not happen.

That applies only to somebody who has a Riposte or a Giant Killer and the reaction to spend on it.
Every other volley is rolled as it was. Somebody who lets the first miss go is not asked again in
that volley. That is a choice for speed and not the rule, which would let them wait for the next
one. Hellish Rebuke is still asked for once, after the last blow.

**As a turn starts or ends.** A warlock hurt by an enemy's aura, or by a fire an enemy lit, is now
asked about Hellish Rebuke. The tally already kept who had done each piece of damage, so nothing new
is stored. Plain burning ground has nobody behind it and gets no question.

So "End turn" may now have to wait, as an attack does. Nothing is written until the answer is in,
and then the whole turn change is one step and one undo.

Not done. Somebody who walks into an aura and is hurt there is not asked. Of the stat block
reactions §247 lists, none are built here. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,742 tests, and the build inside its limits. No browser run: the
question on screen is the one §214 added.

## 261. A charge in the forecast, and a mound's two slams

**The charge counts.** A minotaur that runs at somebody hits harder, and §258 made the fight roll
that. The forecast before the fight still knew nothing of it. Now it works out how much more the
first round does with a run behind it, takes that off the party's hit points once, and adds a line
saying how much and from which monsters. The simulated fights do the same in round one and go back
to the usual routine from round two. If the charging attack is one the monster does not normally
use in its Multiattack, it replaces that round instead of adding to it.

**Both slams.** The 2014 shambling mound picks up and swallows whoever both of its slams hit. The
sentence is in the Multiattack and not in either attack, so nothing read it, and the DM did it by
hand. Now two slams from one click that both land grapple the target and then engulf it, in the
same write and the same undo. Somebody Large is told they are too big, once. A mound that already
has one person inside it only grapples the next.

Not done. Two slams rolled as two separate clicks do not count as both landing. The forecast counts
the dice of one charging swing. It leaves out the target being knocked over, assumes there is room
to run, and ignores size limits. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,752 tests, and the build inside its limits. No browser run:
the only new thing on screen is one more line in a list of notes.

## 262. What clings to somebody

Five stat block abilities put a monster on top of somebody and leave it there: the cloaker's bite
and the darkmantle's crush in both editions, and the 2024 rug of smothering. The fight now reads all
five.

**Holding on.** A bite that lands attaches the cloaker to its target. If it had advantage, it is over
their head and they are blinded. From then on it has advantage against them. It cannot bite anybody
else, though its tail still can. It moves when they move, onto a free square beside them, and "Run
it" no longer walks it away. The refusals say why in words, such as "too big to be clung to" and
"not who it is attached to".

**Getting it off.** The victim's phone says on their turn that it is clinging to them and offers the
check to pull it off. It also comes off when it dies, or when the DM moves it away.

**Hurting both.** Damage to a cloaker or a rug that has hold of somebody is split. Half goes to it
and half to them, in the same write and the same undo, with one line in the log giving both numbers.
The 2014 rug had the same rule in its Damage Transfer and the fight had never applied it. It does
now.

**The 2024 rug** wraps somebody up in place of doing damage. The fight does that whenever it can, and
rolls the ordinary damage when it can't.

Not done. The free square it follows to is picked without looking at walls. Letting go is not charged
the 5 feet it costs. A friend cannot pull it off with a button, so the DM ends it. Hit points the DM
types in by hand are not shared, and the victim's half ignores their resistances. Suffocating is a
note, not a count of rounds. Ten other abilities that name a condition stay with the DM, and the
roadmap lists them. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,776 tests, and the build inside its limits. In a real browser a
cloaker bit somebody and held on, their phone said so on their turn, and their own sword hurt them
both. The 2024 forms, the darkmantle and the rugs were only run in tests.

## 263. Puddings that split, and three bugs beside them

**Splitting.** A black pudding or an ochre jelly comes apart when lightning or a blade touches it. The
log now says when that happens, even though the blow does it no harm, and the DM presses "Split in
two" in its ⋯ menu in the Order drawer. The two halves each have half of what hit points it had left
and are a size smaller. The second one stands on a free square beside the first and acts on the same
initiative. It can go on until a piece is Small or has under 10 hit points. The 2024 ones can also
split when they become Bloodied, and the log says that too.

**The turn went backwards.** Somebody added to the order in the middle of a fight, or moved up it,
pushed everybody below them down a place while the marker stayed where it was. So the turn went back
to whoever had just had theirs. Now it stays with whoever is up. Before anybody has acted, the
highest number still goes first.

**An ooze had no body on the flat map.** An ooze is meant to be a circle, but the code that draws the
outline gave it no points at all. It stood as a letter on bare floor. The browser run for this
section found it.

**Hellish Rebuke on a walk.** Somebody burnt because they walked into an aura, or because one was
walked past them, is now asked whether they answer it. §260 did that for the edges of a turn.

Not done. The DM presses the button, because the split is the monster's choice, and nothing checks or
spends its reaction. Damage from the ground, a condition or a number typed in by hand gives no
reminder. Conditions stay on the first half only. The count at the end of the fight counts both
halves. An aura that touches somebody because the DM dragged a token still asks nobody. The other
reactions §247 lists stay with the DM. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,789 tests, and the build inside its limits. In a real browser a
greatsword did a pudding no harm, the log said it could split, and the menu split it.

## 264. "Run it" slows people, and a push moves them

**Slowing.** "Run it" passed over anything that only slows, because nothing said what being slowed
costs. It now counts as a third of a turn, the same as being poisoned or frightened. That number is a
guess: one attack in place of two is half of a fighter's damage and none of a wizard's. With it, "Run
it" will use the Slow spell, a copper dragon's Slowing Breath and a stone golem's Slow. It never
counts the third twice, so somebody already slowed is not worth slowing again.

**The two stone golems.** The 2014 golem slows everybody it likes within 10 feet for its action. The
2024 one casts the spell as a bonus action, and "Run it" had never looked at spells cast that way. It
does now, for this one. Slow reaches six creatures in a 40-foot cube, so nobody it picks is more
than 35 feet from another.

**Pushes.** A failed save that pushes somebody now moves them, as far as there is room, and they fall
if there is a drop. That covers Thunderwave in both editions and Repulsion Breath from every bronze
dragon. The 2014 Repulsion Breath does nothing but push, so until now the app could not use it at
all. The furthest creature moves first, or it would block whoever stood in front of it. The banner
says how far the push is before anybody rolls.

Not done. A push is worth nothing to "Run it", so the DM picks Repulsion Breath. The 2024 air
elemental's Whirlwind is read, but its target is in the same square, which gives no direction, so the
DM moves them. "Up to" is always the whole distance. Thunderwave does not move loose objects. Spells
that stay on the ground, charms, walls, the other spells cast as a bonus action and the roper stay
with the DM. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,799 tests, and the build inside its limits. In a real browser a
bronze wyrmling's breath threw somebody back 30 feet, and "Run it" had a 2024 golem cast Slow and then
swing twice.

## 265. A hit that moves whoever it lands on

**What was missing.** §264 taught a failed save to push. A plain hit still did not, so a Tough Boss's
warhammer, a satyr's hooves, a merrow's harpoon and both balors' whips did their damage and left the
rest to the DM. They move people now, as far as there is floor and nobody in the way, and a push off
a ledge is a fall. The 2014 dragon turtle's tail pushes as well as knocking down.

**Pulling.** Nothing in the bestiary could pull before this. A pull stops beside whoever is doing
it. The 2014 balor asks for a Strength save first and the 2024 one does not. The 2024 chain devil's
chain pulls on a failed save, 30 feet.

**Too big, or already down.** "If the target is a Large or smaller creature" holds for the whole
sentence, so somebody bigger is neither moved nor knocked down. Being prone already, or immune to it,
only stops the falling over. They are still dragged in.

**The fire giant's Hammer Throw** pushes 15 feet and spoils the target's next attack, the way the
Sap mastery does.

Not done. The 2014 merrow's harpoon is a contest of Strength and stays with the DM. "Up to" is always
the whole distance. If the first swing of an attack pushes somebody out of reach, the swings after it
are still rolled. "Run it" gives a push or a pull no value of its own. No second reviewer has looked
at this section.

Gates: `tsc -b` and `oxlint` clean, 4,806 tests, and the build inside its limits. Nothing on the
screen changed, so no browser run.

## 266. What our own classes do without being asked

§253 listed what this app's own four classes still left to the DM. These are the ones that need no
button. They are always on, or they follow from where somebody is standing.

**Marshal.** Shieldwall gives the Marshal and whoever is within 5 feet +1 AC, or +2 from 10th level.
Presence adds Charisma to a save against being frightened. Battlefield Sense and First Word add to
initiative when the fight rolls it, and the log names them. Cut the Head Off makes a 19 a critical
hit on anybody with more hit points than the Marshal. Two Marshals side by side give the better of
their bonuses, not both.

**Harrier.** The ground within 15 feet of a Tangled Harrier is difficult for their quarry, and the
monsters' planner knows it. Passing Strike adds its die after a run of 20 feet at the quarry, so the
app now remembers the squares a character has walked this turn. Wear Them Down stops a quarry
regaining hit points while it can see the Harrier.

**Adept.** Shielded Mind gives advantage against being charmed or frightened, and Unmoved gives it
against being moved, knocked prone or restrained. Held Together gives resistance to psychic and force
damage and leaves the Adept on 1 hit point after a blow that would have dropped them. All of that
needs a psi die left and spends none.

**The battle screen had run out of room**, so the debrief and the roll of the fallen are now fetched
when the After drawer opens.

Not done. Anything with a button or a reaction is still to come. Requisition and Debt Collector stay
with the DM. A phone that rolls its own initiative does not add the Marshal's bonus, and a number
typed in stays as typed. A DM who raises a worn-down quarry's hit points by hand is refused, as with
any other effect that stops healing. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,816 tests, and the build inside its limits. Thirteen of the
rules were broken on purpose, one at a time, and a test caught each. No browser run.

## 267. What our own classes do at the press of a button

The next part of the list from §253. Each of these is a button in the player's own turn on their
phone, and the same button in the DM's tray.

**After a hit.** These wait under "You hit" until they are used or the turn ends. Reel pulls a
quarry 10 feet, once for each hit. Fell the Giant knocks down a Large or bigger quarry and rolls the
quarry die again, once in a fight, and a refresh does not hand it back. The Warlock's Repelling Blast
and Grasp of Hadar had been left out the same way, so they are here too. Repelling Blast is one push
for each beam that lands. Grasp of Hadar is one pull a turn. In 2024, nobody bigger than Large is
pushed.

**The Adept's mind.** Telekinetic Hand pushes or pulls a creature within 30 feet by 10 feet, or from
60 feet by 20 with Far Hand. Hold restrains somebody until the end of the Adept's next turn, and
Crush hurts them at the start of theirs. Each takes the action and a psi die.

**The Reckoner's book.** Blood Price takes the bonus action and the Reckoner's level in hit points,
and gives back one Reckoning. It is not offered when it would put them on the floor. Catch follows a
reckoning just called and spends a second one on everybody else within 10 feet of it.

**The monster's menu loads separately now.** The battle screen was 6 kB over its limit with this in
it. The menu is asked for as the screen opens, so it still comes before the stat blocks do.

Not done. Hold's text names no action, and we charge one. A 2024 Warlock picks a cantrip for
Repelling Blast, and the app never asks which, so it goes on Eldritch Blast. Pushes and pulls are
always the whole distance, or as much as there is room for. The reactions are still to come: Interpose,
Called In, Still, Second Thought and Cover Them. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,828 tests, and the build inside its limits. Eighteen of the
rules were broken on purpose, one at a time, and a test caught each. In Chrome, an Adept on a
phone pushed an ogre 20 feet, and a Harrier on the desktop reeled in what they had just hit. No console
errors.

## 268. Our own classes react, and step in for a friend

The last part of the list from §253. Until now a blow asked only the player it landed on. It now asks
whoever is standing near them too, one at a time, until somebody says yes. The card on their phone
says "Step in?" and what it costs.

**Before the roll.** A 3rd-level Warden within 5 feet of the target can Interpose against their own
quarry, which gives the roll disadvantage. They are not asked when it has disadvantage already. From
7th, if that blow misses, Turn It Back swings at the attacker for free.

**After a hit.** An Adept of the Still Mind takes a psi die plus Intelligence off the damage, for
themselves or a friend within 30 feet. A Marshal of the Shieldwall spends a Command on somebody
within 5 feet and takes off their level plus Charisma. Once in a fight, a 13th-level Reckoner halves
a hit from a creature they have called, and it does not use their reaction. A 15th-level Marshal can
keep a friend within 30 feet on 1 hit point, unless the blow would have killed them outright.

**After a failed save.** Second Thought adds a psi die, and is offered only when the die could turn
it into a success. Nothing Reaches rolls two dice for the Still Mind's own saves, once in a fight.

**Another swing.** Called In lets a 9th-level Reckoner swing at a called creature that walks off,
even when it took the Disengage action or their reaction has gone. The Long Shot's Through and
Through is a button after a quarry drops: one more shot at somebody within 10 feet of it.

**Three drawers load when they are opened.** Field, Areas and the objective were written inside the
battle screen, which was 5 kB over its limit with this in it. They are files of their own now, and
the screen is 9 kB under. "Take them off" now shows whenever anybody is on the map, seen or not.

Not done. Second Thought is not asked about the save that rides on a hit. Still, Cover Them, Nothing
Is Free and Nobody Falls do not answer an area or a spell's damage. A volley is one blow to Nobody
Falls. A friend is asked only when the target did nothing for themselves. Interpose answers monsters
only. Left out because they give orders on another player's turn, move a companion, or are for the DM
to judge: Requisition, Debt Collector, Ash Cloud, Burn the Ledger, Lift, Refuse, Cut the Thought,
Nothing Stays Where It Is, Mind Burn, Puppet, Blank, Lead From the Front, Make an Example, No Quarter,
Field Execution, Do Not Break, Focus Fire, Reposition and Fall Back. No second reviewer has looked at
this section.

Gates: `tsc -b` and `oxlint` clean, 4,843 tests, and the build inside its limits. Nineteen of the
rules were broken on purpose, one at a time. Fifteen were caught at once, three after the tests were
tightened, and the last cannot be reached in play. In Chrome, over the relay, an Adept on a phone took
8 off a blow aimed at somebody else, a Warden spoiled a swing and hit back, a Reckoner with no
reaction left still caught an ogre walking off, and a Harrier shot through a goblin into the ogre
behind it. No console errors.

## 269. A Land druid's Nature's Sanctuary

The 14th-level feature is a different thing in each edition. Until now the table ran both by hand.

**2014, a beast has to pass a save.** When a beast or a plant attacks the druid it rolls Wisdom
against their spell save DC first. If it fails, the attack misses and nobody rolls to hit. If it
passes, it attacks as usual and is not asked again in this fight. The miss is a real one, so a druid
with Riposte may answer it. Players read that the wolf turned away, not what it rolled.

**2024, a cube of trees.** It is a button on the player's phone and on the DM's screen. It takes the
action and a Wild Shape, then asks for a spot within 120 feet, as a spell does. The druid's side has
half cover inside the 15 foot cube, on attacks and on Dexterity saves, and their friends resist what
the druid's Nature's Ward resists. It lasts ten rounds. "Move Nature's Sanctuary" takes the bonus
action and carries it up to 60 feet. The cube goes when the druid is incapacitated, falls to 0 hit
points or leaves the fight. Sacred Flame still ignores it.

**Forecasts count it too.** The number the DM reads before a roll now has the trees' cover in it. It
also has a Warden's Warded Ground, which the roll counted and the forecast had left out since §253.

Not done. The rule makes a 2014 beast immune for 24 hours, and here that ends with the fight. The DM
picks the beast's new target. Run it does not know the druid is hard to bite. An attack roll from a
monster's spell asks for no save. A Dexterity save rolled from the player's own sheet leaves the trees'
2 out. Land's Aid, from 3rd level in 2024, is still for the table. No second reviewer has looked at
this section.

Gates: `tsc -b` and `oxlint` clean, 4,861 tests, and the build inside its limits. Sixteen of the
rules were broken on purpose, one at a time. Thirteen were caught at once and three after the tests
were tightened. In Chrome, over the relay, a wolf could not bite a 2014 druid. A 2024 druid put the
trees down from a phone and moved them 20 feet, and the DM did the same from the desk, where an ogre
then swung into half cover. No console errors.

## 270. A djinni's whirlwind, and a dretch's cloud

Until now a monster could only put down ground that was a spell. These three are not spells, and the
DM ran them by hand.

**The whirlwind takes people with it.** The DM puts it down from the djinni's own menu and the djinni
starts to concentrate. Whoever it goes up on makes a Strength save or is restrained. "Move the
Whirlwind" then walks it one square at a time. Anybody it rolls over saves too, and whoever it holds
keeps their place inside it. If that square is taken or is a wall, they get the nearest free one. It
does not go through walls.

**The editions differ.**

- In 2014 it is 5 feet around a point, DC 18, and moves 60 feet for an action. It ends when the djinni
  can no longer see any of it. Anybody can spend an action and a DC 18 Strength check to pull
  themselves or somebody else out, to the nearest space outside. A player has that on their phone as
  "Pull somebody free".
- In 2024 it is 20 feet, DC 17, and moves 20 feet at the start of the djinni's turn for no action. It
  deals 6d6 thunder at the start of each held creature's turn, and they save again at the end of it.

**The 2014 dretch's Fetid Cloud.** It poisons nobody when it appears. Whoever starts a turn in it saves
or is poisoned until the start of their next turn, with an action or a bonus action but not both, and
no reactions. The 2024 cloud is one save on the spot and already worked.

Not done. Run it neither makes a whirlwind nor moves one. The 2014 text gives no reach for pulling a friend out, and
5 feet is assumed. Both texts speak of a creature that enters, and being there when it goes up is
taken as entering. People it carries do not touch webs or fire on the way. How tall it is, the thin
fog of the cloud, the wind that clears it, and a djinni that cannot see for the dark are left to the
DM. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,884 tests, and the build inside its limits. Fourteen of the
rules were broken on purpose, one at a time. Twelve were caught at once and two after tests were
added. In Chrome, over the relay, a djinni in each edition caught a fighter and carried them as far
as its rule allows and not 5 feet further, a friend on a phone pulled them out, and a dretch's cloud
poisoned nobody until a turn began in it. No console errors.

## 271. TaleSpire builds that come as several slabs

A slab stops at 30 kB, so people share a big build as several. Each one used to take the place of the
last. Now "Add as one part of a bigger build" puts a slab on a list, or several pasted together with a
new line between them. A slab does not say where it stood, so each part has three numbers: squares
across, down and up. A new part starts where the last one ends. A small sketch shows how they lie.
"Bring them in" lays them all in one step, and the list stays, so a part in the wrong place is one
Undo and one number.

**They are joined before anything is worked out.** Laying them one after another would have been less
work, but a slab alone drops a wall that stands where its floor ends. Every wall on a seam would have
gone. Joined, it has floor on both sides and stays, and the parts share one ground height.

**Checked against real slabs.** Four of TaleSpire's own sample slabs were cut in two, each half was
written as a slab from its own corner, and the halves were put back together. Of seven cuts, five
gave the same map as the whole. In the other two, 4 entries of 1,288 and 1 of 1,749 differ. All but
one are props that share a square, where the last one read wins. The other is a stair landing.

**The workshop on an upright tablet.** The probe's picture showed the map lying over the brushes and
the panels in any window 900 pixels wide or less. The rule that stacks them came before the one it had
to beat, so it had never won. It comes after now, and the panels no longer run off the right edge.

Not done. Nothing works out where a part goes. Tiles cut by the edge of a part make it a square wider
than its share, so parts can need to overlap by one. The list is gone when the workshop is closed.
No shared build in several slabs was at hand, only the cut samples. No second reviewer has looked at
this section.

Gates: `tsc -b` and `oxlint` clean, 4,891 tests, and the build inside its limits. Eight of the rules
were broken on purpose, one at a time. Five were caught at once. One showed a check that did nothing,
which is gone, and two were caught after a test was added. In Chrome an inn cut down its inside wall
came back with every wall and door where the whole had it, one Undo took it away, and at 800 pixels
wide nothing lies over anything. No console errors.

## 272. A map back out to TaleSpire

The workshop could read a slab but not write one. Now "Copy this map as a slab" writes the open map
as one, to paste in TaleSpire while building. The pieces come from the reader's own `index.json`
files, so it asks for those first. For each kind of ground, wall, door and prop it looks through the
names and tags for a piece of the right size, and it lists what it found no piece for. Raised ground
is filled in below, stairs are stacks of stair tiles, and each floor stands on the last. A slab stops
at 30 kB, so a map too big for one comes as several, each with its own Copy button and its place.

**The rules now open every square that is painted as ground.** Checking a map that had been out and
back showed it. The board drew planks, grass and the rest as ground, but in play only squares painted
"Floor" were open. Planks outside a room were solid rock: nobody could walk there or see across. That
hit most TaleSpire imports, where only the largest oblong becomes a room, and anybody who painted
planks by hand. Every painted square is open now, except a painted wall. Maps saved earlier are cured
too, as the rule is read in play and nothing is stored.

**A wall round an upper stairwell stays upstairs.** The slab reader measured it from the top of the
stairs and put it on the floor below as well. It measures from the square beside the stairs now.

**Checked against the real piece list.** With TaleSpire's own 3,476 pieces, a generated dungeon of
each size from small to giant fits in one slab and reads back with every door. A giant map with
every square open takes two. Every kind of ground reads back except an altar, which has no piece that
fits. Its floor is laid and the panel says what is missing. A piece TaleSpire has withdrawn is not
used.

Not done. No slab from here has been pasted inside TaleSpire itself, only read back by this app. Each
floor goes above the last, a cellar too. Doors go out shut. Which way a wall's good side faces is not
known. The water is a tile TaleSpire names as temporary. A piece list stored before this section does
not say what is withdrawn until `index.json` is chosen again. Traps and monsters are left out, but
hidden rooms are in it, so look before sharing one. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,908 tests, and the build inside its limits. Fourteen of the
rules were broken on purpose, one at a time. Ten were caught at once, three after tests were added or
tightened, and one showed code that could never run, which is gone. In Chrome an inn of two floors
went out and came back with the same 398 squares, 3 doors, 2 lights and 9 wall and door pieces, and a
generated dungeon came back with its 309 squares and 16 doors. No console errors.

## 273. Furniture that vanished on the way in

Sean settled what this app is to TaleSpire: a replacement, with things coming from there to here. So
the first question was what an import still loses. Each of TaleSpire's 1,600 or so props was laid
alone on a stone floor and read. Of the ones large enough to matter, 682 came in as nothing, and the
app said nothing about it. Chairs, cauldrons, sinks, cars, ferns and gravestones were all bare floor.

**The nearest thing stands in.** A piece with no likeness here becomes whatever acts the same in
play: whether it can be climbed over, stops the way, or hides what is behind it. A chair is a bench, a
cauldron a barrel, a car a cart, a fridge a bookcase, a gravestone rubble. Where a chair is pushed
under a table and both want one square, the table keeps it. A thing that hangs, or is too small to be
in anybody's way, is still passed over.

**What is left out is named.** A large piece that nothing here is like is listed in the report with
how many there were, the most first, up to six kinds.

**A map going out still wants the real thing.** The list of stand-ins is only read on the way in, so
a bench is not written to TaleSpire as a chair.

**Checked against the real piece list.** Benches went from 10 kinds of prop to 33, tables from 47 to
87, barrels from 11 to 33, carts from 8 to 23, bushes from 8 to 38 and rubble from 30 to 61. Another
145 are named as left out. The 827 that still say nothing are small, hung up, or lie flat. In TaleSpire's
own sample builds every floor has the same squares as before, and one swamp gains 100 squares of ferns.

Not done. Ferns and mushrooms are difficult ground now, as a bush is, which may be more than a DM wants
in a swamp. The names were read by words, so an odd name gets an odd likeness. Tents, traps, webs and
gallows are only named. A roof is still dropped. No second reviewer has looked at this section.

Gates: `tsc -b` and `oxlint` clean, 4,912 tests, and the build inside its limits. Ten of the rules were
broken on purpose, one at a time, and a test caught each. In Chrome an inn with chairs, a cauldron, a
taxi and two tents showed benches, barrels and a cart in three dimensions, and named the tents. No
console errors.
