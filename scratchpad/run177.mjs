import { chromium } from 'playwright-core';

/*
  §177. A DM keeps a table on a relay from one device and picks it up on
  another: the fight, a campaign, a saved dungeon and the picture under it. The
  second device has a dungeon of its own, which has to still be there after.

  Serve the build and a relay that keeps tables first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390 --data <an empty folder>
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const relay = { url: 'ws://localhost:4390', room: 'KEPTAB' };
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const PICTURE = 'ab12'.repeat(5);
const art = { id: PICTURE, x: 0, y: 0, w: 12, h: 10 };
const layout = { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] };
const hero = {
  id: 'a', updatedAt: 1,
  build: { name: 'Odo', ruleset: '2014', raceId: 'human', classes: [{ classId: 'fighter', level: 3 }], baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } },
};
const dungeon = (id, name, more = {}) => ({ id, name, savedAt: 5, map: { mapSeed: 's', mapSize: 'small', mapRooms: 0, layout, ...more } });
const encounter = {
  mapSize: 'small', mapSeed: 's', mapLayout: layout, mapArt: art,
  combatants: [{ kind: 'character', id: 'k1', rosterId: 'a', initiative: 10, tieBreak: 0, at: { x: 3, y: 3 } }],
  turnIndex: 0, round: 1, nextSeq: 2,
};

const open = async (store, picture) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.addInitScript(([entries, id]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    if (!id) return;
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1000;
    const c = canvas.getContext('2d');
    for (let x = 0; x < 12; x++) for (let y = 0; y < 10; y++) {
      c.fillStyle = `hsl(${(x * 40 + y * 25) % 360} 45% 55%)`;
      c.fillRect(x * 100, y * 100, 100, 100);
    }
    localStorage.setItem(`dnd-forge:map-art:${id}`, canvas.toDataURL('image/jpeg', 0.8));
  }, [store, picture]);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await page.waitForTimeout(1200);
  return page;
};
/** The table's own panel, in the Prep drawer. */
const prep = async (page) => {
  const pick = page.getByRole('button', { name: 'Pick up a kept table' });
  if (!(await pick.isVisible().catch(() => false))) await page.getByRole('button', { name: /^prep/i }).first().click();
  await page.waitForTimeout(400);
};

const first = await open({
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': JSON.stringify(relay),
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [hero], encounter }),
  'dnd-forge:dungeons:v1': JSON.stringify({ dungeons: [dungeon('d1', 'The Old Mill', { art })] }),
  'dnd-forge:campaigns:v1': JSON.stringify({ campaigns: [{ id: 'c1', name: 'The Long Road', createdAt: 1, partyIds: ['a'], chronicle: [], notes: '' }], activeId: 'c1' }),
}, PICTURE);
await prep(first);
await first.getByRole('button', { name: 'Keep this table on the server' }).click();
await first.getByText(/Last kept/).waitFor();
await first.waitForTimeout(800);
say((await first.getByText(/did not take/).count()) === 0, 'the relay took the table and its picture');
await first.getByRole('button', { name: 'Show DM key' }).click();
const key = await first.getByLabel('This room’s DM key').inputValue();
await first.screenshot({ path: 'scratchpad/run177-kept.png' });

const open_ = await fetch('http://localhost:4390/keep/KEPTAB/art');
say(open_.status === 401, `the room code alone opens no pictures (${open_.status})`);

const second = await open({
  'dnd-forge:theme:v1': 'light',
  'dnd-forge:dungeons:v1': JSON.stringify({ dungeons: [dungeon('d2', 'My Own Cellar')] }),
});
await prep(second);
await second.getByRole('button', { name: 'Pick up a kept table' }).click();
await second.getByLabel('Saved table relay URL').fill(relay.url);
await second.getByLabel('Kept room code').fill('keptab');
await second.getByLabel('DM key').fill(key);
await second.getByRole('button', { name: 'Find kept table' }).click();
await second.getByRole('alert').waitFor();
say(/added to yours/.test(await second.getByRole('alert').innerText()), 'it says what is replaced and what is added');
await second.screenshot({ path: 'scratchpad/run177-asked.png' });
await second.getByRole('button', { name: /Replace this device/ }).click();
await second.getByText('Table picked up.').waitFor();
await second.waitForTimeout(1200);
await second.screenshot({ path: 'scratchpad/run177-picked-up.png' });
say((await second.locator('.dmap image').count()) > 0, 'the picture is under the map on the second device');

await second.reload({ waitUntil: 'networkidle' });
const kept = await second.evaluate(() => new Promise((ok) => {
  const ask = indexedDB.databases().then(async ([{ name }]) => {
    const db = await new Promise((done) => { const r = indexedDB.open(name); r.onsuccess = () => done(r.result); });
    const store = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]);
    const keys = await new Promise((done) => { const r = store.getAllKeys(); r.onsuccess = () => done(r.result); });
    const values = await new Promise((done) => { const r = store.getAll(); r.onsuccess = () => done(r.result); });
    ok(Object.fromEntries(keys.map((k, i) => [k, String(values[i])])));
  });
  void ask;
}));
const dungeons = kept['dnd-forge:dungeons:v1'] ?? '';
say(/The Old Mill/.test(dungeons) && /My Own Cellar/.test(dungeons), 'after a reload both dungeons are in the drawer');
say(/The Long Road/.test(kept['dnd-forge:campaigns:v1'] ?? ''), 'and the campaign');
say(Object.keys(kept).some((k) => k.endsWith(PICTURE)), 'and the picture');
say(first.errors.length + second.errors.length === 0, `no console errors ${[...first.errors, ...second.errors].slice(0, 2).join(' | ')}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
