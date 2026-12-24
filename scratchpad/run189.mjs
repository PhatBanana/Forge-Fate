import { chromium } from 'playwright-core';

/*
  §189. Two maps at one table. The DM makes a second, the party goes to it and
  comes back to the first half way through its fight, and a phone sees each map
  when it is the one on the table and hears of no other.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const base = { ruleset: '2024', raceId: 'human', baseScores: { str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 10 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'fighter', level: 5 }] };
const wren = { id: 'a', updatedAt: 1, build: { ...base, name: 'Wren' } };
const ash = { id: 'c', updatedAt: 1, build: { ...base, name: 'Ash' } };
const layout = (rooms) => ({ rooms, corridors: [], doors: [], traps: [] });
const encounter = {
  mapSize: 'small', mapSeed: 'S', fog: true,
  mapLayout: layout([{ id: 1, x: 1, y: 1, w: 10, h: 8 }, { id: 2, x: 24, y: 18, w: 8, h: 6 }]),
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k3', rosterId: 'c', initiative: 12, tieBreak: 0, at: { x: 7, y: 7 } },
    { kind: 'monster', id: 'm1', monsterId: 'goblin', label: 'Goblin', hp: 40, maxHp: 40, initiative: 5, tieBreak: 0, conditions: [], at: { x: 9, y: 3 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};
const crypt = { id: 'd1', name: 'CRYPT-OF-SECRETS', savedAt: 1, map: { mapSeed: 'HUSH-HUSH', mapSize: 'small', mapRooms: 0, layout: layout([{ id: 1, x: 2, y: 12, w: 9, h: 9 }]), denizens: [{ monsterId: 'skeleton', at: { x: 9, y: 19 } }, { monsterId: 'skeleton' }] } };
const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const relay = JSON.stringify({ url: 'ws://localhost:4390', room });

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
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:dungeons:v1': JSON.stringify({ dungeons: [crypt] }),
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'c', entries: [wren, ash], encounter }),
});
const battle = async () => {
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
};
await battle();
const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:theme:v1': 'light', 'dnd-forge:relay:v1': relay });
await phone.getByRole('button', { name: /take a seat/i }).first().click();
await phone.getByRole('button', { name: 'Sit as Wren' }).click();
await phone.waitForTimeout(800);
const seen = () => JSON.parse(phone.frames_.filter((f) => f.startsWith('{"kind":"state"')).at(-1));
const at = (id) => { const c = seen().roster.encounter.combatants.find((one) => one.rosterId === id); return c?.at && `${c.at.x},${c.at.y}`; };
const round = () => seen().roster.encounter.round;
const field = () => dm.getByRole('button', { name: /^field/i }).first().click();
const go = async (name) => {
  await dm.getByRole('button', { name: `Go to ${name}`, exact: true }).click();
  await dm.waitForTimeout(1000);
};

await dm.getByRole('button', { name: /start the fight/i }).first().click();
await dm.waitForTimeout(600);
await dm.getByRole('button', { name: /next turn|end turn/i }).first().click();
await dm.waitForTimeout(600);
const before = seen();
await field();
await dm.getByLabel('What the new scene is made of').selectOption({ label: 'CRYPT-OF-SECRETS' });
await dm.getByRole('button', { name: 'Add scene' }).click();
await dm.waitForTimeout(500);
await dm.screenshot({ path: 'scratchpad/run189-dm-list.png' });
say(await dm.locator('.scene-list li').count() === 2, 'dm: two scenes, and the first is still on the table');
say(JSON.stringify(seen().board.layout) === JSON.stringify(before.board.layout), 'phone: nothing has changed yet');
await go('CRYPT-OF-SECRETS');
await dm.screenshot({ path: 'scratchpad/run189-dm-crypt.png' });
await phone.screenshot({ path: 'scratchpad/run189-phone-crypt.png' });
const board = await dm.locator('.dmap').first().boundingBox();
const token = await dm.locator('.dmap-token').first().boundingBox();
say(token.x > board.x && token.x < board.x + board.width && token.y > board.y && token.y < board.y + board.height, 'dm: the board has gone to the new map');
const [x, y] = (at('a') ?? '0,0').split(',').map(Number);
say(x >= 2 && x < 11 && y >= 12 && y < 21, `phone: Wren stands in the crypt, at ${at('a')}`);
say(round() === 0, 'phone: and the fight is not here');
say(await dm.locator('.scene-list li.is-here').innerText().then((t) => /2 characters, 2 monsters/.test(t)), 'dm: both of the party and both that live there');
say(await dm.locator('.scene-list li:not(.is-here)').innerText().then((t) => /1 monster, a fight in round 1/.test(t)), 'dm: a fight waits upstairs');
await go('The first map');
say(at('a') === '3,3' && at('c') === '7,7', 'phone: back where they stood');
say(round() === 1, 'phone: in the same round');
say(JSON.stringify(seen().board.fog.explored) === JSON.stringify(before.board.fog.explored), 'phone: and what they had found is still found');
await dm.screenshot({ path: 'scratchpad/run189-dm-back.png' });

// ---- the DM looks ahead without them, and a reload keeps it all
await dm.getByLabel('The party comes along').uncheck();
await go('CRYPT-OF-SECRETS');
say(!at('a'), 'dm: gone ahead without the party');
await go('The first map');
say(at('a') === '3,3', 'dm: who had not moved');
await dm.waitForTimeout(600);
await dm.reload({ waitUntil: 'networkidle' });
await battle();
await field();
say(await dm.locator('.scene-list li').count() === 2 && at('a') === '3,3', 'dm: a reload keeps both');
await dm.getByRole('button', { name: '3D view' }).click();
await dm.waitForTimeout(1200);
await go('CRYPT-OF-SECRETS');
await dm.waitForTimeout(1200);
await dm.screenshot({ path: 'scratchpad/run189-dm-3d.png' });

const heard = phone.frames_.join('\n');
say(!/CRYPT-OF-SECRETS|HUSH-HUSH|sceneId|"scenes"/.test(heard), `phone: ${phone.frames_.length} messages and not one names another map`);
for (const [who, p] of [['dm', dm], ['phone', phone]]) {
  say((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${who}: nothing runs off the side`);
}
const errors = [dm, phone].flatMap((p) => p.errors);
say(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
