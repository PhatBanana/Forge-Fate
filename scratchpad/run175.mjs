import { chromium } from 'playwright-core';

/*
  §175. The building kit: a furnished inn, drawn on the plan and in 3D, saved,
  and built on by hand in 3D.  Serve the build first: npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const terrain = {};
const fill = (x0, y0, x1, y1, kind) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) terrain[`${x},${y}`] = kind; };
fill(3, 3, 14, 11, 'planks');
fill(3, 3, 14, 3, 'wall'); fill(3, 11, 14, 11, 'wall'); fill(3, 3, 3, 11, 'wall'); fill(14, 3, 14, 11, 'wall');
fill(8, 11, 9, 11, 'planks');
fill(8, 12, 9, 20, 'earth');
fill(17, 4, 22, 4, 'fence'); fill(17, 5, 17, 9, 'fence');
Object.assign(terrain, {
  '6,6': 'table', '7,6': 'table', '6,7': 'bench', '7,7': 'bench', '11,6': 'table', '4,4': 'barrel', '5,4': 'crates',
  '13,4': 'bookcase', '12,4': 'bookcase', '13,9': 'bed', '13,7': 'chest', '9,5': 'brazier', '4,9': 'altar',
  '12,14': 'well', '6,15': 'cart', '19,7': 'bush', '21,8': 'bush', '20,12': 'statue', '24,6': 'tree', '25,9': 'tree',
  '17,15': 'stairs', '18,15': 'grass', '3,17': 'water', '4,17': 'water', '4,18': 'water',
});
const elevation = {};
for (let x = 18; x <= 23; x++) for (let y = 13; y <= 17; y++) elevation[`${x},${y}`] = 1;
const map = { mapSeed: 'inn', mapSize: 'small', mapRooms: 0, terrain, elevation };

const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript((lib) => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
  localStorage.setItem('dnd-forge:theme:v1', 'light');
  localStorage.setItem('dnd-forge:dungeons:v1', lib);
}, JSON.stringify({ dungeons: [{ id: 'inn', name: 'The inn', savedAt: 1, map }] }));
await page.goto('http://localhost:4180', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /dungeon|build a map/i }).first().click();
await page.waitForTimeout(600);
const open = page.getByRole('button', { name: 'Open The inn' });
say((await open.count()) === 1, 'the saved inn is in the library');
await open.click();
await page.waitForTimeout(400);
await page.screenshot({ path: 'scratchpad/run175-plan.png' });
await page.getByRole('button', { name: '3D view' }).click();
await page.locator('.board3d[data-ready]').waitFor();
await page.waitForTimeout(900);
await page.screenshot({ path: 'scratchpad/run175-3d.png' });
const box = await page.locator('.board3d').boundingBox();
await page.mouse.move(box.x + box.width * 0.36, box.y + box.height * 0.34);
for (let i = 0; i < 7; i++) await page.mouse.wheel(0, -120);
await page.waitForTimeout(900);
await page.screenshot({ path: 'scratchpad/run175-close.png' });
await page.keyboard.press('e');
await page.waitForTimeout(900);
await page.screenshot({ path: 'scratchpad/run175-turned.png' });

// Built by hand, in 3D: a drag with the wall brush is a run of wall.
await page.keyboard.press('0');
await page.waitForTimeout(700);
await page.getByText('Obstacles', { exact: true }).click();
await page.getByRole('button', { name: 'Statue', exact: true }).click();
await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.8);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.8, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(500);
await page.screenshot({ path: 'scratchpad/run175-painted.png' });
say(errors.length === 0, `nothing on the console ${errors.slice(0, 3).join(' | ')}`);

// ------------------------------------------------------------ a picture
/* A battle map: 24 by 16, floor on the left, and on the right half a vault in
   pure magenta that the party has not found. */
