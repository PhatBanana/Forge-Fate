import { chromium } from 'playwright-core';

/*
  §179. A picture for each floor. The DM lays two in the workshop; then, over a
  real relay, a player on a phone is sent the hall and nothing else, goes up
  the stairs, and is sent the attic. The third floor's picture and the parts of
  the first two nobody has seen are magenta, and none may reach the phone.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const hero = (id, name, classId) => ({
  id, updatedAt: 1,
  build: {
    name, ruleset: '2014', raceId: 'human', classes: [{ classId, level: 5 }],
    baseScores: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 }, weapons: { mainHandId: 'mace', magicBonus: {} },
  },
});
const foe = (id, monsterId, label, initiative, at) => ({
  kind: 'monster', id, monsterId, label, hp: 40, maxHp: 59, initiative, tieBreak: 0, conditions: [], at,
});
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapArt: [
    { id: 'aaaaaaaaaaaaaaaaaaaa', x: 0, y: 0, w: 32, h: 24 },
    { id: 'bbbbbbbbbbbbbbbbbbbb', x: 1000, y: 0, w: 32, h: 24 },
    { id: 'cccccccccccccccccccc', x: 2000, y: 0, w: 32, h: 24 },
  ],
  mapLayout: {
    rooms: [
      { id: 1, x: 1, y: 1, w: 9, h: 8 }, { id: 2, x: 20, y: 12, w: 8, h: 8 },
      { id: 3, x: 1004, y: 3, w: 12, h: 9 }, { id: 4, x: 2002, y: 2, w: 8, h: 8 },
    ],
    corridors: [], doors: [], traps: [], storeys: 3, flights: [{ x: 7, y: 5 }, { x: 1014, y: 10 }],
  },
  terrain: { '1009,8': 'pillar', '1011,8': 'crate' },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 4 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 11, tieBreak: 0, at: { x: 3, y: 6 } },
    foe('m1', 'ogre', 'Attic Ogre', 15, { x: 1012, y: 5 }),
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
/** Click a square of a plan, whatever its camera is doing. */
const clickOn = async (page, map, x, y, to) => {
  await map.scrollIntoViewIfNeeded();
  const box = await map.boundingBox();
  const vb = (await map.getAttribute('viewBox')).split(' ').map(Number);
  const scale = Math.min(box.width / vb[2], box.height / vb[3]);
  const at = (sx, sy) => [
    box.x + (box.width - vb[2] * scale) / 2 + ((sx + 0.5) * 14 - vb[0]) * scale,
    box.y + (box.height - vb[3] * scale) / 2 + ((sy + 0.5) * 14 - vb[1]) * scale,
  ];
  await page.mouse.move(...at(x, y));
  await page.mouse.down();
  if (to) await page.mouse.move(...at(...to), { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(400);
};

/** A picture of one floor: a chequered room, and magenta where the party has not been. */
const draw = (page, colours, room, type = 'image/jpeg') => page.evaluate(([colours, [rx, ry, rw, rh], type]) => {
  const c = document.createElement('canvas');
  [c.width, c.height] = [32 * 50, 24 * 50];
  const g = c.getContext('2d');
  g.fillStyle = '#ff00ff';
  g.fillRect(0, 0, c.width, c.height);
  for (let x = rx - 1; x <= rx + rw; x++) for (let y = ry - 1; y <= ry + rh; y++) {
    g.fillStyle = colours[(x + y) & 1];
    g.fillRect(x * 50, y * 50, 50, 50);
  }
  return c.toDataURL(type, 0.9);
}, [colours, room, type]);
/** How much of each colour is in some pictures. */
const colours = (page, srcs) => page.evaluate(async (srcs) => {
  const n = { magenta: 0, green: 0, blue: 0 };
  for (const src of srcs) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [img.width, img.height];
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4) {
      const [r, gr, b] = [d[i], d[i + 1], d[i + 2]];
      if (r > 90 && b > 90 && gr < r / 2) n.magenta++;
      else if (gr > 90 && gr > b + 30) n.green++;
      else if (b > 90 && b > gr + 30) n.blue++;
    }
  }
  return n;
}, srcs);
const GREEN = ['#5f9a4a', '#4f8a3c'];
const BLUE = ['#4a64b0', '#3c549c'];

