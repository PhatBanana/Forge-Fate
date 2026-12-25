import { chromium } from 'playwright-core';

/*
  §209. A giant spider run by the app webs Vex, who cuts through it from their
  own screen, and Ash is cut out of another by Vex off the DM's menu. The phone
  plays 2014 and the desktop 2024. A guard swings its spear.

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
    id: 'a1', on: 'k2', by: 'k3', label: 'Old web', conditions: ['restrained'], save: { ability: 'con', dc: 12, spell: false },
    passes: 0, fails: 0, web: { ac: 10, hp: 5, immune: ['bludgeoning'], vulnerable: ['fire'] },
  }],
  combatants: [
    { kind: 'monster', id: 'k3', monsterId: ruleset === '2024' ? '2024:giant-spider' : 'giant-spider', label: 'Spider', hp: 57, maxHp: 59, initiative: 20, tieBreak: 0, conditions: [], at: { x: 14, y: 3 } },
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 2, y: 3 } },
    { kind: 'monster', id: 'k4', monsterId: 'guard', label: 'Guard', hp: 11, maxHp: 11, initiative: 10, tieBreak: 0, conditions: [], at: { x: 4, y: 7 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 5, tieBreak: 0, at: { x: 2, y: 4 } },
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
  const room = device === 'phone' ? 'CUTSAA' : 'CUTSBB';
  const ruleset = device === 'phone' ? '2014' : '2024';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [vexOf(ruleset), { ...ashOf(ruleset), play: { conditions: ['restrained'] } }], encounter: encounterOf(ruleset) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run209-${device}-${what}.png` });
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

  // ---- the spider, with nobody it can bite
  say(/Nobody to hit from here\. .*Web on (Vex|Ash) \(recharge 5.6\)/i.test(await why()), `${device}: ${await why()}`);
  await shot(dm, 'dm-plan');
  // An attack roll that hits in 2014, and a save that fails in 2024.
  await dm.evaluate((n) => { Math.random = () => n; }, ruleset === '2014' ? 0.96 : 0.01);
  await run();
  let now = await disk();
  say(now.play.conditions.includes('restrained') && now.spider.actionSpent && now.spider.recharge?.Web === false, `${device}: ${now.log}`);
  say(now.webs.length === 2 && !!now.webs[1].tear === (ruleset === '2014'), `${device}: a check to break free only in 2014`);

  // ---- Vex, from their own screen
  await ends();
  await player.waitForTimeout(500);
  const cut = bar.getByRole('button', { name: /^Cut a web/ });
  say(await cut.count() === 1, `${device}: offered`);
  await cut.click();
  await shot(player, 'offered');
  await dm.evaluate(() => { Math.random = () => 0.96; });
  await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /Vex/ }).click();
  await bar.locator('.seat-turn-go button').first().click();
  await player.waitForTimeout(900);
  now = await disk();
  say(!now.play.conditions.includes('restrained') && now.play.turn.swings === 1, `${device}: ${now.log.split(' / ').slice(0, 2).join(' / ')}`);
  say(/Vex cuts through the Web\./.test(await flat(player.locator('body'))), `${device}: told`);

  // ---- and Ash, by Vex's other swing, off the DM's menu
  const item = dm.getByRole('button', { name: 'Cut Ash out of the Old web' });
  if (!await item.count()) await dm.getByRole('button', { name: /^Action\b/ }).first().click();
  await shot(dm, 'dm-menu');
  await item.first().click();
  now = await disk();
  say(!now.ash.conditions.includes('restrained') && !now.webs.length && now.play.turn.swings === 0, `${device}: ${now.log.split(' / ').slice(0, 2).join(' / ')}`);

  // ---- a guard, who had a spear with no point on it
  await ends();
  say(/Spear/.test(await why()), `${device}: ${await why()}`);
  await run();
  now = await disk();
  say(/Guard . Spear \d+ vs AC \d+.*piercing/.test(now.log), `${device}: ${now.log.split(' / ')[0]}`);
  await shot(dm, 'dm-spear');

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
