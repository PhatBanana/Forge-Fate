import { chromium } from 'playwright-core';

/*
  §178. Two floors. The DM adds one in the workshop and draws on it; then, over
  a real relay, a player on a phone finds the stairs, goes up them, and meets
  what is on the landing's far side. The phone is never told of a floor nobody
  has seen the stairs to.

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
  page.on('websocket', (ws) => ws.on('framereceived', (f) => page.frames_.push(String(f.payload))));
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

// ------------------------------------------------------------ the workshop
{
  const page = await open({ viewport: { width: 1440, height: 900 } }, { 'dnd-forge:theme:v1': 'dark' });
  await page.getByRole('button', { name: /dungeons|build a dungeon/i }).first().click();
  await page.waitForTimeout(800);
  const map = page.locator('.dmap').first();
  await page.getByRole('button', { name: 'Add a floor' }).click();
  await page.waitForTimeout(500);
  say((await page.getByRole('group', { name: 'Floor' }).getByRole('button').count()) === 2, 'workshop: a second floor, laid out');
  say((await page.locator('.dmap-terrain title', { hasText: 'Stairs' }).count()) > 0, 'workshop: with stairs to it');
  await page.screenshot({ path: 'scratchpad/run178-workshop-floor2.png' });
  await page.getByRole('button', { name: '3D view' }).click();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'scratchpad/run178-workshop-3d.png' });
  await page.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' }).click();
  await page.getByRole('button', { name: 'Add an empty floor' }).click();
  await page.getByRole('button', { name: 'Room', exact: true }).click();
  await clickOn(page, map, 10, 10, [16, 15]);
  await page.getByRole('button', { name: 'Floor stairs' }).click();
  await clickOn(page, map, 12, 12);
  const note = await page.locator('.dgn-side').innerText();
  say(/3 floors, and you are drawing floor 3/.test(note), 'workshop: a third, drawn by hand');
  await page.screenshot({ path: 'scratchpad/run178-workshop-floor3.png' });
  say(page.errors.length === 0, `workshop: no console errors ${page.errors.slice(0, 2).join(' | ')}`);
  await page.close();
}

// ------------------------------------------------------------- the table
// A relay that keeps tables keeps the last run's too, so each has its own room.
const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const relay = JSON.stringify({ url: 'ws://localhost:4390', room });
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'light',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [hero('a', 'Odo', 'fighter'), hero('b', 'Wren', 'cleric')], encounter }),
});
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
await dm.waitForTimeout(1500);
const player = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:theme:v1': 'dark', 'dnd-forge:relay:v1': relay });
const start = player.getByRole('button', { name: /take a seat/i }).first();
if (await start.count()) await start.click();
await player.getByRole('button', { name: 'Sit as Odo' }).click();
await player.waitForTimeout(800);
await dm.getByRole('button', { name: /start the fight/i }).first().click();
await player.waitForTimeout(1000);

const map = player.locator('.seat-board .dmap');
const floors = player.getByRole('group', { name: 'Floor' }).getByRole('button');
say((await floors.count()) === 2, `phone: two floors offered, not three (${await floors.count()})`);
const early = player.frames_.join('');
say(!early.includes('Attic Ogre') && !/"x":20\d\d/.test(early), 'phone: told neither the ogre nor the third floor');
await player.screenshot({ path: 'scratchpad/run178-phone-below.png', fullPage: true });
await floors.nth(1).click();
await player.waitForTimeout(500);
await clickOn(player, map, 7, 5);
say(/Tap the square again/.test(await player.locator('.seat-board-say').innerText()), 'phone: the landing can be chosen from below');
await player.getByRole('button', { name: /^(Move|Dash) there/ }).click();
await player.waitForTimeout(1200);
say(/Attic Ogre/.test(player.frames_.slice(-6).join('')), 'phone: up there, the ogre is in sight');
say((await floors.nth(1).getAttribute('aria-pressed')) === 'true', 'phone: the board stays on the floor they stand on');
await player.screenshot({ path: 'scratchpad/run178-phone-above.png', fullPage: true });
await player.getByRole('button', { name: '3D', exact: true }).click();
await player.waitForTimeout(2000);
await player.screenshot({ path: 'scratchpad/run178-phone-above-3d.png', fullPage: true });

const dmFloors = dm.getByRole('group', { name: 'Floor' }).getByRole('button');
say((await dmFloors.count()) === 3, 'DM: all three floors');
say((await dmFloors.nth(1).getAttribute('aria-pressed')) === 'true', 'DM: the board followed them up');
say((await dmFloors.nth(1).getAttribute('aria-label')) === 'Floor 2, 2 here', `DM: and counts who is there - ${await dmFloors.nth(1).getAttribute('aria-label')}`);
await dm.screenshot({ path: 'scratchpad/run178-dm-above.png' });
await dm.keyboard.press('PageDown');
await dm.waitForTimeout(400);
say((await dmFloors.nth(0).getAttribute('aria-pressed')) === 'true', 'DM: Page Down goes back to the first');
await dm.getByRole('button', { name: 'Tactical view' }).click();
await dm.waitForTimeout(1200);
await dm.keyboard.press('PageUp');
await dm.waitForTimeout(1200);
await dm.screenshot({ path: 'scratchpad/run178-dm-tactical.png' });
for (const [who, page] of [['DM', dm], ['phone', player]]) {
  say(page.errors.length === 0, `${who}: no console errors ${page.errors.slice(0, 2).join(' | ')}`);
}
await browser.close();
console.log(problems.length ? `${problems.length} problem(s)` : 'all good');
process.exit(problems.length ? 1 : 0);
