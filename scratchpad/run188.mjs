import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

/*
  §188. A phone sends what its player did and the DM's screen makes it to the
  character as they stand. This cuts the line in the middle of a fight, wounds
  somebody while their phone is away, and looks at what is left when it is back.
  Then a stranger's socket tries what the old app used to send.

  It runs a relay of its own, because it has to stop one. Serve the build first:
    npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const PORT = 4391;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let relayProcess;
const startRelay = async () => {
  relayProcess = spawn(process.execPath, ['relay/server.mjs', '--port', String(PORT)], { stdio: 'ignore' });
  await wait(900);
};
const stopRelay = async () => { relayProcess.kill(); await wait(700); };
await startRelay();
const browser = await chromium.launch({ executablePath: EXE });

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const base = { ruleset: '2024', raceId: 'human', baseScores: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 }, weapons: { magicBonus: {} }, defenses };
const wren = { id: 'a', updatedAt: 1, build: { ...base, name: 'Wren', classes: [{ classId: 'wizard', level: 5 }], spellIds: ['fire-bolt', 'shield'] } };
const ash = { id: 'c', updatedAt: 1, build: { ...base, name: 'Ash', classes: [{ classId: 'fighter', level: 5 }] } };
const encounter = {
  mapSize: 'small', mapSeed: 'S', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k3', rosterId: 'c', initiative: 2, tieBreak: 0, at: { x: 7, y: 7 } },
    { kind: 'monster', id: 'm1', monsterId: 'goblin', label: 'Goblin', hp: 40, maxHp: 40, initiative: 5, tieBreak: 0, conditions: [], at: { x: 9, y: 3 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};
const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const relay = JSON.stringify({ url: `ws://localhost:${PORT}`, room });

const open = async (options, store) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  // The line going down is what this is about, and the browser says so.
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket/.test(m.text())) page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'c', entries: [wren, ash], encounter }),
});
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
await dm.waitForTimeout(1500);
const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:theme:v1': 'dark', 'dnd-forge:relay:v1': relay });
await phone.getByRole('button', { name: /take a seat/i }).first().click();
await phone.getByRole('button', { name: 'Sit as Wren' }).click();
await phone.waitForTimeout(800);

/** Wren, as the DM's device has them on disk. */
const wrenNow = async () => {
  await dm.waitForTimeout(1200);
  return dm.evaluate(async () => {
    const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
    const db = await done(indexedDB.open('dnd-forge'));
    const kept = await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1'));
    db.close();
    const roster = JSON.parse(kept);
    return { play: roster.entries.find((e) => e.id === 'a').play, log: (roster.encounter.log ?? []).map((l) => l.text) };
  });
};
const hurt = async (page, n) => {
  const field = page.getByLabel('Damage or healing for Wren').first();
  await field.fill(String(n));
  await field.locator('xpath=following-sibling::button[1]').click();
  await page.waitForTimeout(300);
};
const slot = (n) => phone.getByRole('button', { name: `Level 1 slot ${n}` });

// ---- before the fight, a mistake can be taken back
await slot(1).click();
await phone.waitForTimeout(300);
say((await wrenNow()).play.slotsSpent[0] === 1, 'before the fight: a slot is spent');
await slot(4).click();
say((await wrenNow()).play.slotsSpent[0] === 0, 'and given back');

await dm.getByRole('button', { name: /start the fight/i }).first().click();
await dm.waitForTimeout(900);

// ---- the line up
await hurt(phone, 5);
let now = await wrenNow();
const full = now.play.currentHp + 5;
say(await phone.locator('.seat-dock').evaluate((el) => getComputedStyle(el).position) === 'fixed', 'and the turn is back at the bottom once it is typed');
say(now.log.some((l) => l === 'Wren marks 5 damage.'), 'the fight: what a player marks is in the DM’s log');

