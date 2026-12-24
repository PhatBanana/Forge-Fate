import { chromium } from 'playwright-core';

/*
  §170. Two devices and a real relay. The DM runs a fogged fight; a player on a
  phone (and then on a desktop) sees only what the party has found, walks their
  own token with two taps, and is turned down when it is not their turn. Every
  frame the player's device receives is searched for what it must not contain.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const RELAY = { url: 'ws://localhost:4390', room: 'ABCDEF' };
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const hero = (id, name, classId) => ({
  id, updatedAt: 1,
  build: {
    name, ruleset: '2014', raceId: 'human', classes: [{ classId, level: 5 }],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 14, cha: 10 }, weapons: { magicBonus: {} },
  },
});
const foe = (id, monsterId, label, initiative, at, more = {}) => ({
  kind: 'monster', id, monsterId, label, hp: 40, maxHp: 59, initiative, tieBreak: 0, conditions: [], at, ...more,
});
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: {
    rooms: [
      { id: 1, x: 1, y: 1, w: 9, h: 8 },
      { id: 2, x: 20, y: 15, w: 8, h: 7 },
      { id: 3, x: 2, y: 18, w: 5, h: 5, hidden: true },
    ],
    corridors: [{ points: [{ x: 9, y: 4 }, { x: 23, y: 4 }, { x: 23, y: 15 }] }],
    doors: [{ x: 9, y: 4 }, { x: 23, y: 15 }],
    traps: [{ x: 7, y: 6, note: 'SECRETNOTE darts' }],
  },
  terrain: { '5,3': 'pillar', '6,6': 'rubble' },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 2, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 12, tieBreak: 0, at: { x: 3, y: 6 } },
    foe('m1', 'goblin', 'Goblin', 15, { x: 8, y: 2 }, { note: 'SECRETNOTE spy' }),
    foe('m2', 'ogre', 'Lurking Ogre', 10, { x: 23, y: 18 }),
    foe('m3', 'goblin', 'Hiding Goblin', 9, { x: 4, y: 7 }, { hidden: 30 }),
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};
const party = [hero('a', 'Wren', 'fighter'), hero('b', 'Odo', 'cleric')];

const open = async (options, store) => {
  const page = await (await browser.newContext(options)).newPage();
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
  const relay = JSON.stringify(RELAY);
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: party, encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);

  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Wren' }).click();
  await player.waitForTimeout(800);

  const map = player.locator('.seat-board .dmap');
  const at = (label) => player.locator('.seat-board .dmap-token', { hasText: label }).getAttribute('data-at');
  const words = () => player.locator('body').innerText();
  const tap = async (x, y) => {
    const box = await map.boundingBox();
    const vb = (await map.getAttribute('viewBox')).split(' ').map(Number);
    const scale = Math.min(box.width / vb[2], box.height / vb[3]);
    const left = box.x + (box.width - vb[2] * scale) / 2;
    const top = box.y + (box.height - vb[3] * scale) / 2;
    await player.mouse.click(left + ((x + 0.5) * 14 - vb[0]) * scale, top + ((y + 0.5) * 14 - vb[1]) * scale);
    await player.waitForTimeout(400);
  };

  say((await map.count()) === 1, `${device}: the seat has a map`);
  say((await player.locator('.seat-board .dmap-room').count()) === 1, `${device}: with the one room they have found`);
  // A pillar stands between Wren and the goblin. Odo has a clear view of it.
  const tokens = () => player.locator('.seat-board .dmap-token').count();
  say((await tokens()) === 2, `${device}: through their own eyes, no goblin behind the pillar`);
  await player.getByRole('button', { name: 'The party' }).click();
  say((await tokens()) === 3, `${device}: through the party's, there it is`);
  await player.getByRole('button', { name: 'My eyes' }).click();

  // Roaming before the fight.
  await map.scrollIntoViewIfNeeded();
  await tap(2, 5);
  await player.screenshot({ path: `scratchpad/run170-${device}-choose.png` });
  await tap(2, 5);
  await player.waitForTimeout(500);
  say((await at('W')) === '2,5', `${device}: they walk before the fight (${await at('W')})`);

  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await player.waitForTimeout(900);
  say(/You’re up!/.test(await words()), `${device}: and are told it is their turn`);
  say((await player.locator('.seat-board .dmap-reach').count()) > 20, `${device}: with their reach lit`);
  await map.scrollIntoViewIfNeeded();
  await tap(5, 5);
  say(await player.getByRole('button', { name: 'Move there' }).isVisible(), `${device}: one tap chooses`);
  await player.screenshot({ path: `scratchpad/run170-${device}-turn.png` });
  await player.getByRole('button', { name: 'Move there' }).click();
  await player.waitForTimeout(700);
  say((await at('W')) === '5,5', `${device}: the button goes (${await at('W')})`);
  const onDm = await dm.locator('.dmap-token', { hasText: 'W' }).first().getAttribute('data-at');
  say(onDm === '5,5', `${device}: and the DM sees it (${onDm})`);

  await dm.getByRole('button', { name: /end turn/i }).first().click();
  await player.waitForTimeout(700);
  say(/You can move on your turn/.test(await words()), `${device}: then they wait`);
  if (device === 'desktop') {
    await player.getByRole('button', { name: '3D', exact: true }).click();
    await player.waitForTimeout(2000);
  }
  await player.screenshot({ path: `scratchpad/run170-${device}-wait.png` });
  await dm.screenshot({ path: `scratchpad/run170-${device}-dm.png` });

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', 'SECRETNOTE', 'Lurking Ogre', 'Hiding Goblin', '"m2"', '"m3"', '"maxHp":59'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && leaked.length === 0, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const biggest = Math.max(...player.frames_.map((f) => f.length));
  say(biggest < 200_000, `${device}: the largest message is ${Math.round(biggest / 1024)} kB`);
  const wide = await player.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  say(wide <= 0, `${device}: nothing runs off the side (${wide})`);
  say(dm.errors.length + player.errors.length === 0, `${device}: no console errors ${[...dm.errors, ...player.errors].slice(0, 2).join(' | ')}`);
  await player.context().close();
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
