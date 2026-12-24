import { chromium } from 'playwright-core';

/*
  §183. Rage in a fight. A 2024 barbarian on a phone rages, hits, is hit, keeps
  the rage going with the bonus action and then lets it run out; the DM starts a
  2014 one from the command menu.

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
const axe = { mainHandId: 'greataxe', magicBonus: {} };
const wren = { id: 'a', updatedAt: 1, build: { ...base, name: 'Wren', defenses, weapons: axe, classes: [{ classId: 'barbarian', level: 5 }] } };
const odo = { id: 'b', updatedAt: 1, build: { ...base, ruleset: '2014', name: 'Odo', defenses, weapons: axe, classes: [{ classId: 'barbarian', level: 9 }] } };
const ash = { id: 'c', updatedAt: 1, build: { ...base, name: 'Ash', classes: [{ classId: 'ranger', level: 10 }] } };
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 12, tieBreak: 0, at: { x: 3, y: 5 } },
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


const logText = () => dm.evaluate(() => document.body.innerText);
const endTurn = async () => { await dm.getByRole('button', { name: /next turn|end turn/i }).first().click(); await dm.waitForTimeout(700); };
await press(/^Rage/);
await press('Rage', true);
say(kept('a').rage?.rounds === 100, `phone: raging, ${JSON.stringify(kept('a').rage)}`);
say(/flies into a rage/.test(await told()), 'phone: told so');
say(/bonus action spent/i.test(await bar.innerText()), 'phone: it took the bonus action');
await player.screenshot({ path: 'scratchpad/run183-phone-raging.png', fullPage: true });
const sheetText = await player.evaluate(() => document.body.textContent);
say(/Raging: \+2 on Strength hits/.test(sheetText), 'phone: the sheet says what it does');
say(/1d12\+5/.test(sheetText), 'phone: the axe reads 1d12+5');
await press(/^Greataxe/);
await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /^Goblin/ }).click();
await press(/^Attack with Greataxe/);
say(/Greataxe \(Rage \+2\)/.test(await logText()), `dm: ${(await logText()).split('\n').find((l) => /Greataxe \(Rage/.test(l))}`);
await endTurn();
say(kept('a').rage, 'phone: still raging after a turn with an attack');

// Odo, 2014, from the DM's own menu.
await dm.getByRole('button', { name: /^bonus/i }).first().click();
await dm.waitForTimeout(300);
await dm.screenshot({ path: 'scratchpad/run183-dm-menu.png' });
await dm.getByRole('button', { name: 'Rage', exact: true }).first().click();
await dm.waitForTimeout(500);
say(kept('b').rage?.rounds === 10, `dm: Odo rages for a minute, ${JSON.stringify(kept('b').rage)}`);
await endTurn();
say(!kept('b').rage && /Odo's rage runs out/.test(await logText()), 'dm: he did nothing with it, so it ran out');

await endTurn(); // the goblin
await player.waitForTimeout(500);
await press(/^Keep raging/);
await press('Keep raging', true);
await endTurn();
say(kept('a').rage?.rounds === 99, `phone: a bonus action kept it, ${JSON.stringify(kept('a').rage)}`);
await endTurn(); await endTurn();
await endTurn();
say(!kept('a').rage && /Wren's rage runs out/.test(await logText()), 'phone: and a quiet turn ended it');
await dm.screenshot({ path: 'scratchpad/run183-dm.png' });
await other.screenshot({ path: 'scratchpad/run183-seat-light.png', fullPage: true });
for (const [who, p] of [['phone', player], ['desktop', other]]) {
  say((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${who}: nothing runs off the side`);
}
say(dm.errors.length + player.errors.length + other.errors.length === 0, `no console errors ${[...dm.errors, ...player.errors, ...other.errors].slice(0, 3).join(' | ')}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
