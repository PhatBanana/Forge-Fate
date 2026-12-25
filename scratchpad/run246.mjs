import { chromium } from 'playwright-core';

/*
  §246. "Run it" with something else in the round. A 2014 chimera breathes on
  Vex in place of one bite and claws them. A 2024 behir walks up to Vex, squeezes
  first and bites after, all of it one step back.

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
  build: { name: 'Vex', ruleset, raceId: ruleset === '2024' ? 'human-2024' : 'human', baseScores: { str: 18, dex: 10, con: 14, int: 10, wis: 12, cha: 8 }, weapons: { mainHandId: 'longsword', magicBonus: {} }, defenses, classes: [{ classId: 'wizard', level: 17 }], spellIds: [] },
});
const ashOf = (ruleset) => ({ ...vexOf(ruleset), id: 'b', build: { ...vexOf(ruleset).build, name: 'Ash' } });
const encounterOf = (ruleset) => ({
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 18, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    ruleset === '2014'
      ? { kind: 'monster', id: 'k3', monsterId: 'chimera', label: 'Chimera', hp: 114, maxHp: 114, initiative: 20, tieBreak: 0, conditions: [], at: { x: 5, y: 3 } }
      : { kind: 'monster', id: 'k3', monsterId: '2024:behir', label: 'Behir', hp: 168, maxHp: 168, initiative: 20, tieBreak: 0, conditions: [], recharge: { 'Lightning Breath': false }, at: { x: 6, y: 3 } },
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
  const room = device === 'phone' ? 'AXSEAA' : 'AXSEBB';
  const ruleset = device === 'phone' ? '2014' : '2024';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [{ ...vexOf(ruleset), play: {} }, { ...ashOf(ruleset), play: {} }], encounter: encounterOf(ruleset) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run246-${device}-${what}.png` });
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

  await dm.evaluate(() => { Math.random = () => 0.5; });
  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);

  const why = () => flat(dm.locator('.rail-plan-why'));
  const run = async () => { await dm.getByRole('button', { name: 'Run it' }).click(); await dm.waitForTimeout(700); };
  const ends = async () => { await dm.getByRole('button', { name: /end turn/i }).first().click(); await dm.waitForTimeout(900); };

  const reason = await why();
  say(ruleset === '2014' ? /2 attacks, and uses Fire Breath on /.test(reason) : /^Closes 5 ft on Vex and attacks . Bite, and uses Constrict on Vex/.test(reason), `${device}: ${reason}`);
  await shot(dm, 'dm-plan');
  await run();
  const now = await disk();
  const log = now.log.split(' / ');
  say(ruleset === '2014' ? /uses Fire Breath/.test(now.log) && /Claws \d+ vs/.test(now.log) : /uses Constrict/.test(now.log) && /Bite \d+ vs/.test(now.log), `${device}: ${log.slice(0, 6).join(' / ')}`);
  say(now.spider.actionSpent && now.play.currentHp > 0, `${device}: one action, and Vex is on ${now.play.currentHp}`);
  if (ruleset === '2024') {
    say(['grappled', 'restrained'].every((c) => now.play.conditions.includes(c)), `${device}: held, ${now.play.conditions}`);
    // The log is newest first: the squeeze was before the bite.
    say(log.findIndex((l) => /Bite \d+/.test(l)) < log.findIndex((l) => /uses Constrict/.test(l)), `${device}: squeezed first`);
  }
  await player.waitForTimeout(600);
  await shot(dm, 'dm-after');
  await shot(player, 'after');
  await dm.getByRole('button', { name: /↶ Undo/ }).first().click();
  const back = await disk();
  say((back.play.currentHp ?? null) === null && !back.spider.actionSpent, `${device}: one undo takes all of it back`);

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":114', '"maxHp":168', 'hit points left', 'vs AC', 'vs DC', '"ac"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
