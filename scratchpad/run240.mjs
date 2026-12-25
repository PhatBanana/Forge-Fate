import { chromium } from 'playwright-core';

/*
  §240. Bo is slowed: one swing ends his attacks and his bonus action. A slowed owlbear has no
  Multiattack to choose, and the one beside it does. A control fight has Bo unslowed.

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
const slow = (on) => ({ id: `s-${on}`, label: 'Slow', on, by: 'k4', conditions: [], save: { ability: 'wis', dc: 15 }, passes: 0, fails: 0, halfSpeed: true, noReactions: true, acPenalty: 2, dexPenalty: 2, oneKind: true, oneAttack: true });
const encounterOf = (slowed) => ({
  ...(slowed ? { afflictions: [slow('k1'), slow('k3')] } : {}),
  mapSize: 'medium', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 40, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 4, y: 3 } },
    { kind: 'monster', id: 'k3', monsterId: 'owlbear', label: 'Owlbear', hp: 26, maxHp: 59, initiative: 15, tieBreak: 0, conditions: [], at: { x: 5, y: 3 } },
    { kind: 'monster', id: 'k4', monsterId: 'orc', label: 'Orc', hp: 26, maxHp: 59, initiative: 0, tieBreak: 0, conditions: [], at: { x: 12, y: 4 } },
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

for (const [device, options, theme, slowed] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark', true],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light', true],
  ['control', { viewport: { width: 1440, height: 900 } }, 'light', false],
]) {
  const room = { phone: 'AXPWAA', desktop: 'AXPWBB', control: 'AXPWCC' }[device];
  const ruleset = '2014';
  const weapon = 'longsword';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [{ ...boOf(weapon), play: { currentHp: 30 } }], encounter: encounterOf(slowed) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Bo' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run240-${device}-${what}.png` });
  const bar = player.getByRole('region', { name: 'Your turn' });
  const disk = async () => {
    await dm.waitForTimeout(1200);
    return dm.evaluate(async () => {
      const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
      const db = await done(indexedDB.open('dnd-forge'));
      const kept = JSON.parse(await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1')));
      db.close();
      return { play: kept.entries[0].play, orc: kept.encounter.combatants.find((c) => c.id === 'k4'), goblin: kept.encounter.combatants.find((c) => c.id === 'k3'), log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
    });
  };
  const menu = dm.locator('.rail-monster .cmd-menu');

  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);
  await dm.evaluate(() => { Math.random = () => 0.5; });

  const text = async (one) => (await one.innerText().catch(() => '')).replace(/\s+/g, ' ');
  await player.waitForTimeout(1200);
  const before = await text(bar);
  say(/Action ready · bonus action ready/.test(before), `${device}: at the start he is offered: ${before.slice(0, 260)}`);
  await bar.getByRole('button', { name: /^Longsword/ }).first().click();
  await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /Owlbear/ }).first().click();
  await bar.getByRole('button', { name: /^Attack with Longsword/ }).first().click();
  await player.waitForTimeout(3500);
  const after = await text(bar);
  const more = await bar.getByRole('button', { name: /^Longsword/ }).count();
  say(slowed ? more === 0 && /bonus action spent/.test(after) : more > 0 && /bonus action ready/.test(after), `${device}: after one swing he is offered: ${after.slice(0, 260)}`);
  const now = await disk();
  say(true, `${device}: turn ${JSON.stringify(now.play.turn)} log ${now.log.slice(0, 160)}`);
  await shot(player, 'seat');
  await dm.getByRole('button', { name: /end turn/i }).first().click();
  await dm.waitForTimeout(900);
  await menu.getByRole('button', { name: /^Attack/ }).first().click();
  await dm.waitForTimeout(700);
  const offered = await text(menu);
  say(/Multiattack/i.test(offered) !== slowed, `${device}: the owlbear is offered: ${offered.slice(0, 220)}`);
  await shot(dm, 'dm');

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
