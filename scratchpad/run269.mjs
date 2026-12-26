import { chromium } from 'playwright-core';

/*
  §269. Nature's Sanctuary: a wolf turns away from a 2014 druid; a 2024 one puts the trees down from a
  phone and moves them, and the DM does the same from the desk.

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
const being = (id, name, weapon, ruleset, klass, play) => ({
  id, updatedAt: 1, play,
  build: { name, ruleset, raceId: 'human', baseScores: { str: 18, dex: 18, con: 14, int: 16, wis: 12, cha: 8 }, weapons: { mainHandId: weapon, magicBonus: {} }, masteryIds: [], defenses, classes: [klass], spellIds: [] },
});
const FIGHTER = { classId: 'fighter', level: 5 };
const turn = { action: false, bonus: false, reaction: false };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const desktop = { viewport: { width: 1440, height: 900 } };
const monster = (id, monsterId, label, hp, initiative, x, y) =>
  ({ kind: 'monster', id, monsterId, label, hp, maxHp: hp, initiative, tieBreak: 0, conditions: [], at: { x, y } });
const pc = (id, rosterId, initiative, x, y) => ({ kind: 'character', id, rosterId, initiative, tieBreak: 0, at: { x, y } });
const field = (combatants, called) => ({
  mapSize: 'medium', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 40, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants, called, turnIndex: called ? 0 : -1, round: called ? 1 : 0, nextSeq: 9,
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

const table = async ({ what, options, theme, ruleset, entries, fight, seat }) => {
  const relay = JSON.stringify({ url: RELAY, room: `W269${what.slice(0, 2).toUpperCase().replace(/[ILO]/g, "X")}` });
  const dm = await open({ ...desktop, ruleset }, {
    'dnd-forge:theme:v1': 'dark', 'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries, encounter: fight }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: `Sit as ${seat}` }).click();
  await player.waitForTimeout(800);
  if (!fight.called) await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);
  const disk = async () => {
    await dm.waitForTimeout(1200);
    return dm.evaluate(async () => {
      const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
      const db = await done(indexedDB.open('dnd-forge'));
      const kept = JSON.parse(await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1')));
      db.close();
      return { plays: kept.entries.map((e) => e.play), zones: kept.encounter.zones ?? [], by: Object.fromEntries(kept.encounter.combatants.map((c) => [c.id, c])), log: (kept.encounter.log ?? []).map((l) => l.text) };
    });
  };
  const flat = async (one) => (await one.innerText()).replace(/\s+/g, ' ');
  const card = player.getByRole('region', { name: 'Your reaction' });
  const bar = player.getByRole('region', { name: 'Your turn' });
  const shot = (p, which) => p.screenshot({ path: `scratchpad/run269-${what}-${which}.png` });
  const dice = (n) => dm.evaluate((n) => { Math.random = () => n; }, n);
  const click = async (x, y) => {
    const at = await dm.locator('.dmap').first().evaluate((el, [x, y]) => {
      const p = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
      return [p.x, p.y];
    }, [x, y]);
    await dm.mouse.click(...at);
    await dm.waitForTimeout(900);
  };
  const run = async () => { await dm.getByRole('button', { name: 'Run it' }).first().click(); await dm.waitForTimeout(1200); };
  const done = async () => {
    say(!dm.errors.length && !player.errors.length, `${what}: no console errors ${[...dm.errors, ...player.errors].join(' | ')}`);
    await dm.context().close();
    await player.context().close();
  };
  return { dm, player, disk, flat, card, bar, shot, dice, click, run, done };
};

const LAND = (level = 14) => ({ classId: 'druid', level, subclassId: 'land' });
const DRUID = (ruleset) => being('a', 'Fern', 'quarterstaff', ruleset, LAND(), { currentHp: 60, landCircle: 'polar', turn });
const PAL = (ruleset) => being('b', 'Pal', 'longsword', ruleset, FIGHTER, { currentHp: 40, turn });

{ // ---- 2014: a wolf cannot bring itself to bite, then can
  const t = await table({
    what: 'wolf', options: phone, theme: 'dark', ruleset: '2014', seat: 'Fern', entries: [DRUID('2014'), PAL('2014')],
    fight: field([monster('k3', 'wolf', 'Beast', 40, 20, 5, 3), pc('k1', 'a', 10, 4, 3)]),
  });
  await t.dice(0.05);
  const menu = t.dm.locator('.rail-monster');
  console.log(await t.flat(menu));
  await t.run();
  const after = await t.disk();
  console.log(after.log.slice(0, 4).join(' / '));
  say(after.log.some((l) => /Nature's Sanctuary/.test(l)), 'wolf: it had to save');
  say(after.plays[0].currentHp === 60, `wolf: and no bite landed (${after.plays[0].currentHp})`);
  await t.shot(t.dm, 'dm');
  await t.done();
}

const near = (pick) => field([pc('k1', 'a', 20, 5, 5), pc('k2', 'b', 10, 6, 5), monster('k3', '2024:ogre', 'Brute', 85, 5, 12, 5)]);
{ // ---- 2024, from the phone
  const t = await table({
    what: 'phone', options: phone, theme: 'dark', ruleset: '2024', seat: 'Fern', entries: [DRUID('2024'), PAL('2024')], fight: near(),
  });
  const tapAt = async (x, y) => {
    const at = await t.player.locator('.dmap').first().evaluate((el, [x, y]) => {
      const p = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
      return [p.x, p.y];
    }, [x, y]);
    await t.player.touchscreen.tap(...at);
    await t.player.waitForTimeout(500);
  };
  console.log(await t.flat(t.bar));
  await t.bar.getByRole('button', { name: /Nature's Sanctuary/ }).first().click();
  await t.player.waitForTimeout(400);
  console.log(await t.flat(t.bar));
  await t.shot(t.player, 'aim');
  await tapAt(5, 5);
  console.log(await t.flat(t.bar));
  await t.shot(t.player, 'placed');
  await t.bar.getByRole('button', { name: /^Nature's Sanctuary/ }).first().click();
  let after = await t.disk();
  console.log(after.log.slice(0, 3).join(' / '));
  say(after.zones.length === 1 && after.zones[0].at.x === 5, `phone: the trees are down ${JSON.stringify(after.zones[0]?.at)}`);
  say(after.plays[0].turn.action, 'phone: it took the action');
  say(Object.values(after.plays[0].resourcesSpent ?? {}).includes(1), `phone: and a Wild Shape ${JSON.stringify(after.plays[0].resourcesSpent)}`);
  await t.shot(t.player, 'down');
  console.log(await t.flat(t.bar));
  await t.bar.getByRole('button', { name: /Move Nature's Sanctuary/ }).first().click();
  await tapAt(9, 8);
  await t.shot(t.player, 'moving');
  await t.bar.getByRole('button', { name: /^Move Nature's Sanctuary/ }).first().click();
  after = await t.disk();
  console.log(after.log.slice(0, 2).join(' / '));
  say(after.zones[0].at.x === 9 && after.zones.length === 1 && after.plays[0].turn.bonusAction, 'phone: moved for the bonus action');
  await t.done();
}

{ // ---- 2024, from the DM's desk, and what an ogre sees of it
  const t = await table({
    what: 'desk', options: desktop, theme: 'light', ruleset: '2024', seat: 'Fern', entries: [DRUID('2024'), PAL('2024')], fight: near(),
  });
  await t.dm.getByRole('button', { name: /Nature's Sanctuary/ }).first().click();
  await t.dm.waitForTimeout(400);
  await t.click(5, 5);
  await t.shot(t.dm, 'aim');
  await t.dm.getByRole('button', { name: /^Place Nature's Sanctuary/ }).first().click();
  const after = await t.disk();
  console.log(after.log.slice(0, 3).join(' / '));
  say(after.zones.length === 1 && after.plays[0].turn.action, 'desk: down, and paid for');
  await t.shot(t.dm, 'down');
  await t.dice(0.5);
  for (let i = 0; i < 2; i++) { await t.dm.getByRole('button', { name: /^(Next|End turn|Next turn)/i }).first().click(); await t.dm.waitForTimeout(500); }
  await t.run();
  const hit = await t.disk();
  console.log(hit.log.slice(0, 5).join(' / '));
  say(hit.log.some((l) => /half cover|AC \d+/.test(l)), 'desk: the ogre swings into half cover');
  await t.shot(t.dm, 'ogre');
  await t.done();
}
await browser.close();
console.log(problems.length ? `${problems.length} problem(s)` : 'All good');
process.exit(problems.length ? 1 : 0);
