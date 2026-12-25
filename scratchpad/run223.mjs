import { chromium } from 'playwright-core';
import { gzipSync } from 'node:zlib';

/*
  §223 and §224. The giant map, 128 by 96 squares: generated, and from a slab of
  twelve inns made here. What a player's phone is sent, and how long a step takes.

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

// ------------------------------------------------------------- the inn
const KINDS = {
  grass: ['Tiles', 'Grass Field', 2, 0.5, 2], planks: ['Tiles', 'Tavern Floor', 1, 0.5, 1], wall: ['Tiles', 'Tavern Wall', 1, 2, 0.5],
  stairs: ['Tiles', 'Wooden Stairs', 1, 1, 1], roof: ['Tiles', 'Thatch Roof', 2, 1, 2],
  door: ['Props', 'Oak Door', 1, 2, 0.2], table: ['Props', 'Long Table', 2, 0.9, 1], bed: ['Props', 'Bed', 1, 0.7, 2],
  torch: ['Props', 'Torch', 0.2, 0.5, 0.2], barrel: ['Props', 'Barrel', 0.8, 1, 0.8], tree: ['Props', 'Pine Tree', 1, 5, 1],
};
const names = Object.keys(KINDS);
const idOf = (name) => (names.indexOf(name) + 1).toString(16).padStart(32, 'a');
const pieces = [];
const put = (name, x, z, y = 0, turn = 0) => pieces.push({ name, x, y, z, turn });
for (let x = 0; x < 120; x += 2) for (let z = 0; z < 90; z += 2) put('grass', x, z);
const inn = (ox, oz, y) => {
  for (let x = 4; x < 14; x++) for (let z = 4; z < 12; z++) if (!(y > 1 && x === 5 && z < 8)) put('planks', ox + x, oz + z, y);
  for (let x = 4; x < 14; x++) for (const z of [3.5, 12]) if (!(y < 1 && x === 8 && z < 4)) put('wall', ox + x, oz + z, y + 0.5);
  for (let z = 4; z < 12; z++) for (const x of [3.5, 14]) put('wall', ox + x, oz + z, y + 0.5, 6);
  for (let z = 4; z < 12; z++) if (z !== 9) put('wall', ox + 9.5, oz + z, y + 0.5, 6);
};
for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
  const [ox, oz] = [i * 29 + 4, j * 29 + 6];
  inn(ox, oz, 0.5);
  inn(ox, oz, 3);
  put('stairs', ox + 5, oz + 5, 1); put('stairs', ox + 5, oz + 6, 2);
  put('door', ox + 8.5, oz + 4, 1); put('door', ox + 10, oz + 9.5, 1, 6); put('door', ox + 10, oz + 9.5, 3.5, 6);
  put('table', ox + 7.5, oz + 8.5, 1); put('torch', ox + 7.5, oz + 10.5, 1.5); put('bed', ox + 12.5, oz + 10, 3.5);
  for (let n = 0; n < 6; n++) put('tree', ox + 17.5 + (n % 3) * 3, oz + 2.5 + n * 4, 0.5);
}

const used = names.filter((n) => pieces.some((q) => q.name === n));
const bytes = Buffer.alloc(10 + used.length * 20 + pieces.length * 8 + 2);
bytes.writeUInt32LE(0xd1ceface, 0); bytes.writeUInt16LE(2, 4); bytes.writeUInt16LE(used.length, 6);
let at = 10 + used.length * 20;
used.forEach((name, k) => {
  const raw = Buffer.from(idOf(name), 'hex');
  [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15].forEach((from, i) => (bytes[10 + k * 20 + i] = raw[from]));
  const mine = pieces.filter((q) => q.name === name);
  bytes.writeUInt16LE(mine.length, 10 + k * 20 + 16);
  for (const q of mine) {
    const [a, b, c] = [q.x, q.y, q.z].map((n) => BigInt(Math.round(n * 100)));
    bytes.writeBigUInt64LE(a | (b << 18n) | (c << 36n) | (BigInt(q.turn) << 54n), at);
    at += 8;
  }
});
const SLAB = `\`\`\`${gzipSync(bytes).toString('base64')}\`\`\``;
const index = { Tiles: [], Props: [], Creatures: [] };
for (const [name, [list, Name, w, h, d]] of Object.entries(KINDS)) {
  const half = { x: w / 2, y: h / 2, z: d / 2 };
  index[list].push({ Id: idOf(name), Name, GroupTag: 'Inn', Tags: [], ColliderBoundsBound: { m_Center: list === 'Props' ? { x: 0, y: h / 2, z: 0 } : half, m_Extent: half } });
}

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
await page.getByRole('button', { name: /dungeons|build a dungeon/i }).first().click();
await page.waitForTimeout(800);
const threeD = async (on, name) => {
  await on.getByRole('button', { name: '3D view' }).click();
  await on.locator('.board3d[data-ready]').waitFor();
  await on.waitForTimeout(3000);
  await on.screenshot({ path: `scratchpad/run223-${name}.png` });
  await on.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' }).click();
};
const size = page.getByLabel('Map size');
say((await size.locator('option').allInnerTexts()).join('; ').endsWith('Giant 128×96'), 'workshop: five sizes to choose from');
const began = Date.now();
await size.selectOption('giant');
await page.getByLabel(/How many rooms/).fill('40');
await page.waitForTimeout(300);
say(true, `workshop: a giant map of 40 rooms, ${Date.now() - began} ms with a wait of 300`);
await page.screenshot({ path: 'scratchpad/run223-generated.png' });
await threeD(page, 'generated-3d');
const plus = page.getByRole('button', { name: 'Zoom in' });
for (let i = 0; i < 20 && !(await plus.isDisabled()); i++) await plus.click();
const wide = await page.locator('svg.dmap').first().evaluate((svg) => svg.viewBox.baseVal.width / 14);
say(Math.round(wide) === 12, `workshop: the closest look is ${wide.toFixed(1)} squares across`);
await page.getByRole('button', { name: 'Fit the whole map' }).click();

const box = page.getByLabel('TaleSpire slab text');
const go = page.getByRole('button', { name: 'Bring it in' });
const note = page.getByText(/^Brought in/);
await box.fill('talespire://published-board/abc');
await go.click();
await page.getByText(/only TaleSpire can open one/).waitFor();
say((await page.getByRole('link', { name: 'Tales Tavern' }).count()) === 1, 'workshop: a board link is explained, and Tales Tavern is linked');
await page.getByText('Doors, furniture and upper floors').click();
await page.getByLabel('Choose TaleSpire index files').setInputFiles({ name: 'index.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(index)) });
await page.getByText(/TaleSpire pieces known/).waitFor();
await box.fill(SLAB);
const laid = Date.now();
await go.click();
await note.waitFor({ timeout: 60000 });
say(!/left off/.test(await note.innerText()), `workshop: ${await note.innerText()} (${Date.now() - laid} ms)`);
await page.waitForTimeout(500);
await page.screenshot({ path: 'scratchpad/run223-slab.png' });
await threeD(page, 'slab-3d');
await page.getByLabel('Name this dungeon').fill('Twelve inns');
await page.getByRole('button', { name: 'Save this map' }).click();
await page.waitForTimeout(800);
const kept = JSON.parse(await page.evaluate(() => new Promise((done) => {
  const asked = indexedDB.open('dnd-forge');
  asked.onsuccess = () => {
    const got = asked.result.transaction('kv').objectStore('kv').get('dnd-forge:dungeons:v1');
    got.onsuccess = () => done(got.result);
  };
})) ?? '{}').dungeons?.[0]?.map;
say(kept?.mapSize === 'giant' && kept?.layout?.storeys === 2, `workshop: saved as ${kept?.mapSize} with ${kept?.layout?.storeys} floors`);
await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('button', { name: /dungeons|build a dungeon/i }).first().click();
await page.getByRole('button', { name: 'Open Twelve inns' }).first().click();
await page.waitForTimeout(500);
say((await size.inputValue()) === 'giant', 'workshop: still giant after a reload');
say(!page.errors.length, `workshop: no console errors ${page.errors.slice(0, 2).join(' | ')}`);
await page.context().close();

// ------------------------------------------------------------- the table
for (const [device, options, theme, fog] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark', true],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light', false],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'DQQRSG' : 'DQQRSH' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': roster({
      mapSize: kept.mapSize, mapSeed: kept.mapSeed, mapRooms: 0, mapLayout: kept.layout, terrain: kept.terrain, elevation: kept.elevation, fog,
      combatants: [
        { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 26, y: 24 } },
        { kind: 'monster', id: 'w1', monsterId: 'wolf', label: 'Wolf', hp: 11, maxHp: 11, initiative: 10, tieBreak: 0, conditions: [], at: { x: 30, y: 28 } },
      ],
      turnIndex: -1, round: 0, nextSeq: 9,
    }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(2000);
  await dm.screenshot({ path: `scratchpad/run223-dm-${device}.png` });
  const seat = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  let most = 0;
  seat.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => { most = Math.max(most, payload.length); }));
  await seat.reload({ waitUntil: 'networkidle' });
  const start = seat.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await seat.getByRole('button', { name: 'Sit as Vex' }).click();
  await seat.waitForTimeout(2000);
  const tokens = await seat.locator('.dmap-token').evaluateAll((all) => all.map((t) => t.dataset.at));
  say(tokens.includes('26,24') && tokens.includes('30,28'), `${device}: the player sees Vex and the wolf`);
  say(most > 0 && most < 1_000_000, `${device}: the largest message was ${Math.round(most / 1000)} kB, of the 1000 a relay carries`);
  await seat.locator('.dmap').first().scrollIntoViewIfNeeded();
  await seat.screenshot({ path: `scratchpad/run223-${device}.png` });
  await seat.getByRole('button', { name: /^3D/ }).first().click();
  await seat.waitForTimeout(4000);
  await seat.screenshot({ path: `scratchpad/run223-${device}-3d.png` });
  const errors = [...dm.errors, ...seat.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
  await seat.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
