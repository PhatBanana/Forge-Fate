import { chromium } from 'playwright-core';

/*
  §245. Everybody is under a 2014 Slow, and every d20 comes up 16. On a phone and on a desktop
  Vex casts Fire Bolt, has it held up, and finishes it a turn later. In the third fight the DM
  runs a slowed mage the same way.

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
const one = (id, name, classId, level, more = {}) => ({
  id, updatedAt: 1, play: { currentHp: 60 },
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 12, dex: 14, con: 14, int: 18, wis: 12, cha: 10 }, weapons: { magicBonus: {} }, masteryIds: [], defenses, classes: [{ classId, level, subclassId: more.subclassId }], spellIds: more.spells ?? [], preparedIds: more.spells ?? [] },
});
const encounterOf = (mage) => ({
  afflictions: ['k1', 'k4'].map((on) => ({ id: `slow-${on}`, label: 'Slow', on, by: 'k5', conditions: [], delays: true, save: { ability: 'wis', dc: 30, spell: true }, passes: 0, fails: 0 })),
  mapSize: 'medium', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 40, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: mage ? 1 : 20, tieBreak: 0, at: { x: 3, y: 4 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 0, tieBreak: 0, at: { x: 3, y: 8 } },
    { kind: 'monster', id: 'k4', monsterId: 'mage', label: 'Mage', hp: 159, maxHp: 159, initiative: mage ? 20 : 0, tieBreak: 0, conditions: [], at: { x: 9, y: 4 } },
    { kind: 'monster', id: 'k5', monsterId: 'orc', label: 'Ogrim', hp: 159, maxHp: 159, initiative: 0, tieBreak: 1, conditions: [], at: { x: 20, y: 8 } },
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
  ['mage', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const room = { phone: 'AXSDAA', desktop: 'AXSDBB', mage: 'AXSDCC' }[device];
  const ruleset = '2014';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [one('a', 'Vex', 'wizard', 7, { subclassId: 'evocation', spells: ['fire-bolt', 'fireball', 'shield'] }), one('b', 'Bram', 'fighter', 5)], encounter: encounterOf(device === 'mage') }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run245-${device}-${what}.png` });
  const bar = player.getByRole('region', { name: 'Your turn' });
  const disk = async () => {
    await dm.waitForTimeout(1200);
    return dm.evaluate(async () => {
      const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
      const db = await done(indexedDB.open('dnd-forge'));
      const kept = JSON.parse(await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1')));
      db.close();
      return { play: kept.entries[0].play, orc: kept.encounter.combatants.find((c) => c.id === 'k4'), ogrim: kept.encounter.combatants.find((c) => c.id === 'k5'), at: kept.encounter.combatants.find((c) => c.id === 'k1').at, held: kept.encounter.afflictions, called: kept.encounter.called, log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
    });
  };
  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);
  await dm.evaluate(() => { Math.random = () => 0.75; });
  const text = async (it) => (await it.innerText().catch(() => '')).replace(/\s+/g, ' ');
  /** End turns on the DM's screen until it is this one's again. */
  const around = async () => {
    const end = dm.getByRole('button', { name: /^End turn/ }).first();
    for (let i = 0; i < 4; i += 1) { await end.click(); await dm.waitForTimeout(700); }
  };
  await player.waitForTimeout(1200);
  if (device === 'mage') {
    const menu = dm.locator('.rail-monster');
    const cast = async () => {
      await menu.locator('.cmd-menu').getByRole('button', { name: /^Abilities/ }).first().click();
      await menu.locator('.cmd-menu').getByRole('button', { name: /^Spellcasting/ }).first().click();
      await dm.waitForTimeout(300);
      await shot(dm, 'spells');
      say(true, `${device}: menu ${(await text(menu.locator('.cmd-menu'))).slice(0, 400)}`);
      await menu.getByRole('button', { name: /Fire Bolt/i }).first().click();
      await dm.waitForTimeout(400);
      await shot(dm, 'aims');
      const at = dm.locator('.hud-target').filter({ hasText: 'Vex' }).first();
      if (await at.count()) await at.click();
      return disk();
    };
    const put = await cast();
    await shot(dm, 'waits');
    say(put.orc.held?.id === 'fire-bolt' && put.play.currentHp === 60, `${device}: held ${JSON.stringify(put.orc.held)} log ${put.log.slice(0, 260)}`);
    await around();
    await shot(dm, 'ready');
    const ready = await disk();
    say(ready.orc.held?.ready === true, `${device}: ready ${JSON.stringify(ready.orc.held)}, rail ${(await text(menu)).slice(0, 400)}`);
    const done = await cast();
    say(!done.orc.held && /finishes casting/.test(done.log), `${device}: Vex at ${done.play.currentHp}, log ${done.log.slice(0, 260)}`);
  } else {
    const cast = async (name) => {
      await bar.getByRole('button', { name: /^Fire Bolt/ }).first().click();
      await player.waitForTimeout(300);
      await shot(player, name);
      say(true, `${device}: asks ${(await text(bar)).slice(0, 320)}`);
      await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /^Mage/ }).first().click();
      await bar.getByRole('button', { name: /^Cast Fire Bolt/ }).first().click();
      await player.waitForTimeout(2500);
      return disk();
    };
    const put = await cast('first');
    await shot(player, 'waits');
    await shot(dm, 'waits');
    say(put.play.held?.id === 'fire-bolt' && put.orc.hp === 159 && put.play.turn?.action, `${device}: held ${JSON.stringify(put.play.held)} log ${put.log.slice(0, 260)}`);
    await around();
    await player.waitForTimeout(1200);
    const ready = await disk();
    say(ready.play.held?.ready === true && !ready.play.turn?.action, `${device}: ready ${JSON.stringify(ready.play.held)}`);
    await shot(dm, 'ready');
    await shot(player, 'ready');
    say(/only half cast/.test(await text(bar)), `${device}: told so before choosing`);
    const done = await cast('finish');
    say(!done.play.held && done.orc.hp < 159, `${device}: mage at ${done.orc.hp}, log ${done.log.slice(0, 260)}`);
    await shot(player, 'after');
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
