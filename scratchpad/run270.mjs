import { chromium } from 'playwright-core';

/*
  §270. A djinni puts a whirlwind up and walks it with somebody inside, in both editions; a friend
  pulls them out from a phone; a 2014 dretch's cloud poisons at the start of a turn.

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
  const relay = JSON.stringify({ url: RELAY, room: `W27X${what.slice(0, 2).toUpperCase().replace(/[ILO]/g, "X")}` });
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
      return { afflictions: kept.encounter.afflictions ?? [], plays: kept.entries.map((e) => e.play), zones: kept.encounter.zones ?? [], by: Object.fromEntries(kept.encounter.combatants.map((c) => [c.id, c])), log: (kept.encounter.log ?? []).map((l) => l.text) };
    });
  };
  const flat = async (one) => (await one.innerText()).replace(/\s+/g, ' ');
  const card = player.getByRole('region', { name: 'Your reaction' });
  const bar = player.getByRole('region', { name: 'Your turn' });
  const shot = (p, which) => p.screenshot({ path: `scratchpad/run270-${what}-${which}.png` });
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

const TOM = (ruleset) => being('a', 'Tom', 'longsword', ruleset, FIGHTER, { currentHp: 44, turn });
const PAL = (ruleset) => being('b', 'Pal', 'longsword', ruleset, FIGHTER, { currentHp: 40, turn });
const press = async (t, name) => { if (!(await t.dm.getByRole('button', { name }).count())) { await t.shot(t.dm, 'stuck'); console.log(await t.flat(t.dm.locator('.rail-monster').first()).catch(() => 'no rail')); } await t.dm.getByRole('button', { name }).first().click(); await t.dm.waitForTimeout(500); };
const ability = async (t, name) => {
  for (const menu of [/^Abilities/, /^Attack/]) {
    await press(t, menu);
    if (await t.dm.getByRole('button', { name }).count()) return press(t, name);
    await press(t, /Back|‹|←/);
  }
};
const held = (d) => (d.afflictions ?? []).map((a) => a.on);

for (const [ruleset, id, feet] of [['2014', 'djinni', 60], ['2024', '2024:djinni', 20]]) {
  const t = await table({
    what: ruleset === '2014' ? 'aa' : 'bb', options: phone, theme: 'dark', ruleset, seat: 'Pal', entries: [TOM(ruleset), PAL(ruleset)],
    fight: field([monster('k3', id, 'Djinn', 160, 20, 3, 5), pc('k1', 'a', 10, 12, 5), pc('k2', 'b', 8, 34, 8)], true),
  });
  await t.dice(0.05);
  await ability(t, /Create Whirlwind/);
  await t.click(12, 5);
  await t.shot(t.dm, 'aim');
  await press(t, /^Place Whirlwind/);
  let now = await t.disk();
  console.log(now.log.slice(0, 5).join(' / '));
  say(now.zones.length === 1 && held(now).includes('k1'), `${ruleset}: up, and it has Tom`);
  say(now.by.k3.concentratingOn, `${ruleset}: the djinni concentrates (${now.by.k3.concentratingOn})`);
  await t.shot(t.dm, 'up');
  // Round to the djinni again.
  for (let i = 0; i < 3; i++) await press(t, /^(Next|End turn|Next turn)/i);
  now = await t.disk();
  console.log(now.log.slice(0, 6).join(' / '));
  if (ruleset === '2024') say(now.log.some((l) => /thunder/i.test(l)), '2024: thunder as Tom starts a turn in it');
  say(held(now).includes('k1'), `${ruleset}: still has Tom`);
  await press(t, /Move the Whirlwind/);
  const far = 12 + feet / 5 + 1;
  await t.click(far, 5);
  const none = await t.dm.getByRole('button', { name: /^Move Whirlwind$/ }).count();
  say(!none, `${ruleset}: ${feet + 5} ft is too far`);
  await t.click(far - 1, 5);
  await t.shot(t.dm, 'moving');
  await press(t, /^Move Whirlwind$/);
  now = await t.disk();
  console.log(now.log.slice(0, 3).join(' / '));
  say(now.zones[0]?.at.x === far - 1, `${ruleset}: moved ${feet} ft`);
  say(now.by.k1.at.x === far - 1 && now.by.k1.at.y === 5, `${ruleset}: Tom went with it ${JSON.stringify(now.by.k1.at)}`);
  say(!!now.by.k3.actionSpent === (ruleset === '2014'), `${ruleset}: action spent: ${!!now.by.k3.actionSpent}`);
  await t.shot(t.dm, 'moved');
  await t.shot(t.player, 'phone');
  await t.done();
}

{ // ---- 2014: a friend pulls Tom out, from a phone
  const t = await table({
    what: 'cc', options: phone, theme: 'light', ruleset: '2014', seat: 'Pal', entries: [TOM('2014'), PAL('2014')],
    fight: field([monster('k3', 'djinni', 'Djinn', 160, 20, 3, 5), pc('k1', 'a', 8, 12, 5), pc('k2', 'b', 10, 14, 5)], true),
  });
  await t.dice(0.05);
  await ability(t, /Create Whirlwind/);
  await t.click(12, 5);
  await press(t, /^Place Whirlwind/);

  await press(t, /^(Next|End turn|Next turn)/i);
  let now = await t.disk();
  console.log(await t.flat(t.bar));
  say(!/Pull somebody free/.test(await t.flat(t.bar)), 'phone: ten feet off, nothing to pull');
  await t.done();
}

{ // ---- the same with Pal in reach
  const t = await table({
    what: 'dd', options: phone, theme: 'light', ruleset: '2014', seat: 'Pal', entries: [TOM('2014'), PAL('2014')],
    fight: field([monster('k3', 'djinni', 'Djinn', 160, 20, 3, 5), pc('k1', 'a', 8, 13, 5), pc('k2', 'b', 10, 14, 5)], true),
  });
  await t.dice(0.05);
  await ability(t, /Create Whirlwind/);
  await t.click(12, 5);
  await press(t, /^Place Whirlwind/);
  await t.dice(0.95);
  await press(t, /^(Next|End turn|Next turn)/i);
  console.log(await t.flat(t.bar));
  await t.shot(t.player, 'offer');
  await t.bar.getByRole('button', { name: /Pull somebody free/ }).first().click();
  await t.player.waitForTimeout(400);
  console.log(await t.flat(t.bar));
  await t.shot(t.player, 'who');
  const tom = t.bar.getByRole('button', { name: /Tom/ }).first();
  if (await tom.count()) await tom.click();
  await t.player.waitForTimeout(400);
  const go = t.bar.getByRole('button', { name: /^Pull/ }).first();
  if (await go.count()) await go.click();
  const now = await t.disk();
  console.log(now.log.slice(0, 3).join(' / '));
  say(!held(now).includes('k1'), 'phone: Tom is free');
  const { x, y } = now.by.k1.at;
  say(Math.max(Math.abs(x - 12), Math.abs(y - 5)) > 1, `phone: and outside it ${x},${y}`);
  say(now.plays[1].turn.action && !now.plays[0].turn.action, "phone: for Pal's action, not Tom's");
  await t.shot(t.dm, 'free');
  await t.done();
}

{ // ---- a 2014 dretch
  const t = await table({
    what: 'ee', options: phone, theme: 'dark', ruleset: '2014', seat: 'Tom', entries: [TOM('2014'), PAL('2014')],
    fight: field([monster('k3', 'dretch', 'Dretch', 18, 20, 5, 5), pc('k1', 'a', 10, 6, 5), pc('k2', 'b', 8, 34, 8)], true),
  });
  await t.dice(0.05);
  await ability(t, /Fetid Cloud/);
  await t.shot(t.dm, 'aim');
  const place = t.dm.getByRole('button', { name: /^Place Fetid Cloud/ }).first();
  if (await place.count()) await place.click();
  let now = await t.disk();
  console.log(now.log.slice(0, 3).join(' / '));
  say(now.zones.length === 1 && !held(now).length, 'dretch: the cloud is up and nobody is poisoned yet');
  await press(t, /^(Next|End turn|Next turn)/i);
  now = await t.disk();
  console.log(now.log.slice(0, 4).join(' / '));
  say(held(now).includes('k1'), 'dretch: poisoned as the turn starts');
  await t.shot(t.player, 'phone');
  await t.done();
}
await browser.close();
console.log(problems.length ? `${problems.length} problem(s)` : 'All good');
process.exit(problems.length ? 1 : 0);
