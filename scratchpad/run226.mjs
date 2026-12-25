import { chromium } from 'playwright-core';

/*
  §226. The dice of the fight. A dragon breathes on a party of eight, on the
  plan and then on the 3D board. The DM sees its dice and all the saves, the
  phone sees the saves and nothing of the dragon's. Then Vex swings from the
  phone and the DM sees that.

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
const NAMES = ['Vex', 'Odo', 'Wren', 'Bram', 'Isa', 'Tarn', 'Lune', 'Pike'];
const party = NAMES.map((name, i) => ({
  id: `p${i}`, updatedAt: 1,
  build: { name, ruleset: '2014', raceId: 'human', baseScores: { str: 16, dex: 14, con: 20, int: 10, wis: 12, cha: 8 }, weapons: { magicBonus: {}, mainHandId: 'longsword' }, defenses, classes: [{ classId: 'fighter', level: 20 }], spellIds: [], details: {} },
}));
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 14, h: 10 }], corridors: [], doors: [], traps: [] },
  combatants: [
    ...party.map((p, i) => ({ kind: 'character', id: `k${i}`, rosterId: p.id, initiative: 15 - i, tieBreak: 0, at: { x: 8 - (i % 4), y: 4 + Math.floor(i / 4) } })),
    { kind: 'monster', id: 'SECRETRED', monsterId: 'adult-red-dragon', label: 'Red', hp: 256, maxHp: 256, initiative: 20, tieBreak: 0, conditions: [], at: { x: 9, y: 4 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 20,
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
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'DCEFGH' : 'DCEFGJ' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme,
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'p0', entries: party, encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: 'Sit as Vex' }).click();
  await player.waitForTimeout(800);
  const shot = (p, what) => p.screenshot({ path: `scratchpad/run226-${device}-${what}.png` });
  const card = async (p) => ((await p.locator('.talk-card').count()) ? (await p.locator('.talk-card').innerText()).replace(/\s+/g, ' ') : '');
  const thrown = () => player.frames_.filter((f) => f.includes('"t":"throw"'));
  const undo = async () => { await dm.getByRole('button', { name: /↶ Undo/ }).click(); await dm.waitForTimeout(500); };

  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await dm.waitForTimeout(900);

  for (const view of ['plan', '3d']) {
    if (view === '3d') {
      await undo();
      const before = thrown().length;
      say(before === 1, `${device}: an undo throws nothing (${before} so far)`);
      for (const p of [dm, player]) await p.getByRole('button', { name: /^3D/ }).first().click();
      await dm.waitForTimeout(3000);
    }
    await dm.getByRole('button', { name: 'Run it' }).click();
    await dm.waitForTimeout(view === '3d' ? 350 : 150);
    await shot(dm, `${view}-dm-mid`);
    await dm.waitForTimeout(1600);
    const mine = await card(dm);
    const theirs = await card(player);
    say(/Red rolls .*in secret/.test(mine) && /more rolls/.test(mine), `${device} ${view}, DM: ${mine}`);
    say(/Vex rolls DEX save \d+/.test(theirs) && !/Red|secret/.test(theirs), `${device} ${view}, player: ${theirs}`);
    await shot(dm, `${view}-dm`);
    await shot(player, `${view}-player`);
  }
  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"by":"Red"', 'Fire Breath damage'].filter((s) => heard.includes(s));
  say(!leaked.length, `${device}: nothing of the dragon's dice in ${Math.round(heard.length / 1024)} kB ${leaked}`);

  // ---- Vex rolls on the phone
  await dm.getByRole('button', { name: /end turn/i }).first().click();
  await player.waitForTimeout(1200);
  await player.getByRole('button', { name: /^Longsword/ }).first().click();
  await player.getByRole('button', { name: 'Red', exact: true }).click();
  await player.getByRole('button', { name: /^Attack with Longsword/ }).click();
  await player.waitForTimeout(1800);
  for (const [who, p] of [['player', player], ['DM', dm]]) {
    const text = await card(p);
    say(/Vex rolls Longsword to hit/.test(text) && !/secret/.test(text), `${device}: Vex swings, ${who}: ${text}`);
  }
  await shot(player, 'swing-player');
  await shot(dm, 'swing-dm');

  for (const [who, page] of [['DM', dm], ['player', player]]) say(!page.errors.length, `${device}: ${who}, no console errors ${page.errors.slice(0, 2)}`);
}
await browser.close();
console.log(problems.length ? `${problems.length} problems` : 'all good');
process.exitCode = problems.length ? 1 : 0;
