/**
 * Refresh the SRD fixtures the data audit checks against.
 *
 *   node scripts/audit/refresh.mjs
 *
 * The audit itself (`src/data/srdAudit.test.ts`) runs inside `npm test` and
 * must not touch the network, so the comparison values are written to
 * `src/data/srd` as JSON and imported from there. This script is the only
 * thing that fetches, and it is run by hand when you want to re-verify against
 * upstream rather than on every build.
 *
 * The fixtures are distilled rather than raw: only the fields the audit
 * actually compares. That keeps them small enough to read, and makes a diff
 * mean something - "this weapon's damage die changed upstream" rather than
 * four thousand lines of reformatted prose.
 *
 * Two sources, because neither is right on its own:
 *
 *   dnd5eapi     SRD 5.1, complete and careful. The source for everything
 *                2014, and for 2024 class and subclass features and monsters.
 *   open5e       SRD 5.2, which is where the 2024 equipment table and the 2024
 *                class progressions live, and the only one of the two that
 *                prints a 2024 monster's initiative. Used for those only: its 2014
 *                spell-to-class data has no paladin list at all, and dnd5eapi's
 *                2024 cost column is visibly broken (longbow, javelin, dart and
 *                mace all "5 gp"). Its 2024 class levels returned 404 when the
 *                progressions were first fetched; they answer since §168.
 *
 * Behind a proxy, Node needs telling: NODE_USE_ENV_PROXY=1 node scripts/...
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withRounds2014 } from './rounds2014.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', 'src', 'data', 'srd');

const DND5EAPI = 'https://www.dnd5eapi.co';
const OPEN5E = 'https://api.open5e.com';

/** Requests in flight at once. Enough to be quick, not enough to be rude. */
const CONCURRENCY = 8;

async function getJson(url, attempt = 0) {
  const response = await fetch(url);
  // dnd5eapi allows a hundred requests a second and says so with a 429. Waiting
  // is the whole answer, bounded so an outage still fails rather than hangs.
  if (response.status === 429 && attempt < 10) {
    await new Promise((done) => setTimeout(done, 1500));
    return getJson(url, attempt + 1);
  }
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  return response.json();
}

/** Fetch many URLs with a bounded number in flight, preserving input order. */
async function getAll(urls) {
  const out = new Array(urls.length);
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const i = next++;
      out[i] = await getJson(urls[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));
  return out;
}

/** Every record behind an index endpoint. */
async function getIndex(path) {
  const index = await getJson(`${DND5EAPI}${path}?limit=500`);
  return getAll(index.results.map((r) => `${DND5EAPI}${r.url}`));
}

/**
 * The audit matches on names, so they are compared with case and punctuation
 * flattened - "Thieves' Tools" and "Thieves’ tools" are one row.
 *
 * What is deliberately *kept* is anything in brackets. An earlier version
 * dropped it, on the grounds that "Caltrops (bag of 20)" and "Caltrops" are
 * the same thing - and quietly collapsed the four sizes of Carpet of Flying
 * and the ten Spell Scrolls onto one key each, losing fourteen records from a
 * fixture whose whole job is to notice missing records. Where two sources
 * really do name a thing differently, that is what the audit's alias table is
 * for; it is a stated exception rather than a silent merge.
 */
function key(name) {
  return name
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^a-z0-9+]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Keyed by name, refusing to let two records land on the same key. */
function byKey(rows) {
  const out = {};
  for (const row of rows) {
    const k = key(row.name);
    if (k in out) {
      throw new Error(
        `Two records share the key "${k}": "${out[k].name}" and "${row.name}". ` +
        'Distinguish them, or the fixture is hiding one of them.',
      );
    }
    out[k] = row;
  }
  return out;
}

