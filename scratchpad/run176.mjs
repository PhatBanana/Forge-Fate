import { chromium } from 'playwright-core';

/*
  §176. The rest of a turn from a seat, over a real relay. On a phone a wizard
  puts a fireball on the map: it burns two goblins and one nobody has seen, and
  says nothing of the third. On a desktop a fighter swings twice, dodges out of
  the question, and dashes with a rogue's bonus action.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const RELAY = { url: 'ws://localhost:4390', room: 'SEATBD' };
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const hero = (id, name, classId, more) => ({
  id, updatedAt: 1,
  build: {
    name, ruleset: '2014', raceId: 'human', classes: [{ classId, level: 5 }],
    baseScores: { str: 14, dex: 12, con: 14, int: 15, wis: 15, cha: 10 }, ...more,
  },
});
const cleric = {
  id: 'a', updatedAt: 1,
  build: {
    name: 'Odo', ruleset: '2014', raceId: 'human', classes: [{ classId: 'fighter', level: 5 }, { classId: 'rogue', level: 2 }],
    baseScores: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 }, weapons: { mainHandId: 'mace', magicBonus: {} },
  },
};
const wizard = hero('b', 'Wren', 'wizard', {
  weapons: { magicBonus: {} },
  spellIds: ['fire-bolt', 'magic-missile', 'scorching-ray', 'fireball', 'shield'],
  preparedIds: ['magic-missile', 'scorching-ray', 'fireball', 'shield'],
});
const foe = (id, monsterId, label, initiative, at, more = {}) => ({
  kind: 'monster', id, monsterId, label, hp: 40, maxHp: 59, initiative, tieBreak: 0, conditions: [], at, ...more,
});
const encounter = (first) => ({
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: first === 'a' ? 20 : 12, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: first === 'b' ? 20 : 11, tieBreak: 0, at: { x: 3, y: 6 } },
    foe('m1', 'goblin', 'Goblin', 15, { x: 4, y: 3 }, { note: 'SECRETNOTE spy' }),
    foe('m2', 'goblin', 'Goblin B', 10, { x: 8, y: 5 }),
    foe('m3', 'goblin', 'Hiding Goblin', 9, { x: 7, y: 6 }, { hidden: 30 }),
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
});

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

for (const [device, options, theme, me, name] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark', 'b', 'Wren'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light', 'a', 'Odo'],
]) {
  const config = { ...RELAY, room: device === 'phone' ? 'SEATBD' : 'SEATSW' };
  const relay = JSON.stringify(config);
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [cleric, wizard], encounter: encounter(me) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: `Sit as ${name}` }).click();
  await player.waitForTimeout(800);

  const bar = player.getByRole('region', { name: 'Your turn' });
  const press = async (what, exact = false) => {
    await bar.getByRole('button', { name: what, exact }).first().click();
    await player.waitForTimeout(500);
  };
  const map = player.locator('.seat-board .dmap');
  const tap = async (x, y) => {
    await map.scrollIntoViewIfNeeded();
    const box = await map.boundingBox();
    const vb = (await map.getAttribute('viewBox')).split(' ').map(Number);
    const scale = Math.min(box.width / vb[2], box.height / vb[3]);
    const left = box.x + (box.width - vb[2] * scale) / 2;
    const top = box.y + (box.height - vb[3] * scale) / 2;
    await player.mouse.click(left + ((x + 0.5) * 14 - vb[0]) * scale, top + ((y + 0.5) * 14 - vb[1]) * scale);
    await player.waitForTimeout(500);
  };
  const status = () => player.locator('.seat-board-say').innerText();
  const told = async () => (await player.getByRole('log', { name: 'What happened' }).innerText({ timeout: 1500 }).catch(() => ''));
  const shot = (what) => player.screenshot({ path: `scratchpad/run176-${device}-${what}.png`, fullPage: device === 'phone' });

  say((await bar.count()) === 0, `${device}: nothing to press before the fight`);
  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await player.waitForTimeout(900);
  say((await bar.count()) === 1, `${device}: their turn brings the bar up`);
  await shot('turn');
  // From here the dice are the same every time: a hit, and not a critical one.
  await dm.evaluate(() => { Math.random = () => 0.8; });

  if (device === 'phone') {
    await press(/Fireball/);
    say(/Tap where it should go/.test(await status()), 'phone: a fireball in hand asks where');
    await shot('where');
    await tap(8, 5);
    say(/on Goblin, Goblin B/.test(await bar.innerText()), `phone: and says who is in it - ${(await bar.innerText()).split('\n')[0]}`);
    say((await told()) === '', 'phone: one tap only puts it down');
    await shot('placed');
    await player.getByRole('button', { name: '3D', exact: true }).click();
    await player.waitForTimeout(1500);
    await shot('placed-3d');
    await player.getByRole('button', { name: 'Plan', exact: true }).click();
    await player.waitForTimeout(500);
    await press('Cast Fireball', true);
    const lines = await told();
    say(/Goblin B — .*takes \d+/.test(lines) && !/Hiding/.test(lines), `phone: it burns them - ${lines.replace(/\n/g, ' / ')}`);
    const log = await dm.locator('body').innerText();
    say(/Hiding Goblin — /.test(log), 'phone: the DM reads that the hidden one burned too');
    say(/Action spent/.test(await bar.innerText()), 'phone: and the action is gone');
  } else {
    await press(/Mace/);
    await tap(4, 3);
    await tap(4, 3);
    say(/spent, 1 more attack/.test(await bar.innerText()), `desktop: one swing leaves another - ${await told()}`);
    await shot('swings');
    await press(/Mace/);
    await tap(4, 3);
    await tap(4, 3);
    say((await bar.getByRole('button', { name: /Mace/ }).count()) === 0, 'desktop: and the second leaves none');
    say(/Hide: .* can see you/.test(await bar.innerText()), 'desktop: hiding in plain sight is explained');
    await press(/^Dash/);
    await shot('dash');
    await press('Dash', true);
    say(/Odo dashes/.test(await told()), `desktop: the bonus action dashes - ${await told()}`);
    say(/bonus action spent/.test(await bar.innerText()), 'desktop: and is spent');
  }
  await shot('told');

  await press('End turn', true);
  await shot('end');
  await press('End my turn', true);
  await player.waitForTimeout(400);
  say((await bar.count()) === 0, `${device}: ending the turn puts the bar away`);
  say(/turns? to yours/.test(await player.locator('.seat-status').innerText()), `${device}: and it is somebody else's`);
  await shot('wait');

  // Out of turn, and the same ask twice: said straight down the wire.
  const forged = await player.evaluate(async ({ url, room, rosterId }) => {
    const at = new URL(url);
    at.searchParams.set('room', room);
    at.searchParams.set('me', localStorage.getItem('dnd-forge:device:v1')); // §193: as the phone in the chair
    const ws = new WebSocket(at);
    const heard = [];
    ws.onmessage = (e) => { const text = String(e.data).replace(/^[^{]*/, ''); if (text) heard.push(JSON.parse(text)); }; // §193: the first says only its name
    await new Promise((ok) => (ws.onopen = ok));
    const ask = { kind: 'act', rosterId, id: 'forged', turn: '1:k1', act: { type: 'attack', attackId: '0', target: 'm1' } };
    ws.send(JSON.stringify(ask));
    ws.send(JSON.stringify(ask));
    await new Promise((ok) => setTimeout(ok, 900));
    ws.close();
    return heard.filter((m) => m.kind === 'refused').map((m) => m.why);
  }, { ...config, rosterId: me });
  say(forged.length === 1 && forged[0] === 'It is not your turn.', `${device}: an ask out of turn is refused, once (${forged})`);
  say((await status()) === 'It is not your turn.', `${device}: and the seat says so`);
  await shot('refused');
  await dm.screenshot({ path: `scratchpad/run176-${device}-dm.png` });

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', 'SECRETNOTE', 'Hiding Goblin', '"m3"', '"maxHp":59', 'vs AC', '"ac"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && leaked.length === 0, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const wide = await player.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  say(wide <= 0, `${device}: nothing runs off the side (${wide})`);
  say(dm.errors.length + player.errors.length === 0, `${device}: no console errors ${[...dm.errors, ...player.errors].slice(0, 2).join(' | ')}`);
  await player.context().close();
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
