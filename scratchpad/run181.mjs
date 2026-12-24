import { chromium } from 'playwright-core';

/*
  §181. Whispers nobody else can read: a DM, a phone, a desktop and a bare socket
  in the same room over a real relay. The socket stands for anybody with the room
  code and a mind to look.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const RELAY = { url: 'ws://localhost:4390', room: 'WHSPER' };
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


const heard = [];
const ear = new WebSocket(`${RELAY.url}?room=${RELAY.room}`);
ear.onmessage = (e) => heard.push(String(e.data));
await new Promise((ok, no) => { ear.onopen = ok; ear.onerror = no; });

const relay = JSON.stringify(RELAY);
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: party, encounter }),
});
const sit = async (options, theme, name) => {
  const page = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = page.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await page.getByRole('button', { name: `Sit as ${name}` }).click();
  await page.locator('.talk').waitFor();
  // §186: an empty chat starts folded.
  if (await page.locator('.talk details').first().evaluate((d) => !d.open)) await page.locator('.talk summary').first().click();
  await page.waitForTimeout(900);
  return page;
};
const battle = async () => {
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
};
const openTalk = async () => {
  await dm.locator('.btl-cmd', { hasText: 'Talk' }).click();
  await dm.waitForTimeout(300);
};
// An empty chat in a seat is folded to one line, so the hidden log is read too.
const log = (page) => page.locator('.talk .talk-log').evaluate((el) => el.innerText || el.textContent);
const send = async (page, text) => {
  await page.locator('.talk').getByLabel('Message').fill(text);
  await page.locator('.talk').getByRole('button', { name: 'Send' }).click();
  await page.waitForTimeout(600);
};
const secrets = /ring|smoke|cellar|knife/;

await battle();
const wren = await sit({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark', 'Wren');
const odo = await sit({ viewport: { width: 1000, height: 800 } }, 'light', 'Odo');
await openTalk();

await wren.getByLabel('Whisper to the DM').check();
await send(wren, 'I pocket the ring.');
say(/Wren \(whisper\) I pocket the ring\./.test(await log(dm)), 'a player whispers and the DM reads it');
say(/Wren \(whisper\) I pocket the ring\./.test(await log(wren)), 'and it stands in their own log');
say(!(await log(odo)).includes('ring'), 'the other player is not shown it');
await wren.locator('.talk').scrollIntoViewIfNeeded();
await wren.screenshot({ path: 'scratchpad/run181-phone.png' });

await dm.locator('.talk').getByLabel('Who hears it').selectOption('b');
await send(dm, 'Odo, only you smell smoke.');
say((await log(odo)).includes('smell smoke'), 'the DM whispers to one player');
say(!(await log(wren)).includes('smoke'), 'and the other is not shown it');
await dm.screenshot({ path: 'scratchpad/run181-dm.png' });

await dm.locator('.talk').getByLabel('Who hears it').selectOption('');
await send(dm, 'A bell rings, once.');
say((await log(wren)).includes('A bell') && heard.some((f) => f.includes('A bell')), 'the open chat still goes to everybody');

// The DM's page comes back with a new key while both players sit there.
await dm.reload({ waitUntil: 'networkidle' });
await battle();
await openTalk();
await send(wren, 'There is a cellar.');
say((await log(dm)).includes('There is a cellar.'), 'a whisper still arrives after the DM reloads');
await dm.locator('.talk').getByLabel('Who hears it').selectOption('a');
await send(dm, 'Bring a knife.');
say((await log(wren)).includes('Bring a knife.') && !(await log(odo)).includes('knife'), 'and so does one from the DM');

say(heard.filter((f) => f.includes('"t":"sealed"')).length >= 6, `the room carried them sealed (${heard.filter((f) => f.includes('"t":"sealed"')).length} frames)`);
say(!heard.some((f) => secrets.test(f.replace("rings, once", ""))), 'somebody listening in the room reads none of them');
say(!odo.frames_.some((f) => /pocket|cellar|knife/.test(f)), 'nor does the other player’s device');

// Nobody to seal it for: it stays in the box.
await dm.context().close();
await wren.reload({ waitUntil: 'networkidle' });
const count = heard.length;
if (await wren.locator('.talk details').first().evaluate((d) => !d.open)) await wren.locator('.talk summary').first().click();
await wren.getByLabel('Whisper to the DM').check();
await send(wren, 'Is anybody there with a knife?');
say(/no private line to the DM yet/.test(await wren.locator('body').innerText()), 'with no DM there it is not sent, and says so');
say((await wren.locator('.talk').getByLabel('Message').inputValue()).includes('knife') && !heard.slice(count).some((f) => /"t":"sealed"|knife/.test(f)), 'and the words stay in the box');
await wren.locator('.talk').scrollIntoViewIfNeeded();
await wren.screenshot({ path: 'scratchpad/run181-phone-unsent.png' });
say(wren.errors.length + odo.errors.length === 0, `no console errors ${[...wren.errors, ...odo.errors].slice(0, 3).join(' | ')}`);

await browser.close();
ear.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
