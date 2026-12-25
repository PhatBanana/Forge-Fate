import { chromium } from 'playwright-core';

/*
  §211. More to answer with. A monk on a phone turns an arrow (2014), and a
  fighter on a desktop parries with Defensive Duelist (2024).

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
const vexOf = (monk) => ({
  id: 'a', updatedAt: 1,
  build: {
    name: 'Vex', ruleset: monk ? '2014' : '2024', raceId: 'human', defenses, spellIds: [], featIds: monk ? [] : ['defensive-duelist'],
    baseScores: monk ? { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 8 } : { str: 10, dex: 16, con: 14, int: 10, wis: 12, cha: 8 },
    weapons: monk ? { magicBonus: {} } : { mainHandId: 'rapier', magicBonus: {} }, classes: [{ classId: monk ? 'monk' : 'fighter', level: 5 }],
  },
});
const encounterOf = (monk) => ({
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 12, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'monster', id: 'SECRETMOB', monsterId: monk ? 'goblin' : '2024:goblin-warrior', label: 'Goblin', hp: 57, maxHp: 59, initiative: 20, tieBreak: 0, conditions: [], at: { x: monk ? 8 : 4, y: 3 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
});

const open = async (options, store) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.frames_ = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('websocket', (ws) => ws.on('framereceived', (f) => page.frames_.push(String(f.payload).replace(/^[^{]*/, ''))));
  await page.addInitScript((entries) => {
    navigator.vibrate = (pattern) => { window.buzzed = (window.buzzed ?? 0) + 1; return !!pattern; };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2024');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};

for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const room = device === 'phone' ? 'DEFKCA' : 'DEFKCB';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [vexOf(device === 'phone')], encounter: encounterOf(device === 'phone') }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run211-${device}-${what}.png` });
  const card = player.getByRole('region', { name: 'Your reaction' });
  const disk = async () => {
    await dm.waitForTimeout(1200);
    return dm.evaluate(async () => {
      const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
      const db = await done(indexedDB.open('dnd-forge'));
      const kept = JSON.parse(await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1')));
      db.close();
      return { play: kept.entries[0].play, log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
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

  // ---- the goblin hits, and the one hit answers
  const monk = device === 'phone';
  await pick(/^Attack/, monk ? /^Shortbow/ : /^Scimitar/);
  await click(3, 3);
  if (!(await card.count())) await dm.locator('.aim-chip, .hud-aim-row button').filter({ hasText: 'Vex' }).first().click().catch(() => {});
  await player.waitForTimeout(700);
  say(/hits you with (Shortbow|Scimitar), rolling 15/.test(await flat(card)), `${device}: ${await flat(card)}`);
  await shot(player, 'hit');
  await card.getByRole('button', { name: monk ? 'Deflect Missiles' : 'Defensive Duelist' }).click();
  const now = await disk();
  say(now.play.turn.reaction && now.play.currentHp === null, `${device}: the reaction is spent and no hit points are: ${now.play.currentHp}`);
  say(monk ? /Vex uses Deflect Missiles: 13 less damage \(d10 6, Dex \+2, monk 5\)/.test(now.log) : /Defensive Duelist: \+3 AC against melee attacks until their next turn/.test(now.log) && /vs AC 16.*: miss/.test(now.log) && now.play.turn.duelist, `${device}: ${now.log}`);
  await shot(player, 'answered');

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":59', '"hp":57', 'vs AC', 'vs DC', '"ac"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
