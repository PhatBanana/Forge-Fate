import { chromium } from 'playwright-core';

/*
  §217. Table dice thrown across the 3D board: the same throw on both screens,
  every shape, a secret roll, the camera low and turned, and the flat map still
  drawing them on the card.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 4390}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE, args: ['--enable-unsafe-swiftshader'] });

const wren = {
  id: 'a', updatedAt: 1,
  build: { name: 'Wren', ruleset: '2014', raceId: 'human', classes: [{ classId: 'fighter', level: 5 }], baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 14, cha: 10 }, weapons: { magicBonus: {} } },
};
const encounter = {
  mapSize: 'small', mapSeed: 'dice', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 12, h: 10 }, { id: 2, x: 17, y: 3, w: 6, h: 6 }], corridors: [{ points: [{ x: 12, y: 5 }, { x: 17, y: 5 }] }], doors: [{ x: 12, y: 5 }], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 4, y: 4 } },
    { kind: 'monster', id: 'm1', monsterId: 'ogre', label: 'Ogre', hp: 59, maxHp: 59, initiative: 10, tieBreak: 0, conditions: [], at: { x: 7, y: 6 } },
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
const drawn = (page) => page.locator('.talk-die').count();
const unfold = async (panel, name) => {
  const summary = panel.locator('summary', { hasText: name });
  if (!(await summary.evaluate((s) => s.parentElement.open))) await summary.click();
};

for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'DXCEAA' : 'DXCEBB' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [wren], encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Wren' }).click();
  await player.waitForTimeout(1000);
  const shot = (p, what) => p.screenshot({ path: `scratchpad/run217-${device}-${what}.png` });

  await dm.locator('.btl-cmd', { hasText: 'Talk' }).click();
  const talk = dm.locator('.talk');
  await unfold(talk, 'Table dice');
  const roll = async (n, sides) => {
    await talk.getByLabel('How many dice').fill(String(n));
    await talk.getByRole('button', { name: `Roll d${sides}`, exact: true }).click();
  };
  const away = async (p) => { const x = p.getByRole('button', { name: 'Put the dice away' }); if (await x.count()) await x.click(); };

  const view = dm.getByRole('group', { name: 'Map view' });
  if (await view.getByRole('button', { name: 'Plan' }).count()) await view.getByRole('button', { name: 'Plan' }).click();
  await roll(2, 20);
  await player.waitForTimeout(500);
  say((await drawn(dm)) === 2 && (await drawn(player)) === 2, `${device}: on the flat map the card draws the dice (${await drawn(dm)} / ${await drawn(player)})`);
  await away(dm); await away(player);

  await view.getByRole('button', { name: /^3D/ }).click();
  await player.getByRole('button', { name: /^3D/ }).first().click();
  await player.locator('.board3d[data-ready]').waitFor();
  await dm.locator('.board3d[data-ready]').waitFor();
  await player.locator('.board3d').scrollIntoViewIfNeeded();
  await player.waitForTimeout(1500);

  for (const [n, sides] of [[3, 20], [3, 4], [3, 6], [3, 8], [3, 10], [3, 12], [2, 100], [12, 6]]) {
    await roll(n, sides);
    await player.waitForTimeout(450);
    if (sides === 20) await shot(player, 'midair');
    await player.waitForTimeout(1900);
    say((await drawn(dm)) === 0 && (await drawn(player)) === 0, `${device}: ${n}d${sides} is on the boards and not on the cards`);
    const said = JSON.parse(player.frames_.filter((f) => f.includes('"t":"roll"')).at(-1) ?? '{}');
    console.log(`       d${sides}: ${JSON.stringify(said.roll?.values ?? said)}`);
    await shot(player, `d${sides}${n === 12 ? '-many' : ''}`);
    if (sides === 20 || sides === 4) await shot(dm, `dm-d${sides}`);
    await away(dm); await away(player);
  }

  // Low and turned.
  const box = await player.locator('.board3d').boundingBox();
  if (device === 'desktop') {
    await player.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await player.mouse.down({ button: 'right' });
    await player.mouse.move(box.x + box.width / 2 + 260, box.y + box.height / 2 - 400, { steps: 8 });
    await player.mouse.up({ button: 'right' });
    await player.waitForTimeout(800);
    await roll(3, 20);
    await player.waitForTimeout(2300);
    await shot(player, 'low');
    await away(dm); await away(player);
  }

  const before = player.frames_.length;
  await talk.getByLabel(/In secret/).check();
  await roll(4, 12);
  await dm.waitForTimeout(2300);
  await shot(dm, 'secret');
  say(!player.frames_.slice(before).some((f) => f.includes('"t":"roll"')), `${device}: a secret roll is not sent`);
  say((await player.locator('.talk-card').count()) === 0, `${device}: nor shown to the player`);

  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
  await player.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
