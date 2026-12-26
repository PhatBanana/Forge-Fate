import { chromium } from 'playwright-core';

/*
  §254. Bo is engulfed by a gelatinous cube, breaks free of it from the player's own screen, and
  is then hit by a mummy. The fight ends, the party sleeps, and the curse takes its dice off
  Bo's hit point maximum.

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
const boOf = (weapon) => ({
  id: 'a', updatedAt: 1,
  build: { name: 'Bo', ruleset: '2014', raceId: 'human', baseScores: { str: 18, dex: 12, con: 14, int: 10, wis: 12, cha: 8 }, weapons: { mainHandId: weapon, magicBonus: {} }, masteryIds: [], defenses, classes: [{ classId: 'fighter', level: 5 }], spellIds: [] },
});
const encounterOf = () => ({
  mapSize: 'medium', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 40, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 4, y: 3 } },
    { kind: 'monster', id: 'k3', monsterId: 'gelatinous-cube', label: 'Cube', hp: 59, maxHp: 59, initiative: 15, tieBreak: 0, conditions: [], at: { x: 5, y: 3 } },
    { kind: 'monster', id: 'k4', monsterId: 'mummy', label: 'Mummy', hp: 59, maxHp: 59, initiative: 10, tieBreak: 0, conditions: [], at: { x: 3, y: 3 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
});

const open = async (options, store) => {
  const page = await (await browser.newContext({ viewport: options.viewport, ...(options.isMobile ? { hasTouch: true, isMobile: true } : {}) })).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.frames_ = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('websocket', (ws) => ws.on('framereceived', (f) => page.frames_.push(String(f.payload).replace(/^[^{]*/, ''))));
  await page.addInitScript(([entries, ruleset]) => {
    navigator.vibrate = (pattern) => { window.buzzed = (window.buzzed ?? 0) + 1; return !!pattern; };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', ruleset);
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, [store, options.ruleset ?? '2014']);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};

for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const room = device === 'phone' ? 'BNDEAA' : 'BNDEBB';
  const ruleset = '2014';
  const weapon = 'javelin';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [{ ...boOf(weapon), play: { currentHp: 44 } }], encounter: encounterOf() }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Bo' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run254-${device}-${what}.png` });
  const seen = () => JSON.parse(player.frames_.filter((f) => f.startsWith('{"kind":"state"')).at(-1));
  const card = player.getByRole('region', { name: 'Your reaction' });
  const bar = player.getByRole('region', { name: 'Your turn' });
  const prompt = dm.getByRole('group', { name: 'Reactions' });
  const disk = async () => {
    await dm.waitForTimeout(1200);
    return dm.evaluate(async () => {
      const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
      const db = await done(indexedDB.open('dnd-forge'));
      const kept = JSON.parse(await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1')));
      db.close();
      return { play: kept.entries[0].play, at: kept.encounter.combatants.find((c) => c.id === 'k1').at, held: kept.encounter.afflictions, log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
    });
  };
  const cell = (x, y) => dm.locator('.dmap').first().evaluate((el, [x, y]) => {
    const at = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [at.x, at.y];
  }, [x, y]);
  const click = async (x, y) => { await dm.mouse.click(...(await cell(x, y))); await dm.waitForTimeout(700); };
  const menu = dm.locator('.rail-monster .cmd-menu');
  const pick = async (...names) => { for (const name of names) await menu.getByRole('button', { name }).first().click(); await dm.waitForTimeout(700); };
  const flat = async (one) => (await one.innerText()).replace(/\s+/g, ' ');

  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);
  await dm.evaluate(() => { Math.random = () => 0.5; });

  const dice = (first, rest) => dm.evaluate(([first, rest]) => { let n = 0; Math.random = () => (n++ === 0 ? first : rest); }, [first, rest]);
  const end = async () => { await dm.getByRole('button', { name: /end turn/i }).first().click(); await dm.waitForTimeout(900); };
  const words = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const from = async (kind, ...names) => {
    await pick(kind);
    for (const name of names) { const one = menu.getByRole('button', { name }); if (await one.count()) await one.first().click(); }
    await click(4, 3);
  };
  await end();
  await dice(0.05, 0.05);
  await from(/^Abilities/, /^Engulf/);
  await shot(dm, 'aim');
  await dm.getByRole('button', { name: /^Resolve on 1/ }).first().click();
  await dm.waitForTimeout(700);
  let now = await disk();
  say(/engulfed, restrained/.test(now.log), `${device}: ${now.log.split(' / ').slice(0, 3).join(' / ')}`);
  say(now.at.x >= 1000 || !!now.held?.[0]?.within, `${device}: held ${JSON.stringify(now.held)}`);
  await shot(dm, 'in');
  await end(); await end();
  await player.waitForTimeout(1500);
  say(/Engulf: cannot breathe/.test(await words(player)), `${device}: the player is told`);
  await shot(player, 'in');
  say(/You have no movement left/.test(await words(player)), `${device}: no lit squares are promised`);
  const free = bar.getByRole('button', { name: /^Break free/ });
  await free.first().click();
  await player.waitForTimeout(500);
  await dice(0.99, 0.5);
  await bar.getByRole('button', { name: /^Break free/ }).last().click();
  await player.waitForTimeout(2500);
  now = await disk();
  say(/is out of [^/]*broke free/.test(now.log) && !now.held?.length, `${device}: out: ${now.log.split(' / ').slice(0, 2).join(' / ')} at ${JSON.stringify(now.at)}`);
  await end(); await end();
  await dice(0.9, 0.05);
  await from(/^Attack/, /^Rotting Fist/);
  now = await disk();
  say(!!now.held?.[0]?.daily, `${device}: cursed ${JSON.stringify(now.held)} ${now.log.split(' / ').slice(0, 3).join(' / ')}`);
  await click(4, 3);
  await shot(dm, 'curse');
  await dm.evaluate(() => { Math.random = () => 0.5; });
  const drawer = (name) => dm.locator('.btl-cmd', { hasText: name }).first().click();
  const over = dm.getByRole('button', { name: /^End the fight/ }).first();
  await drawer('Fighters');
  if (!(await over.isVisible())) await drawer('Order');
  await over.click();
  await dm.waitForTimeout(900);
  await shot(dm, 'over');
  const sleep = dm.getByRole('button', { name: /^Long rest/ }).first();
  if (!(await sleep.isVisible())) await drawer('After');
  await sleep.click();
  now = await disk();
  say(now.play.maxLost > 0 && /hit point maximum down by/.test(now.log), `${device}: lost ${now.play.maxLost} ${now.log.split(' / ').slice(0, 2).join(' / ')}`);
  await shot(dm, 'slept');
  await shot(player, 'slept');

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":59', 'vs AC', 'vs DC', '"ac"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
