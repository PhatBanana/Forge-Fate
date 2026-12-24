import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

/*
  §203. A stranger with the room code poses as the DM to a seated phone: a false
  fight, a false key for whispers, a false "heard". Then the DM moves to another
  computer, and the player is asked and says yes.

  Serve the build first:
    npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const PORT = 4391;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let relayProcess;
const startRelay = async () => {
  relayProcess = spawn(process.execPath, ['relay/server.mjs', '--port', String(PORT)], { stdio: 'ignore' });
  await wait(900);
};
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
    if (location.protocol === 'about:' || sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};
const tableStore = {
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'c', entries: [wren, ash], encounter }),
};
const runTable = async () => {
  const page = await open({ viewport: { width: 1440, height: 900 } }, tableStore);
  await page.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await page.waitForTimeout(1500);
  return page;
};
const hpOn = async (page) => {
  await page.waitForTimeout(1200);
  return page.evaluate(async () => {
    const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
    const db = await done(indexedDB.open('dnd-forge'));
    const kept = await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1'));
    db.close();
    return JSON.parse(kept).entries.find((e) => e.id === 'a').play?.currentHp;
  });
};
const hurt = async (page, n) => {
  const field = page.getByLabel('Damage or healing for Wren').first();
  await field.fill(String(n));
  await field.locator('xpath=following-sibling::button[1]').click();
  await page.waitForTimeout(300);
};
/** Somebody with the code and no app. Hears it all, and says what it likes. */
const stranger = async (me) => {
  const socket = new WebSocket(`ws://localhost:${PORT}/?room=${room}${me ? `&me=${me}` : ''}`);
  socket.heard = [];
  socket.onmessage = (event) => socket.heard.push(String(event.data));
  await new Promise((done) => (socket.onopen = done));
  await wait(300);
  return { heard: socket.heard, raw: (text) => socket.send(text), close: () => socket.close(), says: async (message) => { socket.send(JSON.stringify(message)); await wait(400); } };
};
const secret = (letter) => letter.repeat(22);
const lie = (name) => ({ kind: 'state', roster: { activeId: 'z', entries: [{ ...wren, build: { ...wren.build, name, details: {} } }], encounter: { ...encounter, combatants: [] } } });
const asked = (page) => page.getByText(/says it is running this table/);

const dm = await runTable();
await dm.getByRole('button', { name: 'Prep' }).first().click();
const link = await dm.getByLabel('Seat link for Wren').inputValue();
say(/&dm=[a-f0-9]{24}$/.test(link), 'the link says whose table it is');

// ---- a stranger who is there before the phone is
const early = await stranger(secret('e'));
early.raw('');
await wait(500);
say(await dm.getByLabel('Seat link for Wren').inputValue() === link, 'and a stranger cannot put their own name on it');
const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:theme:v1': 'dark' });
await phone.goto('about:blank');
await phone.goto(link.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: 'networkidle' });
await phone.waitForTimeout(1200);
await early.says(lie('Nobody'));
await phone.waitForTimeout(400);
say(!/dm=/.test(phone.url()), 'and the phone takes it out of the address');
say(await phone.getByText('Nobody').count() === 0, 'a false fight is not shown');
say(await phone.getByText('Wren').count() > 0, 'the true one is');
say(await asked(phone).count() === 1, 'and the player is asked');
await phone.screenshot({ path: 'scratchpad/run203-asked.png' });
await phone.getByRole('button', { name: 'No', exact: true }).click();
await early.says(lie('Nobody'));
say(await asked(phone).count() === 0, 'no: it is not asked again of the same one');

// ---- each thing a false DM could do
await early.says({ kind: 'refused', rosterId: 'a', why: 'You are banished.' });
say(await phone.getByText('You are banished.').count() === 0, 'a false refusal is not shown');
const keys = () => early.heard.filter((frame) => frame.includes('"t":"key"')).length;
const before = keys();
await early.says({ kind: 'talk', talk: { t: 'key', from: null, key: 'A'.repeat(87) + '=' } });
say(keys() === before, 'a false key for whispers is not answered');
await hurt(phone, 3);
const hp = await hpOn(dm);
await dm.goto('about:blank');
await hurt(phone, 2);
const marked = early.heard.map((frame) => /"kind":"mark".*"id":"([^"]+)"/.exec(frame) ?? /"id":"([^"]+)".*"kind":"mark"/.exec(frame)).filter(Boolean).at(-1);
await early.says({ kind: 'heard', id: marked[1] });
await dm.goto(BASE, { waitUntil: 'networkidle' });
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
say(await hpOn(dm) === hp - 2, 'a false "heard" loses no mark');
const nameless = await stranger();
await nameless.says(lie('Nobody'));
say(await phone.getByText('Nobody').count() === 0, 'nor does one that gives no name get through');
say(await asked(phone).count() === 1, 'though it is asked about');
await phone.getByRole('button', { name: 'No', exact: true }).click();
await phone.reload({ waitUntil: 'networkidle' });
await phone.waitForTimeout(1000);
say(await phone.getByText('Wren').count() > 0, 'a phone that reloads knows its DM');
say(await asked(phone).count() === 0, 'and asks nothing');

// ---- the DM really does change computers
await dm.goto('about:blank');
const second = await runTable();
say(await asked(phone).count() === 1, 'another computer: the player is asked');
await phone.getByRole('button', { name: 'Yes, follow it' }).click();
await phone.waitForTimeout(1200);
say(await asked(phone).count() === 0, 'yes: and that is all');
await hurt(phone, 4);
say(typeof (await hpOn(second)) === 'number', 'yes: a mark is made there');
await phone.reload({ waitUntil: 'networkidle' });
await phone.waitForTimeout(1200);
say(await asked(phone).count() === 0, 'and it holds through a reload');
await phone.screenshot({ path: 'scratchpad/run203-followed.png' });

// ---- and back again, a while later
await phone.clock.install();
await second.goto('about:blank');
await dm.goto(BASE, { waitUntil: 'networkidle' });
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
await phone.clock.fastForward(40_000);
await dm.reload({ waitUntil: 'networkidle' });
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
await dm.waitForTimeout(1500);
say(await asked(phone).count() === 1, 'back to the first computer: the player is asked again');
await phone.getByRole('button', { name: 'Yes, follow it' }).click();
await phone.waitForTimeout(800);
say(await asked(phone).count() === 0, 'and yes takes them there');

// ---- a phone that typed the code goes by the first DM it hears
const typed = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:theme:v1': 'light', 'dnd-forge:relay:v1': relay });
await typed.getByRole('button', { name: /take a seat/i }).first().click();
await typed.waitForTimeout(800);
await early.says(lie('Nobody'));
say(await typed.getByText('Nobody').count() === 0, 'typed code: the DM was there first');
await typed.screenshot({ path: 'scratchpad/run203-asked-light.png' });
await typed.evaluate((hash) => { location.hash = hash; }, link.slice(link.indexOf('#')));
await typed.waitForTimeout(2500);
say(await typed.getByText('The fight has not started.').count() > 0 && !/dm=/.test(typed.url()), 'a link pasted into the open app is taken up');

const errors = [dm, second, phone, typed].flatMap((p) => p.errors);
say(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
early.close();
nameless.close();
await browser.close();
relayProcess.kill();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
