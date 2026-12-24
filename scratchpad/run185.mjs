import { chromium } from 'playwright-core';

/*
  §185. Eldritch Smite and Lifedrinker on a phone and from the DM's menu, and a
  group save whose damage has a type.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });


const base = { ruleset: '2024', raceId: 'human', baseScores: { str: 16, dex: 10, con: 14, int: 8, wis: 12, cha: 16 }, weapons: { magicBonus: {} } };
const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
// +20 on the sword, so a hit is as good as certain and the probe is about what follows it.
const blade = { mainHandId: 'longsword', magicBonus: { longsword: 20 } };
const warlock = (name) => ({ ...base, name, defenses, weapons: blade, classes: [{ classId: 'warlock', level: 9 }], classOptionIds: ['pact-of-the-blade', 'thirsting-blade', 'eldritch-smite', 'lifedrinker'] });
const wren = { id: 'a', updatedAt: 1, build: warlock('Wren') };
const odo = { id: 'b', updatedAt: 1, build: warlock('Odo') };
const ash = { id: 'c', updatedAt: 1, build: { ...base, name: 'Ash', defenses, classes: [{ classId: 'barbarian', level: 5 }] } };
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 12, tieBreak: 0, at: { x: 4, y: 4 } },
    { kind: 'character', id: 'k3', rosterId: 'c', initiative: 2, tieBreak: 0, at: { x: 7, y: 7 } },
    { kind: 'monster', id: 'm1', monsterId: 'goblin', label: 'Goblin', hp: 400, maxHp: 400, initiative: 5, tieBreak: 0, conditions: [], at: { x: 4, y: 3 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};

const open = async (options, store) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.frames_ = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('websocket', (ws) => ws.on('framereceived', (f) => page.frames_.push(String(f.payload).replace(/^[^{]*/, ''))));
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};


// A whole play state, as storage keeps it, with a rage already on.
const raging = { currentHp: null, tempHp: 0, hitDiceSpent: {}, slotsSpent: [], pactSpent: 0, resourcesSpent: {}, ammoSpent: {}, conditions: [], exhaustion: 0, deathSaves: { successes: 0, failures: 0 }, rage: { rounds: 100, fresh: true }, turn: { action: false, bonusAction: false, reaction: false, moved: 0, dashes: 0 } };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const relay = JSON.stringify({ url: 'ws://localhost:4390', room });
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'c', entries: [wren, odo, { ...ash, play: raging }], encounter }),
});
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
await dm.waitForTimeout(1500);

/** A character's play, as the DM's device last told the table. */
const kept = (id) => {
  const state = player.frames_.filter((f) => f.startsWith('{"kind":"state"')).at(-1);
  return JSON.parse(state).roster.entries.find((e) => e.id === id).play;
};
const sit = async (options, theme, name) => {
  const page = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = page.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await page.getByRole('button', { name: `Sit as ${name}` }).click();
  await page.waitForTimeout(800);
  return page;
};
const player = await sit(PHONE, 'dark', 'Wren');
const other = await sit({ viewport: { width: 1200, height: 900 } }, 'light', 'Odo');
await dm.getByRole('button', { name: /start the fight/i }).first().click();
await player.waitForTimeout(900);
const bar = player.getByRole('region', { name: 'Your turn' });
const press = async (label, exact = false) => {
  await bar.getByRole('button', { name: label, exact }).first().click();
  await player.waitForTimeout(500);
};
const told = async () => (await player.getByRole('log', { name: 'What happened' }).innerText({ timeout: 1500 }).catch(() => ''));


const logText = () => dm.evaluate(() => document.body.innerText);
const endTurn = async () => { await dm.getByRole('button', { name: /next turn|end turn/i }).first().click(); await dm.waitForTimeout(700); };

const foe = () => { const s = JSON.parse(player.frames_.filter((f) => f.startsWith('{"kind":"state"')).at(-1)); return JSON.stringify(s).includes('prone'); };
const swing = async () => {
  await press(/^Longsword/);
  await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /^Goblin/ }).click();
  await press(/^Attack with Longsword/);
};
say(!/Eldritch Smite/.test(await bar.innerText()), 'phone: no smite before a hit');
await swing();
say(/(necrotic|psychic|radiant)/.test(await told()), `phone: ${await told()}`);
const offer = await bar.innerText();
say(/Eldritch Smite 6d8/.test(offer) && /knocked prone/.test(offer), 'phone: the smite is offered after it');
await player.screenshot({ path: 'scratchpad/run185-phone-offer.png', fullPage: true });
await press(/^Eldritch Smite 6d8, knocked prone/);
say(/takes a pact slot/.test(await bar.innerText()), 'phone: it says what it takes');
await press(/^Eldritch Smite 6d8, knocked prone/);
say(/Eldritch Smite.*force to Goblin, knocked prone/.test(await told()), `phone: ${await told()}`);
say(kept('a').pactSpent === 1 && foe(), 'phone: one pact slot, and the goblin is down');
await swing();
say(!/necrotic|psychic|radiant/.test(await told()), 'phone: the second hit has no Lifedrinker');
say(!/Eldritch Smite 6d8/.test(await bar.innerText()), 'phone: and no second smite');
await player.screenshot({ path: 'scratchpad/run185-phone-told.png', fullPage: true });
await endTurn();

// Odo from the DM's own menu.
await dm.getByRole('button', { name: /^Attack/ }).first().click();
await dm.getByRole('button', { name: 'vs…' }).first().click();
await dm.locator('.is-aim, [data-aim], button').filter({ hasText: /^Goblin/ }).first().click().catch(() => {});
await dm.waitForTimeout(600);
const menuSmite = dm.getByRole('button', { name: /^Eldritch Smite 6d8$/ }).first();
say(await menuSmite.count() > 0, 'dm: the menu offers it after the hit');
await dm.screenshot({ path: 'scratchpad/run185-dm-menu.png' });
if (await menuSmite.count()) await menuSmite.click();
await dm.waitForTimeout(500);
say(/Odo — Eldritch Smite/.test(await logText()) && kept('b').pactSpent === 1, 'dm: and it lands');

// A group save with a type, on a raging barbarian.
await dm.getByRole('button', { name: /^areas/i }).or(dm.getByRole('tab', { name: /^areas/i })).first().click();
await dm.waitForTimeout(400);
await dm.getByLabel('DC', { exact: true }).fill('60');
await dm.getByLabel('Damage', { exact: true }).fill('10');
await dm.locator('select').filter({ hasText: 'not said' }).selectOption('slashing');
await dm.getByRole('button', { name: /roll the room/i }).click();
await dm.getByRole('button', { name: /^apply 10 slashing damage/i }).scrollIntoViewIfNeeded();
await dm.screenshot({ path: 'scratchpad/run185-dm-save.png' });
await dm.getByRole('button', { name: /^apply 10 slashing damage/i }).click();
await dm.waitForTimeout(500);
say(/Ash — resists slashing: 10 → 5/.test(await logText()), 'dm: the raging one takes half');
for (const [who, p] of [['phone', player], ['desktop', other]]) {
  say((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${who}: nothing runs off the side`);
}
say(dm.errors.length + player.errors.length + other.errors.length === 0, `no console errors ${[...dm.errors, ...player.errors, ...other.errors].slice(0, 3).join(' | ')}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
