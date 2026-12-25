import { chromium } from 'playwright-core';

/*
  §229. Weather on the 3D board. The DM picks each kind in turn and a player,
  on a phone or a desktop, sees it fall. Then: it stays through a reload, holds
  still for somebody who asked for no motion, and what it costs in frames.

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
const party = ['Vex', 'Odo', 'Wren', 'Bram'].map((name, i) => ({
  id: `p${i}`, updatedAt: 1,
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 16, dex: 14, con: 20, int: 10, wis: 12, cha: 8 }, weapons: { magicBonus: {}, mainHandId: 'longsword' }, defenses, classes: [{ classId: ['fighter', 'wizard', 'ranger', 'cleric'][i], level: 5 }], spellIds: [], details: {} },
}));
const terrain = {};
for (let i = 0; i < 60; i++) terrain[`${(i * 37) % 24},${(i * 53) % 18}`] = i % 5 ? 'tree' : 'rock';
for (let y = 0; y < 18; y++) terrain[`17,${y}`] = 'water';
const encounter = {
  mapSize: 'small', mapRooms: 0, terrain,
  combatants: party.map((p, i) => ({ kind: 'character', id: `k${i}`, rosterId: p.id, initiative: 15 - i, tieBreak: 0, at: { x: 9 + i, y: 8 + (i % 2) } })),
  turnIndex: -1, round: 0, nextSeq: 20,
};

const open = async (options, store) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.addInitScript((entries) => {
    // How often the board is really drawn: each render clears the canvas once.
    const { clear } = WebGL2RenderingContext.prototype;
    window.drawn = 0;
    WebGL2RenderingContext.prototype.clear = function (...a) { window.drawn++; return clear.apply(this, a); };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};
const rate = (p) => p.evaluate(async () => {
  const from = window.drawn;
  await new Promise((r) => setTimeout(r, 2000));
  return (window.drawn - from) / 2;
});
const three = (p) => p.getByRole('button', { name: /^3D/ }).first().click();

for (const [device, options, theme, room] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'dark', 'WEDEFG'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light', 'WEDEFH'],
  ['still', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, 'light', 'WEDEFJ'],
]) {
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'p0', entries: party, encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1200);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);
  await three(player);
  await player.locator('canvas.board3d[data-ready]').waitFor();
  await player.waitForTimeout(1500);
  const board = player.locator('canvas.board3d');
  await board.scrollIntoViewIfNeeded();
  const look = () => board.screenshot();
  const clear = await look();
  say((await rate(player)) < 2, `${device}: a dry board is not drawn while nothing moves`);

  const pick = dm.getByLabel('Weather', { exact: true });
  if (!(await pick.isVisible())) await dm.locator('.btl-cmd', { hasText: 'Field' }).first().click();
  for (const kind of device === 'still' ? ['rain'] : ['rain', 'snow', 'mist', 'ash']) {
    await pick.selectOption(kind);
    await player.waitForTimeout(1500);
    const one = await look();
    await player.waitForTimeout(400);
    const two = await look();
    say(!one.equals(clear), `${device}: ${kind} is on the player's board`);
    say(one.equals(two) === (device === 'still'), `${device}: ${kind} ${device === 'still' ? 'holds still' : 'moves'}`);
    const often = await rate(player);
    say(device === 'still' ? often < 2 : often > 5 && often < 36, `${device}: ${kind}, ${often} pictures a second`);
    await player.screenshot({ path: `scratchpad/run229-${device}-${kind}.png` });
  }
  if (device === 'desktop') {
    await player.mouse.move(700, 450);
    for (let i = 0; i < 6; i++) await player.mouse.wheel(0, -300);
    await player.waitForTimeout(900);
    await pick.selectOption('rain');
    await player.waitForTimeout(1200);
    await player.screenshot({ path: 'scratchpad/run229-desktop-close.png' });
  }
  await dm.reload({ waitUntil: 'networkidle' });
  const again = dm.getByRole('button', { name: /run a battle|resume the fight/i }).first();
  if (await again.count()) await again.click();
  await dm.waitForTimeout(1200);
  if (!(await pick.isVisible())) await dm.locator('.btl-cmd', { hasText: 'Field' }).first().click();
  say((await pick.inputValue()) !== '', `${device}: a reload keeps it`);
  await pick.selectOption('');
  await player.waitForTimeout(1500);
  say((await rate(player)) < 2, `${device}: and it stops`);
  for (const [who, page] of [['DM', dm], ['player', player]]) say(!page.errors.length, `${device}: ${who}, no console errors ${page.errors.slice(0, 2)}`);
}
await browser.close();
console.log(problems.length ? `${problems.length} problems` : 'all good');
process.exitCode = problems.length ? 1 : 0;
