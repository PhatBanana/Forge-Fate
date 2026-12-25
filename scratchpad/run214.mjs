import { chromium } from 'playwright-core';

/*
  §213 and §214. A mage counters the Counterspell that would have stopped it, a
  goblin is burned for hitting a warlock, and a stone golem's Slow then takes the
  warlock's reaction, speed and AC. 2014 on a phone, 2024 on a desktop.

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
const vexOf = (old) => ({
  id: 'a', updatedAt: 1,
  build: { name: 'Vex', ruleset: old ? '2014' : '2024', raceId: 'human', baseScores: { str: 8, dex: 14, con: 18, int: 10, wis: 8, cha: 16 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'warlock', level: 11 }], spellIds: ['hellish-rebuke', 'counterspell', 'hold-person'] },
});
const encounterOf = (old) => ({
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 12, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'monster', id: 'SECRETMAGE', monsterId: old ? 'mage' : '2024:mage', label: 'Mage', hp: 57, maxHp: 59, initiative: 20, tieBreak: 0, conditions: [], at: { x: 9, y: 3 } },
    { kind: 'monster', id: 'SECRETMOB', monsterId: old ? 'goblin' : '2024:goblin-warrior', label: 'Goblin', hp: 157, maxHp: 159, initiative: 10, tieBreak: 0, conditions: [], at: { x: 4, y: 3 } },
    { kind: 'monster', id: 'SECRETGOLEM', monsterId: old ? 'stone-golem' : '2024:stone-golem', label: 'Golem', hp: 57, maxHp: 59, initiative: 5, tieBreak: 0, conditions: [], at: { x: 3, y: 4 } },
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
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};

for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const old = device === 'phone';
  const room = device === 'phone' ? 'REBUKA' : 'REBUKB';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [vexOf(old)], encounter: encounterOf(old) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run214-${device}-${what}.png` });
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
      const mage = kept.encounter.combatants.find((c) => c.label === 'Mage');
      return { play: kept.entries[0].play, mage, goblin: kept.encounter.combatants.find((c) => c.label === 'Goblin'), me: kept.encounter.combatants[0], log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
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

  const asks = async () => (await prompt.count()) + (await card.getByRole('button', { name: /^Hellish/ }).count());
  const why = () => flat(dm.locator('.rail-plan-why'));
  const run = async () => { await dm.getByRole('button', { name: 'Run it' }).click(); await dm.waitForTimeout(700); };
  const ends = async () => { await dm.getByRole('button', { name: /end turn/i }).first().click(); await dm.waitForTimeout(900); };

  const row = dm.locator('.hud-aim-row');
  const resolve = async () => { await row.getByRole('button', { name: /^Resolve/ }).click(); await dm.waitForTimeout(700); };

  // ---- §214: a Counterspell is countered
  // 2024's mage would sooner throw its three bursts, so it is told to.
  if (old) await run();
  else {
    await pick(/^Abilities/, /^Spellcasting/);
    await pick(/^Cone of Cold/);
    await player.waitForTimeout(700);
  }
  say(/Mage is casting/.test(await flat(card)), `${device}: ${await flat(card)}`);
  await shot(player, 'casts');
  await card.getByRole('button', { name: /^Counterspell/ }).last().click();
  await dm.waitForTimeout(700);
  say(/Mage sees Vex casting Counterspell/.test(await flat(prompt)), `${device}: DM: ${await flat(prompt)}`);
  await shot(dm, 'dm-counter');
  // 2014 asks the mage for a check, and 2024 asks Vex for a save.
  await dm.evaluate((luck) => { Math.random = () => luck; }, old ? 0.9 : 0.1);
  await prompt.getByRole('button', { name: /^Counterspell/ }).last().click();
  await dm.evaluate(() => { Math.random = () => 0.5; });
  if (!old) { await click(3, 3); await resolve(); }
  let now = await disk();
  say(now.play.currentHp !== null && now.play.pactSpent === (old ? 1 : 0), `${device}: it lands, Vex on ${now.play.currentHp}, pact slots spent ${now.play.pactSpent} - ${now.log.slice(0, 900)}`);
  say(!(await asks()), `${device}: and no rebuke is offered with the reaction gone`);

  // ---- §214: the goblin hits, and is burned for it
  await ends(); await ends();
  const main = async () => { const back = menu.getByRole('button', { name: /Back/ }); if (await back.count()) await back.click(); };
  const melee = async () => { await main(); await pick(/^Attack/, /^Scimitar/); await click(3, 3); };
  await melee();
  await player.waitForTimeout(700);
  say(/Goblin has hurt you\. Answer with fire\?/.test(await flat(card)), `${device}: ${await flat(card)}`);
  await shot(player, 'hurt');
  const before = (await disk()).goblin.hp;
  await card.getByRole('button', { name: /^Hellish Rebuke/ }).last().click();
  now = await disk();
  say(now.goblin.hp === before - 36 && now.play.turn.reaction, `${device}: the goblin is on ${now.goblin.hp} - ${now.log.slice(0, 500)}`);
  await shot(player, 'rebuked');

  // ---- §213: slowed
  await ends();
  await main();
  await pick(/^Abilities/, /^Slow/);
  // 2024's is the spell itself, off a list of one.
  if (!old) await pick(/^Slow/);
  await shot(dm, 'dm-slow-aim');
  if (await row.getByRole('button', { name: /^Resolve on 0/ }).count()) await row.getByRole('button', { name: /^Vex/ }).click();
  await resolve();
  now = await disk();
  say(/Vex — WIS save .* FAIL/.test(now.log), `${device}: ${now.log.slice(0, 400)}`);
  await ends(); await ends();
  await player.waitForTimeout(700);
  say(/15 ft left/.test(await flat(bar)), `${device}: slowed, their turn: ${await flat(bar)}`);
  await shot(player, 'slowed');
  await shot(dm, 'dm-slowed');
  await ends();
  await melee();
  now = await disk();
  say(!(await asks()) && (old ? /^Goblin — Scimitar 15 vs AC 12/ : /^Goblin — Scimitar 15 vs AC 10[^/]*−2 AC/).test(now.log) && now.play.pactSpent < 3, `${device}: hit again and not asked - ${now.log.slice(0, 400)}`);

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
