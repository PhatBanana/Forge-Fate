import { chromium } from 'playwright-core';

/*
  §191. The journal: a letter with a picture is written, given, held up and
  taken back; a player writes a line down; the DM's own notes are never sent.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const base = { ruleset: '2024', raceId: 'human', baseScores: { str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 10 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'fighter', level: 5 }] };
const encounter = {
  mapSize: 'small', mapSeed: 'S', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [{ kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 3 } }],
  turnIndex: -1, round: 0, nextSeq: 9,
};
const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const relay = JSON.stringify({ url: `ws://localhost:${process.env.RELAY_PORT ?? 4390}`, room });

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
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [{ id: 'a', updatedAt: 1, build: { ...base, name: 'Wren' } }], encounter }),
});
const battle = async () => {
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
};
const sit = async (p) => {
  await p.getByRole('button', { name: /take a seat/i }).first().click();
  await p.getByRole('button', { name: 'Sit as Wren' }).click();
  await p.waitForTimeout(900);
};
await battle();
const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { 'dnd-forge:theme:v1': 'light', 'dnd-forge:relay:v1': relay });
await sit(phone);
say(await phone.getByText('What the DM hands out is kept here').count() === 1, 'phone: an empty journal says what it is for');

// ---- a letter, with a picture and a note of the DM's own
const drawer = () => dm.locator('button', { hasText: /^Journal$/ }).first().click();
await drawer();
await dm.getByLabel('Title of the new entry').fill('A letter in black wax');
await dm.getByRole('button', { name: 'Add', exact: true }).click();
await dm.getByLabel('What the party reads').fill('Come to the mill at moonrise.\n\nTell nobody, least of all the reeve.');
await dm.getByLabel('Your own notes, never sent').fill('SECRET-FORGERY');
const png = await dm.evaluate(() => {
  const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 });
  const g = c.getContext('2d');
  g.fillStyle = '#e8d9b0'; g.fillRect(0, 0, 1200, 800);
  g.fillStyle = '#3a2a18'; g.font = 'italic 90px Georgia'; g.fillText('Come at moonrise', 220, 400);
  return c.toDataURL('image/png').split(',')[1];
});
await dm.locator('.journal-file input').setInputFiles({ name: 'letter.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
await dm.locator('.journal-thumb').waitFor();
await dm.waitForTimeout(900);
say(!/black wax|SECRET/.test(phone.frames_.join('')), 'phone: hears nothing of it before it is given');
await dm.getByRole('button', { name: 'Give it to the party' }).click();
await dm.waitForTimeout(900);
await dm.screenshot({ path: 'scratchpad/run191-dm.png' });
say(await phone.locator('.journal-kind summary').count() === 1, 'phone: has it once it is');
say(!/data:image/.test(phone.frames_.join('')), 'phone: but no picture until it is looked at');
await dm.getByRole('button', { name: 'Hold it up' }).click();
const over = phone.getByRole('dialog', { name: 'A letter in black wax' });
await over.locator('img').waitFor();
await phone.waitForTimeout(400);
await phone.screenshot({ path: 'scratchpad/run191-phone-held.png' });
say(await over.locator('img').evaluate((i) => i.naturalWidth > 0), 'phone: held up, it opens with its picture');
await over.getByRole('button', { name: 'Put it away' }).click();
say(await over.count() === 0, 'phone: and is put away');

// ---- a line from a player
await phone.locator('.journal-kind summary').click();
await phone.getByLabel('Write something down for the party').fill('The reeve limps on his left');
await phone.getByRole('button', { name: 'Write it down' }).click();
await phone.getByRole('region', { name: 'Notes' }).waitFor();
say(await phone.getByLabel('Write something down for the party').inputValue() === '', 'phone: a line of its own comes back from the DM');
say(await dm.getByText('Note by Wren').count() === 1, 'dm: which has it under the name');
await phone.locator('.journal-write').scrollIntoViewIfNeeded();
await phone.screenshot({ path: 'scratchpad/run191-phone-journal.png' });

// ---- both reload, and then it is taken back
await dm.waitForTimeout(500);
await dm.reload({ waitUntil: 'networkidle' });
await battle();
await phone.reload({ waitUntil: 'networkidle' });
await phone.waitForTimeout(1200);
if (await phone.locator('.journal-kind').count() === 0) await sit(phone).catch(() => {});
say(await phone.locator('.journal-kind summary').count() === 2, 'phone: both there after both reload');
await drawer();
await dm.locator('.journal-head', { hasText: 'A letter' }).click();
await dm.getByRole('button', { name: 'Take it back' }).click();
await phone.waitForTimeout(1200);
say(await phone.getByText('A letter in black wax').count() === 0, 'phone: and gone when taken back');
say(!/SECRET-FORGERY/.test(phone.frames_.join('')), 'phone: the DM’s own note never came');

await dm.setViewportSize({ width: 820, height: 1180 });
await dm.waitForTimeout(500);
await dm.screenshot({ path: 'scratchpad/run191-dm-tablet.png' });
for (const [who, p] of [['dm on a tablet', dm], ['phone', phone]]) {
  say((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${who}: nothing runs off the side`);
}
const errors = [dm, phone].flatMap((p) => p.errors);
say(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
