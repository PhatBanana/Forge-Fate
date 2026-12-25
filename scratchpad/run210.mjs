import { chromium } from 'playwright-core';

/*
  §210. A fire elemental sets Vex alight, the fire bites when their turn
  starts, and they put it out from their own screen. Ash has a mummy's curse,
  and healing does nothing until the DM ends it. The phone plays 2014 and the
  desktop 2024.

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
const vexOf = (ruleset) => ({
  id: 'a', updatedAt: 1,
  build: { name: 'Vex', ruleset, raceId: 'human', baseScores: { str: 18, dex: 10, con: 20, int: 10, wis: 12, cha: 8 }, weapons: { mainHandId: 'longsword', magicBonus: {} }, defenses, classes: [{ classId: 'fighter', level: 5 }], spellIds: [] },
});
const ashOf = (ruleset) => ({ ...vexOf(ruleset), id: 'b', build: { ...vexOf(ruleset).build, name: 'Ash' } });
const encounterOf = (ruleset) => ({
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 18, h: 10 }], corridors: [], doors: [], traps: [] },
  afflictions: [{
    id: 'a1', on: 'k2', by: 'gone', label: 'Rotting Fist', conditions: [], save: { ability: 'con', dc: 12, spell: false },
    passes: 0, fails: 0, noHeal: true,
  }],
  combatants: [
    { kind: 'monster', id: 'k3', monsterId: ruleset === '2024' ? '2024:fire-elemental' : 'fire-elemental', label: 'Elemental', hp: 57, maxHp: 59, initiative: 20, tieBreak: 0, conditions: [], at: { x: 5, y: 3 } },
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 4, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 5, tieBreak: 0, at: { x: 3, y: 8 } },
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
  const room = device === 'phone' ? 'FYREAA' : 'FYREBB';
  const ruleset = device === 'phone' ? '2014' : '2024';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [vexOf(ruleset), { ...ashOf(ruleset), play: { currentHp: 20 } }], encounter: encounterOf(ruleset) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run210-${device}-${what}.png` });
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
      return { play: kept.entries[0].play, ash: kept.entries[1].play, spider: kept.encounter.combatants.find((c) => c.id === 'k3'), webs: kept.encounter.afflictions ?? [], log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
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

  const why = () => flat(dm.locator('.rail-plan-why'));
  const run = async () => { await dm.getByRole('button', { name: 'Run it' }).click(); await dm.waitForTimeout(700); };
  const ends = async () => { await dm.getByRole('button', { name: /end turn/i }).first().click(); await dm.waitForTimeout(900); };

  // ---- lit: hits on a 15, no crit, and every die rolls middling
  await dm.evaluate(() => { Math.random = () => 0.7; });
  await run();
  let now = await disk();
  const fire = now.webs.find((a) => a.douse);
  say(/Vex . burning\./.test(now.log) && fire?.harms.dice === (ruleset === '2014' ? '1d10' : '1d4'), `${device}: ${now.log.split(' / ').slice(0, 2).join(' / ')}`);
  const before = now.play.currentHp;
  await ends();
  await player.waitForTimeout(500);
  now = await disk();
  say(now.play.currentHp < before && /Vex . \w+ deals \d+ fire\./.test(now.log), `${device}: ${before} to ${now.play.currentHp} as their turn starts`);
  await shot(dm, 'dm-burning');

  // ---- and out, from their own screen
  const out = bar.getByRole('button', { name: /^Put out the fire/ });
  say(await out.count() === 1, `${device}: offered`);
  await out.click();
  await shot(player, 'offered');
  await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /Vex/ }).click();
  await bar.locator('.seat-turn-go button').first().click();
  await player.waitForTimeout(900);
  now = await disk();
  say(!now.webs.some((a) => a.douse) && now.play.turn.action && now.play.conditions.includes('prone') === (ruleset === '2024'), `${device}: ${now.log.split(' / ')[0]}`);
  say(/Vex puts out the fire/.test(await flat(player.locator('body'))), `${device}: told`);

  // ---- Ash, whom nothing mends until the DM says so
  await ends();
  const mend = async () => {
    await dm.getByRole('spinbutton').first().fill('5');
    await dm.getByRole('button', { name: 'Heal', exact: true }).first().click();
    return disk();
  };
  now = await mend();
  say(now.ash.currentHp === 20 && /Ash regains nothing . Rotting Fist/.test(now.log), `${device}: ${now.log.split(' / ')[0]}`);
  await shot(dm, 'dm-cursed');
  await dm.getByRole('button', { name: 'End Rotting Fist' }).click();
  now = await mend();
  say(now.ash.currentHp === 25 && /no longer cursed/.test(now.log), `${device}: ended by hand, and ${now.ash.currentHp} hit points`);

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":59', '"hp":57', 'hit points left', 'vs AC', 'vs DC', '"ac"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
