import { chromium } from 'playwright-core';

/*
  §218. Vex and Bram on two sides of a wall, each on a device of their own. The
  DM gives each player their own map, then has the two of them compare.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 4390}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const person = (id, name) => ({
  id, updatedAt: 1,
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'fighter', level: 5 }], spellIds: [], details: {} },
});
const monster = (id, monsterId, label, hp, x, y) => ({ kind: 'monster', id, monsterId, label, hp, maxHp: hp, initiative: 10, tieBreak: 0, conditions: [], at: { x, y } });
const hero = (id, rosterId, initiative, x, y) => ({ kind: 'character', id, rosterId, initiative, tieBreak: 0, at: { x, y } });
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: {
    rooms: [{ id: 1, x: 1, y: 1, w: 9, h: 8 }, { id: 2, x: 16, y: 1, w: 9, h: 8 }, { id: 3, x: 16, y: 16, w: 6, h: 6 }],
    corridors: [], doors: [], traps: [],
  },
  combatants: [
    hero('k1', 'a', 20, 3, 3), hero('k2', 'b', 15, 18, 3),
    monster('g1', 'goblin', 'Goblin', 7, 6, 3),
    monster('w1', 'wolf', 'Wolf', 11, 21, 5),
    monster('SECRETOGRE', 'ogre', 'Ogre', 59, 18, 18),
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};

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

for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'APARTA' : 'APARTB' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme,
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [person('a', 'Vex'), person('b', 'Bram')], encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const sit = async (name) => {
    const page = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
    const start = page.getByRole('button', { name: /take a seat/i }).first();
    if (await start.count()) await start.click();
    await page.getByRole('button', { name: `Sit as ${name}` }).click();
    await page.waitForTimeout(1200);
    return page;
  };
  const vex = await sit('Vex');
  const bram = await sit('Bram');
  const at = async (page) => (await page.locator('.dmap-token').evaluateAll((all) => all.map((t) => t.dataset.at))).sort().join(' ');
  const reads = async (page) => {
    const text = await page.locator('body').innerText();
    return ['Goblin', 'Wolf', 'Ogre'].filter((n) => text.includes(n)).join(' ');
  };
  const shot = async (page, what) => {
    await page.locator('.dmap').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `scratchpad/run218-${device}-${what}.png` });
  };
  const all = '18,3 21,5 3,3 6,3';
  const toggle = (page) => page.getByRole('button', { name: 'My eyes' }).count();

  for (const page of [vex, bram]) await page.getByRole('button', { name: 'The party', exact: true }).click();
  say((await at(vex)) === all && (await at(bram)) === all, `${device}: at first both see the whole party's map (${await at(vex)})`);
  say((await toggle(vex)) === 1, `${device}: and can narrow it to their own eyes`);
  await shot(vex, 'shared');

  const plan = dm.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' });
  if (await plan.count()) await plan.click();
  const box = dm.getByLabel('Each player has their own map');
  if (!(await box.isVisible().catch(() => false))) await dm.getByRole('button', { name: /^Field/ }).first().click();
  await box.check();
  await dm.waitForTimeout(1200);
  await box.scrollIntoViewIfNeeded();
  await dm.screenshot({ path: `scratchpad/run218-${device}-dm.png` });
  say((await at(vex)) === '3,3 6,3', `${device}: Vex sees the goblin's room (${await at(vex)})`);
  say((await at(bram)) === '18,3 21,5', `${device}: Bram sees the wolf's (${await at(bram)})`);
  say((await toggle(vex)) === 0 && (await vex.getByText('Your own map').count()) === 1, `${device}: the choice of eyes is gone, and says why`);
  await shot(vex, 'vex');
  await shot(bram, 'bram');
  await vex.getByRole('button', { name: /^3D/ }).first().click();
  await vex.waitForTimeout(2500);
  await shot3(vex);
  await vex.getByRole('button', { name: 'Plan', exact: true }).first().click();

  // Vex goes to Bram's room, and brings their own memory along.
  const point = (page, sq) => page.locator('.dmap').first().evaluate((el, [x, y]) => {
    const p = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [p.x, p.y];
  }, sq);
  await dm.locator('.dmap').first().scrollIntoViewIfNeeded();
  await dm.locator('.strip-tile', { hasText: 'Vex' }).first().click();
  await dm.waitForTimeout(500);
  await dm.mouse.click(...(await point(dm, [17, 6])));
  await dm.waitForTimeout(1500);
  say((await at(vex)) === '17,6 18,3 21,5', `${device}: Vex walks over and sees Bram and the wolf (${await at(vex)})`);
  say((await at(bram)) === '17,6 18,3 21,5', `${device}: and Bram sees Vex (${await at(bram)})`);
  const ground = async (page) => JSON.parse(await page.evaluate(() => JSON.stringify([...document.querySelectorAll('.dmap .dmap-room, .dmap .dmap-floor')].length)));
  await shot(vex, 'met-vex');
  await shot(bram, 'met-bram');
  const before = await ground(bram);

  await dm.getByRole('button', { name: 'They compare maps' }).click();
  await dm.waitForTimeout(1200);
  await shot(bram, 'compared');
  const own = (page) => page.frames_.filter((f) => f.includes('"own"')).map((f) => JSON.parse(f)).map((f) => (f.board ?? f.view?.board ?? f.data?.board)?.own).filter(Boolean).pop();
  const maps = own(bram);
  say(!!maps && maps.a === maps.b, `${device}: compared, the two maps are one (${before} to ${await ground(bram)} pieces of floor drawn)`);

  // Undo gets past what the fog wrote down by itself.
  const undo = dm.getByRole('button', { name: /Undo/ }).first();
  await undo.click(); await dm.waitForTimeout(400);
  await undo.click(); await dm.waitForTimeout(1200);
  say((await at(vex)) === '3,3 6,3', `${device}: two undos put Vex back (${await at(vex)})`);

  // With a fight running there is a turn order to read as well.
  await dm.getByRole('button', { name: /^(Start|▶ Start|Next turn|▶)/ }).first().click();
  await dm.waitForTimeout(1500);
  say((await reads(vex)) === 'Goblin' && (await reads(bram)) === 'Wolf', `${device}: the words around the map say no more (${await reads(vex)} / ${await reads(bram)})`);
  await vex.screenshot({ path: `scratchpad/run218-${device}-order.png` });

  const heard = vex.frames_.join('\n') + bram.frames_.join('\n');
  const leaked = ['SECRETSEED', 'SECRETOGRE', 'Ogre'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing of the ogre in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...vex.errors, ...bram.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  for (const page of [dm, vex, bram]) await page.context().close();

  async function shot3(page) { await page.screenshot({ path: `scratchpad/run218-${device}-vex-3d.png` }); }
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