function write(name, value) {
  mkdirSync(OUT, { recursive: true });
  const path = join(OUT, `${name}.json`);
  writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`);
  const count = Object.keys(value.records ?? value).length;
  console.log(`  ${name.padEnd(24)} ${String(count).padStart(4)} records`);
}

const ABILITY = { STR: 'str', DEX: 'dex', CON: 'con', INT: 'int', WIS: 'wis', CHA: 'cha' };

const COPPER = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };
const inCopper = (cost) => (cost ? cost.quantity * COPPER[cost.unit] : 0);

/**
 * The properties the app models. Masteries are not among them: they arrive
 * tagged `type: "Mastery"` in the 2024 source and are pulled out separately.
 */
const PROPERTIES = ['ammunition', 'finesse', 'heavy', 'light', 'loading', 'reach',
  'thrown', 'two-handed', 'versatile'];

// --------------------------------------------------------------- equipment
async function equipment2014() {
  const rows = await getIndex('/api/2014/equipment');
  const records = [];
  for (const r of rows) {
    const category = r.equipment_category?.index;
    const record = {
      name: r.name,
      category,
      gearCategory: r.gear_category?.index ?? null,
      cost: inCopper(r.cost),
      weight: r.weight ?? 0,
    };
    if (category === 'weapon' && r.damage) {
      record.damage = r.damage.damage_dice;
      record.damageType = r.damage.damage_type?.name?.toLowerCase() ?? null;
      record.versatile = r.two_handed_damage?.damage_dice ?? null;
      record.properties = (r.properties ?? []).map((p) => p.index)
        .filter((p) => PROPERTIES.includes(p)).sort();
      record.weaponCategory = r.weapon_category?.toLowerCase() ?? null;
      // Thrown weapons carry their melee reach in `range` and the throw
      // distance separately, so the audit has to read the right one.
      const range = (r.properties ?? []).some((p) => p.index === 'thrown')
        ? r.throw_range : r.range;
      record.range = range?.normal ? { normal: range.normal, long: range.long ?? null } : null;
    }
    if (category === 'armor') {
      record.baseAc = r.armor_class?.base ?? null;
      record.dexBonus = r.armor_class?.dex_bonus ?? false;
      record.maxDexBonus = r.armor_class?.max_bonus ?? null;
      record.strengthRequirement = r.str_minimum || 0;
      record.stealthDisadvantage = Boolean(r.stealth_disadvantage);
      record.armorCategory = r.armor_category?.toLowerCase() ?? null;
    }
    records.push(record);
  }
  return byKey(records);
}

// ----------------------------------------------------------- 2024 classes
/**
 * The 2024 class progression tables.
 *
 * SRD 5.2 prints a column per class resource - Rages, Focus Points, Channel
 * Divinity, Second Wind and the rest - and Open5e carries each as
 * `data_for_class_table` on the feature it belongs to. This was the source the
 * roadmap spent a long time saying did not exist.
 *
 * Stored as steps rather than twenty rows a column: a progression only changes
 * at a handful of levels, and that is the shape `classResources.ts` holds them
 * in, so the audit compares like with like.
 */
async function classes2024() {
  const page = await getJson(`${OPEN5E}/v2/classes/?document__key=srd-2024&limit=100`);
  const records = {};

  for (const klass of page.results) {
    if (klass.document?.key !== 'srd-2024' || klass.subclass_of) continue;
    const name = klass.key.replace(/^srd-2024_/, '');
    const columns = {};

    for (const feature of klass.features ?? []) {
      const table = feature.data_for_class_table ?? [];
      if (!table.length) continue;
      const rows = [...table].sort((a, b) => a.level - b.level);
      // Only the levels where the value changes.
      const steps = rows
        .filter((row, i) => i === 0 || row.column_value !== rows[i - 1].column_value)
        .map((row) => ({ level: row.level, value: String(row.column_value) }));
      // A name can appear twice, once without a table; keep the one with data.
      if (!columns[feature.name] || steps.length > columns[feature.name].length) {
        columns[feature.name] = steps;
      }
    }

    if (Object.keys(columns).length) records[name] = columns;
  }

  return records;
}

// ------------------------------------------------------ 2024 class features
/**
 * What each class gets at each level in SRD 5.2, with its text, §168.
 *
 * `srd-2024-classes` holds the columns of the class tables and no features, so
 * the 2024 half of `CLASS_FEATURES` had nothing to be checked against.
 *
 * The text is kept because the summaries state numbers, and the audit asks the
 * text for each one. `resources` is the level's own columns; Wild Shape's is
 * the one that Open5e does not have.
 *
 * Ability Score Improvement and the subclass rows are dropped, as in 2014.
 */
async function classFeatures2024() {
  const index = await getJson(`${DND5EAPI}/api/2024/classes?limit=100`);
  const tables = await getAll(index.results.map((r) => `${DND5EAPI}${r.url}/levels`));
  const features = await getIndex('/api/2024/features');
  const byIndex = Object.fromEntries(features.map((f) => [f.index, f]));

  return byKey(index.results.map((klass, i) => ({
    name: klass.name,
    levels: tables[i]
      .filter((row) => !row.subclass)
      .sort((a, b) => a.level - b.level)
      .map((row) => ({
        level: row.level,
        features: row.features
          .filter((f) => f.name !== 'Ability Score Improvement' && !/ Subclass$/.test(f.name))
          .map((f) => ({
            name: f.name,
            text: (byIndex[f.index]?.description ?? '').replace(/\s+/g, ' ').trim(),
          })),
        resources: row.class_specific ?? null,
      })),
  })));
}

// ----------------------------------------------------------- 2024 weapons
async function weapons2024() {
  const page = await getJson(`${OPEN5E}/v2/items/?document__key=srd-2024&limit=1000`);
  const records = [];
  for (const r of page.results) {
    if (r.document?.key !== 'srd-2024' || !r.weapon) continue;
    const w = r.weapon;
    const properties = [];
    let mastery = null;
    let versatile = null;
    for (const entry of w.properties ?? []) {
      const name = entry.property.name.split('(')[0].trim().toLowerCase();
      if (entry.property.type === 'Mastery') { mastery = name; continue; }
      if (PROPERTIES.includes(name)) properties.push(name);
      if (name === 'versatile') versatile = entry.detail;
    }
    records.push({
      name: r.name,
      cost: Math.round(Number(r.cost ?? 0) * 100),
      weight: Number(r.weight ?? 0),
      damage: w.damage_dice,
      damageType: w.damage_type?.name?.toLowerCase() ?? null,
      versatile,
      properties: properties.sort(),
      mastery,
      weaponCategory: w.is_martial ? 'martial' : 'simple',
    });
  }
  return byKey(records);
}

// -------------------------------------------------------------- magic items
async function magicItems2014() {
  const rows = await getIndex('/api/2014/magic-items');
  const records = [];
  for (const r of rows) {
    // Rarity "Varies" marks a family header rather than an item: the SRD lists
    // "Weapon, +1, +2, or +3", "Ioun Stone" and "Potion of Healing" as
    // introductions to the graded versions that follow. The app carries the
    // versions, so the headers would only ever read as missing. One of them
    // also shares its name with a real item, which is what surfaced this.
    if (r.rarity?.name === 'Varies') continue;
    // The SRD restates "requires attunement" in the item's opening line, which
    // is the only place the flag exists in this dataset.
    const opening = (r.desc ?? []).join(' ').slice(0, 300).toLowerCase();
    records.push({
      name: r.name,
      rarity: r.rarity?.name ?? null,
      attunement: opening.includes('requires attunement'),
      category: r.equipment_category?.index ?? null,
    });
  }
  return byKey(records);
}

// ------------------------------------------------------------------- spells
async function spells2014() {
  const rows = await getIndex('/api/2014/spells');
  return byKey(rows.map((r) => ({
    name: r.name,
    level: r.level,
    school: r.school?.name?.toLowerCase() ?? null,
    concentration: Boolean(r.concentration),
    ritual: Boolean(r.ritual),
    classes: (r.classes ?? []).map((c) => c.index).sort(),
    // The SRD prints a spell's Range line verbatim, so "Self" here means the
    // spell targets you and any shape or throw distance is in the rules text.
    // The app states the shape in the same field, which the audit allows for.
    range: r.range,
    duration: r.duration,
    castingTime: r.casting_time,
    /*
      Components, §64. The SRD carries these structurally - `["V","S","M"]` -
      and the material as prose beside them, which is the right split: which
      of the three a spell needs is a fact with three possible values, and
      what the material *is* is a sentence ("a tiny ball of bat guano and
      sulfur") that only a human reads.

      Sorted so a reordering upstream is not a diff.
    */
    components: (r.components ?? []).slice().sort(),
    material: r.material ?? null,
  })));
}

/**
 * The 2024 spells, §165.
 *
 * The same facts as 2014 in a different spelling, brought back to the 2014
 * shape so one audit can read both. Three things need undoing: casting times
 * carry their trigger ("Bonus Action, which you take immediately after..."),
 * Plant Growth has two of them, and durations say "up to" in either case.
 *
 * Every fact here was compared with Open5e's SRD 5.2 set in December 2026 and
 * the two agree on all 339 spells, apart from Open5e storing "10 minutes" and
 * "8 hours" as a unit without the number.
 */
async function spells2024() {
  const rows = await getIndex('/api/2024/spells');
  return byKey(rows.map((r) => ({
    name: r.name,
    level: r.level,
    school: r.school?.index ?? null,
    concentration: Boolean(r.concentration),
    ritual: Boolean(r.ritual),
    classes: (r.classes ?? []).map((c) => c.index).sort(),
    range: r.range,
    duration: r.duration,
    castingTime: r.casting_time.replace(/,.*$/, '').replace(/ \(.*$/, ''),
    components: (r.components ?? []).slice().sort(),
    material: r.material ?? null,
    ...(r.area_of_effect ? { area: [r.area_of_effect.type, r.area_of_effect.size] } : {}),
  })));
}

// -------------------------------------------------------- 2024 subclasses
async function subclasses2024() {
  const index = await getJson(`${DND5EAPI}/api/2024/subclasses?limit=100`);
  const rows = await getAll(index.results.map((r) => `${DND5EAPI}${r.url}`));
  return byKey(rows.map((r) => ({
    name: r.name,
    class: r.class?.index ?? null,
    features: (r.features ?? [])
      .map((f) => ({ name: f.name, level: f.level }))
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
    spells: spellTable(r),
  })));
}

/**
 * The spells a 2024 subclass hands over, by level, §184.
 *
 * The API's own `spells` field is empty for every one of these, which was read
 * as "no source" for a long time. The table is in the text of the "... Spells"
 * feature: a row is a level and a comma-separated list, and a long list wraps
 * onto a line of its own.
 *
 * Circle of the Land prints four tables and asks for a choice each long rest,
 * so it is null rather than four lists run together.
 */
function spellTable(subclass) {
  const feature = (subclass.features ?? []).find((f) => /spells listed|listed spells/.test(f.description));
  if (!feature) return {};
  if (subclass.index === 'circle-of-the-land') return null;
  const rows = [];
  for (const line of feature.description.split('\n')) {
    const row = /^(\d+) (?:\/ )?(.+)$/.exec(line);
    if (row) rows.push([row[1], row[2]]);
    else if (rows.length) rows[rows.length - 1][1] += ` ${line}`;
  }
  if (rows.length < 4) throw new Error(`${subclass.name}: cannot read its spell table`);
  return Object.fromEntries(rows.map(([level, names]) => [
    level,
    names.split(',').map((n) => n.trim()).filter(Boolean),
  ]));
}

// ------------------------------------------------------------ invocations
/**
 * Every Eldritch Invocation and what it asks for, in both editions, §184.
 *
 * SRD 5.1's are features of their own. SRD 5.2's are headings inside one
 * feature's text, and only Open5e carries that text.
 */
async function invocations() {
  const index = await getJson(`${DND5EAPI}/api/2014/features?limit=1000`);
  const rows = await getAll(index.results
    .filter((r) => r.index.startsWith('eldritch-invocation-'))
    .map((r) => `${DND5EAPI}${r.url}`));
  const pact = (text) => /pact of the (blade|chain|tome)/i.exec(text)?.[0].toLowerCase() ?? null;

  const in2014 = rows.map((r) => ({
    name: r.name.replace(/^Eldritch Invocation: /, ''),
    level: r.prerequisites.find((p) => p.type === 'level')?.level ?? null,
    pact: pact(r.prerequisites.map((p) => (p.feature ?? '').replace(/-/g, ' ')).join(' ')),
    after: null,
    text: r.desc.join(' ').replace(/\s+/g, ' ').trim(),
  }));

  const warlock = await getJson(`${OPEN5E}/v2/classes/srd-2024_warlock/`);
  const options = warlock.features.find((f) => f.key.endsWith('eldritch-invocation-options'));
  const in2024 = options.desc.split(/^### /m).slice(1).map((section) => {
    const [heading, ...rest] = section.split('\n');
    const body = rest.join('\n').trim();
    const asks = /^\*Prerequisites?: (.+)\*/.exec(body)?.[1] ?? '';
    return {
      name: heading.replace(/\*/g, '').trim(),
      level: Number(/Level (\d+)\+/.exec(asks)?.[1]) || null,
      pact: pact(asks),
      after: /, ([^,]+) Invocation$/.exec(asks)?.[1].replace(/^Pact of.*/, '') || null,
      text: body.replace(/^\*Prerequisites?:.+\*/, '').replace(/\s+/g, ' ').trim(),
    };
  });
  return { 2014: byKey(in2014), 2024: byKey(in2024) };
}

// -------------------------------------------------- feats and backgrounds
/**
 * The feats and backgrounds each edition's SRD actually carries.
 *
 * This was recorded "blocked, no source" twice before anybody checked the
 * 2024 namespace - `/api/feats` aliases to 2014 and answers with Grappler
 * alone, which says nothing whatever about 2024. See §49.
 *
 * Both editions are fetched into one fixture, because the interesting fact is
 * the *difference*: SRD 5.1 has one feat and one background, SRD 5.2 has
 * seventeen and four, and the app ships 97 and 29. The audit's job is to
 * verify the overlap and force the remainder to be labelled rather than to
 * pretend the tables are covered.
 *
 * A 2024 background is the one that moves numbers - it sets the ability
 * increases *and* the origin feat - so those two fields are what the fixture
 * leads with.
 */
async function featsAndBackgrounds() {
  const editions = ['2014', '2024'];
  const out = {};

  // The two editions are independent fetches, so they run side by side.
  await Promise.all(editions.map(async (edition) => {
    const [featIndex, bgIndex] = await Promise.all([
      getJson(`${DND5EAPI}/api/${edition}/feats?limit=200`),
      getJson(`${DND5EAPI}/api/${edition}/backgrounds?limit=200`),
    ]);
    const [feats, backgrounds] = await Promise.all([
      getAll(featIndex.results.map((r) => `${DND5EAPI}${r.url}`)),
      getAll(bgIndex.results.map((r) => `${DND5EAPI}${r.url}`)),
    ]);

    out[edition] = {
      feats: byKey(feats.map((f) => ({
        name: f.name,
        // 2024 sorts feats into Origin, General, Fighting Style and Epic Boon;
        // 2014 has no categories at all, so this is absent there rather than
        // guessed at.
        category: f.type ?? null,
      }))),
      backgrounds: byKey(backgrounds.map((b) => ({
        name: b.name,
        abilities: (b.ability_scores ?? []).map((a) => ABILITY[a.name]).filter(Boolean),
        originFeat: b.feat?.name ?? null,
        // "Skill: Athletics" and "Tool: Dice" share one list upstream; the app
        // keeps skills and tools apart, so they are split here.
        skills: (b.proficiencies ?? [])
          .filter((p) => p.name.startsWith('Skill: '))
          .map((p) => p.name.slice(7))
          .sort(),
      }))),
    };
  }));

  return out;
}

// ---------------------------------------------------- 2014 subclass features
/**
 * What each of the twelve SRD 5.1 subclasses gets, and when.
 *
 * The 2024 subclass progressions have been audited since §5; their 2014
 * siblings never were, and §5's whole finding was that *every* 2024 subclass
 * had been showing its 2014 feature levels - so the two editions' levels
 * differ often enough that neither can stand in for the other.
 *
 * Twelve is all SRD 5.1 carries. The other ~108 the app ships have no
 * licensed source and are labelled rather than verified, which is the
 * standing decision under Provenance.
 */
async function subclasses2014() {
  const index = await getJson(`${DND5EAPI}/api/2014/subclasses?limit=100`);
  const tables = await getAll(index.results.map((r) => `${DND5EAPI}${r.url}/levels`));
  return byKey(index.results.map((sub, i) => ({
    name: sub.name,
    id: sub.index,
    features: tables[i]
      .flatMap((row) => (row.features ?? []).map((f) => ({ level: row.level, name: f.name })))
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
  })));
}

// -------------------------------------------------- 2014 class level tables
/**
 * What each 2014 class gets at each of its twenty levels.
 *
 * The gap this closes: `core2014` compares hit die, saves and skill picks and
 * stops, so `CLASS_FEATURES` - the table the Builder panel, the printed sheet
 * and the level-up summary all read from - was checked against nothing at
 * all. Reading it by hand against this endpoint found eight features the app
 * simply did not have, including the Monk's entire level-2 kit.
 *
 * Three kinds of row are dropped here rather than in the audit, because they
 * are not features the app's table is supposed to carry:
 *
 *   `subclass` rows        The endpoint repeats every level once per subclass
 *                          to carry that subclass's own progression. Those
 *                          belong to `subclasses2024`'s 2014 sibling and to
 *                          `SUBCLASS_FEATURES`, not here.
 *   Ability Score          Lives on `CharClass.asiLevels`, which drives the
 *   Improvement            planner. Repeating it as a feature would double it
 *                          in every list that renders both.
 *   Subclass placeholders  "Sacred Oath feature", "Path feature" and friends
 *                          are the endpoint's way of saying *your subclass
 *                          gives you something here*. The app renders the
 *                          actual subclass feature instead.
 *
 * Everything else is kept verbatim, parentheticals included, because
 * "Brutal Critical (2 dice)" versus "Brutal Critical (1 die)" is exactly the
 * distinction the audit needs to tell a scaling tier from a fresh grant.
 */
const SUBCLASS_PLACEHOLDER =
  /(\bfeature$)|^(Primal Path|Bard College|Divine Domain|Druid Circle|Martial Archetype|Monastic Tradition|Sacred Oath|Ranger Archetype|Roguish Archetype|Sorcerous Origin|Otherworldly Patron|Arcane Tradition|Domain Spells|Oath Spells)$/;

async function classLevels2014() {
  const index = await getJson(`${DND5EAPI}/api/2014/classes?limit=100`);
  const tables = await getAll(index.results.map((r) => `${DND5EAPI}${r.url}/levels`));
  return byKey(index.results.map((klass, i) => ({
    name: klass.name,
    levels: tables[i]
      // A row with a `subclass` is that subclass's progression, not the class's.
      .filter((row) => !row.subclass)
      .map((row) => ({
        level: row.level,
        features: row.features
          .map((f) => f.name)
          .filter((n) => n !== 'Ability Score Improvement' && !SUBCLASS_PLACEHOLDER.test(n)),
        ...spellcastingRow(row.spellcasting),
        /*
          The class's own resource columns - rages, ki, sneak attack dice,
          Channel Divinity charges, Action Surges and the rest. §5 audited the
          *2024* versions of these against SRD 5.2 and their 2014 originals
          against nothing, which left the older edition's numbers resting
          entirely on a hand transcription.

          Kept raw, keys and all, because the app's `CLASS_RESOURCES` names
          them differently and mapping belongs in the audit where the mapping
          can carry a comment.
        */
        resources: row.class_specific ?? null,
      }))
      .filter((row) => row.features.length || row.casting || row.resources)
      .sort((a, b) => a.level - b.level),
  })));
}

/**
 * The spellcasting columns of a class's own table.
 *
 * Five app tables live or die on these and none of them had a source:
 * `FULL_CASTER_SLOTS`, `PACT_SLOTS`, `CANTRIPS_KNOWN`, `SPELLS_KNOWN`, and
 * the half-caster rounding in `soleCasterLevel`. They were transcribed by
 * hand, which is the provenance that has been wrong fourteen times.
 *
 * `spell_slots_level_N` is flattened to a nine-long array so the audit can
 * compare it to `computeSlots`'s output directly rather than field by field.
 * A row with no `spellcasting` is a non-caster level and yields nothing, so
 * a Fighter's table stays as short as it should be.
 */
function spellcastingRow(casting) {
  if (!casting) return {};
  const slots = Array.from({ length: 9 }, (_, i) => casting[`spell_slots_level_${i + 1}`] ?? 0);
  return {
    casting: {
      slots,
      // Absent for preparers, which is a real distinction and kept as null
      // rather than flattened to zero - "prepares from the list" and "knows
      // no spells" are different sentences.
      cantripsKnown: casting.cantrips_known ?? null,
      spellsKnown: casting.spells_known ?? null,
    },
  };
}

// --------------------------------------------------------------------- core
async function core2014() {
  const [classes, races, subraces, skills, conditions, languages] = await Promise.all([
    getIndex('/api/2014/classes'),
    getIndex('/api/2014/races'),
    getIndex('/api/2014/subraces'),
    getIndex('/api/2014/skills'),
    getJson(`${DND5EAPI}/api/2014/conditions?limit=100`),
    getJson(`${DND5EAPI}/api/2014/languages?limit=100`),
  ]);

  const classRecords = [];
  for (const c of classes) {
    // Skill picks are stated as a choose-N whose options are all skills.
    const skillChoice = (c.proficiency_choices ?? []).find((choice) =>
      (choice.from?.options ?? []).length > 0 &&
      choice.from.options.every((o) => o.item?.index?.startsWith('skill-')),
    );
    classRecords.push({
      name: c.name,
      hitDie: c.hit_die,
      saves: (c.saving_throws ?? []).map((s) => ABILITY[s.name]).sort(),
      skillPicks: skillChoice?.choose ?? null,
    });
  }

  // Font of Magic's exchange rate is class-specific data hung off a level, not
  // a feature description, so it is fetched separately. Any level from 2nd up
  // carries the whole table.
  const sorcerer5 = await getJson(`${DND5EAPI}/api/2014/classes/sorcerer/levels/5`);
  const sorceryPointCosts = {};
  for (const row of sorcerer5.class_specific?.creating_spell_slots ?? []) {
    sorceryPointCosts[row.spell_slot_level] = row.sorcery_point_cost;
  }

  /*
    Subclass spell lists - a Life Cleric's domain spells, a Devotion Paladin's
    oath spells, a Fiend Warlock's expanded list. Four of the twelve SRD
    subclasses have one, and they are the reason those subclasses rate as
    highly as they do, so the app grants them and this is what checks them.

    The level lives in a prerequisite phrased as "Cleric 3", so it is read out
    of the number on the end.
  */
  const subclasses = await getIndex('/api/2014/subclasses');
  const subclassRecords = [];
  for (const sub of subclasses) {
    const byLevel = {};
    for (const entry of sub.spells ?? []) {
      const pre = (entry.prerequisites ?? []).find((p) => /\s\d+$/.test(p.name ?? ''));
      const level = pre ? Number(pre.name.match(/(\d+)$/)[1]) : 0;
      (byLevel[level] ??= []).push(entry.spell.name);
    }
    subclassRecords.push({
      name: sub.name,
      class: sub.class?.index ?? null,
      spells: Object.fromEntries(
        Object.entries(byLevel)
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([level, names]) => [level, [...new Set(names)].sort()]),
      ),
    });
  }

  const bonusesOf = (row) => {
    const asi = {};
    for (const b of row.ability_bonuses ?? []) asi[ABILITY[b.ability_score.name]] = b.bonus;
    return asi;
  };

  /*
    What a class is proficient in, and which skills it may choose from.

    The audit already compared the skill *count* and never the list, so a
    class offering the wrong skills - a Builder handing a Fighter Arcana -
    would have passed. Armor and weapon proficiency were in the same
    position: `armorProficiency` and `weaponProficiency` drive AC, the attack
    line and half the feat prerequisites, and nothing checked either.

    Saving throws arrive as proficiencies named "Saving Throw: DEX" and are
    already compared elsewhere, so they are filtered out here rather than
    counted twice.
  */
  const PROFICIENCY_KINDS = {
    'light armor': ['light'], 'medium armor': ['medium'], 'heavy armor': ['heavy'],
    // The Fighter and Paladin are recorded as "All armor" rather than three
    // rows, which is why an earlier pass had them proficient in none of it.
    'all armor': ['light', 'medium', 'heavy'],
    shields: ['shield'], 'simple weapons': ['simple'], 'martial weapons': ['martial'],
  };

  // The skill list is prose in `desc`, and the structured `from.options`
  // is empty for several classes - so the names are read out of the
  // sentence, which is the only place all twelve of them agree.
  /*
    Which of a class's proficiency choices is the skill one. Matching on a
    handful of anchor skill names does not work - the Cleric's list happens
    to contain none of the obvious ones - so the test is "names at least
    three of the eighteen skills", which every class's sentence does and no
    instrument or tool choice does.
  */
  const SKILL_NAMES = skills.map((sk) => sk.name);
  const namesIn = (d) => SKILL_NAMES.filter((n) => d.includes(n)).length;

  for (const c of classRecords) {
    const source = classes.find((k) => k.name === c.name);
    c.proficiencies = [...new Set((source.proficiencies ?? [])
      .flatMap((p) => PROFICIENCY_KINDS[p.name.toLowerCase()] ?? []))].sort();
    const prose = (source.proficiency_choices ?? [])
      .map((ch) => ch.desc ?? '')
      .find((d) => /choose any/i.test(d) || namesIn(d) >= 3);
    if (!prose || /choose any/i.test(prose)) {
      // The Bard picks "any three", so there is no list to compare - null
      // says *unrestricted*, which is a different fact from *unknown* and the
      // audit treats it as one.
      c.skillOptions = null;
    } else {
      c.skillOptions = prose
        // "Choose two skills from Acrobatics, ..." and "Choose two from ..."
        // are both used; strip either lead-in before splitting.
        .replace(/^choose \w+(?: skills?)? from /i, '')
        .replace(/,? and /g, ', ')
        .split(',').map((n) => n.trim().replace(/\.$/, '')).filter(Boolean).sort();
    }
  }

  const raceRecords = races.map((r) => ({
    name: r.name, speed: r.speed, size: r.size, asi: bonusesOf(r),
  }));

  /*
    The four subraces SRD 5.1 carries. The app flattens lineages - "Hill
    Dwarf" is its own entry holding the Dwarf's +2 Constitution *and* its own
    +1 Wisdom - so the audit needs both halves to check either: `parent` names
    the lineage whose bonuses are folded in, and `asi` is the subrace's own
    addition on top.
  */
  const subraceRecords = subraces.map((s) => ({
    name: s.name, parent: s.race?.name ?? null, asi: bonusesOf(s),
  }));

  return {
    classes: byKey(classRecords),
    subclasses: byKey(subclassRecords),
    sorceryPointCosts,
    races: byKey(raceRecords),
    subraces: byKey(subraceRecords),
    skills: byKey(skills.map((s) => ({ name: s.name, ability: ABILITY[s.ability_score.name] }))),
    conditions: conditions.results.map((c) => c.name).sort(),
    languages: languages.results.map((l) => l.name).sort(),
  };
}


// ------------------------------------------------------- 2014 rules text

/**
 * The full text of every SRD spell and magic item.
 *
 * Kept apart from the other fixtures because it is the only one the *app*
 * loads rather than the audit: it is roughly 400 kB, so it ships as its own
 * lazily-imported chunk and must never join the bundle everything else is in.
 *
 * SRD 5.1 and 5.2 are CC-BY-4.0, so this text may be reproduced with
 * attribution - see the README. Nothing outside the SRD appears here, which is
 * the point: an entry from Xanathar's or Tasha's has no licensed text and the
 * app says so rather than inventing one.
 */
async function text2014() {
  const [spells, items] = await Promise.all([
    getIndex('/api/2014/spells'),
    getIndex('/api/2014/magic-items'),
  ]);

  const paragraphs = (rows, extra) => {
    const out = {};
    for (const r of rows) {
      const body = [...(r.desc ?? []), ...(extra ? extra(r) : [])]
        .map((line) => String(line).trim())
        .filter(Boolean);
      if (body.length) out[key(r.name)] = body;
    }
    return out;
  };

  return {
    // "At Higher Levels" is a separate field in the source and reads as a
    // closing paragraph, which is where the books put it too.
    spells: paragraphs(spells, (r) =>
      (r.higher_level ?? []).length ? ['**At Higher Levels.** ' + r.higher_level.join(' ')] : []),
    magicItems: paragraphs(items),
  };
}


/**
 * The SRD 5.2 wording of every spell, served to 2024 characters.
 *
 * Spells only. The app has one magic item table and it is the 2014 one, so
 * quoting 5.2 underneath it would describe a different item.
 *
 * The source runs a spell's paragraphs together on newlines and leaves the
 * scaling clause unlabelled, so the label the book prints is put back.
 */
async function text2024() {
  const rows = await getIndex('/api/2024/spells');
  const out = {};
  for (const r of rows) {
    const clause = String(r.higher_level ?? '').trim();
    const label = r.level === 0 ? 'Cantrip Upgrade.' : 'Using a Higher-Level Spell Slot.';
    out[key(r.name)] = [
      ...String(r.description ?? '')
        .replace(/ (?=Using a Higher-Level Spell Slot\.)/, '\n')
        .split(/\n+/),
      ...(clause ? [`**${label}** ${clause.replace(label, '').trim()}`] : []),
    ]
      .map((line) => line.trim())
      .filter(Boolean)
      // The two labels the book prints in bold, where they arrive as plain text.
      .map((line) => line.replace(/^(Cantrip Upgrade\.|Using a Higher-Level Spell Slot\.)/, '**$1**'))
      // Half the tables arrive with their outer pipes and half without.
      .map((line) => (/ \| /.test(line) && !line.startsWith('|') ? `| ${line} |` : line));
  }
  return { spells: out, magicItems: {} };
}

/**
 * What each class starts with, in both editions.
 *
 * The source states this as a small tree: a list of fixed items, then a number
 * of "choose one" groups whose options are either a concrete item, several
 * concrete items, or *a category to pick from* - "any martial melee weapon".
 * That last one is a second choice inside the first, and it is the reason this
 * is normalised here rather than read raw: the app needs to know it must offer
 * a picker, and how many picks, without walking a four-level structure at
 * render time.
 *
 * The two editions differ in kind, not only in contents. 2014 hands you a kit
 * assembled from several separate questions; 2024 asks one question with two
 * or three complete kits as the answers, plus "or just take the gold". Both
 * come out as groups of options here, which is what let one renderer serve
 * both.
 *
 * **Classes only.** Backgrounds are not here because no licensed structured
 * source has them: SRD 5.1 carries exactly one background (Acolyte), and even
 * that one's list in the API is two items where the book has six. See the
 * roadmap - inventing the other fifteen would be worse than the gap.
 */
async function startingEquipment() {
  const editions = {};

  for (const api of ['2014', '2024']) {
    const classes = await getIndex(`/api/${api}/classes`);
    const out = {};

    /** A `counted_reference` node: N of one named thing. */
    const counted = (node) => ({
      index: node.of.index,
      name: node.of.name,
      quantity: node.count ?? 1,
    });

    /**
     * A `choice` node: pick N from one or more equipment categories.
     *
     * Plural because of exactly one entry - the 2024 Monk's "Artisan's Tools
     * or Musical Instrument", where the choice is over a *list* of categories
     * rather than one. Modelling every pick as a set of categories costs
     * nothing and means that entry is not a special case downstream.
     */
    const pick = (choice) => {
      const from = choice.from;
      const categories =
        from.option_set_type === 'equipment_category'
          ? [from.equipment_category.index]
          : (from.options ?? []).flatMap((o) =>
              o.option_type === 'choice' && o.choice.from.equipment_category
                ? [o.choice.from.equipment_category.index]
                : [],
            );
      return { label: choice.desc, categories, choose: choice.choose ?? 1 };
    };

    /**
     * One selectable answer. Items and picks are flattened out of whatever
     * nesting the source used, because "a martial weapon and a shield" is one
     * answer with one item and one pick however the tree expresses it.
     */
    const option = (node) => {
      const items = [];
      const picks = [];
      const walk = (n) => {
        if (n.option_type === 'counted_reference') items.push(counted(n));
        else if (n.option_type === 'choice') picks.push(pick(n.choice));
        else if (n.option_type === 'multiple') (n.items ?? []).forEach(walk);
      };
      walk(node);
      return { items, picks };
    };

    for (const c of classes) {
      const fixed = (c.starting_equipment ?? []).map((entry) => ({
        index: entry.equipment.index,
        name: entry.equipment.name,
        quantity: entry.quantity ?? 1,
      }));

      /*
        The gold, which the source states only in prose.

        A 2024 kit is "(a) Chain Mail, ... and 4 GP; (b) ... and 11 GP; or
        (c) 155 GP", and the coin is nowhere in the structured options - the
        third option is structurally *empty*, which would have shown as an
        answer containing nothing. So it is read out of the sentence.

        Only when the count matches exactly: one amount per option, in order.
        That holds for all twelve 2024 classes and for none of 2014, whose
        starting gold is rolled separately and is not part of the kit. If a
        source ever states it differently the counts stop matching and this
        records no gold at all, which is a visible gap rather than a wrong
        number attached to the wrong option.
      */
      const goldFor = (group, options) => {
        const amounts = [...group.desc.matchAll(/(\d+)\s*GP/gi)].map((m) => Number(m[1]));
        return amounts.length === options.length ? amounts : options.map(() => 0);
      };

      const groups = (c.starting_equipment_options ?? []).map((group) => {
        // A group whose `from` is a bare category is not a choice between
        // options at all - it is one pick, phrased as a group.
        if (group.from.option_set_type === 'equipment_category') {
          return {
            desc: group.desc || group.from.equipment_category.name,
            options: [{ items: [], picks: [pick(group)], gold: 0 }],
          };
        }
        const options = (group.from.options ?? []).map(option);
        const gold = goldFor(group, options);
        return {
          desc: group.desc,
          options: options.map((o, i) => ({ ...o, gold: gold[i] })),
        };
      });

      out[c.index] = { fixed, groups };
    }
    editions[api] = out;
  }

  return editions;
}

/**
 * The bestiary.
 *
 * Unlike every other set here this one is not only a fixture for the audit -
 * the app *serves* it, the way `srd-2014-text` is served. It is the thing a DM
 * has open in front of them, so what is kept is a whole stat block rather than
 * the handful of fields a comparison needs.
 *
 * **Both editions since §164.** For a long time the 2024 endpoint carried three
 * monsters - an aboleth and two dragons - and a 2024 table was given the 5.1
 * blocks and told why. It carries all 341 now. The two editions are two
 * fixtures and two lazy chunks, and share the distiller below.
 *
 * The numbers are pulled out of the shapes the source states them in, because
 * every one of them is read by something. `hit_points_roll` is "19d12+133",
 * which `parseNotation` already parses, so rolling a monster's hit points needs
 * no new dice code. Speeds become numbers so the map can measure them, keeping
 * the source string when it carries a qualifier - "60 ft. (hover)" is not a
 * number and pretending otherwise would lose the word that matters.
 */
/** Experience by challenge rating. Mirrored in `src/bestiary.ts`. */
const XP_BY_CR = {
  0: 10, 0.125: 25, 0.25: 50, 0.5: 100,
  1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800,
  6: 2300, 7: 2900, 8: 3900, 9: 5000, 10: 5900,
  11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000,
  16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000,
  21: 33000, 22: 41000, 23: 50000, 24: 62000, 25: 75000,
  26: 90000, 27: 105000, 28: 120000, 29: 135000, 30: 155000,
};

/**
 * An action, a trait, a legendary action or a reaction - one shape, because
 * the source gives them one and a stat block reads them the same way.
 */
const distilAbility = (entry) => {
  const out = { name: entry.name, desc: entry.desc };
  if (typeof entry.attack_bonus === 'number') out.toHit = entry.attack_bonus;
  /*
    §209: a weapon held in one hand or two is stated as a choice between two
    damages, not as a damage. Dropping it left thirteen monsters, the guard and
    the veteran among them, with a main weapon that dealt nothing. The first
    option is the one-handed one, and the sentence still says both.
  */
  const damage = (entry.damage ?? [])
    .map((d) => (d.choose && d.from?.options?.length ? d.from.options[0] : d))
    .filter((d) => d.damage_dice)
    .map((d) => ({ dice: d.damage_dice, type: d.damage_type?.name?.toLowerCase() ?? 'damage' }));
  if (damage.length) out.damage = damage;
  if (entry.dc) {
    out.save = {
      ability: entry.dc.dc_type?.index ?? '',
      dc: entry.dc.dc_value,
      onSuccess: entry.dc.success_type ?? 'none',
    };
  }
  // How often it can be used, which a tracker has to show even where it
  // cannot enforce it. The source states this three different ways and none
  // of them reads like a stat block until it is rewritten:
  //   {type:'recharge on roll', min_value:5}  -> "Recharge 5-6"
  //   {type:'per day', times:3}               -> "3/Day"
  //   {type:'recharge after rest', rest_types:['short','long']}
  // A recharge on a 6 is written "Recharge 6", not "Recharge 6-6".
  const usage = entry.usage;
  if (usage?.type === 'recharge on roll') {
    out.usage = usage.min_value >= 6 ? 'Recharge 6' : `Recharge ${usage.min_value}-6`;
  } else if (usage?.type === 'per day') {
    out.usage = `${usage.times}/Day`;
  } else if (usage?.type === 'recharge after rest') {
    const rests = (usage.rest_types ?? []).join(' or ');
    out.usage = rests ? `Recharges after a ${rests} rest` : 'Recharges after a rest';
  } else if (usage?.type) {
    out.usage = usage.type;
  }

  /*
    Multiattack, structured.

    148 of the 334 monsters have one, and they are the dangerous half - an
    adult red dragon makes a bite and two claws, so reading only its first
    action would rate it at a third of what it does. The source states this
    as prose *and* as a list of `{action_name, count}`, and only the second
    is usable, so the second is what is kept.

    `count` arrives as a string, and a few are not numbers at all - "one of
    the following" and the like. Those are dropped rather than guessed. §246:
    `rounds2014.mjs` has them written out by hand, from the sentence.
  */
  if (entry.multiattack_type === 'actions' && Array.isArray(entry.actions)) {
    const parts = entry.actions
      .map((a) => ({ name: a.action_name, count: Number(a.count) }))
      .filter((a) => a.name && Number.isFinite(a.count) && a.count > 0);
    if (parts.length) out.multiattack = parts;
  }

  return out;
};

const distilAbilities = (entries) => (entries ?? []).map(distilAbility);

async function monsters2014() {
  return distilMonsters(await getIndex('/api/2014/monsters'));
}

function distilMonsters(rows) {
  /** "40 ft." -> 40. Anything with a qualifier stays a string. */
  const feet = (value) => {
    const match = /^(\d+)\s*ft\.?$/.exec(String(value).trim());
    return match ? Number(match[1]) : String(value);
  };

  /** Saving throws and skills arrive in one list, told apart by their index. */
  const proficiencies = (list) => {
    const saves = {};
    const skills = {};
    for (const entry of list ?? []) {
      const index = entry.proficiency?.index ?? '';
      const save = /^saving-throw-(\w+)$/.exec(index);
      if (save) saves[save[1]] = entry.value;
      const skill = /^skill-(.+)$/.exec(index);
      if (skill) skills[skill[1]] = entry.value;
    }
    return { saves, skills };
  };

  const list = distilAbilities;

  return rows.map((m) => {
    const { saves, skills } = proficiencies(m.proficiencies);

    // `hover` sits in the speed object but is a boolean, not a distance - a
    // will-o'-wisp is `{walk: '0 ft.', fly: '50 ft.', hover: true}`. Left where
    // it is it would print as "hover true ft."
    const { hover, ...rawSpeed } = m.speed ?? {};
    const speed = {};
    for (const [kind, value] of Object.entries(rawSpeed)) speed[kind] = feet(value);

    const senses = {};
    let passivePerception = null;
    for (const [kind, value] of Object.entries(m.senses ?? {})) {
      if (kind === 'passive_perception') passivePerception = value;
      else senses[kind] = feet(value);
    }

    return {
      id: m.index,
      name: m.name,
      size: m.size,
      type: m.type,
      subtype: m.subtype ?? null,
      alignment: m.alignment,
      // The source states armor class as a list because a few monsters have a
      // second, conditional one. The first is the one on the stat block line.
      ac: m.armor_class?.[0]?.value ?? 10,
      acNote: m.armor_class?.[0]?.type ?? null,
      hp: m.hit_points,
      hpRoll: m.hit_points_roll ?? m.hit_dice ?? null,
      speed,
      hover: Boolean(hover),
      scores: {
        str: m.strength, dex: m.dexterity, con: m.constitution,
        int: m.intelligence, wis: m.wisdom, cha: m.charisma,
      },
      saves,
      skills,
      vulnerable: m.damage_vulnerabilities ?? [],
      resist: m.damage_resistances ?? [],
      immune: m.damage_immunities ?? [],
      conditionImmunities: (m.condition_immunities ?? []).map((c) => c.index),
      senses,
      passivePerception,
      languages: m.languages ?? '',
      cr: m.challenge_rating,
      /*
        XP from the challenge rating, not from the record.

        Four stat blocks upstream carry the row above's value - a Brass Dragon
        Wyrmling at CR 1 worth 100 XP, a Dretch and a Riding Horse at CR 1/4
        worth 25, a Deep Gnome at CR 1/2 worth 50. Experience is a function of
        challenge rating, so the rating is what to believe, and taking it from
        the table rather than the record means a future drift is corrected on
        the next refresh rather than shipped.

        CR 0 is left alone: the SRD awards either 0 or 10 XP for one, depending
        on whether it can fight at all, and the record is the only thing that
        knows which. `src/bestiary.ts` carries the same table for the app, and
        `bestiary.test.ts` checks the two agree across all 334.
      */
      xp: m.challenge_rating > 0 ? XP_BY_CR[m.challenge_rating] ?? m.xp : m.xp,
      proficiencyBonus: m.proficiency_bonus ?? null,
      traits: list(m.special_abilities),
      // §209: "two longsword attacks. If it has a shortsword drawn, it can also
      // make a shortsword attack." The record counts two of those as well.
      actions: list(m.actions).map((a) =>
        m.index === 'veteran' && a.multiattack
          ? { ...a, multiattack: a.multiattack.map((p) => (p.name === 'Shortsword' ? { ...p, count: 1 } : p)) }
          : withRounds2014(m.index, a)),
      legendary: list(m.legendary_actions),
      reactions: list(m.reactions),
    };
  });
}

/** One printed damage clause: "10 (2d6 + 3) Slashing damage", or a flat "1 Piercing damage". */
const DAMAGE_CLAUSE = /^(\d+)(?: \((\d+d\d+(?: ?[+\u2212\u2013-] ?\d+)?)\))? (\w+) damage/;

/**
 * The damage a 2024 ability *always* deals, read from its printed sentence.
 *
 * The structured list cannot be used as it stands, because it flattens every
 * number in the sentence into one list and drops the word that joins them. A
 * goblin's "5 (1d6 + 2) Slashing damage, plus 2 (1d4) Slashing damage if the
 * attack roll had Advantage" arrives as two entries, and so does a chimera's
 * "11 (2d6 + 4), or 18 (4d6 + 4) if ...". Everything downstream adds the list
 * up, so the goblin would always have advantage and the chimera would deal
 * both halves of an either-or.
 *
 * So: the first clause after "Hit:" or "Failure:", then every clause joined on
 * by a bare " plus ". Anything after a comma, an "or" or a full stop is
 * conditional; it stays in the prose, where the DM reads it.
 *
 * It also finds what the list leaves out: a rat's "1 Piercing damage" has no
 * dice, so upstream gives it no damage at all.
 */
function certainDamage(desc) {
  const start = /(?:Hit|Failure): /.exec(desc);
  if (!start) return null;
  // "7 (1d8 + 3) Piercing damage—or 12 (2d8 + 3) if ...—plus 4 (1d8) Acid damage"
  let rest = desc.slice(start.index + start[0].length).replace(/\u2014or [^\u2014]*\u2014/g, ' ');
  const out = [];
  for (;;) {
    const clause = DAMAGE_CLAUSE.exec(rest);
    if (!clause) break;
    out.push({
      dice: (clause[2] ?? clause[1]).replace(/ /g, '').replace(/[\u2212\u2013]/g, '-'),
      type: clause[3].toLowerCase(),
    });
    rest = rest.slice(clause[0].length);
    if (!rest.startsWith(' plus ')) break;
    rest = rest.slice(' plus '.length);
  }
  return out.length ? out : null;
}

/** "At will: Command. 1/Day each: Fireball." - the list the prose stops short of. */
function spellList(spellcasting) {
  const groups = new Map();
  for (const spell of spellcasting?.spells ?? []) {
    const usage = spell.usage?.type === 'per day' ? `${spell.usage.times}/Day each` : 'At will';
    groups.set(usage, [...(groups.get(usage) ?? []), spell.name]);
  }
  return [...groups].map(([usage, names]) => `${usage}: ${names.join(', ')}.`).join(' ');
}

/**
 * A 2024 Multiattack, as the rounds it allows.
 *
 * Half of them are a choice - "two attacks, using Scimitar or Shortbow in any
 * combination", "three Rend attacks. It can replace one with a Tail attack" -
 * and the source states the choice as options beside whatever is fixed. Each
 * option made only of attack rolls becomes a whole round. The first is the
 * Multiattack; the others are kept beside it, because a scout handed only its
 * shortsword round would walk its longbow into melee.
 *
 * An option that is not an attack roll - a breath, a spell - is left to the
 * prose: it is a different kind of action, and the DM presses it separately.
 */
function rounds2024(entry, isAttack, isMelee = () => false) {
  const part = (a) => ({ name: a.action_name, count: Number(a.count) });
  const merge = (parts) => {
    const by = new Map();
    for (const p of parts) by.set(p.name, (by.get(p.name) ?? 0) + p.count);
    return [...by].map(([name, count]) => ({ name, count }));
  };
  const usable = (p) => p.name && Number.isFinite(p.count) && p.count > 0;
  const fixed = (entry.actions ?? []).map(part).filter(usable);
  const choice = entry.action_options;
  if (!choice) return fixed.length ? [merge(fixed)] : [];

  const options = choice.from.options
    .map((o) => (o.option_type === 'multiple' ? o.items : [o]).map(part))
    .filter((parts) => parts.every((p) => usable(p) && isAttack(p.name)))
    // "In any combination" offers each attack at the full count. One offered
    // for fewer is a substitution, not a round of its own.
    .filter((parts) => parts.reduce((n, p) => n + p.count, 0) >= choice.choose);
  // The same attack at a second count is a condition, not a choice: a clay
  // golem's third Slam is only there "if it used Hasten this turn".
  const names = (parts) => parts.map((p) => p.name).join();
  const rounds = options
    .filter((parts, i) => options.findIndex((o) => names(o) === names(parts)) === i)
    .map((parts) => merge([...fixed, ...parts]));
  // §246: and a were-creature's bite, in place of one of either.
  const [, swap] = /in any combination\. It can replace one attack with an? ([\w ]+) attack\./.exec(entry.desc) ?? [];
  if (swap && isAttack(swap)) {
    for (const [one, ...more] of [...rounds]) {
      if (!more.length && isMelee(one.name)) rounds.push([{ ...one, count: one.count - 1 }, { name: swap, count: 1 }]);
    }
  }
  return rounds.length ? rounds : fixed.length ? [merge(fixed)] : [];
}

/**
 * The SRD 5.2 bestiary, from dnd5eapi, with initiative from Open5e.
 *
 * **Every id is prefixed `2024:`.** 294 of the 341 have the same index as a
 * 5.1 monster, and a saved fight stores the id and nothing else - so without
 * the prefix an old encounter's aboleth would quietly become a different one.
 *
 * Open5e is a second transcription of the same document, which makes it a
 * check as well as a source: a monster whose armor class, hit points or
 * challenge rating differ between the two stops the refresh.
 */
async function monsters2024() {
  const [rows, page] = await Promise.all([
    getIndex('/api/2024/monsters'),
    getJson(`${OPEN5E}/v2/creatures/?document__key=srd-2024&limit=1000`),
  ]);
  const second = new Map(page.results.map((r) => [key(r.name), r]));
  const mod = (score) => Math.floor((score - 10) / 2);

  return distilMonsters(rows).map((base, i) => {
    const row = rows[i];
    // "Werewolf, Wolf Form" is one Open5e record with the forms inside it.
    const other = second.get(key(row.name)) ?? second.get(key(row.name.split(',')[0]));
    if (!other) throw new Error(`No second source for ${row.name}`);
    if (second.has(key(row.name)) && (
      other.armor_class !== base.ac || other.hit_points !== base.hp
      || Number(other.challenge_rating) !== base.cr
    )) {
      throw new Error(`The two SRD 5.2 sources disagree about ${row.name}`);
    }

    const attacks = new Set(row.actions.filter((a) => a.attack_bonus !== undefined).map((a) => a.name));
    const refine = (list, raw) => (list ?? []).map((entry, j) => {
      const from = raw[j];
      const out = { ...entry };
      const certain = certainDamage(from.desc);
      if (certain) out.damage = certain;
      if (from.usage?.times_in_lair) out.usage = `${out.usage}, or ${from.usage.times_in_lair}/Day in lair`;
      const spells = spellList(from.spellcasting);
      if (spells) out.desc = `${out.desc} ${spells}`;
      // Two saves are stated against a DC the prose computes. No number, no save.
      if (out.save && typeof out.save.dc !== 'number') delete out.save;
      delete out.multiattack;
      if (from.multiattack_type) {
        const [first, ...alternatives] = rounds2024(
          from,
          (name) => attacks.has(name),
          (name) => row.actions.some((a) => a.name === name && /^Melee Attack/.test(a.desc)),
        );
        if (first) out.multiattack = first;
        if (alternatives.length) out.multiattackOr = alternatives;
        // §246: "as many Bite attacks as it has heads", and it starts with five.
        if (row.index === 'hydra') out.multiattack = [{ name: 'Bite', count: 5 }];
        // The list says "Entangling Rope" and the action "Entangling Rope (Requires Magic Rope)".
        for (const part of out.multiattack ?? []) {
          part.name = row.actions.find((a) => a.name === part.name || a.name.startsWith(`${part.name} (`))?.name ?? part.name;
        }
      }
      return out;
    });

    const armor = (row.armor_class[0].armor ?? []).map((a) => a.name.toLowerCase()).join(', ');
    const initiative = other.initiative_bonus - mod(row.dexterity);
    const bonusActions = refine(distilAbilities(row.bonus_actions), row.bonus_actions);
    const either = row.size.toLowerCase() === 'medium or small';
    return {
      ...base,
      id: `2024:${base.id}`,
      // The rules compare sizes, so `size` has to be one of the six.
      size: either ? 'Medium' : base.size,
      ...(either ? { sizeNote: 'Medium or Small' } : {}),
      acNote: armor || null,
      ...(initiative ? { initiativeBonus: initiative } : {}),
      ...(row.gear ? { gear: row.gear } : {}),
      traits: refine(base.traits, row.special_abilities),
      actions: refine(base.actions, row.actions),
      legendary: refine(base.legendary, row.legendary_actions),
      reactions: refine(base.reactions, row.reactions),
      ...(bonusActions.length ? { bonusActions } : {}),
    };
  });
}

// ---------------------------------------------------------------------- main

/**
 * The fifteen conditions, both editions, in one fixture.
 *
 * 2024 rewrote every one of them - but almost entirely as *prose*. The new
 * format opens "While you have the X condition, you experience the following
 * effects" and gives each clause a bolded heading, so a text diff reports
 * fifteen changes and tells you nothing: fourteen of them say the same rule in
 * a different voice.
 *
 * That is the trap this fixture exists to make visible rather than to hide. It
 * carries both texts side by side so `srdAudit.test.ts` can ask a question a
 * diff cannot - does the 2024 text contain the specific clause the app's own
 * 2024 summary claims it does - and so a reader can see the two paragraphs
 * next to each other and judge for themselves.
 *
 * The two editions also use different field names for the same thing, which is
 * worth writing down because it produced a wrong answer on the first attempt:
 * 2014 returns `desc` as an array of bullet strings, 2024 returns
 * `description` as one string. Reading `desc` on both compared real text
 * against `undefined` and reported every condition as changed.
 */
async function conditions() {
  const list = await getJson(`${DND5EAPI}/api/2014/conditions?limit=100`);
  // Exhaustion is a track rather than a state and lives in
  // `engine/exhaustion.ts`, checked by its own tests.
  const rows = await Promise.all(list.results
    .filter((entry) => entry.index !== 'exhaustion')
    .map(async (entry) => {
      const [older, newer] = await Promise.all([
        getJson(`${DND5EAPI}/api/2014/conditions/${entry.index}`),
        getJson(`${DND5EAPI}/api/2024/conditions/${entry.index}`),
      ]);
      return [entry.index, {
        name: entry.name,
        '2014': (older.desc ?? []).join(' ').replace(/\s+/g, ' ').trim(),
        // See above: 2024 says `description`, and it is a string.
        '2024': (newer.description ?? (newer.desc ?? []).join(' ')).replace(/\s+/g, ' ').trim(),
      }];
    }));
  return Object.fromEntries(rows);
}

const SETS = {
  'srd-2014-equipment': equipment2014,
  'srd-2014-magic-items': magicItems2014,
  'srd-2014-spells': spells2014,
  'srd-2024-spells': spells2024,
  'srd-2014-core': core2014,
  'srd-2014-class-levels': classLevels2014,
  'srd-2014-subclasses': subclasses2014,
  'srd-feats-backgrounds': featsAndBackgrounds,
  'srd-2024-weapons': weapons2024,
  'srd-2024-subclasses': subclasses2024,
  'srd-invocations': invocations,
  'srd-2024-classes': classes2024,
  'srd-2024-class-features': classFeatures2024,
  'srd-2014-text': text2014,
  'srd-2024-text': text2024,
  'srd-2014-monsters': monsters2014,
  'srd-2024-monsters': monsters2024,
  'srd-starting-equipment': startingEquipment,
  'srd-conditions': conditions,
};

/*
  Each fixture's provenance line. The default is the prefix convention -
  `srd-2024*` came from SRD 5.2, everything else from SRD 5.1 - and this map
  holds the fixtures that break it: the open5e-sourced pair, and the ones that
  carry both editions side by side, keyed by edition inside. A new fixture
  that spans editions adds a line here rather than a branch to the write loop.
*/
const SOURCE_EXCEPTIONS = {
  'srd-2024-weapons': 'open5e SRD 5.2',
  'srd-2024-classes': 'open5e SRD 5.2',
  'srd-2024-monsters': 'dnd5eapi SRD 5.2, initiative from open5e SRD 5.2',
  'srd-feats-backgrounds': 'dnd5eapi SRD 5.1 and 5.2',
  'srd-conditions': 'dnd5eapi SRD 5.1 and 5.2',
  'srd-invocations': 'dnd5eapi SRD 5.1, open5e SRD 5.2',
};

const wanted = process.argv.slice(2);
const chosen = wanted.length
  ? Object.entries(SETS).filter(([name]) => wanted.some((w) => name.includes(w)))
  : Object.entries(SETS);

if (!chosen.length) {
  console.error(`No fixture matches ${wanted.join(', ')}. Known: ${Object.keys(SETS).join(', ')}`);
  process.exit(1);
}

console.log(`Refreshing ${chosen.length} fixture set(s) into src/data/srd\n`);
for (const [name, build] of chosen) {
  write(name, {
    source: SOURCE_EXCEPTIONS[name]
      ?? (name.startsWith('srd-2024') ? 'dnd5eapi SRD 5.2' : 'dnd5eapi SRD 5.1'),
    refreshed: new Date().toISOString().slice(0, 10),
    records: await build(),
  });
}
console.log('\nDone. Run `npm test` to check the tables against them.');
