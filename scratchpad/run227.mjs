import { chromium } from 'playwright-core';

/*
  §227. Drawing on the map. The DM circles a door on the plan, and draws in a
  room nobody has found. A player answers with an arrow from a phone. Then the
  same on the 3D board, and rubbing out, Undo and a reload.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 4390}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const NAMES = ['Vex', 'Odo', 'Wren', 'Bram', 'Isa', 'Tarn', 'Lune', 'Pike'];
const party = NAMES.map((name, i) => ({
  id: `p${i}`, updatedAt: 1,
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 16, dex: 14, con: 20, int: 10, wis: 12, cha: 8 }, weapons: { magicBonus: {}, mainHandId: 'longsword' }, defenses, classes: [{ classId: 'fighter', level: 20 }], spellIds: [], details: {} },
}));
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 14, h: 10 }, { id: 2, x: 18, y: 2, w: 6, h: 6 }], corridors: [], doors: [], traps: [] },
  combatants: [
    ...party.map((p, i) => ({ kind: 'character', id: `k${i}`, rosterId: p.id, initiative: 15 - i, tieBreak: 0, at: { x: 8 - (i % 4), y: 4 + Math.floor(i / 4) } })),
    { kind: 'monster', id: 'SECRETRED', monsterId: 'adult-red-dragon', label: 'Red', hp: 256, maxHp: 256, initiative: 20, tieBreak: 0, conditions: [], at: { x: 20, y: 4 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 20,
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

for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'EDEFGH' : 'EDEFGJ' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme,
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'p0', entries: party, encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);
  const shot = (p, what) => p.screenshot({ path: `scratchpad/run227-${device}-${what}.png` });
  const kept = (p) => p.locator('.dmap-ink[data-by]').count();
  const button = (p, name) => p.getByRole('button', { name, exact: true });

  /** Where squares are on the plan, by the drawing's own transform. */
  const onPlan = (p, squares) => p.evaluate((all) => {
    const svg = document.querySelector('.dmap');
    const cell = 14;
    const m = svg.getScreenCTM();
    return all.map(([x, y]) => ({ x: m.a * x * cell + m.e, y: m.d * y * cell + m.f }));
  }, squares);
  const drag = async (p, points) => {
    await p.mouse.move(points[0].x, points[0].y);
    await p.mouse.down();
    for (const at of points.slice(1)) await p.mouse.move(at.x, at.y, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(500);
  };
  const ring = (cx, cy, r) => Array.from({ length: 25 }, (_, i) => [cx + r * Math.cos(i / 3.9), cy + r * Math.sin(i / 3.9)]);

  await button(dm, 'Draw').click();
  await dm.keyboard.press('0');
  await dm.waitForTimeout(300);
  await drag(dm, await onPlan(dm, ring(12, 8, 1.5)));
  await drag(dm, await onPlan(dm, ring(20, 5, 2)));
  say((await kept(dm)) === 2 && (await dm.locator('.dmap-ink.is-hidden').count()) === 1, `${device}: the DM has two lines, one of them dashed`);
  say((await kept(player)) === 1, `${device}: the player has the one on ground they know`);

  await button(player, 'Draw').click();
  const from = await onPlan(player, [[7, 8.5], [10, 8.5], [9.4, 8], [10, 8.5], [9.4, 9]]);
  await drag(player, from);
  await player.waitForTimeout(700);
  say((await kept(dm)) === 3 && (await kept(player)) === 2, `${device}: the player's arrow is on both (${await kept(dm)}, ${await kept(player)})`);
  const picked = await Promise.all([dm, player].map((p) => p.evaluate(() => String(getSelection()))));
  say(!picked.join(''), `${device}: drawing selects no text ${JSON.stringify(picked)}`);
  await shot(dm, 'plan-dm');
  await shot(player, 'plan-player');

  // ---- 3D
  for (const p of [dm, player]) await p.getByRole('button', { name: /^3D/ }).first().click();
  await dm.waitForTimeout(3000);
  const box = await player.locator('canvas').first().boundingBox();
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const s = Math.min(box.width, box.height) / 8;
  await player.mouse.move(mid.x - s, mid.y + s);
  await player.mouse.down();
  for (const [dx, dy] of [[0, 1], [1, 1], [1, 0.3]]) await player.mouse.move(mid.x + dx * s, mid.y + dy * s, { steps: 6 });
  await shot(player, '3d-player-mid');
  await player.mouse.up();
  await player.waitForTimeout(1200);
  await shot(dm, '3d-dm');
  await shot(player, '3d-player');
  for (const p of [dm, player]) await p.getByRole('button', { name: /^(Plan|Map|2D)/ }).first().click();
  await dm.waitForTimeout(800);
  say((await kept(dm)) === 4 && (await kept(player)) === 3, `${device}: a line drawn in 3D is on both plans (${await kept(dm)}, ${await kept(player)})`);

  // ---- rubbing out, Undo, reload
  await button(player, 'Rub out').click();
  await player.waitForTimeout(800);
  say((await kept(dm)) === 3, `${device}: the player rubs out their last`);
  await dm.keyboard.press('Control+z');
  await dm.waitForTimeout(500);
  say((await kept(dm)) === 2, `${device}: Ctrl+Z with the pen down rubs out the DM's last`);
  await dm.keyboard.press('Escape');
  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(700);
  await dm.getByRole('button', { name: /↶ Undo/ }).click();
  await dm.waitForTimeout(700);
  say((await kept(dm)) === 2 && (await kept(player)) === 2, `${device}: undoing the fight's start leaves the lines (${await kept(dm)}, ${await kept(player)})`);
  await dm.reload({ waitUntil: 'networkidle' });
  const again = dm.getByRole('button', { name: /run a battle|resume the fight/i }).first();
  if (await again.count()) await again.click();
  await dm.waitForTimeout(1200);
  say((await kept(dm)) === 2, `${device}: and so does a reload (${await kept(dm)})`);

  for (const [who, page] of [['DM', dm], ['player', player]]) say(!page.errors.length, `${device}: ${who}, no console errors ${page.errors.slice(0, 2)}`);
}
await browser.close();
console.log(problems.length ? `${problems.length} problems` : 'all good');
process.exitCode = problems.length ? 1 : 0;
