import { chromium } from 'playwright-core';

/*
  §242. Vex, a level 14 Rogue in 2024 rules, fights an orc with a friend on its other side. On
  a phone Vex gives up a die to trip it. On a desktop Vex picks Withdraw and is given 15 feet.
  In the third fight the DM picks Daze and Trip while aiming.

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
const one = (id, name, classId, level) => ({
  id, updatedAt: 1, play: { currentHp: 60 },
  build: { name, ruleset: '2024', raceId: 'human-2024', baseScores: { str: 12, dex: 18, con: 14, int: 10, wis: 12, cha: 10 }, weapons: { mainHandId: classId === 'rogue' ? 'rapier' : 'longsword', magicBonus: {} }, masteryIds: [], defenses, classes: [{ classId, level }] },
});
const encounterOf = () => ({
  mapSize: 'medium', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 40, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 6, y: 4 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 1, tieBreak: 0, at: { x: 8, y: 4 } },
    { kind: 'monster', id: 'k4', monsterId: 'orc', label: 'Orc', hp: 159, maxHp: 159, initiative: 0, tieBreak: 0, conditions: [], at: { x: 7, y: 4 } },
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

for (const [device, options, theme, pick] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark', 'Trip'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light', 'Withdraw'],
  ['aimed', { viewport: { width: 1440, height: 900 } }, 'light', 'Daze'],
]) {
  const room = { phone: 'AXQCAA', desktop: 'AXQCBB', aimed: 'AXQCCC' }[device];
  const ruleset = '2024';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [one('a', 'Vex', 'rogue', 14), one('b', 'Bram', 'fighter', 5)], encounter: encounterOf() }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run242-${device}-${what}.png` });
  const bar = player.getByRole('region', { name: 'Your turn' });
  const disk = async () => {
    await dm.waitForTimeout(1200);
    return dm.evaluate(async () => {
      const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
      const db = await done(indexedDB.open('dnd-forge'));
      const kept = JSON.parse(await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1')));
      db.close();
      return { play: kept.entries[0].play, orc: kept.encounter.combatants.find((c) => c.id === 'k4'), at: kept.encounter.combatants.find((c) => c.id === 'k1').at, held: kept.encounter.afflictions, log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
    });
  };
  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);
  /** The first roll of the swing is a hit, and every one after it is low. */
  await dm.evaluate(() => { Math.random = () => 0.75; });
  const text = async (it) => (await it.innerText().catch(() => '')).replace(/\s+/g, ' ');
  await player.waitForTimeout(1200);
  const low = () => dm.evaluate(() => { let n = 0; Math.random = () => (n++ ? 0.02 : 0.75); });

  if (device === 'aimed') {
    await dm.getByRole('button', { name: /^Attack/ }).first().click();
    await dm.getByRole('button', { name: /^vs…/ }).first().click();
    for (const name of ['Trip', 'Daze']) await dm.getByRole('button', { name: new RegExp(`^${name} −`) }).click();
    say(await dm.locator('.hud-target[aria-pressed="true"]').count() === 2, `${device}: two are lit`);
    await shot(dm, 'aim');
    await low();
    await dm.getByRole('button', { name: /^Orc\s*\d+%/ }).first().click();
  } else {
    await bar.getByRole('button', { name: /^Rapier/ }).first().click();
    const trades = bar.getByRole('group', { name: 'Cunning Strike' });
    await trades.getByRole('button', { name: new RegExp(`^${pick}`) }).click();
    say(await trades.getByRole('button', { name: new RegExp(`^${pick}`) }).getAttribute('aria-pressed') === 'true', `${device}: ${pick} is lit: ${(await text(bar)).slice(0, 240)}`);
    await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /Orc/ }).first().click();
    await shot(player, 'choice');
    await low();
    await bar.getByRole('button', { name: /^Attack with Rapier/ }).first().click();
  }
  await player.waitForTimeout(2500);
  let now = await disk();
  say(device === 'phone' ? now.orc.conditions.includes('prone') : device === 'desktop' ? now.play.turn.withdraw === 15
    : now.orc.conditions.includes('prone') && now.held?.some((a) => a.oneThing), `${device}: orc ${JSON.stringify(now.orc.conditions)} held ${JSON.stringify(now.held)?.slice(0, 200)} withdraw ${now.play.turn.withdraw} log ${now.log.slice(0, 260)}`);
  await shot(player, 'seat');
  if (device === 'desktop') {
    await dm.locator('[data-at="6,4"]').first().click().catch(() => {});
    await shot(dm, 'dm');
  } else {
    await dm.getByRole('button', { name: /^Show Orc/ }).first().click();
    await dm.waitForTimeout(600);
    const rail = await Promise.all((await dm.locator('.rail-held').all()).map(text));
    say(device === 'phone' || rail.some((line) => /only one of them/.test(line)), `${device}: the rail says: ${rail.join(' / ')}`);
    await shot(dm, 'dm');
  }

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":159', 'vs AC', 'vs DC', '"ac"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
