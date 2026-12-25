import { chromium } from 'playwright-core';
import { gzipSync } from 'node:zlib';

/*
  §222. A TaleSpire slab pasted into the workshop, first with nothing to say what
  its pieces are and then with an index.json, and taken to the table. The slab and
  the index are made here: an inn of two floors with a yard.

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
for (let x = 0; x < 20; x += 2) for (let z = 0; z < 16; z += 2) put('grass', x, z);
const inn = (y) => {
  for (let x = 4; x < 14; x++) for (let z = 4; z < 12; z++) if (!(y > 1 && x === 5 && z < 8)) put('planks', x, z, y);
  // Tiles snap to half squares, so a wall lies just outside the line it stands on.
  for (let x = 4; x < 14; x++) for (const z of [3.5, 12]) if (!(y < 1 && x === 8 && z < 4)) put('wall', x, z, y + 0.5);
  for (let z = 4; z < 12; z++) for (const x of [3.5, 14]) put('wall', x, z, y + 0.5, 6);
  for (let z = 4; z < 12; z++) if (z !== 9) put('wall', 9.5, z, y + 0.5, 6);
};
inn(0.5);
inn(3);
put('stairs', 5, 5, 1); put('stairs', 5, 6, 2);
put('door', 8.5, 4, 1); put('door', 10, 9.5, 1, 6); put('door', 10, 9.5, 3.5, 6);
put('table', 7.5, 8.5, 1); put('barrel', 12.5, 10.5, 1); put('torch', 7.5, 10.5, 1.5); put('torch', 12.5, 5.5, 4);
put('bed', 12.5, 10, 3.5); put('tree', 16.5, 2.5, 0.5); put('tree', 1.5, 13.5, 0.5);
for (let x = 4; x < 14; x += 2) for (let z = 4; z < 12; z += 2) put('roof', x, z, 6);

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
const box = page.getByLabel('TaleSpire slab text');
const go = page.getByRole('button', { name: 'Bring it in' });
const note = page.getByText(/^Brought in/);
const undo = page.getByRole('button', { name: /↶ Undo/ });
const count = (what) => page.locator(what).count();
const threeD = async (name) => {
  await page.getByRole('button', { name: '3D view' }).click();
  await page.locator('.board3d[data-ready]').waitFor();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `scratchpad/run222-${name}.png` });
  await page.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' }).click();
};
await box.fill('not a slab');
await go.click();
await page.getByText(/not a TaleSpire slab/).waitFor();
say(await undo.isDisabled(), 'workshop: other text is turned down and nothing changes');

await box.fill(SLAB);
await go.click();
await note.waitFor();
say(/worked out from where the pieces sit/.test(await note.innerText()), `workshop, no index: ${await note.innerText()}`);
const run = await page.locator('.dmap-edge').count();
await page.waitForTimeout(100);
say(run >= 4, `workshop, no index: the inn's walls are there (${run} runs)`);
await page.getByRole('button', { name: 'Fit the whole map' }).click();
await box.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: 'scratchpad/run222-guess.png' });
await undo.click();
say(await undo.isDisabled(), 'workshop: one undo takes all of it back');

await page.getByText('Doors, furniture and upper floors').click();
await page.getByLabel('Choose TaleSpire index files').setInputFiles({ name: 'index.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(index)) });
await page.getByText(/^11 TaleSpire pieces known/).waitFor();
await box.fill(SLAB);
await go.click();
await note.waitFor();
say(/on 2 floors, with 3 doors and 2 lights/.test(await note.innerText()), `workshop: ${await note.innerText()}`);
say((await count('.dmap-gate')) === 2, 'workshop: two doors on the ground floor');
await page.getByRole('button', { name: 'Fit the whole map' }).click();
await box.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: 'scratchpad/run222-known.png' });
await threeD('known-3d');
await page.getByLabel('Name this dungeon').fill('The inn');
await page.getByRole('button', { name: 'Save this map' }).click();
await page.waitForTimeout(500);
const kept = JSON.parse(await page.evaluate(() => new Promise((done) => {
  const asked = indexedDB.open('dnd-forge');
  asked.onsuccess = () => {
    const got = asked.result.transaction('kv').objectStore('kv').get('dnd-forge:dungeons:v1');
    got.onsuccess = () => done(got.result);
  };
})) ?? '{}').dungeons?.[0]?.map;
say(kept?.layout?.storeys === 2 && kept?.layout?.flights?.length === 1, `workshop: saved with ${kept?.layout?.storeys} floors and ${kept?.layout?.flights?.length} flight of stairs`);
await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('button', { name: /dungeons|build a dungeon/i }).first().click();
await box.fill(SLAB);
await go.click();
await note.waitFor();
say(/3 doors/.test(await note.innerText()), 'workshop: the index is still known after a reload');
say(!page.errors.length, `workshop: no console errors ${page.errors.slice(0, 2).join(' | ')}`);
await page.context().close();

// ------------------------------------------------------------- the table
for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'DQQRSE' : 'DQQRSF' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': roster({
      mapSize: kept.mapSize, mapSeed: kept.mapSeed, mapRooms: 0, mapLayout: kept.layout, terrain: kept.terrain, elevation: kept.elevation, fog: true,
      lights: kept.lights.map((l, i) => ({ ...l, id: `l${i}` })), ambientLight: 'dark',
      combatants: [
        { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 7, y: 9 } },
        { kind: 'monster', id: 'w1', monsterId: 'wolf', label: 'Wolf', hp: 11, maxHp: 11, initiative: 10, tieBreak: 0, conditions: [], at: { x: 12, y: 6 } },
      ],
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
  const tokens = await seat.locator('.dmap-token').evaluateAll((all) => all.map((t) => t.dataset.at));
  say(tokens.includes('7,9'), `${device}: the player stands in the inn`);
  say(!tokens.includes('12,6'), `${device}: the wolf behind the shut door is not on their map`);
  await seat.locator('.dmap').first().scrollIntoViewIfNeeded();
  await seat.screenshot({ path: `scratchpad/run222-${device}.png` });
  await seat.getByRole('button', { name: /^3D/ }).first().click();
  await seat.waitForTimeout(2500);
  await seat.screenshot({ path: `scratchpad/run222-${device}-3d.png` });
  const errors = [...dm.errors, ...seat.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
  await seat.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
