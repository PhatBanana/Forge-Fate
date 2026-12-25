import { chromium } from 'playwright-core';

/*
  §228. Random tables. The DM starts with the app's three, writes a fourth that
  names one of them, rolls it, and tells the table. On a wide screen and on a
  tablet, with a player's page listening for anything it should not have heard.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 4390}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const NAMES = ['Vex', 'Odo', 'Wren', 'Bram', 'Isa', 'Tarn', 'Lune', 'Pike'];
const party = NAMES.map((name, i) => ({
  id: `p${i}`, updatedAt: 1,
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 16, dex: 14, con: 20, int: 10, wis: 12, cha: 8 }, weapons: { magicBonus: {}, mainHandId: 'longsword' }, defenses, classes: [{ classId: 'fighter', level: 20 }], spellIds: [], details: {} },
}));
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 14, h: 10 }, { id: 2, x: 18, y: 2, w: 6, h: 6 }], corridors: [], doors: [], traps: [] },
  combatants: [
    ...party.map((p, i) => ({ kind: 'character', id: `k${i}`, rosterId: p.id, initiative: 15 - i, tieBreak: 0, at: { x: 8 - (i % 4), y: 4 + Math.floor(i / 4) } })),
    { kind: 'monster', id: 'SECRETRED', monsterId: 'adult-red-dragon', label: 'Red', hp: 256, maxHp: 256, initiative: 20, tieBreak: 0, conditions: [], at: { x: 20, y: 4 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 20,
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

for (const [device, options, theme] of [
  ['tablet', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'tablet' ? 'EDEFGK' : 'EDEFGM' });
  const dm = await open(options, {
    'dnd-forge:theme:v1': theme,
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'p0', entries: party, encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ viewport: { width: 1440, height: 900 } }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);
  const shot = (what) => dm.screenshot({ path: `scratchpad/run228-${device}-${what}.png` });
  const press = (name) => dm.getByRole('button', { name, exact: true }).click();

  const fold = dm.locator('summary', { hasText: 'Random tables' });
  const drawer = dm.locator('.btl-cmd', { hasText: 'Talk' });
  if (!(await fold.isVisible().catch(() => false))) await drawer.click();
  await fold.click();
  await press('Start with three of ours');
  await press('New table');
  await dm.getByLabel('Name', { exact: true }).fill('The guard');
  await dm.getByLabel(/^Rows/).fill('1-3: UNSAID 2d4 men\n5-6: more');
  await dm.getByText('Nothing is written for 4.').waitFor();
  await dm.getByText('Nothing is written for 4.').scrollIntoViewIfNeeded();
  await shot('writing');
  await dm.getByLabel(/^Rows/).fill('1-6: UNSAID 2d4+1 men who carry this: [In their pockets]');
  await press('Done');
  await press('Roll The guard');
  await dm.waitForTimeout(400);
  const came = await dm.locator('.talk-came p').textContent();
  say(/^The guard, [1-6] UNSAID \d men who carry this: [^[]+$/.test(came), `${device}: ${came}`);
  await dm.locator('.talk-came').scrollIntoViewIfNeeded();
  await shot('rolled');
  await player.waitForTimeout(500);
  say(!player.frames_.join('').includes('UNSAID'), `${device}: the player's page was sent none of it`);
  await press('Tell the table');
  await player.locator('.talk-bubble', { hasText: 'UNSAID' }).waitFor();
  say(true, `${device}: and has it once it is told`);
  const wide = await dm.evaluate(() => [...document.querySelectorAll('.talk *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length);
  say(wide === 0, `${device}: nothing runs off the side (${wide})`);
  await dm.reload({ waitUntil: 'networkidle' });
  const again = dm.getByRole('button', { name: /run a battle|resume the fight/i }).first();
  if (await again.count()) await again.click();
  await dm.waitForTimeout(1200);
  if (!(await fold.isVisible().catch(() => false))) await drawer.click();
  await fold.click();
  await dm.waitForTimeout(500);
  say((await dm.getByRole('button', { name: 'Roll The guard' }).count()) === 1, `${device}: a reload keeps it`);
  for (const [who, page] of [['DM', dm], ['player', player]]) say(!page.errors.length, `${device}: ${who}, no console errors ${page.errors.slice(0, 2)}`);
}
await browser.close();
console.log(problems.length ? `${problems.length} problems` : 'all good');
process.exitCode = problems.length ? 1 : 0;
