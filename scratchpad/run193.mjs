import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

/*
  §193. A player marks damage while the DM's page reloads, and it is there when
  the page is back, once. Then a stranger with the room code tries to be them,
  the DM says no and then yes, and the first phone finds its chair gone.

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
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'c', entries: [wren, ash], encounter }),
});
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
await dm.waitForTimeout(1500);
const sitDown = async (name) => {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:theme:v1': 'dark', 'dnd-forge:relay:v1': relay });
  await page.getByRole('button', { name: /take a seat/i }).first().click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Sit as Wren' }).click();
  await page.waitForTimeout(800);
  return page;
};
const phone = await sitDown('Alex');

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

const toTable = async () => {
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
};
const asks = dm.locator('.chair-asks');

await hurt(phone, 5);
const hp = (await wrenNow()).play.currentHp;
say(typeof hp === 'number', `a mark is made (${hp} left)`);

// ---- the DM's page goes, and the phone's line does not
await dm.goto('about:blank');
await hurt(phone, 2);
await hurt(phone, 1);
say(await phone.getByText(/line .*down/i).count() === 0, 'reload: the phone has not lost its line');
await dm.goto(BASE, { waitUntil: 'networkidle' });
await toTable();
say((await wrenNow()).play.currentHp === hp - 3, 'reload: both marks are there, once');
await dm.reload({ waitUntil: 'networkidle' });
await toTable();
say((await wrenNow()).play.currentHp === hp - 3, 'reload: and once more changes nothing');
await phone.reload({ waitUntil: 'networkidle' });
await phone.waitForTimeout(1200);
await hurt(phone, 1);
say((await wrenNow()).play.currentHp === hp - 4, 'a phone that reloads still has its chair');
say(await asks.count() === 0, 'and the DM was asked nothing');

// ---- another device in the same chair
const other = await sitDown('Sam');
say(/calling itself Sam, wants Wren's chair/.test(await asks.innerText()), 'another device: the DM is asked');
await dm.screenshot({ path: 'scratchpad/run193-dm-asked.png' });
await hurt(other, 9);
say((await wrenNow()).play.currentHp === hp - 4, 'another device: its mark is turned down');
say(await other.getByText(/Another device is in this chair/).count() > 0, 'another device: and it is told why');
say(await phone.getByText(/Another device is in this chair/).count() === 0, 'the player in the chair is told nothing');
await other.screenshot({ path: 'scratchpad/run193-other-refused.png' });
await asks.getByRole('button', { name: 'No' }).click();
say(await asks.count() === 0, 'no: the question goes');
await other.getByRole('button', { name: 'Leave the seat' }).click();
await other.getByRole('button', { name: 'Sit as Wren' }).click();
await asks.getByRole('button', { name: 'Let it in' }).click();
await other.waitForTimeout(800);
await hurt(other, 1);
say((await wrenNow()).play.currentHp === hp - 5, 'yes: the new device has the chair');
await hurt(phone, 9);
say((await wrenNow()).play.currentHp === hp - 5, 'yes: and the old one has not');

const errors = [dm, phone, other].flatMap((p) => p.errors);
say(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
relayProcess.kill();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
