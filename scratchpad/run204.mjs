import { chromium } from 'playwright-core';

/*
  §204, §205. Answers. A mage casts Cone of Cold at a sorcerer on a phone, who
  stops it; the sorcerer casts Hold Person, and the DM's mage stops that; then
  a goblin hits the sorcerer, and the Shield goes up in front of it.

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
const vex = {
  id: 'a', updatedAt: 1,
  build: { name: 'Vex', ruleset: '2014', raceId: 'human', baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 12, cha: 16 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'sorcerer', level: 9 }], spellIds: ['shield', 'counterspell', 'hold-person', 'fireball', 'magic-missile'] },
};
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 12, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'monster', id: 'SECRETMAGE', monsterId: 'mage', label: 'Mage', hp: 57, maxHp: 59, initiative: 20, tieBreak: 0, conditions: [], at: { x: 8, y: 3 } },
    { kind: 'monster', id: 'SECRETMOB', monsterId: 'goblin', label: 'Goblin', hp: 57, maxHp: 59, initiative: 10, tieBreak: 0, conditions: [], at: { x: 4, y: 3 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};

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
  const room = device === 'phone' ? 'ANSWRA' : 'ANSWRB';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [vex], encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run204-${device}-${what}.png` });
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
      const mage = kept.encounter.combatants.find((c) => c.monsterId === 'mage');
      return { play: kept.entries[0].play, mage, log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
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

  // ---- the mage casts, and the phone stops it
  await pick(/^Abilities/, /^Spellcasting/);
  await shot(dm, 'dm-spells');
  await pick(/^Cone of Cold/);
  say(/Mage is casting Cone of Cold/.test(await flat(card)), `${device}: ${await flat(card)}`);
  const box = await card.boundingBox();
  const sizes = await card.getByRole('button').evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height));
  say(sizes.length === 3 && box.y >= 0 && box.y < 40 && sizes.every((h) => h >= 48), `${device}: three buttons, ${sizes.join(', ')} tall`);
  await shot(player, 'casts');
  say(await prompt.count() === 1, `${device}: the DM is asked too - ${await flat(prompt)}`);
  await shot(dm, 'dm-casts');
  const asked = seen().board.asks[0];
  say(Object.keys(asked).sort().join() === 'choices,id,rosterId,when,who,with', `${device}: the question carries ${Object.keys(asked)}`);
  await card.getByRole('button', { name: 'Counterspell, level 5 slot' }).click();
  await dm.waitForTimeout(900);
  say(/Cone of Cold fails/.test(await flat(card)), `${device}: ${await flat(card)}`);
  let now = await disk();
  say(now.play.slotsSpent[4] === 1 && now.play.turn.reaction && now.mage.actionSpent && now.mage.usesSpent['5th-level slots'] === 1, `${device}: both slots gone, and nothing landed: hp ${now.play.currentHp}`);
  say(await dm.locator('.hud-aim-banner').count() === 0 && await prompt.count() === 0, `${device}: nothing left in the DM's hand`);

  // ---- the sorcerer casts, and the DM's mage stops it
  await dm.getByRole('button', { name: /end turn/i }).first().click();
  await player.waitForTimeout(5200);
  await bar.getByRole('button', { name: /^Hold Person/ }).first().click();
  await player.waitForTimeout(400);
  await shot(player, 'own-turn');
  const mage = bar.getByRole('button', { name: /^Mage/ });
  if (await mage.count()) await mage.first().click();
  await bar.locator('.seat-turn-go .btn-primary').click();
  await dm.waitForTimeout(1200);
  say(/Mage sees Vex casting Hold Person/.test(await flat(prompt)), `${device}: ${await flat(prompt)}`);
  say(!(await flat(prompt)).includes('phone') && await card.count() === 0, `${device}: which is the DM's alone to answer`);
  await shot(dm, 'dm-counters');
  await prompt.getByRole('button', { name: /^Counterspell, level 3/ }).click();
  now = await disk();
  say(/Vex’s Hold Person fails/.test(now.log) && !now.mage.conditions.length && now.mage.reactionSpent && !now.play.concentratingOn && now.play.slotsSpent[1] === 1, `${device}: stopped, and the slot is still spent`);
  say(/Hold Person fails/.test(await player.locator('body').innerText()), `${device}: and the player is told`);
  await shot(player, 'countered');

  // ---- the goblin hits, and the Shield goes up
  await dm.getByRole('button', { name: /end turn/i }).first().click();
  await dm.waitForTimeout(900);
  await pick(/^Attack/, /^Scimitar/);
  await click(3, 3);
  if (!(await card.count())) await dm.locator('.aim-chip, .hud-aim-row button').filter({ hasText: 'Vex' }).first().click().catch(() => {});
  await player.waitForTimeout(700);
  say(/Goblin hits you with Scimitar, rolling 15/.test(await flat(card)), `${device}: ${await flat(card)}`);
  await shot(player, 'hit');
  await shot(dm, 'dm-hit');
  await card.getByRole('button', { name: /^Shield/ }).click();
  now = await disk();
  say(/Scimitar 15 vs AC 17.*: miss/.test(now.log) && now.play.turn.shield && now.play.slotsSpent[0] === 1 && now.play.currentHp === null, `${device}: and it misses`);
  await shot(player, 'shielded');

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
