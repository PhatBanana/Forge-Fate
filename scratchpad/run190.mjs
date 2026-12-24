import { chromium } from 'playwright-core';

/*
  §190. A way out: put on one map, walked to, gone through, and there at the
  other end to go back by. The phone sees the way and is never told where to.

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
const field = () => dm.getByRole('button', { name: /^field/i }).first().click();

// ---- a way down, put by the east wall; the DM looks for the square by number
const cell = async (x, y) => {
  const svg = dm.locator('.dmap').first();
  return svg.evaluate((el, [x, y]) => {
    const at = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [at.x, at.y];
  }, [x, y]);
};
const press = async (x, y) => { await dm.mouse.click(...(await cell(x, y))); await dm.waitForTimeout(500); };
const drag = async (from, to) => {
  await dm.mouse.move(...(await cell(...from)));
  await dm.mouse.down();
  await dm.mouse.move(...(await cell(...to)), { steps: 6 });
  await dm.mouse.up();
  await dm.waitForTimeout(700);
};
const through = dm.getByRole('button', { name: 'Take the party through' });
await field();
await dm.getByLabel('What the new scene is made of').selectOption({ label: 'CRYPT-OF-SECRETS' });
await dm.getByRole('button', { name: 'Add scene' }).click();
await dm.getByRole('button', { name: 'Put a way to CRYPT-OF-SECRETS on this map' }).click();
say(await dm.locator('.hud-aim-row').innerText().then((t) => /click the square/.test(t)), 'dm: it says what the next click does');
await press(8, 6);
await field();
say(await dm.locator('.scene-ways li').count() === 1 && await dm.locator('.dmap-way').count() === 1, 'dm: one way out, on the map and in the list');
say(seen().board.ways?.length === 1, 'phone: which the phone can see');
await dm.screenshot({ path: 'scratchpad/run190-dm-way.png' });
await field();

// ---- a player walks onto it
const mark = async (p) => p.locator('.dmap-way title').first().textContent();
say(await mark(phone) === 'A way out' && /CRYPT/.test(await mark(dm)), 'phone: a way out, and only the DM’s says to where');
await drag([3, 3], [8, 6]);
say(at('a') === '8,6', `dm: Wren goes to it, ${at('a')}`);
await phone.screenshot({ path: 'scratchpad/run190-phone-way.png', fullPage: true });
say(await phone.getByText('You are at a way out.').count() === 1, 'phone: is told so');
say(await through.count() === 1, 'dm: is asked');
await dm.screenshot({ path: 'scratchpad/run190-dm-asked.png' });
await through.click();
await dm.waitForTimeout(1200);
const way = seen().board.ways?.[0];
const by = (id) => { const [x, y] = at(id).split(',').map(Number); return Math.max(Math.abs(x - way.x), Math.abs(y - way.y)); };
say(!!way && by('a') === 1 && by('c') === 1, `phone: both beside the way back, ${at('a')} and ${at('c')}`);
say(await through.count() === 0, 'dm: and nobody is asked to go straight back');
await dm.screenshot({ path: 'scratchpad/run190-dm-crypt.png' });

// ---- the DM moves that end, and they go back up by it
await field();
await dm.getByRole('button', { name: 'Move the way to The first map', exact: true }).click();
await press(6, 17);
say(seen().board.ways?.[0].x === 6, 'dm: moved');
await drag(at('c').split(',').map(Number), [6, 17]);
await through.click();
await dm.waitForTimeout(1200);
const up = seen().board.ways[0];
say(up.x === 8 && up.y === 6, 'phone: the first map again');
say(['a', 'c'].every((id) => { const [x, y] = at(id).split(',').map(Number); return Math.max(Math.abs(x - 8), Math.abs(y - 6)) === 1; }), `phone: at the stairs and not where they were, ${at('a')} and ${at('c')}`);
await dm.reload({ waitUntil: 'networkidle' });
await battle();
say(await dm.locator('.dmap-way').count() === 1, 'dm: a reload keeps it');
for (const [p, name] of [[dm, 'dm'], [phone, 'phone']]) {
  await p.getByRole('button', { name: /^3D/ }).first().click();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `scratchpad/run190-${name}-3d.png` });
}

const heard = phone.frames_.join('\n');
say(!/CRYPT-OF-SECRETS|HUSH-HUSH|sceneId|"scenes"|"ends"/.test(heard), `phone: ${phone.frames_.length} messages and not one names another map`);
for (const [who, p] of [['dm', dm], ['phone', phone]]) {
  say((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${who}: nothing runs off the side`);
}
const errors = [dm, phone].flatMap((p) => p.errors);
say(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
