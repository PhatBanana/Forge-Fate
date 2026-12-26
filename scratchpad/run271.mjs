import { chromium } from 'playwright-core';
import { gzipSync } from 'node:zlib';

/*
  §271. The inn of run222 cut in two down its inside wall, as two slabs. Put back
  together it has to be the same map, seam wall and all.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 4390}`;
const SHOTS = process.env.SHOTS ?? 'scratchpad';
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

const slabOf = (mineAll) => {
const used = names.filter((n) => mineAll.some((q) => q.name === n));
  const bytes = Buffer.alloc(10 + used.length * 20 + mineAll.length * 8 + 2);
bytes.writeUInt32LE(0xd1ceface, 0); bytes.writeUInt16LE(2, 4); bytes.writeUInt16LE(used.length, 6);
let at = 10 + used.length * 20;
used.forEach((name, k) => {
  const raw = Buffer.from(idOf(name), 'hex');
  [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15].forEach((from, i) => (bytes[10 + k * 20 + i] = raw[from]));
  const mine = mineAll.filter((q) => q.name === name);
  bytes.writeUInt16LE(mine.length, 10 + k * 20 + 16);
  for (const q of mine) {
    const [a, b, c] = [q.x, q.y, q.z].map((n) => BigInt(Math.round(n * 100)));
    bytes.writeBigUInt64LE(a | (b << 18n) | (c << 36n) | (BigInt(q.turn) << 54n), at);
    at += 8;
  }
});
return `\`\`\`${gzipSync(bytes).toString('base64')}\`\`\``;
};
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
  await page.screenshot({ path: `${SHOTS}/run271-${name}.png` });
  await page.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' }).click();
};

const note271 = async () => (await note.innerText()).replace(/ The lights.*$/, '');
const edges = () => page.locator('.dmap-edge, .dmap-gate').evaluateAll((all) => all.map((e) => e.outerHTML).sort().join('\n'));
const west = pieces.filter((p) => p.x < 10 && !(p.name === 'door' && p.x === 10));
const east = pieces.filter((p) => !west.includes(p));
const from = (all) => { const x = Math.min(...all.map((p) => p.x)); return all.map((p) => ({ ...p, x: p.x - x })); };
await page.getByText('Doors, furniture and upper floors').click();
await page.getByLabel('Choose TaleSpire index files').setInputFiles({ name: 'index.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(index)) });
await page.getByText(/^11 TaleSpire pieces known/).waitFor();

await box.fill(slabOf(pieces));
await go.click();
await note.waitFor();
const [wholeNote, wholeEdges] = [await note271(), await edges()];
await undo.click();

const add = page.getByRole('button', { name: 'Add as one part of a bigger build' });
await box.fill(slabOf(from(west)));
await add.click();
await page.getByText('Part 1, 10 by 16').waitFor();
await box.fill(slabOf(from(east)));
await add.click();
await page.getByText('Part 2, 10 by 16').waitFor();
say(await page.getByLabel('Part 2, squares across').inputValue() === '10', 'the second part starts where the first ends');
await page.getByRole('button', { name: 'Fit the whole map' }).click();
await page.getByRole('button', { name: 'Bring them in' }).click();
await note.waitFor();
say(await note271().then((n) => n.startsWith(wholeNote)), `two parts say what the whole said: ${await note271()}`);
say(wholeEdges.length > 0 && (await edges()) === wholeEdges, 'and every wall and door is where the whole had it');
await box.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${SHOTS}/run271-desktop.png` });
await threeD('3d');
await undo.click();
say(await undo.isDisabled(), 'one undo takes both back');

await page.getByLabel('Part 2, squares down').fill('3');
await page.getByRole('button', { name: 'Bring them in' }).click();
await page.waitForTimeout(500);
say((await edges()) !== wholeEdges, 'a part moved down is laid there');
say(await page.getByRole('img', { name: '2 parts, 20 by 19 squares in all' }).isVisible(), 'and the sketch shows it');
await page.setViewportSize({ width: 800, height: 1100 });
await box.scrollIntoViewIfNeeded();
await page.waitForTimeout(600);
await page.screenshot({ path: `${SHOTS}/run271-tablet.png` });
say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tablet width: nothing runs off the side');
await page.screenshot({ path: `${SHOTS}/run271-tablet.png` });
const under = await page.evaluate(() => {
  const [map, rail, side] = ['.dgn-stage .map-stage', '.dgn-rail', '.dgn-side'].map((s) => document.querySelector(s).getBoundingClientRect());
  return map.bottom <= rail.top && rail.bottom <= side.top && [...document.querySelectorAll('.dgn-side > *')].every((e) => e.getBoundingClientRect().right <= innerWidth);
});
say(under, 'tablet width: the brushes are under the map, and the panels under those');
say(!page.errors.length, `no errors ${page.errors.join(' | ')}`);
console.log(problems.length ? `${problems.length} problems` : 'All good');
await browser.close();
