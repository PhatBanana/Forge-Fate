import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

/*
  §225. How long the app is busy after each thing a hand does: a pan, a wheel, a
  hover, a step, a letter typed. Prints milliseconds of main thread a step, and
  the slowest one. It does not fail on a number, because every machine has its own.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
  ONLY=giant runs what matches. PROFILE=1 also says where the time went.
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 4390}`;
const ONLY = new RegExp(process.env.ONLY ?? '.');
const browser = await chromium.launch({ executablePath: EXE, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const rows = [];

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const NAMES = ['Vex', 'Bram', 'Isolde', 'Quill', 'Tamsin'];
const people = NAMES.map((name, i) => ({
  id: `p${i}`, updatedAt: 1,
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 14, dex: 14, con: 14, int: 16, wis: 10, cha: 10 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: i % 2 ? 'wizard' : 'fighter', level: 5 }], spellIds: i % 2 ? ['fireball', 'magic-missile', 'shield'] : [], details: {} },
}));

/** Every square painted, and twelve huts with walls. What a slab comes in as. */
const painted = (width, height) => {
  const terrain = {}, elevation = {};
  for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) {
    const [u, v] = [x % 30, y % 30];
    const hut = u >= 8 && u <= 18 && v >= 12 && v <= 20;
    const rim = hut && (u === 8 || u === 18 || v === 12 || v === 20) && !(u === 13 && v === 12);
    terrain[`${x},${y}`] = rim ? 'wall' : hut ? 'planks' : (x * 7 + y * 13) % 47 === 0 ? 'tree' : 'grass';
    if (hut && !rim) elevation[`${x},${y}`] = 1;
  }
  return { mapRooms: 0, terrain, elevation };
};
const MAPS = {
  medium: { mapSize: 'medium', mapRooms: 9 },
  giant: { mapSize: 'giant', ...painted(128, 96) },
};
const fight = (map) => ({
  mapSeed: 'speed', ...map, fog: true,
  combatants: [
    ...people.map((p, i) => ({ kind: 'character', id: `k${i}`, rosterId: p.id, initiative: 20 - i, tieBreak: 0, at: SPOTS[i] })),
    ...Array.from({ length: 12 }, (_, i) => ({ kind: 'monster', id: `m${i}`, monsterId: 'goblin', label: `Goblin ${i + 1}`, hp: 7, maxHp: 7, initiative: 10, tieBreak: i, conditions: [], at: SPOTS[5 + i] })),
  ],
  turnIndex: 0, round: 1, nextSeq: 99,
});
const SPOTS = Array.from({ length: 17 }, (_, i) => ({ x: 20 + (i % 6), y: 4 + Math.floor(i / 6) }));

const open = async (options, encounter, more = {}) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(15000);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, { ...(encounter && { 'dnd-forge:roster:v1': JSON.stringify({ activeId: 'p1', entries: people, encounter }) }), ...more });
  page.cdp = await page.context().newCDPSession(page);
  await page.cdp.send('Performance.enable');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};
const busy = async (page) => Object.fromEntries((await page.cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value * 1000]));
const settle = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0))));

/** Does it `times` over, and says what each one cost. */
const cost = async (page, name, times, act) => {
  if (!ONLY.test(name)) return;
  await page.waitForTimeout(600);
  if (process.env.PROFILE) { await page.cdp.send('Profiler.enable'); await page.cdp.send('Profiler.start'); }
  const first = await busy(page);
  let [was, slowest] = [first.TaskDuration, 0];
  for (let i = 0; i < times; i++) {
    await act(i);
    await settle(page);
    const now = (await busy(page)).TaskDuration;
    slowest = Math.max(slowest, now - was);
    was = now;
  }
  const last = await busy(page);
  const each = (key) => (last[key] - first[key]) / times;
  rows.push({ name, ms: each('TaskDuration'), slowest, script: each('ScriptDuration'), style: each('RecalcStyleDuration') + each('LayoutDuration') });
  const row = rows.at(-1);
  console.log(`${name.padEnd(44)} ${row.ms.toFixed(1).padStart(7)} ms   slowest ${row.slowest.toFixed(0).padStart(5)}   script ${row.script.toFixed(1).padStart(6)}   style ${row.style.toFixed(1).padStart(6)}`);
  if (process.env.PROFILE) {
    const { profile } = await page.cdp.send('Profiler.stop');
    const self = new Map();
    const step = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((id, i) => {
      const { functionName, url, lineNumber, columnNumber } = step.get(id).callFrame;
      const key = `${functionName || '(anonymous)'} ${url.split('/').at(-1)}:${lineNumber}:${columnNumber}`;
      self.set(key, (self.get(key) ?? 0) + profile.timeDeltas[i] / 1000);
    });
    for (const [key, ms] of [...self].filter(([k]) => !k.startsWith('(idle)')).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`      ${(ms / times).toFixed(2).padStart(8)}  ${key}`);
  }
};

const DESK = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

