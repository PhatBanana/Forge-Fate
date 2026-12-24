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
await browser.close();
console.log(problems.length ? `\n${problems.length} problems` : '\nall good');
process.exit(problems.length ? 1 : 0);
