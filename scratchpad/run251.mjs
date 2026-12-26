import { chromium } from 'playwright-core';

/*
  §251. Haste. A 2014 wizard, on a phone, hastes themself, spends the action,
  and dashes with the extra one. A 2024 wizard, on a desktop, hastes Ash, whose
  extra attack the DM uses. Then a second spell takes the concentration, and
  the hasted one is worn out.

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
const scores = { str: 14, dex: 14, con: 14, int: 16, wis: 16, cha: 10 };
const vexOf = (ruleset) => ({
  id: 'a', updatedAt: 1,
  build: { name: 'Vex', ruleset, raceId: ruleset === '2014' ? 'human' : 'human-2024', baseScores: scores, weapons: { mainHandId: 'dagger', magicBonus: {} }, defenses, classes: [{ classId: 'wizard', level: 9, subclassId: 'evocation' }], spellIds: ['fire-bolt', 'haste', 'invisibility', 'magic-missile'], preparedIds: ['haste', 'invisibility', 'magic-missile'] },
});
const ashOf = (ruleset) => ({
  id: 'b', updatedAt: 1,
  build: { name: 'Ash', ruleset, raceId: ruleset === '2014' ? 'human' : 'human-2024', baseScores: scores, weapons: { mainHandId: 'longsword', magicBonus: {} }, defenses, classes: [{ classId: 'fighter', level: 5, subclassId: 'champion' }] },
  play: {},
});
const encounterOf = (ruleset) => ({
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 18, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'monster', id: 'k3', monsterId: ruleset === '2014' ? 'goblin' : '2024:goblin-warrior', label: 'Goblin', hp: 157, maxHp: 159, initiative: 5, tieBreak: 0, conditions: [], at: { x: 4, y: 3 } },
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 10, tieBreak: 0, at: { x: 3, y: 4 } },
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
  const room = device === 'phone' ? 'AXSEKK' : 'AXSEMM';
  const ruleset = device === 'phone' ? '2014' : '2024';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [{ ...vexOf(ruleset), play: {} }, ashOf(ruleset)], encounter: encounterOf(ruleset) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run251-${device}-${what}.png` });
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
      return { play: kept.entries[0].play, foe: kept.encounter.combatants.find((c) => c.id === 'k3'), webs: kept.encounter.afflictions ?? [], log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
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

  const ends = async () => { await dm.getByRole('button', { name: /end turn/i }).first().click(); await dm.waitForTimeout(900); };
  const cast = async (chip, names, button, name) => {
    await bar.getByRole('button', { name: chip }).first().click();
    await player.waitForTimeout(400);
    say(!/DM settles/.test(await flat(bar)), `${device}: ${(await flat(bar)).slice(0, 300)}`);
    for (const n of names) await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: n }).first().click();
    await shot(player, `${name}-aim`);
    await bar.getByRole('button', { name: button }).click();
    const now = await disk();
    await shot(player, name);
    return now;
  };
  await player.waitForTimeout(700);
  await shot(player, 'menu');
  const has = (now) => now.webs.map((w) => `${w.on}:${w.label}`).sort().join();
  const round = async () => { await ends(); await ends(); await ends(); };
  const deed = async (name) => { await bar.getByRole('button', { name }).first().click(); await player.waitForTimeout(300); await bar.getByRole('button', { name }).first().click(); return disk(); };
  if (ruleset === '2014') {
    let now = await cast(/^Haste/, [/^Vex/], /^Cast Haste/, 'haste');
    say(has(now) === 'k1:Haste' && now.play.slotsSpent?.[2] === 1, `${device}: ${has(now)} - ${now.log.slice(0, 260)}`);
    say(/Haste: attack/.test(await flat(bar)) && /Haste: Dash/.test(await flat(bar)), `${device}: the bar offers it: ${(await flat(bar)).slice(0, 400)}`);
    await shot(dm, 'dm-haste');
    now = await deed(/Haste: Dash/);
    say(now.play.turn.hasted && now.play.turn.dashes === 1, `${device}: ${now.log.slice(0, 160)}`);
    say(!(await bar.getByRole("button", { name: /^Haste: / }).count()), `${device}: once a turn`);
    await shot(player, 'dashed');
    await round();
    now = await cast(/^Invisibility/, [/^Vex/], /^Cast Invisibility/, 'over');
    say(/worn out/.test(now.log) && /k1:Haste/.test(has(now)), `${device}: ${has(now)} - ${now.log.slice(0, 300)}`);
    await shot(dm, 'dm-over');
    await round();
    now = await disk();
    say(/k1:Haste/.test(has(now)) && now.play.turn.action === true, `${device}: next turn is lost: ${has(now)} ${JSON.stringify(now.play.turn)}`);
    await shot(player, 'lost');
    await round();
    now = await disk();
    say(!/Haste/.test(has(now)) && !now.play.turn.action, `${device}: and the one after is not: ${has(now)}`);
  } else {
    let now = await cast(/^Haste/, [/^Ash/], /^Cast Haste/, 'haste');
    say(has(now) === 'k2:Haste', `${device}: ${has(now)} - ${now.log.slice(0, 200)}`);
    await ends();
    await shot(dm, 'dm-haste');
    const rail = dm.locator('body');
    await dm.getByRole('button', { name: /^Action/ }).first().click();
    await dm.waitForTimeout(300);
    await dm.getByRole('button', { name: /^Dodge/ }).first().click();
    await dm.waitForTimeout(600);
    await shot(dm, 'dm-spent');
    say(/Haste: attack/i.test(await rail.innerText()), `${device}: the DM is offered it`);
    await dm.getByRole('button', { name: /^Haste: attack/i }).first().click();
    now = await disk();
    say(/has one more attack, hasted/.test(now.log), `${device}: ${now.log.slice(0, 200)}`);
    await shot(dm, 'dm-again');
  }

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":159', 'hit points left', 'vs AC', 'vs DC', '"ac"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