// ---- the line down, and both of them write
await stopRelay();
await phone.waitForTimeout(500);
await slot(1).click();
await phone.getByLabel('Add a condition to Wren').first().selectOption('prone');
await hurt(phone, 2);
await hurt(dm, 7);
await phone.screenshot({ path: 'scratchpad/run188-phone-away.png' });
say((await wrenNow()).play.currentHp === full - 12, 'away: the DM’s wound is down, the phone’s marks are not here yet');
// The phone gets there first: the DM's page cannot reach the relay for a while.
await dm.context().setOffline(true);
await startRelay();
await phone.waitForTimeout(9000);
say((await wrenNow()).play.currentHp === full - 12, 'back: the phone waits for the DM');
await dm.context().setOffline(false);
await dm.waitForTimeout(9500);
now = await wrenNow();
say(now.play.currentHp === full - 14, `back: both wounds count, ${now.play.currentHp} of ${full}`);
say(now.play.slotsSpent[0] === 1 && now.play.conditions.includes('prone'), 'back: so do the slot and the condition');
say((await phone.locator('.pcard').first().innerText()).includes(String(full - 14)), 'back: and the phone says the same');

// ---- spent is spent
say(await slot(4).isDisabled(), 'the fight: a spent slot cannot be pressed back');
await slot(4).scrollIntoViewIfNeeded();
await phone.screenshot({ path: 'scratchpad/run188-phone-spent.png' });

// ---- somebody who is not running this app
const stranger = await (await browser.newContext()).newPage();
await stranger.goto(BASE);
// §193: a stranger is turned away at the chair, and the phone's own secret is not.
const secret = await phone.evaluate(() => localStorage.getItem('dnd-forge:device:v1'));
const tries = ([url, play]) => stranger.evaluate(async ([url, play]) => {
  const ws = new WebSocket(url);
  const got = [];
  ws.onmessage = (e) => { const text = e.data.slice(e.data.indexOf('{')); if (text[0] !== '{') return; const m = JSON.parse(text); if (m.kind === 'refused') got.push(m.why); };
  await new Promise((done) => (ws.onopen = done));
  const send = (m) => ws.send(JSON.stringify({ rosterId: 'a', ...m }));
  send({ kind: 'play', play: { ...play, currentHp: null, slotsSpent: [] } });
  send({ kind: 'mark', mark: { do: 'change', slots: { 1: -1 } } });
  send({ kind: 'mark', mark: { do: 'change', slots: { 1: 9 } } });
  send({ kind: 'mark', mark: { do: 'change', rage: true } });
  send({ kind: 'mark', mark: { do: 'hurt', amount: -50 } });
  await new Promise((done) => setTimeout(done, 1200));
  ws.close();
  return got;
}, [url, play]);
const away = await tries([`ws://localhost:${PORT}?room=${room}`, now.play]);
say(away.length === 4 && away.every((why) => /Another device/.test(why)), `a stranger: is told whose chair it is (${away[0]})`);
const heard = await tries([`ws://localhost:${PORT}?room=${room}&me=${secret}`, now.play]);
const after = await wrenNow();
say(JSON.stringify(after.play) === JSON.stringify(now.play), 'an altered app: five tries, and Wren is as they were');
say(heard.length === 4 && /older version/.test(heard[0]), `an altered app: is told why (${heard.join(' / ')})`);

// ---- two marks inside one frame
await stranger.evaluate(async (url) => {
  const ws = new WebSocket(url);
  await new Promise((done) => (ws.onopen = done));
  for (let i = 0; i < 6; i++) ws.send(JSON.stringify({ kind: 'mark', rosterId: 'a', mark: { do: 'hurt', amount: 1 } }));
  await new Promise((done) => setTimeout(done, 800));
  ws.close();
}, `ws://localhost:${PORT}?room=${room}&me=${secret}`);
say((await wrenNow()).play.currentHp === full - 20, 'six marks at once are six marks');

// ---- a called save reaches a phone over the relay
await dm.getByRole('button', { name: /^areas/i }).first().click();
await dm.getByLabel('What to ask for').selectOption('save');
await dm.getByRole('button', { name: /^ask/i }).last().click();
await phone.waitForTimeout(800);
const roll = phone.locator('.seat-save').getByRole('button');
say(await roll.count() === 1, 'a called save is on the phone');
if (await roll.count()) {
  await roll.click();
  await dm.waitForTimeout(700);
  await phone.screenshot({ path: 'scratchpad/run188-phone-save.png' });
  await dm.screenshot({ path: 'scratchpad/run188-dm-save.png' });
  say(/Wren/.test(await dm.locator('.btl-drawer').innerText()), 'and the answer is on the DM’s screen');
}

const errors = [dm, phone].flatMap((p) => p.errors);
say(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
relayProcess.kill();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
