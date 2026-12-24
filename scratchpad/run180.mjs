import { chromium } from 'playwright-core';

/*
  §180. The last of a seat's turn, over a real relay. On a phone a fighter knocks
  a goblin down and shoves it with the second swing; then a wizard splashes two
  goblins who stand together; on a desktop a fighter pours a potion into a friend
  who is down.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const base = { ruleset: '2014', raceId: 'human', baseScores: { str: 16, dex: 14, con: 14, int: 16, wis: 12, cha: 10 } };
const odo = {
  id: 'a', updatedAt: 1,
  build: {
    ...base, name: 'Odo', classes: [{ classId: 'fighter', level: 5 }], weapons: { mainHandId: 'mace', magicBonus: {} },
    items: [{ itemId: 'potion-of-healing', quantity: 2, attuned: false }],
  },
};
const wren = {
  id: 'b', updatedAt: 1,
  build: {
    ...base, name: 'Wren', classes: [{ classId: 'wizard', level: 11 }], weapons: { magicBonus: {} },
    spellIds: ['acid-splash', 'wall-of-ice'], preparedIds: ['wall-of-ice'],
  },
};
const foe = (id, label, initiative, at) => ({
  kind: 'monster', id, monsterId: 'goblin', label, hp: 40, maxHp: 59, initiative, tieBreak: 0, conditions: [], at,
});
const encounter = (first) => ({
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: first === 'a' ? 20 : 12, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: first === 'b' ? 20 : 11, tieBreak: 0, at: { x: 3, y: 4 } },
    foe('m1', 'Goblin', 15, { x: 4, y: 3 }), foe('m2', 'Goblin B', 10, { x: 8, y: 5 }), foe('m3', 'Goblin C', 9, { x: 8, y: 6 }),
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
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
for (const [what, options, theme, me, name] of [
  ['grab', PHONE, 'dark', 'a', 'Odo'],
  ['splash', PHONE, 'light', 'b', 'Wren'],
  ['potion', { viewport: { width: 1440, height: 900 } }, 'dark', 'a', 'Odo'],
]) {
  const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
  const relay = JSON.stringify({ url: 'ws://localhost:4390', room });
  const down = what === 'potion' ? { ...wren, play: { currentHp: 0 } } : wren;
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [odo, down], encounter: encounter(me) }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: `Sit as ${name}` }).click();
  await player.waitForTimeout(800);
  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await player.waitForTimeout(900);

  const bar = player.getByRole('region', { name: 'Your turn' });
  const press = async (label, exact = false) => {
    await bar.getByRole('button', { name: label, exact }).first().click();
    await player.waitForTimeout(500);
  };
  const told = async () => (await player.getByRole('log', { name: 'What happened' }).innerText({ timeout: 1500 }).catch(() => ''));
  const shot = (name) => player.screenshot({ path: `scratchpad/run180-${what}-${name}.png`, fullPage: options === PHONE });
  // The player's side of a contest rolls high and the goblin's low.
  await dm.evaluate(() => { let n = 0; Math.random = () => (n++ % 2 ? 0.05 : 0.9); });
  await shot('turn');

  if (what === 'grab') {
    await press(/^Knock down/);
    await press(/^Goblin/);
    await shot('aimed');
    await press('Knock down: Goblin', true);
    say(/Odo knocks Goblin down\./.test(await told()), `grab: ${await told()}`);
    say(/spent, 1 more attack/.test(await bar.innerText()), 'grab: it took one swing of the two');
    say((await bar.getByRole('button', { name: /^Knock down/ }).count()) === 0, 'grab: nobody is knocked down twice');
    await press(/^Shove back/);
    await press(/^Goblin/);
    await press('Shove back: Goblin', true);
    say(/shoves Goblin back five feet/.test(await told()), `grab: ${await told()}`);
    say(/"id":"m1"[^}]*"at":\{"x":5,"y":3\}/.test(player.frames_.join('')), 'grab: and it is a square further off');
    say((await bar.getByRole('button', { name: /Shove|Grapple|Mace/ }).count()) === 0, 'grab: and that was the last swing');
  } else if (what === 'splash') {
    say(/Wall of Ice: the DM has to lay this one out/.test(await bar.innerText()), 'splash: a wall is said to be the DM’s');
    await press(/^Acid Splash/);
    const list = bar.getByRole('group', { name: 'Targets' });
    say((await list.getByRole('button').count()) === 3, 'splash: any of the three may be first');
    await list.getByRole('button', { name: /^Goblin B/ }).click();
    say((await list.innerText()).replace(/\s+/g, ' ').trim() === 'Goblin B Goblin C', 'splash: then only the one beside it');
    await list.getByRole('button', { name: /^Goblin C/ }).click();
    await shot('aimed');
    await press(/^Cast Acid Splash/);
    say(/Goblin B — /.test(await told()) && /Goblin C — /.test(await told()), `splash: ${(await told()).replace(/\n/g, ' / ')}`);
  } else {
    await press(/^Potion of Healing/);
    await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /^Wren/ }).click();
    await shot('aimed');
    await press('Use Potion of Healing: Wren', true);
    say(/Odo gives Wren Potion of Healing: \d+ back/.test(await told()), `potion: ${await told()}`);
    say(/Action spent/.test(await bar.innerText()), 'potion: it took the action');
    const kept = await dm.evaluate(() => document.body.innerText);
    say(/gives Wren Potion of Healing/.test(kept), 'potion: the DM’s log has it');
  }
  await shot('told');
  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', '"maxHp":59', ' vs ', '"ac"'].filter((x) => heard.includes(x));
  say(leaked.length === 0, `${what}: nothing secret received ${leaked}`);
  say((await player.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${what}: nothing runs off the side`);
  say(dm.errors.length + player.errors.length === 0, `${what}: no console errors ${[...dm.errors, ...player.errors].slice(0, 2).join(' | ')}`);
  await player.context().close();
  await dm.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
