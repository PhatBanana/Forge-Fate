import { chromium } from 'playwright-core';

/*
  §231. Vex is down and stable when her turn comes round, and rolls nothing.
  Ash, beside her, is dying after being hurt again, and is steadied from a
  phone. A new fighter's kits still turn up in the Builder, now fetched apart.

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
  build: { name: 'Vex', ruleset, raceId: 'human', baseScores: { str: 18, dex: 10, con: 8, int: 10, wis: 12, cha: 8 }, weapons: { mainHandId: 'longsword', magicBonus: {} }, defenses, classes: [{ classId: 'rogue', level: 3 }], spellIds: [] },
});
const ashOf = (ruleset) => ({ ...vexOf(ruleset), id: 'b', build: { ...vexOf(ruleset).build, name: 'Ash' } });
const encounterOf = (ruleset) => ({
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 18, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 4, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 15, tieBreak: 0, at: { x: 5, y: 3 } },
    { kind: 'character', id: 'k5', rosterId: 'c', initiative: 12, tieBreak: 0, at: { x: 5, y: 4 } },
    { kind: 'monster', id: 'k3', monsterId: 'giant-spider', label: 'Spider', hp: 26, maxHp: 59, initiative: 1, tieBreak: 0, conditions: [], at: { x: 15, y: 8 } },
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
  const room = device === 'phone' ? 'STDYAA' : 'STDYBB';
  const ruleset = '2014';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [{ ...vexOf(ruleset), play: { currentHp: 0, deathSaves: { successes: 3, failures: 0 } } }, { ...ashOf(ruleset), play: { currentHp: 20 } }, { ...vexOf(ruleset), id: 'c', build: { ...vexOf(ruleset).build, name: 'Bram' }, play: { currentHp: 0, deathSaves: { successes: 1, failures: 2 } } }], encounter: encounterOf(ruleset) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Ash' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run231-${device}-${what}.png` });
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
      return { play: kept.entries[0].play, ash: kept.entries[1].play, bram: kept.entries[2].play, log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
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

  // ---- Vex, stable, begins her turn
  let now = await disk();
  say(!/death save/.test(now.log) && now.play.deathSaves.successes === 3 && now.play.currentHp === 0, `${device}: Vex rolls nothing: ${now.log}`);
  await shot(dm, 'dm-stable');
  await dm.getByRole('button', { name: /end turn/i }).first().click();
  await player.waitForTimeout(1200);

  // ---- Ash steadies Bram
  await shot(player, 'turn');
  const deed = bar.getByRole('button', { name: /Steady the dying/ });
  if (!(await deed.count())) await bar.getByRole('button', { name: /Do|Actions|More/ }).first().click().catch(() => {});
  say(await deed.count() > 0, `${device}: the deed is offered`);
  if (await deed.count()) {
    await deed.first().click();
    await player.waitForTimeout(500);
    await shot(player, 'who');
    const bram = bar.getByRole('button', { name: /Bram/ });
    if (await bram.count()) await bram.first().click();
    await bar.getByRole('button', { name: 'Steady the dying: Bram' }).click();
    await player.waitForTimeout(500);
    now = await disk();
    say(now.bram.deathSaves.successes === 3 && now.bram.deathSaves.failures === 0 && now.ash.turn.action, `${device}: ${now.log.split(' / ')[0]}`);
    await shot(player, 'steadied');
  }

  // ---- the Builder, fetching the kits
  const maker = await open({ ...options, ruleset }, { 'dnd-forge:roster:v1': JSON.stringify({ activeId: 'n', entries: [{ ...vexOf(ruleset), id: 'n', build: { ...vexOf(ruleset).build, name: 'New', classes: [{ classId: 'fighter', level: 1 }] } }] }) });
  await maker.getByRole('button', { name: /build/i }).first().click();
  await maker.waitForTimeout(500);
  const dense = maker.locator('button, [role^=menuitem]', { hasText: /dense page/i });
  if (!(await dense.first().isVisible().catch(() => false))) await maker.locator('button', { hasText: '▾' }).first().click();
  await maker.waitForTimeout(300);
  await dense.first().click({ timeout: 2000 }).catch(() => {});
  const kit = maker.getByRole('button', { name: /Take this kit/ });
  await kit.first().waitFor({ state: 'attached' }).catch(() => {});
  say(await kit.count() > 0, `${device}: the kits turn up in the Builder`);
  if (await kit.count()) await kit.first().scrollIntoViewIfNeeded().catch(() => {});
  await maker.waitForTimeout(400);
  await shot(maker, 'kits');
  await maker.context().close();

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