// ------------------------------------------------------------ the workshop
const page = await open({ viewport: { width: 1440, height: 900 } }, { 'dnd-forge:theme:v1': 'dark' });
const file = async (name, ...how) => ({ name, mimeType: 'image/png', buffer: Buffer.from((await draw(page, ...how, 'image/png')).split(',')[1], 'base64') });
const pictures = {
  aaaaaaaaaaaaaaaaaaaa: await draw(page, GREEN, [1, 1, 9, 8]),
  bbbbbbbbbbbbbbbbbbbb: await draw(page, BLUE, [4, 3, 12, 9]),
  cccccccccccccccccccc: await draw(page, ['#ff00ff', '#ff00ff'], [0, 0, 1, 1]),
};
await page.getByRole('button', { name: /dungeons|build a dungeon/i }).first().click();
await page.waitForTimeout(800);
const lay = async (f) => {
  await page.getByLabel('Choose a map picture').setInputFiles(f);
  await page.locator('.dmap-art image').waitFor({ state: 'attached' });
  await page.waitForTimeout(300);
};
const shown = async () => colours(page, [await page.locator('.dmap-art image').first().getAttribute('href')]);
await lay(await file('Hall 32x24.png', GREEN, [1, 1, 9, 8]));
await page.getByRole('button', { name: 'Add an empty floor' }).click();
await page.waitForTimeout(400);
say((await page.locator('.dmap-art image').count()) === 0, 'workshop: a new floor has no picture yet');
say(await page.getByRole('heading', { name: 'Picture for floor 2' }).isVisible(), 'workshop: and the panel says which floor it means');
await lay(await file('Attic 32x24.png', BLUE, [4, 3, 12, 9]));
say((await page.getByLabel('Squares to the right').inputValue()) === '0', 'workshop: its place is counted from its own floor');
await page.getByLabel('Squares to the right').fill('-2');
await page.waitForTimeout(300);
say((await shown()).blue > 0 && (await page.getByLabel('Squares to the right').inputValue()) === '-2', 'workshop: and it can start before the floor does');
await page.screenshot({ path: 'scratchpad/run179-workshop-floor2.png' });
await page.getByRole('button', { name: '3D view' }).click();
await page.locator('.board3d[data-ready]').waitFor();
await page.waitForTimeout(1500);
await page.screenshot({ path: 'scratchpad/run179-workshop-3d-floor2.png' });
const floorsHere = page.getByRole('group', { name: 'Floor' }).getByRole('button');
await floorsHere.nth(0).click();
await page.waitForTimeout(1500);
await page.screenshot({ path: 'scratchpad/run179-workshop-3d-floor1.png' });
await page.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' }).click();
await page.waitForTimeout(300);
say((await shown()).green > 0, 'workshop: floor 1 still has its own');
await page.getByRole('button', { name: 'Remove floor 2' }).click();
await page.getByRole('button', { name: 'Really remove' }).click();
await page.getByRole('button', { name: 'Add an empty floor' }).click();
await page.waitForTimeout(400);
say((await page.locator('.dmap-art image').count()) === 0, 'workshop: a floor taken away takes its picture with it');
say(page.errors.length === 0, `workshop: no console errors ${page.errors.slice(0, 2).join(' | ')}`);
await page.close();

// ------------------------------------------------------------- the table
const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const relay = JSON.stringify({ url: 'ws://localhost:4390', room });
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'light',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [hero('a', 'Odo', 'fighter'), hero('b', 'Wren', 'cleric')], encounter }),
  ...Object.fromEntries(Object.entries(pictures).map(([id, src]) => [`dnd-forge:map-art:${id}`, src])),
});
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
await dm.waitForTimeout(1500);
const player = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:theme:v1': 'dark', 'dnd-forge:relay:v1': relay });
const start = player.getByRole('button', { name: /take a seat/i }).first();
if (await start.count()) await start.click();
await player.getByRole('button', { name: 'Sit as Odo' }).click();
await player.waitForTimeout(800);
await dm.getByRole('button', { name: /start the fight/i }).first().click();
await player.waitForTimeout(1500);

const sent = () => player.frames_.filter(Boolean).map((f) => JSON.parse(f)).filter((m) => m.kind === 'art' && m.src);
// The newest of each piece, as the phone holds them.
const from = (floor) => Object.values(Object.fromEntries(sent().filter((m) => Math.floor(m.at[0] / 125) === floor).map((m) => [m.at, m.src])));
/** One square of a piece, in pixels. */
const ONE = 64 * 64;
const hall = await colours(player, from(0));
say(hall.green > 0 && hall.magenta === 0, `phone: sent the hall, and only what is found of it ${JSON.stringify(hall)}`);
const landing = await colours(player, from(1));
say(from(1).length === 1 && landing.blue <= ONE && landing.magenta === 0, `phone: of the attic, the one square the stairs come out on ${JSON.stringify(landing)}`);
say(from(2).length === 0 && !/cccccccccc|bbbbbbbbbb/.test(player.frames_.join('')), 'phone: told nothing of the third floor or of any picture by name');
await player.screenshot({ path: 'scratchpad/run179-phone-below.png', fullPage: true });
const map = player.locator('.seat-board .dmap');
const floors = player.getByRole('group', { name: 'Floor' }).getByRole('button');
await floors.nth(1).click();
await player.waitForTimeout(500);
await clickOn(player, map, 7, 5);
await player.getByRole('button', { name: /^(Move|Dash) there/ }).click();
await player.waitForTimeout(2000);
const attic = await colours(player, from(1));
say(attic.blue > 20000 && attic.magenta === 0 && attic.green === 0, `phone: up there, sent the attic ${JSON.stringify(attic)}`);
const cellar = await colours(player, from(2));
say(from(2).length === 1 && cellar.magenta <= ONE, `phone: and of the third floor its landing, now that its stairs are in sight ${JSON.stringify(cellar)}`);
const drawn = await colours(player, await player.locator('.seat-board .dmap-art image').evaluateAll((all) => all.map((i) => i.getAttribute('href'))));
say(drawn.blue > 20000 && drawn.green === 0, 'phone: the board draws the attic and not the hall');
await player.screenshot({ path: 'scratchpad/run179-phone-above.png', fullPage: true });
await player.getByRole('button', { name: '3D', exact: true }).click();
await player.locator('.board3d[data-ready]').waitFor();
await player.waitForTimeout(2000);
await player.screenshot({ path: 'scratchpad/run179-phone-above-3d.png', fullPage: true });
await dm.screenshot({ path: 'scratchpad/run179-dm-above.png' });
for (const [who, p] of [['DM', dm], ['phone', player]]) {
  say(p.errors.length === 0, `${who}: no console errors ${p.errors.slice(0, 2).join(' | ')}`);
}
await browser.close();
console.log(problems.length ? `${problems.length} problem(s)` : 'all good');
process.exit(problems.length ? 1 : 0);
