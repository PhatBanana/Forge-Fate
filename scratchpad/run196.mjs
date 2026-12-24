import { chromium } from 'playwright-core';

/*
  §196. A reaction from a seat. A goblin walks away from a fighter whose player
  is on a phone: the walk waits, the phone is asked, and whoever answers first
  settles it. Then one comes round a corner at a readied sword, unnamed; then
  the phone is gone and the DM answers for it.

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
const hero = (id, name) => ({
  id, updatedAt: 1,
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 10 }, weapons: { mainHandId: 'longsword', magicBonus: {} }, defenses, classes: [{ classId: 'fighter', level: 5 }] },
});
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 12, h: 8 }], corridors: [], doors: [], traps: [] },
  terrain: Object.fromEntries([1, 2, 3, 4].map((y) => [`7,${y}`, 'wall'])),
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 12, tieBreak: 0, at: { x: 1, y: 2 } },
    { kind: 'monster', id: 'SECRETMOB', monsterId: 'goblin', label: 'Goblin', hp: 57, maxHp: 59, initiative: 20, tieBreak: 0, conditions: [], at: { x: 4, y: 3 } },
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
  const room = device === 'phone' ? 'REACTA' : 'REACTB';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [hero('a', 'Wren'), hero('b', 'Ash')], encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Wren' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run196-${device}-${what}.png` });
  const seen = () => JSON.parse(player.frames_.filter((f) => f.startsWith('{"kind":"state"')).at(-1));
  const card = player.getByRole('region', { name: 'Your reaction' });
  const bar = player.getByRole('region', { name: 'Your turn' });
  const prompt = dm.getByRole('group', { name: 'Reactions' });
  /** As the DM's device has it on disk, which is a moment after it changes. */
  const goblin = async () => {
    await dm.waitForTimeout(1200);
    return dm.evaluate(async () => {
      const done = (request) => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = no; });
      const db = await done(indexedDB.open('dnd-forge'));
      const kept = await done(db.transaction('kv').objectStore('kv').get('dnd-forge:roster:v1'));
      db.close();
      const c = JSON.parse(kept).encounter.combatants.find((one) => one.kind === 'monster');
      return { at: `${c.at.x},${c.at.y}`, hp: c.hp };
    });
  };
  const cell = (x, y) => dm.locator('.dmap').first().evaluate((el, [x, y]) => {
    const at = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [at.x, at.y];
  }, [x, y]);
  /** The DM selects the goblin, arms Move and clicks a square. */
  const walk = async (x, y) => {
    if (!(await dm.locator('.rail-monster .cmd-menu').count())) await dm.locator('.init-chip, .istrip button').filter({ hasText: 'Goblin' }).first().click();
    const move = dm.locator('.rail-monster .cmd-menu').getByRole('button', { name: /^Move/ });
    if (await move.count()) await move.click();
    await dm.waitForTimeout(400);
    await dm.mouse.click(...(await cell(x, y)));
    await dm.waitForTimeout(900);
  };
  const dmEnds = async () => { await dm.getByRole('button', { name: /end turn/i }).first().click(); await dm.waitForTimeout(900); };

  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);
  await dm.evaluate(() => { Math.random = () => 0.8; });
  say((await card.count()) === 0 && (await bar.count()) === 0, `${device}: a goblin is up, and there is nothing to answer`);

  // ---- it walks away, and the player swings
  await walk(8, 3);
  say((await goblin()).at === '4,3', `${device}: the goblin has not moved yet, ${(await goblin()).at}`);
  say(/Goblin is leaving your reach/.test(await card.innerText()), `${device}: ${(await card.innerText()).replace(/\s+/g, ' ')}`);
  say(await player.evaluate(() => window.buzzed) === 1, `${device}: and it buzzed, once`);
  const box = await card.boundingBox();
  const sizes = await card.getByRole('button').evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height));
  say(box.y >= 0 && box.y < 40 && sizes.every((h) => h >= 48), `${device}: on screen without a scroll, buttons ${sizes.join(' and ')} tall`);
  await shot(player, 'asked');
  await shot(dm, 'dm-asked');
  say(await prompt.count() === 1, `${device}: the DM is asked the same thing`);
  const asked = seen().board.asks[0];
  say(Object.keys(asked).sort().join() === 'id,rosterId,when,who,with', `${device}: the question carries ${Object.keys(asked)}`);
  await card.getByRole('button', { name: /^Swing/ }).click();
  await dm.waitForTimeout(900);
  say(/hit, \d+ slashing to Goblin/.test(await card.innerText()) && !(await card.getByRole('button').count()), `${device}: and says what came of it - ${(await card.innerText()).replace(/\s+/g, ' ')}`);
  await shot(player, 'told');
  const hit = await goblin();
  await player.waitForTimeout(5200);
  say(hit.at === '8,3' && hit.hp < 57, `${device}: hit on the way out, then away: ${hit.at}, ${hit.hp} hp`);
  say(await card.count() === 0 && await prompt.count() === 0, `${device}: and both questions are gone`);
  const told = player.getByRole('log', { name: 'What happened' });
  say(/Wren swings as Goblin leaves/.test(await told.innerText()), `${device}: told - ${(await told.innerText()).replace(/\n/g, ' / ')}`);

  // ---- an old answer, and somebody else's, straight down the wire
  const why = await player.evaluate(async ({ url, room, question }) => {
    const at = new URL(url);
    at.searchParams.set('room', room);
    at.searchParams.set('me', localStorage.getItem('dnd-forge:device:v1')); // §193: as the phone in the chair
    const ws = new WebSocket(at);
    const heard = [];
    ws.onmessage = (e) => { const text = String(e.data).replace(/^[^{]*/, ''); if (text) heard.push(JSON.parse(text)); };
    await new Promise((ok) => (ws.onopen = ok));
    ws.send(JSON.stringify({ kind: 'act', rosterId: 'a', id: 'late', turn: question, act: { type: 'react', question, take: true } }));
    ws.send(JSON.stringify({ kind: 'act', rosterId: 'a', id: 'odd', turn: question, act: { type: 'react', question, take: 'yes' } }));
    await new Promise((ok) => setTimeout(ok, 900));
    ws.close();
    return heard.filter((m) => m.kind === 'refused').map((m) => m.why);
  }, { url: RELAY, room, question: asked.id });
  say(why.join() === 'That moment has passed.', `${device}: an old answer is refused, and a wrong one is not a message (${why})`);
  say((await goblin()).hp === hit.hp, `${device}: and nobody swung twice`);

  // ---- their own turn, with nothing over it; they ready a swing
  await dmEnds();
  await shot(player, 'own-turn');
  say(await bar.count() === 1 && await card.count() === 0, `${device}: their own turn has nothing on top of it`);
  await bar.getByRole('button', { name: /^Ready/ }).first().click();
  await player.waitForTimeout(400);
  await bar.locator('.seat-turn-go .btn-primary').click();
  await player.waitForTimeout(900);
  await bar.getByRole('button', { name: 'End turn', exact: true }).click();
  await bar.getByRole('button', { name: 'End my turn', exact: true }).click();
  await dm.waitForTimeout(900);
  await dmEnds(); // Ash

  // ---- round the corner at a readied sword, and the DM lets it go
  say(!JSON.stringify(seen().roster.encounter.combatants).includes('Goblin'), `${device}: the goblin is out of sight`);
  await walk(4, 4);
  say(/Something is coming within your reach/.test(await card.innerText()), `${device}: ${(await card.innerText()).replace(/\s+/g, ' ')}`);
  say(!JSON.stringify(seen()).includes('SECRETMOB'), `${device}: and nothing sent says who`);
  await shot(player, 'ready');
  await prompt.getByRole('button', { name: 'Wren lets it go' }).click();
  await dm.waitForTimeout(900);
  say(await card.count() === 0 && (await goblin()).at === '4,4' && (await goblin()).hp === hit.hp, `${device}: the DM answered for them and the phone stopped asking`);

  // ---- round again, with the phone off
  await dmEnds();
  await dmEnds();
  await dmEnds();
  await player.close();
  await walk(8, 3);
  say(await prompt.count() === 1, `${device}: with the phone gone the DM is still asked`);
  await prompt.getByRole('button', { name: 'Wren swings' }).click();
  await dm.waitForTimeout(900);
  say((await goblin()).at === '8,3' && (await goblin()).hp < hit.hp, `${device}: and is not left waiting`);

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":59', '"hp":57', 'vs AC', '"ac"', '"combatantId":"SECRETMOB"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