const png = Buffer.from(
  (
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 24 * 70;
      c.height = 16 * 70;
      const g = c.getContext('2d');
      g.fillStyle = '#6f8f4e';
      g.fillRect(0, 0, c.width, c.height);
      for (let x = 0; x < 11; x++) {
        for (let y = 2; y < 14; y++) {
          g.fillStyle = (x + y) % 2 ? '#a98f66' : '#9c8259';
          g.fillRect(x * 70, y * 70, 70, 70);
        }
      }
      g.fillStyle = '#7a2f2f';
      g.beginPath();
      g.arc(5.5 * 70, 8 * 70, 150, 0, 7);
      g.fill();
      g.fillStyle = '#ff00ff';
      g.fillRect(12 * 70, 0, 12 * 70, 16 * 70);
      g.fillStyle = '#3b332b';
      g.fillRect(11 * 70, 0, 70, 16 * 70);
      return c.toDataURL('image/png');
    })
  ).split(',')[1],
  'base64',
);
const hero = {
  id: 'a', updatedAt: 1,
  build: {
    name: 'Wren', ruleset: '2014', raceId: 'human', classes: [{ classId: 'fighter', level: 5 }],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 14, cha: 10 }, weapons: { magicBonus: {} },
  },
};
const relay = JSON.stringify({ url: 'ws://localhost:4390', room: 'PCTVRE' });
const device = async (options, store) => {
  const p = await (await browser.newContext(options)).newPage();
  p.heard = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('websocket', (ws) => ws.on('framereceived', (f) => p.heard.push(String(f.payload).replace(/^[^{]*/, ''))));
  await p.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await p.goto('http://localhost:4180', { waitUntil: 'networkidle' });
  return p;
};
const dm = await device({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({
    activeId: 'a', entries: [hero],
    encounter: {
      fog: true, turnIndex: -1, round: 0, nextSeq: 5,
      combatants: [{ kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0 }],
    },
  }),
});
await dm.getByRole('button', { name: /dungeon|build a map/i }).first().click();
await dm.waitForTimeout(500);
await dm.getByLabel('Choose a map picture').setInputFiles({ name: 'Vault 24x16.png', mimeType: 'image/png', buffer: png });
await dm.locator('.dmap-art image').waitFor({ state: 'attached' });
say((await dm.getByLabel('How many squares wide the picture is').inputValue()) === '24', 'its width comes off its name');
await dm.getByText('Obstacles', { exact: true }).click();
await dm.getByRole('button', { name: 'Wall', exact: true }).click();
const plan = await dm.locator('.dmap').boundingBox();
const vb = (await dm.locator('.dmap').getAttribute('viewBox')).split(' ').map(Number);
const k = Math.min(plan.width / vb[2], plan.height / vb[3]);
const spot = (x, y) => [
  plan.x + (plan.width - vb[2] * k) / 2 + ((x + 0.5) * 14 - vb[0]) * k,
  plan.y + (plan.height - vb[3] * k) / 2 + ((y + 0.5) * 14 - vb[1]) * k,
];
await dm.mouse.move(...spot(11, 0));
await dm.mouse.down();
await dm.mouse.move(...spot(11, 26), { steps: 60 });
await dm.mouse.up();
await dm.waitForTimeout(300);
await dm.screenshot({ path: 'scratchpad/run175-art-plan.png' });
await dm.getByRole('button', { name: '3D view' }).click();
await dm.locator('.board3d[data-ready]').waitFor();
await dm.waitForTimeout(900);
await dm.screenshot({ path: 'scratchpad/run175-art-3d.png' });
await dm.getByLabel('Name this dungeon').fill('The vault');
await dm.getByRole('button', { name: 'Save this map' }).click();
await dm.getByRole('button', { name: 'Use The vault in a battle' }).click();
await dm.waitForTimeout(1500);
const player = await device({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:relay:v1': relay });
const start = player.getByRole('button', { name: /take a seat/i }).first();
if (await start.count()) await start.click();
await player.getByRole('button', { name: 'Sit as Wren' }).click();
await dm.getByRole('button', { name: 'Field', exact: true }).first().click();
await dm.getByRole('button', { name: 'Put everyone on the map' }).click();
await dm.waitForTimeout(1500);
await dm.screenshot({ path: 'scratchpad/run175-art-dm.png' });
await player.waitForTimeout(800);
const pieces = player.heard.filter(Boolean).map((f) => JSON.parse(f)).filter((m) => m.kind === 'art');
say(pieces.length > 0, `the player is sent the picture in pieces (${pieces.length})`);
say(Math.max(0, ...pieces.map((m) => m.src.length)) < 300_000, `the largest is ${Math.round(Math.max(0, ...pieces.map((m) => m.src.length)) / 1024)} kB`);
const magenta = await player.evaluate(async (srcs) => {
  let n = 0;
  for (const src of srcs) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 60 && d[i + 2] > 60 && d[i + 1] < d[i] / 2) n++;
  }
  return n;
}, pieces.map((m) => m.src).filter(Boolean));
say(magenta === 0, `and nothing of the vault is in them (${magenta} pixels)`);
await player.locator('.seat-board').scrollIntoViewIfNeeded();
await player.screenshot({ path: 'scratchpad/run175-art-phone.png' });
await player.getByRole('button', { name: /^3D/ }).first().click();
await player.locator('.board3d[data-ready]').waitFor();
await player.waitForTimeout(1200);
await player.screenshot({ path: 'scratchpad/run175-art-phone-3d.png' });
say(errors.length === 0, `still nothing on the console ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problems` : '\nall good');
process.exit(problems.length ? 1 : 0);
