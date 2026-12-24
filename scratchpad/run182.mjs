import { chromium } from 'playwright-core';

/*
  §182. Three 2024 features that were only text. A sorcerer on a phone calls on
  Innate Sorcery and casts over a real relay; a barbarian's seat offers Primal
  Knowledge's checks; a ranger's short rest takes off a level of exhaustion.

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
const wren = { id: 'a', updatedAt: 1, build: { ...base, name: 'Wren', classes: [{ classId: 'sorcerer', level: 5 }], spellIds: ['fire-bolt', 'fireball'], preparedIds: ['fireball'] } };
const odo = { id: 'b', updatedAt: 1, build: { ...base, name: 'Odo', defenses: { armorId: 'none' }, classes: [{ classId: 'barbarian', level: 5 }] }, play: { rage: { rounds: 50 } } };
const ash = { id: 'c', updatedAt: 1, build: { ...base, name: 'Ash', classes: [{ classId: 'ranger', level: 10 }] }, play: { exhaustion: 2 } };
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 12, tieBreak: 0, at: { x: 3, y: 5 } },
    { kind: 'monster', id: 'm1', monsterId: 'goblin', label: 'Goblin', hp: 40, maxHp: 59, initiative: 5, tieBreak: 0, conditions: [], at: { x: 8, y: 3 } },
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


const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const relay = JSON.stringify({ url: 'ws://localhost:4390', room });
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'c', entries: [wren, odo, ash], encounter }),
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

await player.screenshot({ path: 'scratchpad/run182-phone-turn.png', fullPage: true });
await press(/^Innate Sorcery/);
await player.screenshot({ path: 'scratchpad/run182-phone-aimed.png', fullPage: true });
await press('Innate Sorcery', true);
await player.waitForTimeout(400);
say(/calls on Innate Sorcery/.test(await told()), `sorcerer: ${await told()}`);
say(kept('a').innateSorcery === 10, 'sorcerer: ten rounds of it, on the DM’s device');
say(/bonus action spent/i.test(await bar.innerText()), 'sorcerer: it took the bonus action');
await press(/^Fire Bolt/);
await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /^Goblin/ }).click();
await press(/^Cast Fire Bolt/);
await dm.waitForTimeout(400);
const log = await dm.evaluate(() => document.body.innerText);
say(/advantage: Innate Sorcery/.test(log), `sorcerer: ${log.split('\n').find((l) => /Fire Bolt \d/.test(l))}`);
await player.screenshot({ path: 'scratchpad/run182-phone-told.png', fullPage: true });
say(/Innate Sorcery: Sorcerer spells at DC \d+, with advantage to hit/.test(await player.evaluate(() => document.body.textContent)), 'sorcerer: their own sheet says it is on');

const page = await other.evaluate(() => document.body.textContent);
say(/Stealth \(Strength, raging\)/.test(page), 'barbarian: the seat offers Stealth as Strength');
await other.screenshot({ path: 'scratchpad/run182-barbarian.png', fullPage: true });
for (const [who, p] of [['phone', player], ['desktop', other]]) {
  say((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${who}: nothing runs off the side`);
}
say(dm.errors.length + player.errors.length + other.errors.length === 0, `no console errors ${[...dm.errors, ...player.errors, ...other.errors].slice(0, 3).join(' | ')}`);
// The ranger at home: the paper sheet, and an hour's rest.
const home = await open({ viewport: { width: 1200, height: 900 } }, {
  'dnd-forge:theme:v1': 'light',
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'c', entries: [ash] }),
});
await home.getByRole('button', { name: /The character sheet/ }).first().click();
await home.waitForTimeout(800);
const paper = home.getByRole('button', { name: /paper/i }).first();
if (await paper.count()) await paper.click();
await home.waitForTimeout(400);
await home.screenshot({ path: 'scratchpad/run182-home.png' });
const track = async () => /(\d)\/6/.exec(await home.evaluate(() => document.body.innerText))?.[1];
const before = await track();
await home.getByRole('button', { name: 'Short rest' }).first().click();
await home.waitForTimeout(300);
say(before === '2' && (await track()) === '1', `ranger: exhaustion ${before}, a short rest, ${await track()}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
