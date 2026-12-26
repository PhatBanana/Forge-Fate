import { chromium } from 'playwright-core';

/*
  §268. A friend steps in with a psi die (phone), a Warden steps in the way before the roll (desktop),
  a Reckoner swings at a called creature with the reaction spent, and a Long Shot shoots on through.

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
  const relay = JSON.stringify({ url: RELAY, room: `W268${what.slice(0, 2).toUpperCase().replace(/[ILO]/g, "X")}` });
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
      return { plays: kept.entries.map((e) => e.play), by: Object.fromEntries(kept.encounter.combatants.map((c) => [c.id, c])), log: (kept.encounter.log ?? []).map((l) => l.text) };
    });
  };
  const flat = async (one) => (await one.innerText()).replace(/\s+/g, ' ');
  const card = player.getByRole('region', { name: 'Your reaction' });
  const bar = player.getByRole('region', { name: 'Your turn' });
  const shot = (p, which) => p.screenshot({ path: `scratchpad/run268-${what}-${which}.png` });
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

{ // ---- Still, from a phone, for somebody else
  const t = await table({
    what: 'still', options: phone, theme: 'dark', ruleset: '2024', seat: 'Pal',
    entries: [being('a', 'Bo', 'glaive', '2024', FIGHTER, { currentHp: 40, turn }), being('b', 'Pal', 'dagger', '2024', { classId: 'adept', level: 3, subclassId: 'discipline-of-the-still-mind' }, { currentHp: 20, turn })],
    fight: field([monster('k3', '2024:ogre', 'Beast', 85, 20, 5, 3), pc('k1', 'a', 10, 4, 3), pc('k2', 'b', 5, 4, 7)]),
  });
  await t.dice(0.7);
  await t.run();
  const before = await t.disk();
  say(before.plays[0].currentHp === 40, `still: nothing has landed while they think (${before.plays[0].currentHp} hp)`);
  console.log(await t.flat(t.card));
  await t.shot(t.player, 'asked');
  await t.shot(t.dm, 'dm');
  await t.card.getByRole('button').first().click();
  const after = await t.disk();
  console.log(after.log.slice(0, 4).join(' / '));
  say(after.log.some((l) => /uses Still for Bo: \d+ less damage/.test(l)), 'still: the log says how much less');
  say(after.plays[1].turn.reaction && !after.plays[0].turn?.reaction, 'still: Pal paid the reaction, not Bo');
  // The three panels that now load when they are opened.
  for (const [name, inside] of [['Field', 'The field'], ['Areas', 'Made of'], ['Prep', 'The objective']]) {
    await t.dm.locator('.btl-cmd', { hasText: name }).first().click();
    const there = await t.dm.getByText(inside).first().waitFor({ timeout: 4000 }).then(() => true, () => false);
    say(there, `drawer: ${name} opens`);
    await t.shot(t.dm, name.toLowerCase());
    await t.dm.locator('.btl-cmd', { hasText: name }).first().click();
  }
  say(after.plays[0].currentHp < 40, `still: and Bo took the rest, ${after.plays[0].currentHp}`);
  await t.done();
}

{ // ---- a Warden steps in the way, before the die
  const t = await table({
    what: 'warden', options: desktop, theme: 'light', ruleset: '2024', seat: 'Pal',
    entries: [being('a', 'Bo', 'glaive', '2024', FIGHTER, { currentHp: 40, turn }), being('b', 'Pal', 'longsword', '2024', { classId: 'harrier', level: 7, subclassId: 'discipline-of-the-warden' }, { currentHp: 50, turn })],
    fight: field([monster('k3', '2024:ogre', 'Beast', 85, 20, 5, 3), pc('k1', 'a', 10, 4, 3), pc('k2', 'b', 5, 4, 4)], [{ by: 'k2', on: 'k3', kind: 'quarry' }]),
  });
  await t.dice(0.2);
  await t.run();
  console.log(await t.flat(t.card));
  await t.shot(t.player, 'asked');
  await t.card.getByRole('button').first().click();
  await t.dm.waitForTimeout(900);
  if (await t.card.getByRole('button').count()) { console.log(await t.flat(t.card)); await t.card.getByRole('button').first().click(); }
  const after = await t.disk();
  console.log(after.log.slice(0, 5).join(' / '));
  say(after.log.some((l) => /disadvantage|steps in|in the way/i.test(l)), 'warden: stepped in');
  say(after.plays[1].turn.reaction, 'warden: and it took the reaction');
  await t.done();
}

{ // ---- Called In, with the reaction already spent
  const t = await table({
    what: 'called', options: phone, theme: 'light', ruleset: '2024', seat: 'Bo',
    entries: [being('a', 'Bo', 'longsword', '2024', { classId: 'reckoner', level: 9 }, { currentHp: 60, turn })],
    fight: field([monster('k3', '2024:ogre', 'Beast', 85, 20, 5, 3), pc('k1', 'a', 10, 4, 3)], [{ by: 'k1', on: 'k3', kind: 'reckoning' }]),
  });
  await t.dice(0.8);
  const menu = t.dm.locator('.rail-monster .cmd-menu');
  const move = menu.getByRole('button', { name: /^Move/ });
  if (await move.count()) await move.first().click();
  await t.click(10, 3);
  console.log(await t.flat(t.card));
  await t.shot(t.player, 'asked');
  say(/not your reaction/.test(await t.flat(t.card)), 'called: says it costs no reaction');
  await t.card.getByRole('button').first().click();
  const after = await t.disk();
  console.log(after.log.slice(0, 4).join(' / '));
  say(after.by.k3.hp < 85 && after.by.k3.at.x === 10, `called: hit, then away (${after.by.k3.hp} hp at ${after.by.k3.at.x})`);
  say(!after.plays[0].turn?.reaction, 'called: the reaction is still theirs');
  await t.done();
}

{ // ---- Through and Through
  const t = await table({
    what: 'through', options: phone, theme: 'dark', ruleset: '2014', seat: 'Bo',
    entries: [being('a', 'Bo', 'longbow', '2014', { classId: 'harrier', level: 11, subclassId: 'discipline-of-the-long-shot' }, { currentHp: 60, turn })],
    fight: field([pc('k1', 'a', 20, 4, 3), monster('k3', 'goblin', 'Beast', 2, 10, 12, 3), monster('k4', 'ogre', 'Brute', 59, 5, 14, 3)], [{ by: 'k1', on: 'k3', kind: 'quarry' }]),
  });
  await t.dice(0.7);
  const tap = async (...names) => { for (const name of names) { await t.bar.getByRole('button', { name }).first().click(); await t.player.waitForTimeout(900); } };
  await tap(/^Longbow/, /^Beast/);
  console.log(await t.flat(t.bar));
  await t.shot(t.player, 'aim');
  await tap(/^(Attack|Roll|Swing|Hit|Shoot|Loose|Longbow)/);
  console.log(await t.flat(t.bar));
  await t.shot(t.player, 'offered');
  await tap(/Through and Through/);
  for (const name of [/^Brute/, /^Through and Through/]) if (await t.bar.getByRole('button', { name }).count()) await tap(name);
  const after = await t.disk();
  console.log(after.log.slice(0, 5).join(' / '));
  say(after.by.k4.hp < 59, `through: the one behind was hit too, ${after.by.k4.hp}`);
  await t.done();
}
await browser.close();
console.log(problems.length ? `${problems.length} problem(s)` : 'All good');
process.exit(problems.length ? 1 : 0);
