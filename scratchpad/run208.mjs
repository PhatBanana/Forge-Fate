import { chromium } from 'playwright-core';

/*
  §208. Out of a web: Vex on a phone, Ash from the DM's menu, and a wolf
  that nobody is near by "Run it".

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
  build: { name: 'Vex', ruleset: '2014', raceId: 'human', baseScores: { str: 8, dex: 14, con: 20, int: 10, wis: 12, cha: 16 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'sorcerer', level: 20 }], spellIds: ['shield', 'counterspell', 'hold-person', 'fireball', 'magic-missile'] },
};
const ash = { ...vex, id: 'b', build: { ...vex.build, name: 'Ash', classes: [{ classId: 'fighter', level: 5 }], spellIds: [] } };
const web = (id, on) => ({
  id, on, by: 'k3', label: 'Web', conditions: ['restrained'], save: { ability: 'dex', dc: 12, spell: true },
  passes: 0, fails: 0, tear: 'str', zone: { id: 'z1', whileInside: true },
});
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 18, h: 10 }], corridors: [], doors: [], traps: [] },
  zones: [{ id: 'z1', label: 'Web', shape: 'cube', at: { x: 2, y: 2 }, feet: 20, angle: 0, tint: 0, effect: { difficult: true } }],
  afflictions: [web('a1', 'k1'), web('a2', 'k2'), web('a3', 'SECRETMOB')],
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 2, y: 2 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 15, tieBreak: 0, at: { x: 2, y: 4 } },
    { kind: 'monster', id: 'SECRETMOB', monsterId: 'wolf', label: 'Wolf', hp: 57, maxHp: 59, initiative: 10, tieBreak: 0, conditions: ['restrained'], at: { x: 5, y: 5 } },
    { kind: 'monster', id: 'k3', monsterId: 'mage', label: 'Mage', hp: 40, maxHp: 40, initiative: 5, tieBreak: 0, conditions: [], at: { x: 16, y: 8 } },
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
  const room = device === 'phone' ? 'TEARAA' : 'TEARBB';
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [vex, ash].map((e) => ({ ...e, play: { conditions: ['restrained'] } })), encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);

  const shot = (p, what) => p.screenshot({ path: `scratchpad/run208-${device}-${what}.png` });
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
      return { play: kept.entries[0].play, ash: kept.entries[1].play, wolf: kept.encounter.combatants.find((c) => c.monsterId === 'wolf'), log: (kept.encounter.log ?? []).map((l) => l.text).join(' / ') };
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

  const why = () => flat(dm.locator('.rail-plan-why'));
  const run = async () => { await dm.getByRole('button', { name: 'Run it' }).click(); await dm.waitForTimeout(700); };
  const ends = async () => { await dm.getByRole('button', { name: /end turn/i }).first().click(); await dm.waitForTimeout(900); };

  // ---- Vex, from their own screen: a 1 holds, and the next turn a 20 does not
  await dm.evaluate(() => { Math.random = () => 0.01; });
  const way = bar.getByRole('button', { name: /^Break free of Web/ });
  say(await way.count() === 1, `${device}: offered`);
  await shot(player, 'offered');
  const press = async () => { await way.click(); await bar.locator('.seat-turn-go button').first().click(); await player.waitForTimeout(900); };
  await press();
  let now = await disk();
  say(/Vex strains against Web . Strength \d+ vs DC 12: still restrained/.test(now.log) && now.play.turn.action, `${device}: ${now.log.split(' / ')[0]}`);
  say(/cannot break free of Web\./.test(await flat(player.locator('body'))) && await way.count() === 0, `${device}: told, and not offered twice`);

  // ---- Ash, from the DM's menu
  await ends();
  await dm.evaluate(() => { Math.random = () => 0.96; });
  const item = dm.getByRole('button', { name: 'Break free of Web' });
  if (!await item.count()) await dm.getByRole('button', { name: /^Action\b/ }).first().click();
  await shot(dm, 'dm-menu');
  await item.first().click();
  now = await disk();
  say(!now.ash.conditions.includes('restrained') && now.ash.turn.action, `${device}: ${now.log.split(' / ')[0]}`);

  // ---- the wolf, with nobody in reach
  await ends();
  say(/held by Web and tries to break free/.test(await why()), `${device}: ${await why()}`);
  await shot(dm, 'dm-plan');
  await run();
  now = await disk();
  say(!now.wolf.conditions.includes('restrained') && now.wolf.actionSpent, `${device}: ${now.log.split(' / ')[0]}`);
  await shot(dm, 'dm-free');

  // ---- round to Vex
  await ends(); await ends();
  await player.waitForTimeout(500);
  await press();
  now = await disk();
  say(!now.play.conditions.includes('restrained'), `${device}: ${now.log.split(' / ')[0]}`);
  await shot(player, 'free');

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":59', '"hp":57', 'strains against', 'vs AC', 'vs DC', '"ac"'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing secret in ${Math.round(heard.length / 1024)} kB received ${leaked}`);
  const errors = [...dm.errors, ...player.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
