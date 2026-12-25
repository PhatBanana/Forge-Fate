import { chromium } from 'playwright-core';

/*
  §219. A Universal VTT map brought into the workshop, taken to the table, and
  its doors opened there. The map file is made here: a hall with a straight wall
  and a door, a second door standing open, a round tower and two lights.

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

const p = (x, y) => ({ x, y });
const ring = Array.from({ length: 25 }, (_, i) => p(18 + 4 * Math.cos((i * Math.PI) / 12), 8 + 4 * Math.sin((i * Math.PI) / 12)));
const LINES = [[p(1, 1), p(23, 1), p(23, 15), p(1, 15), p(1, 1)], [p(9, 1), p(9, 15)], ring];
const DOORS = [{ bounds: [p(9, 4), p(9, 5)], closed: true }, { bounds: [p(9, 11), p(9, 12)], closed: false }, { bounds: [p(14, 7.5), p(14, 8.5)], closed: true }];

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

// ------------------------------------------------------------ the workshop
const page = await open({ viewport: { width: 1440, height: 900 } }, { 'dnd-forge:theme:v1': 'dark', 'dnd-forge:roster:v1': roster({ combatants: [], turnIndex: -1, round: 0, nextSeq: 1 }) });
const image = await page.evaluate(([lines, doors]) => {
  const c = document.createElement('canvas');
  [c.width, c.height] = [24 * 40, 16 * 40];
  const g = c.getContext('2d');
  for (let x = 0; x < 24; x++) for (let y = 0; y < 16; y++) {
    g.fillStyle = (x + y) & 1 ? '#b8a07a' : '#ab936e';
    g.fillRect(x * 40, y * 40, 40, 40);
  }
  const line = (all, colour, wide) => {
    [g.strokeStyle, g.lineWidth] = [colour, wide];
    g.beginPath();
    all.forEach((q, i) => (i ? g.lineTo(q.x * 40, q.y * 40) : g.moveTo(q.x * 40, q.y * 40)));
    g.stroke();
  };
  lines.forEach((l) => line(l, '#3a2f24', 5));
  doors.forEach((d) => line(d.bounds, '#c0392b', 7));
  return c.toDataURL('image/png').split(',')[1];
}, [LINES, DOORS]);
const map = {
  format: 0.3,
  resolution: { map_origin: p(0, 0), map_size: p(24, 16), pixels_per_grid: 40 },
  line_of_sight: LINES,
  objects_line_of_sight: [[p(3, 12), p(5, 12), p(5, 13), p(3, 12)]],
  portals: DOORS,
  lights: [{ position: p(5.5, 4.5), range: 8, intensity: 1, color: 'ffffaa77' }, { position: p(18, 8), range: 6, intensity: 1, color: 'ffffaa77' }],
  environment: { baked_lighting: false, ambient_light: 'ff000000' },
  image,
};
await page.getByRole('button', { name: /dungeons|build a dungeon/i }).first().click();
await page.waitForTimeout(800);
const choose = (body) => page.getByLabel('Choose a map picture').setInputFiles({ name: 'Keep.dd2vtt', mimeType: 'application/octet-stream', buffer: Buffer.from(JSON.stringify(body)) });
await choose({ nothing: true });
await page.getByText('That is not a Universal VTT map').waitFor();
say((await page.locator('.dmap-edge').count()) === 0, 'workshop: a file that is something else is turned down');
await choose(map);
const note = page.getByText(/^Brought in/);
await note.waitFor();
say(/3 doors and 2 lights/.test(await note.innerText()), `workshop: ${await note.innerText()}`);
say((await page.locator('.dmap-gate').count()) >= 3 && (await page.locator('.dmap-art image').count()) === 1, 'workshop: doors and the picture are on the plan');
await page.getByRole('button', { name: 'Fit the whole map' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: 'scratchpad/run219-workshop.png' });
await page.getByRole('button', { name: '3D view' }).click();
await page.locator('.board3d[data-ready]').waitFor();
await page.waitForTimeout(2000);
await page.screenshot({ path: 'scratchpad/run219-workshop-3d.png' });
await page.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' }).click();
await page.getByRole('button', { name: /↶ Undo/ }).click();
say((await page.locator('.dmap-edge, .dmap-gate, .dmap-art image').count()) === 0, 'workshop: one undo takes all of it back');
await page.getByRole('button', { name: /Redo/ }).first().click();
say((await page.locator('.dmap-gate').count()) >= 3, 'workshop: and redo brings it again');
await page.getByLabel('Name this dungeon').fill('The keep');
await page.getByRole('button', { name: 'Save this map' }).click();
await page.waitForTimeout(500);
const saved = await page.evaluate(() => new Promise((done) => {
  const asked = indexedDB.open('dnd-forge');
  asked.onsuccess = () => {
    const got = asked.result.transaction('kv').objectStore('kv').get('dnd-forge:dungeons:v1');
    got.onsuccess = () => done(got.result);
  };
}));
const kept = JSON.parse(saved ?? '{}').dungeons?.[0]?.map;
say(kept?.lights?.length === 2 && kept?.layout?.gates?.length >= 3, `workshop: saved with its lights and doors (${kept?.lights?.length}, ${kept?.layout?.gates?.length})`);
say(!page.errors.length, `workshop: no console errors ${page.errors.slice(0, 2).join(' | ')}`);
await page.context().close();

// ------------------------------------------------------------- the table
const wolf = { kind: 'monster', id: 'w1', monsterId: 'wolf', label: 'Wolf', hp: 11, maxHp: 11, initiative: 10, tieBreak: 0, conditions: [], at: p(11, 4) };
for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'DQQRSA' : 'DQQRSB' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': roster({
      mapSize: kept.mapSize, mapSeed: kept.mapSeed, mapRooms: 0, mapLayout: kept.layout, fog: true,
      lights: kept.lights.map((l, i) => ({ ...l, id: `l${i}` })), ambientLight: 'dark',
      combatants: [{ kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: p(7, 4) }, wolf],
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
    await seat.screenshot({ path: `scratchpad/run219-${device}-${what}.png` });
  };
  say(!(await wolves()), `${device}: the wolf behind the door is not on the player's map`);
  await shot('shut');
  const plan = dm.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' });
  if (await plan.count()) await plan.click();
  const tool = dm.getByRole('button', { name: 'Open and shut doors' });
  if (!(await tool.isVisible().catch(() => false))) await dm.getByRole('button', { name: /^Field/ }).first().click();
  await tool.click();
  // The drawer lies over this part of the map. The tool stays in hand without it.
  await dm.getByRole('button', { name: /^Field/ }).first().click();
  const click = async (x, y) => {
    await dm.locator('.dmap').first().scrollIntoViewIfNeeded();
    const at = await dm.locator('.dmap').first().evaluate((el, [x, y]) => {
      const q = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
      return [q.x, q.y];
    }, [x, y]);
    await dm.mouse.click(...at);
    await dm.waitForTimeout(1500);
  };
  await click(8, 4);
  say(await wolves(), `${device}: opened, the player sees the wolf`);
  await shot('open');
  await dm.screenshot({ path: `scratchpad/run219-${device}-dm.png` });
  await seat.getByRole('button', { name: /^3D/ }).first().click();
  await seat.waitForTimeout(2500);
  await shot('open-3d');
  await seat.getByRole('button', { name: 'Plan', exact: true }).first().click();
  await click(8, 4);
  say(!(await wolves()), `${device}: shut again, it is gone`);
  const errors = [...dm.errors, ...seat.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
  await seat.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
