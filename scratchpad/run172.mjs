import { chromium } from 'playwright-core';

/*
  §172. Two devices and a real relay: table feel. Pings both ways, chat, a
  whisper, a shared roll, a secret roll the player's device never receives, and
  the sound of the place switched on and off. A phone, then a desktop.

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
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: {
    rooms: [
      { id: 1, x: 1, y: 1, w: 9, h: 8 },
      { id: 2, x: 20, y: 15, w: 8, h: 7 },
    ],
    corridors: [{ points: [{ x: 9, y: 4 }, { x: 23, y: 4 }, { x: 23, y: 15 }] }],
    doors: [{ x: 9, y: 4 }, { x: 23, y: 15 }],
    traps: [],
  },
  terrain: { '6,6': 'rubble' },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 2, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 12, tieBreak: 0, at: { x: 3, y: 6 } },
    { kind: 'monster', id: 'm2', monsterId: 'ogre', label: 'Lurking Ogre', hp: 40, maxHp: 59, initiative: 10, tieBreak: 0, conditions: [], at: { x: 23, y: 18 } },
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
    // Every AudioContext the app makes, so the probe can see it start and stop.
    window.__audio = [];
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(...args) { super(...args); window.__audio.push(this); }
    };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};

/** Where a square is on the screen, whatever the map is framing. */
const spot = async (map, x, y) => {
  const box = await map.boundingBox();
  const vb = (await map.getAttribute('viewBox')).split(' ').map(Number);
  const scale = Math.min(box.width / vb[2], box.height / vb[3]);
  const left = box.x + (box.width - vb[2] * scale) / 2;
  const top = box.y + (box.height - vb[3] * scale) / 2;
  return [left + ((x + 0.5) * 14 - vb[0]) * scale, top + ((y + 0.5) * 14 - vb[1]) * scale];
};
const faces = (page) => page.locator('.talk-die').evaluateAll((all) => all.map((d) => d.getAttribute('data-face')));
const audio = (page) => page.evaluate(() => window.__audio.map((c) => c.state));
const unfold = async (panel, name) => {
  const summary = panel.locator('summary', { hasText: name });
  if (!(await summary.evaluate((s) => s.parentElement.open))) await summary.click();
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
  const talk = player.locator('.talk');
  const shot = (page, name) => page.screenshot({ path: `scratchpad/run172-${device}-${name}.png` });
  const dmMap = dm.locator('.dmap').first();
  const point = (page) => page.getByRole('button', { name: 'Point', exact: true });

  // ------------------------------------------------------------- pings
  await map.scrollIntoViewIfNeeded();
  await point(player).click();
  await player.mouse.click(...(await spot(map, 4, 3)));
  await player.waitForTimeout(500);
  say((await dm.locator('.dmap-ping[data-at="4,3"]', { hasText: 'Wren' }).count()) === 1, `${device}: the player points and the DM sees who`);
  say((await player.locator('.seat-board .dmap-ping[data-at="4,3"]').count()) === 1, `${device}: and so does the player`);
  await shot(player, 'ping');
  await player.waitForTimeout(3200);
  say((await dm.locator('.dmap-ping').count()) === 0, `${device}: the ring goes after three seconds`);

  await point(player).click();
  await player.mouse.click(...(await spot(map, 14, 10)));
  await player.waitForTimeout(400);
  say(/do not know that ground/.test(await player.locator('body').innerText()), `${device}: unknown ground is turned down on the seat`);

  await point(dm).click();
  say((await point(dm).getAttribute('aria-pressed')) === 'true', `${device}: the DM arms Point`);
  await dm.mouse.click(...(await spot(dmMap, 6, 3)));
  await player.waitForTimeout(500);
  say((await dm.locator('.dmap-ping[data-at="6,3"]').count()) === 1, `${device}: the DM's ring shows on their own map`);
  say((await player.locator('.seat-board .dmap-ping[data-at="6,3"]', { hasText: 'DM' }).count()) === 1, `${device}: and on the player's`);
  await shot(dm, 'dm-ping');
  await dm.keyboard.down('Alt');
  await dm.mouse.click(...(await spot(dmMap, 8, 6)));
  await dm.keyboard.up('Alt');
  await player.waitForTimeout(500);
  say((await player.locator('.seat-board .dmap-ping[data-at="8,6"]').count()) === 1, `${device}: Alt+click points without the button`);

  const before = player.frames_.length;
  await point(dm).click();
  await dm.mouse.click(...(await spot(dmMap, 24, 18)));
  await player.waitForTimeout(600);
  say(!player.frames_.slice(before).some((f) => f.includes('"t":"ping"')), `${device}: a ping on ground nobody has found is not sent`);
  say((await dm.locator('.dmap-ping[data-at="24,18"]').count()) === 1, `${device}: the DM keeps it`);
  say(await dm.getByText('Only you see that').isVisible(), `${device}: and is told so`);

  // ------------------------------------------------------------- chat
  await talk.scrollIntoViewIfNeeded();
  // §186: an empty chat starts folded.
  if (await player.locator('.talk details').first().evaluate((d) => !d.open)) await player.locator('.talk summary').first().click();
  await talk.getByLabel('Message').fill('I listen at the door.');
  await talk.getByRole('button', { name: 'Send' }).click();
  await player.waitForTimeout(500);
  const dmDrawer = dm.locator('.btl-cmd', { hasText: 'Talk' });
  say(/Talk \(1\)/i.test(await dmDrawer.innerText()), `${device}: the DM is told a line is waiting`);
  await shot(dm, 'dm-bubble');
  await dmDrawer.click();
  const dmTalk = dm.locator('.talk');
  say(/Wren I listen at the door\./.test(await dmTalk.getByRole('log').innerText()), `${device}: chat reaches the DM`);
  await dmTalk.getByLabel('Message').fill('You hear dripping water.');
  await dmTalk.getByRole('button', { name: 'Send' }).click();
  await player.waitForTimeout(500);
  say(/DM You hear dripping water\./.test(await talk.getByRole('log').innerText()), `${device}: and the answer reaches the player`);

  await talk.getByLabel('Whisper to the DM').check();
  say(await talk.getByText('Only the two of you can read it').isVisible(), `${device}: a whisper says what it is`);
  await talk.getByLabel('Message').fill('I pocket the ring.');
  await talk.getByRole('button', { name: 'Send' }).click();
  await player.waitForTimeout(500);
  say(/Wren \(whisper\) I pocket the ring\./.test(await dmTalk.getByRole('log').innerText()), `${device}: the whisper is marked for the DM`);
  await talk.getByLabel('Whisper to the DM').uncheck();

  // A second chair, late: it hears the evening so far, and no whispers.
  const odo = await open({ viewport: { width: 1000, height: 800 } }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const take = odo.getByRole('button', { name: /take a seat/i }).first();
  if (await take.count()) await take.click();
  await odo.getByRole('button', { name: 'Sit as Odo' }).click();
  await odo.waitForTimeout(900);
  const odoLog = () => odo.locator('.talk').getByRole('log').innerText();
  say((await odoLog()).includes('I listen at the door.') && !(await odoLog()).includes('pocket the ring'), `${device}: a latecomer gets the chat without the whisper`);
  await dmTalk.getByLabel('Who hears it').selectOption('b');
  await dmTalk.getByLabel('Message').fill('Odo, only you smell smoke.');
  await dmTalk.getByRole('button', { name: 'Send' }).click();
  await player.waitForTimeout(500);
  say(!(await talk.getByRole('log').innerText()).includes('smell smoke'), `${device}: a whisper to Odo is not shown to Wren`);
  say((await odoLog()).includes('smell smoke'), `${device}: and is shown to Odo`);
  await dmTalk.getByLabel('Who hears it').selectOption('');
  await odo.context().close();
  await shot(player, 'chat');
  await shot(dm, 'dm-chat');

  // ------------------------------------------------------------- dice
  await unfold(talk, 'Table dice');
  await talk.getByLabel('How many dice').fill('2');
  await talk.getByLabel('Modifier').fill('3');
  await talk.getByRole('button', { name: 'Roll d20' }).click();
  await player.waitForTimeout(350);
  await shot(player, 'tumbling');
  await player.waitForTimeout(1300);
  const [mine, theirs] = [await faces(player), await faces(dm)];
  say(mine.length === 2 && mine.join() === theirs.join(), `${device}: both screens show the same dice (${mine} / ${theirs})`);
  const total = Number(mine[0]) + Number(mine[1]) + 3;
  say((await player.locator('.talk-total b').innerText()) === String(total), `${device}: and the total is theirs plus three (${total})`);
  await shot(player, 'dice');
  await shot(dm, 'dm-dice');
  await player.getByRole('button', { name: 'Put the dice away' }).click();
  await dm.getByRole('button', { name: 'Put the dice away' }).click();

  // Every shape at once, for the eye.
  await unfold(dmTalk, 'Table dice');
  for (const sides of [4, 6, 8, 10, 12, 100]) {
    await dmTalk.getByLabel('How many dice').fill(sides === 100 ? '1' : '3');
    await dmTalk.getByRole('button', { name: `Roll d${sides}`, exact: true }).click();
    await dm.waitForTimeout(1600);
    await dm.locator('.talk-card').screenshot({ path: `scratchpad/run172-${device}-d${sides}.png` });
  }
  await dm.getByRole('button', { name: 'Put the dice away' }).click();
  await player.getByRole('button', { name: 'Put the dice away' }).click();
  await player.waitForTimeout(400);

  const unsent = player.frames_.length;
  await dmTalk.getByLabel(/In secret/).check();
  await dmTalk.getByLabel('How many dice').fill('7');
  await dmTalk.getByRole('button', { name: 'Roll d12' }).click();
  await dm.waitForTimeout(1600);
  say((await faces(dm)).length === 7, `${device}: the DM's secret dice roll on their screen`);
  say(/\(secret\) rolls 7d12/.test(await dmTalk.getByRole('log').innerText()), `${device}: and are noted in their log`);
  await player.waitForTimeout(500);
  const after = player.frames_.slice(unsent).join('\n');
  say(!after.includes('"t":"roll"') && !player.frames_.join('\n').includes('"secret"'), `${device}: the secret roll was never received`);
  say((await faces(player)).length === 0 && !(await talk.getByRole('log').innerText()).includes('7d12'), `${device}: nor shown`);
  await dm.getByRole('button', { name: 'Put the dice away' }).click();
  await dmTalk.getByLabel(/In secret/).uncheck();

  // ------------------------------------------------------------- sound
  await unfold(talk, 'Sound');
  await unfold(dmTalk, 'Sound');
  say((await audio(player)).length === 0, `${device}: silent until asked`);
  await dmTalk.getByLabel('Mood').selectOption('tavern');
  await player.waitForTimeout(500);
  say(/The DM’s mood: Tavern/i.test(await talk.innerText()), `${device}: the player is told the mood`);
  await talk.getByRole('button', { name: 'Sound off' }).click();
  await player.waitForTimeout(700);
  say((await audio(player)).join() === 'running', `${device}: their sound starts (${await audio(player)})`);
  say((await audio(dm)).length === 0, `${device}: and the DM's device stays quiet`);
  for (const mood of ['drips', 'forest', 'rain', 'drums', 'fire']) {
    await dmTalk.getByLabel('Mood').selectOption(mood);
    await player.waitForTimeout(600);
  }
  await talk.scrollIntoViewIfNeeded();
  await shot(player, 'sound');
  await shot(dm, 'dm-sound');
  await talk.getByRole('button', { name: 'Sound on' }).click();
  await player.waitForTimeout(400);
  say((await audio(player)).join() === 'closed', `${device}: and stops (${await audio(player)})`);

  const wide = await player.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  say(wide <= 0, `${device}: nothing runs off the side (${wide})`);
  say(dm.errors.length + player.errors.length === 0, `${device}: no console errors ${[...dm.errors, ...player.errors].slice(0, 3).join(' | ')}`);
  await player.context().close();
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
