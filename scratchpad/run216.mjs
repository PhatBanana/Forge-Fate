import { chromium } from 'playwright-core';

/*
  §216. The DM gives the goblins a picture, the players see it on their map with
  Vex's portrait, and nobody hears of the ogre's until the ogre is in the room.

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

// Three heads, drawn here. The goblin's has no background, as a token off the web has not.
const artist = await browser.newPage();
const head = (skin, back, ears) => artist.evaluate(([skin, back, ears]) => {
  const c = document.createElement('canvas');
  c.width = c.height = 400;
  const g = c.getContext('2d');
  if (back) { g.fillStyle = back; g.fillRect(0, 0, 400, 400); }
  g.fillStyle = skin;
  if (ears) { g.beginPath(); g.moveTo(10, 120); g.lineTo(140, 150); g.lineTo(120, 250); g.moveTo(390, 120); g.lineTo(260, 150); g.lineTo(280, 250); g.fill(); }
  g.beginPath(); g.ellipse(200, 210, 110, 140, 0, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(155, 185, 26, 0, 7); g.arc(245, 185, 26, 0, 7); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(158, 188, 12, 0, 7); g.arc(242, 188, 12, 0, 7); g.fill();
  g.fillRect(150, 280, 100, 12);
  return c.toDataURL('image/png');
}, [skin, back, ears]);
const goblinPng = await head('#5d8f3a', null, true);
const vexPng = await head('#c98f6b', '#31406e', false);
const ogrePng = await head('#a08c50', '#5a2020', true);
await artist.close();
const OGRE = '0a'.repeat(10);

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const vex = {
  id: 'a', updatedAt: 1,
  build: { name: 'Vex', ruleset: '2014', raceId: 'human', baseScores: { str: 8, dex: 14, con: 18, int: 10, wis: 8, cha: 16 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'warlock', level: 11 }], spellIds: [], details: { portrait: vexPng } },
};
const monster = (id, monsterId, label, hp, maxHp, x, y) => ({ kind: 'monster', id, monsterId, label, hp, maxHp, initiative: 10, tieBreak: 0, conditions: [], at: { x, y } });
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 9, h: 8 }, { id: 2, x: 16, y: 1, w: 6, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 3, y: 3 } },
    monster('g1', 'goblin', 'Goblin 1', 7, 7, 6, 3),
    monster('g2', 'goblin', 'Goblin 2', 3, 7, 6, 5),
    monster('g3', 'goblin', 'Goblin 3', 0, 7, 8, 4),
    monster('w1', 'wolf', 'Wolf', 11, 11, 4, 6),
    monster('SECRETOGRE', 'ogre', 'Ogre', 57, 59, 18, 4),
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
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'FACESA' : 'FACESB' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme,
    'dnd-forge:relay:v1': relay,
    'dnd-forge:faces:v1': JSON.stringify({ ogre: OGRE }),
    [`dnd-forge:map-art:${OGRE}`]: ogrePng,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [vex], encounter }),
  });
  const shot = (p, what) => p.screenshot({ path: `scratchpad/run216-${device}-${what}.png` });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const sit = async () => {
    const page = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
    const start = page.getByRole('button', { name: /take a seat/i }).first();
    if (await start.count()) await start.click();
    await page.getByRole('button', { name: 'Sit as Vex' }).click();
    await page.waitForTimeout(1200);
    return page;
  };
  const player = await sit();
  // By name: they are said again whenever anybody comes in.
  const facesOf = (page) => [...new Map(page.frames_.filter((f) => f.startsWith('{"kind":"face"')).map((f) => [JSON.parse(f).name, JSON.parse(f)])).values()];
  const drawn = (page) => page.locator('.dmap-token image.dmap-face').count();

  say((await drawn(player)) === 1 && facesOf(player).length === 1, `${device}: first only Vex has a face (${await drawn(player)} drawn, ${facesOf(player).length} sent)`);

  // The DM opens the goblin and gives it one.
  const plan = dm.getByRole('group', { name: 'Map view' }).getByRole('button', { name: 'Plan' });
  if (await plan.count()) await plan.click();
  await dm.locator('.dmap-token[data-at="6,3"]').dblclick();
  await dm.waitForTimeout(500);
  const file = dm.getByLabel('Choose a picture for Goblin');
  await file.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('no') });
  await dm.waitForTimeout(300);
  say((await dm.locator('.mon-face [role=alert]').count()) === 1, `${device}: a text file is refused: ${await dm.locator('.mon-face [role=alert]').innerText().catch(() => '')}`);
  await file.setInputFiles({ name: 'goblin.png', mimeType: 'image/png', buffer: Buffer.from(goblinPng.split(',')[1], 'base64') });
  await dm.waitForTimeout(1200);
  await dm.locator('.mon-face').scrollIntoViewIfNeeded();
  say((await drawn(dm)) === 4 && (await dm.locator('.strip-tile img').count()) === 5, `${device}: the DM sees ${await drawn(dm)} on the map, and the ogre's in the turn order`);
  await shot(dm, 'dm');
  say((await drawn(player)) === 4, `${device}: the player sees Vex and three goblins (${await drawn(player)})`);
  const sizes = facesOf(player).map((f) => f.src.length);
  say(facesOf(player).length === 2 && Math.max(...sizes) < 20000, `${device}: two pictures came, ${sizes.join(' and ')} characters`);
  await player.locator('.dmap').first().scrollIntoViewIfNeeded();
  await shot(player, 'plan');
  await player.locator('.dmap').first().screenshot({ path: `scratchpad/run216-${device}-plan-close.png` });
  await player.getByRole('button', { name: /^3D/ }).first().click();
  await player.waitForTimeout(2500);
  await shot(player, '3d');
  await player.getByRole('button', { name: 'Plan', exact: true }).first().click();

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', 'SECRETOGRE', 'Ogre', OGRE, '"maxHp":59', '"portrait":"data'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing of the ogre in ${Math.round(heard.length / 1024)} kB received ${leaked}`);

  // A second phone, late, is sent both. Then the ogre comes in.
  const late = await sit();
  say(facesOf(late).length === 2 && (await drawn(late)) === 4, `${device}: one who comes late has ${await drawn(late)} faces`);
  const box = (at) => dm.locator('.dmap').first().evaluate((el, [x, y]) => {
    const p = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [p.x, p.y];
  }, at);
  await dm.locator('.dmap').first().scrollIntoViewIfNeeded();
  await dm.locator('.strip-tile', { hasText: 'Ogre' }).click();
  await dm.waitForTimeout(500);
  await dm.mouse.click(...(await box([8, 7])));
  await dm.waitForTimeout(1500);
  const names = new Set(facesOf(player).map((f) => f.name));
  say(names.size === 3 && (await drawn(player)) === 5, `${device}: the ogre walks in with its face (${names.size} pictures, ${await drawn(player)} drawn)`);
  await player.locator('.dmap').first().screenshot({ path: `scratchpad/run216-${device}-ogre.png` });

  await dm.locator('.mon-face').getByRole('button', { name: 'Remove' }).click();
  await dm.waitForTimeout(1200);
  say((await drawn(player)) === 4, `${device}: taken away, the ogre is a shape again (${await drawn(player)} left)`);
  const errors = [...dm.errors, ...player.errors, ...late.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
  await player.context().close();
  await late.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
