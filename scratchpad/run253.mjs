import { chromium } from 'playwright-core';

/*
  §253. On a phone Vex is a Harrier of the Net who names an orc, hits it, and pins it where it
  stands. On a desktop Vex is a Reckoner of the Ledger of Blood, and the hit stops the orc
  healing. In the third fight Vex is a Harrier of 7th walking away from an orc that is not
  the quarry, on the DM's screen.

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
  build: { name, ruleset: '2024', raceId: 'human-2024', baseScores: { str: 18, dex: 14, con: 14, int: 10, wis: 18, cha: 18 }, weapons: { mainHandId: classId === 'cleric' ? 'mace' : 'longsword', magicBonus: {} }, masteryIds: [], defenses, classes: [{ classId, level, subclassId: more.subclassId }], classOptionIds: more.ids ?? [] },
});
const encounterOf = () => ({
  mapSize: 'medium', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 40, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 6, y: 4 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 1, tieBreak: 0, at: { x: 8, y: 4 } },
    { kind: 'monster', id: 'k4', monsterId: 'orc', label: 'Orc', hp: 159, maxHp: 159, initiative: 0, tieBreak: 0, conditions: [], at: { x: 7, y: 4 } },
    { kind: 'monster', id: 'k5', monsterId: 'orc', label: 'Ogrim', hp: 159, maxHp: 159, initiative: 0, tieBreak: 1, conditions: [], at: { x: 7, y: 5 } },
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
  ['aimed', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const room = { phone: 'BNDCAA', desktop: 'BNDCBB', aimed: 'BNDCCC' }[device];
  const ruleset = '2024';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 }, ruleset }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [one('a', 'Vex', device === 'desktop' ? 'reckoner' : 'harrier', device === 'aimed' ? 7 : 5, { subclassId: { phone: 'discipline-of-the-net', desktop: 'ledger-of-blood' }[device] }), one('b', 'Bram', 'fighter', 5)], encounter: encounterOf() }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open({ ...options, ruleset }, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run253-${device}-${what}.png` });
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
  const cell = (x, y) => dm.locator('.dmap').first().evaluate((el, [x, y]) => {
    const at = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [at.x, at.y];
  }, [x, y]);
  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);
  /** A 9 on every d20, which hits an orc and does not save it. */
  await dm.evaluate(() => { Math.random = () => 0.4; });
  const text = async (it) => (await it.innerText().catch(() => '')).replace(/\s+/g, ' ');
  await player.waitForTimeout(1200);
  if (device === 'aimed') {
    const click = async (x, y) => { await dm.mouse.click(...(await cell(x, y))); await dm.waitForTimeout(700); };
    await dm.getByRole('button', { name: /^Bonus/ }).first().click();
    await dm.waitForTimeout(400);
    await shot(dm, 'who');
    await dm.getByRole('button', { name: /^Name a quarry/ }).first().click();
    await dm.waitForTimeout(400);
    await shot(dm, 'who');
    await dm.getByRole('button', { name: /^Orc/ }).first().click();
    const named = await disk();
    say(named.called?.[0]?.on === 'k4', `${device}: ${JSON.stringify(named.called)}`);
    await dm.getByRole('button', { name: /^Action/ }).first().click();
    await dm.getByRole('button', { name: /^Move/ }).first().click();
    await dm.waitForTimeout(300);
    await click(3, 4);
    const now = await disk();
    say(now.at.x === 3 && /Ogrim — [^/]*Run Them Down/.test(now.log), `${device}: at ${JSON.stringify(now.at)}, log ${now.log.slice(0, 400)}`);
    say(!/Orc — [^/]*Run Them Down/.test(now.log), `${device}: the quarry swings as ever`);
  } else {
    const [what, kind, line] = device === 'phone' ? [/^Name a quarry/, 'quarry', /as their quarry/] : [/^Call a reckoning/, 'reckoning', /calls a reckoning on/];
    await bar.getByRole('button', { name: what }).first().click();
    await player.waitForTimeout(400);
    await shot(player, 'who');
    const list = bar.getByRole('group', { name: 'Targets' });
    if (await list.count()) await list.getByRole('button', { name: /^Orc/ }).first().click();
    say(true, `${device}: asks ${(await text(bar)).slice(0, 200)}`);
    await bar.getByRole('button', { name: new RegExp(`${what.source}.*Orc`) }).last().click();
    await player.waitForTimeout(2500);
    const named = await disk();
    say(named.called?.length === 1 && named.called[0].kind === kind && named.called[0].on === 'k4' && line.test(named.log), `${device}: ${JSON.stringify(named.called)} ${named.log.slice(0, 160)}`);
    say(!named.play.turn?.action && !!named.play.turn?.bonusAction === (device === 'phone'), `${device}: the action is still there`);
    await bar.getByRole('button', { name: /^Longsword/ }).first().click();
    await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /^Orc/ }).first().click();
    await bar.getByRole('button', { name: /^Attack with Longsword/ }).first().click();
    await player.waitForTimeout(2500);
    const now = await disk();
    say((device === 'phone' ? /\(Quarry/ : /\(Reckoning/).test(now.log), `${device}: orc ${now.orc.hp} log ${now.log.slice(0, 300)}`);
    const mark = device === 'phone' ? 'Snare Shot' : 'Red Ink';
    say(now.held?.length === 1 && now.held[0].label === mark && now.held[0].on === 'k4', `${device}: ${JSON.stringify(now.held)}`);
    say((await player.locator('body').innerText()).includes(mark), `${device}: the player is told of the ${mark}`);
    await shot(player, 'after');
  }
  await shot(dm, 'dm');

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