// ------------------------------------------------------------- the DM's table
for (const [size, map] of Object.entries(MAPS)) {
  if (!ONLY.test(size)) continue;
  const dm = await open(DESK, fight(map));
  await cost(dm, `${size}: open the table`, 1, async () => {
    await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
    await dm.locator('svg.dmap').first().waitFor();
  });
  await dm.waitForTimeout(1500);
  const box = await dm.locator('svg.dmap').first().boundingBox();
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await cost(dm, `${size}: hover a square`, 20, (i) => dm.mouse.move(mid.x - 200 + i * 23, mid.y + i * 3));
  await cost(dm, `${size}: wheel`, 10, () => dm.mouse.wheel(0, -100));
  await dm.mouse.down({ button: 'right' });
  await cost(dm, `${size}: pan`, 20, (i) => dm.mouse.move(mid.x + i * 6, mid.y + i * 4));
  await dm.mouse.up({ button: 'right' });
  await dm.getByRole('button', { name: 'Fit the whole map' }).click();
  await cost(dm, `${size}: pick somebody`, 6, (i) => dm.getByRole('button', { name: `Show ${i % 2 ? 'Bram' : 'Isolde'} in the rail` }).first().click());
  await cost(dm, `${size}: end a turn`, 4, () => dm.keyboard.press('Space'));
  await cost(dm, `${size}: undo`, 3, () => dm.getByRole('button', { name: /undo/i }).first().click());
  await cost(dm, `${size}: open a menu`, 4, (i) => dm.getByRole('navigation', { name: 'Battle menus' }).getByRole('button', { name: i % 2 ? /fighters/i : /field/i }).click());
  await dm.screenshot({ path: `scratchpad/run225-${size}.png` });
  await dm.keyboard.press('Escape');
  await dm.getByRole('button', { name: '3D view' }).click();
  await dm.locator('.board3d[data-ready]').waitFor();
  await dm.waitForTimeout(2500);
  await cost(dm, `${size}: 3D hover`, 20, (i) => dm.mouse.move(mid.x - 200 + i * 23, mid.y + i * 3));
  await cost(dm, `${size}: 3D end a turn`, 3, () => dm.keyboard.press('Space'));
  await dm.context().close();
}

// ------------------------------------------------------------- a player's phone
for (const [size, map] of Object.entries(MAPS)) {
  if (!ONLY.test(`${size} phone`)) continue;
  const relay = { 'dnd-forge:relay:v1': JSON.stringify({ url: RELAY, room: size === 'giant' ? 'SPDGNT' : 'SPDMED' }) };
  const dm = await open(DESK, fight(map), relay);
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(2000);
  const seat = await open(PHONE, null, relay);
  await seat.cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const start = seat.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await cost(seat, `${size} phone: sit down`, 1, async () => {
    await seat.getByRole('button', { name: 'Sit as Vex' }).click();
    await seat.locator('svg.dmap').first().waitFor();
  });
  await cost(seat, `${size} phone: zoom`, 6, (i) => seat.getByRole('button', { name: /^zoom (in|out)/i }).nth(i % 3 === 2 ? 0 : 1).click());
  await cost(seat, `${size} phone: hear a turn end`, 4, async () => { await dm.keyboard.press('Space'); await seat.waitForTimeout(600); });
  await seat.context().close();
  await dm.context().close();
}

// ------------------------------------------------------------- the workshop
/** Two floors, so the cutting of one floor out of a map is timed too. */
const tower = () => {
  const terrain = {};
  for (const [key, kind] of Object.entries(MAPS.giant.terrain)) {
    const [x, y] = key.split(',').map(Number);
    terrain[key] = kind;
    terrain[`${x + 1000},${y}`] = kind;
  }
  return { mapSeed: 'speed', mapSize: 'giant', mapRooms: 0, terrain, layout: { rooms: [], corridors: [], doors: [], traps: [], storeys: 2, flights: [{ x: 5, y: 5 }] } };
};
for (const [name, map] of Object.entries({ workshop: { mapSeed: 'speed', ...MAPS.giant }, tower: tower() })) {
  if (!ONLY.test(name)) continue;
  const page = await open(DESK, null, { 'dnd-forge:dungeons:v1': JSON.stringify({ dungeons: [{ id: 'd1', name: 'Speed', savedAt: 1, map }] }) });
  await page.getByRole('button', { name: /^Dungeons/ }).first().click();
  await cost(page, `${name}: open a giant map`, 1, () => page.getByRole('button', { name: 'Open Speed' }).click());
  await page.getByRole('button', { name: 'Water', exact: true }).first().click();
  const box = await page.locator('svg.dmap').first().boundingBox();
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await cost(page, `${name}: hover with a brush`, 20, (i) => page.mouse.move(mid.x - 200 + i * 11, mid.y - 60));
  await page.mouse.down();
  await cost(page, `${name}: paint`, 20, (i) => page.mouse.move(mid.x - 100 + i * 11, mid.y + 30));
  await page.mouse.up();
  await page.context().close();
}

// ------------------------------------------------------------- the rest
if (ONLY.test('builder')) {
  const page = await open(DESK, { combatants: [], turnIndex: -1, round: 0, nextSeq: 1 });
  await cost(page, 'builder: open', 1, async () => {
    await page.getByRole('button', { name: /^(Builder|Characters?|Build)/ }).first().click();
    await page.getByLabel('Character name').first().waitFor();
  });
  const box = page.getByLabel('Character name').first();
  await box.click();
  await cost(page, 'builder: type a letter', 12, (i) => page.keyboard.press('abcdefghijkl'[i]));
  await page.context().close();
}
if (ONLY.test('load')) {
  for (const [name, encounter] of [['load: nothing kept', null], ['load: a giant fight kept', fight(MAPS.giant)]]) {
    const page = await open(DESK, encounter);
    const took = [];
    for (let i = 0; i < 5; i++) {
      await page.reload({ waitUntil: 'networkidle' });
      took.push(await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0].startTime));
    }
    took.sort((a, b) => a - b);
    rows.push({ name, ms: took[2], slowest: took[4] });
    console.log(`${name.padEnd(44)} ${took[2].toFixed(0).padStart(7)} ms to the first words, middle of five`);
    await page.context().close();
  }
}
await browser.close();
if (process.env.SAVE) writeFileSync(process.env.SAVE, JSON.stringify(rows, null, 1));
console.log(errors.length ? `\nconsole errors: ${errors.slice(0, 3).join(' | ')}` : '\nNo console errors.');
