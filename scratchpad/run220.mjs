import { chromium } from 'playwright-core';

/*
  §220. A player opens, shuts and tries a locked door from their own device:
  before a fight, then in one, where the second go takes the action.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 4390}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const person = (id, name) => ({
  id, updatedAt: 1,
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'fighter', level: 5 }], spellIds: [], details: {} },
});

const open = async (options, store) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(10000);
  page.errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};
const roster = (encounter) => JSON.stringify({ activeId: 'a', entries: [person('a', 'Vex')], encounter });

// ------------------------------------------------------------- the table
const p = (x, y) => ({ x, y });
const DOOR = { x: 9, y: 4, w: 0, h: 1 };
const NORTH = { x: 8, y: 4, w: 1, h: 0 };
const layout = {
  rooms: [{ id: 1, x: 1, y: 1, w: 22, h: 14 }], corridors: [], doors: [], traps: [],
  walls: [{ x: 9, y: 1, w: 0, h: 3 }, { x: 9, y: 5, w: 0, h: 10 }, { x: 1, y: 4, w: 7, h: 0 }], gates: [DOOR, NORTH],
};
const wolf = { kind: 'monster', id: 'w1', monsterId: 'wolf', label: 'Wolf', hp: 11, maxHp: 11, initiative: 10, tieBreak: 0, conditions: [], at: p(11, 4) };
for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'DQQRSA' : 'DQQRSB' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': roster({
      mapSize: 'small', mapSeed: 'doors', mapRooms: 0, mapLayout: layout, fog: true,
      combatants: [{ kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: p(8, 4) }, wolf],
      turnIndex: -1, round: 0, nextSeq: 9,
    }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const seat = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = seat.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await seat.getByRole('button', { name: 'Sit as Vex' }).click();
  await seat.waitForTimeout(1500);
  const wolves = async () => (await seat.locator('.dmap-token').evaluateAll((all) => all.map((t) => t.dataset.at))).includes('11,4');
  const shot = async (what) => {
    await seat.locator('.dmap').first().scrollIntoViewIfNeeded();
    await seat.screenshot({ path: `scratchpad/run220-${device}-${what}.png` });
  };
  const doors = seat.getByRole('group', { name: 'Doors' });
  const door = (name) => doors.getByRole('button', { name });
  const press = async (name) => { await door(name).click(); await seat.waitForTimeout(1200); if (process.env.TALK) console.log((await seat.locator('.seat-dock').innerText()).slice(0, 300)); };
  say(!(await wolves()) && (await doors.getByRole('button').count()) === 2, `${device}: two doors, and no wolf: ${await doors.innerText().catch(() => 'none')}`);
  const size = await door(/east/).boundingBox();
  say(device !== 'phone' || size.height >= 44, `${device}: a door button is ${Math.round(size.height)} px high`);
  await doors.scrollIntoViewIfNeeded();
  await seat.screenshot({ path: `scratchpad/run220-${device}-buttons.png` });
  await press(/Open the east/);
  say(await wolves(), `${device}: they opened it themselves and see the wolf`);
  await shot('open');
  await press(/Shut the east/);
  say(!(await wolves()), `${device}: and shut it again`);

  // The DM locks the north one.
  const plan = dm.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' });
  if (await plan.count()) await plan.click();
  const tool = dm.getByRole('button', { name: 'Lock doors' });
  if (!(await tool.isVisible().catch(() => false))) await dm.getByRole('button', { name: /^Field/ }).first().click();
  await tool.click();
  await dm.screenshot({ path: `scratchpad/run220-${device}-dm-tools.png` });
  await dm.getByRole('button', { name: /^Field/ }).first().click();
  await dm.locator('.dmap').first().scrollIntoViewIfNeeded();
  const spot = await dm.locator('.dmap').first().evaluate((el) => {
    const q = new DOMPoint(8.5 * 14, 3.5 * 14).matrixTransform(el.getScreenCTM());
    return [q.x, q.y];
  });
  await dm.mouse.click(...spot);
  await dm.waitForTimeout(1200);
  say((await dm.locator('.dmap-gate.is-locked').count()) === 1, `${device}: the DM locks the north door`);
  await dm.screenshot({ path: `scratchpad/run220-${device}-dm.png` });
  say((await seat.locator('.dmap-gate.is-locked').count()) === 0, `${device}: the player is not shown the lock`);
  await press(/Open the north/);
  say(await seat.getByText('It is locked.').isVisible(), `${device}: and finds it locked`);
  await shot('locked');

  // The fight begins, and the hero is first.
  await dm.keyboard.press('Escape');
  await dm.getByRole('button', { name: /Start the fight/ }).first().click();
  await seat.waitForTimeout(1800);
  say(/free/.test(await door(/east/).innerText()), `${device}: in the fight the first is free`);
  await press(/Open the east/);
  say(/takes your action/.test(await door(/east/).innerText()), `${device}: the next takes the action`);
  await doors.scrollIntoViewIfNeeded();
  await seat.screenshot({ path: `scratchpad/run220-${device}-fight.png` });
  await press(/Shut the east/);
  say((await doors.count()) === 0 && !(await wolves()), `${device}: then there is no third`);
  const errors = [...dm.errors, ...seat.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
  await seat.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
