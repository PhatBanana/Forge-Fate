import { chromium } from 'playwright-core';

/*
  §186. The flow of a fight: a phone's turn on one screen, the DM's board opened
  on the fight with its controls beside it, spent commands dimmed, the log clear
  of an open drawer. Then the desk bar and "Next choice" in the Builder.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });


const base = { ruleset: '2024', raceId: 'human', baseScores: { str: 16, dex: 10, con: 14, int: 8, wis: 12, cha: 16 }, weapons: { magicBonus: {} } };
const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
// +20 on the sword, so a hit is as good as certain and the probe is about what follows it.
const blade = { mainHandId: 'longsword', magicBonus: { longsword: 20 } };
const warlock = (name) => ({ ...base, name, defenses, weapons: blade, classes: [{ classId: 'warlock', level: 9 }], classOptionIds: ['pact-of-the-blade', 'thirsting-blade', 'eldritch-smite', 'lifedrinker'] });
const wren = { id: 'a', updatedAt: 1, build: warlock('Wren') };
const odo = { id: 'b', updatedAt: 1, build: warlock('Odo') };
const ash = { id: 'c', updatedAt: 1, build: { ...base, name: 'Ash', defenses, classes: [{ classId: 'barbarian', level: 5 }] } };
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }, { id: 2, x: 24, y: 18, w: 8, h: 6 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 12, tieBreak: 0, at: { x: 4, y: 4 } },
    { kind: 'character', id: 'k3', rosterId: 'c', initiative: 2, tieBreak: 0, at: { x: 7, y: 7 } },
    { kind: 'monster', id: 'm1', monsterId: 'goblin', label: 'Goblin', hp: 400, maxHp: 400, initiative: 5, tieBreak: 0, conditions: [], at: { x: 4, y: 3 } },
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
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};


// A whole play state, as storage keeps it, with a rage already on.
const raging = { currentHp: null, tempHp: 0, hitDiceSpent: {}, slotsSpent: [], pactSpent: 0, resourcesSpent: {}, ammoSpent: {}, conditions: [], exhaustion: 0, deathSaves: { successes: 0, failures: 0 }, rage: { rounds: 100, fresh: true }, turn: { action: false, bonusAction: false, reaction: false, moved: 0, dashes: 0 } };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const relay = JSON.stringify({ url: 'ws://localhost:4390', room });
const dm = await open({ viewport: { width: 1440, height: 900 } }, {
  'dnd-forge:theme:v1': 'dark',
  'dnd-forge:relay:v1': relay,
  'dnd-forge:roster:v1': JSON.stringify({ activeId: 'c', entries: [wren, odo, { ...ash, play: raging }], encounter }),
});
await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
await dm.waitForTimeout(1500);

/** A character's play, as the DM's device last told the table. */
const kept = (id) => {
  const state = player.frames_.filter((f) => f.startsWith('{"kind":"state"')).at(-1);
  return JSON.parse(state).roster.entries.find((e) => e.id === id).play;
};
const sit = async (options, theme, name) => {
  const page = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = page.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await page.getByRole('button', { name: `Sit as ${name}` }).click();
  await page.waitForTimeout(800);
  return page;
};
const player = await sit(PHONE, 'dark', 'Wren');
const other = await sit({ viewport: { width: 1200, height: 900 } }, 'light', 'Odo');
await dm.getByRole('button', { name: /start the fight/i }).first().click();
await player.waitForTimeout(900);
const bar = player.getByRole('region', { name: 'Your turn' });
const press = async (label, exact = false) => {
  await bar.getByRole('button', { name: label, exact }).first().click();
  await player.waitForTimeout(500);
};
const told = async () => (await player.getByRole('log', { name: 'What happened' }).innerText({ timeout: 1500 }).catch(() => ''));


const logText = () => dm.evaluate(() => document.body.innerText);
const endTurn = async () => { await dm.getByRole('button', { name: /next turn|end turn/i }).first().click(); await dm.waitForTimeout(700); };

const foe = () => { const s = JSON.parse(player.frames_.filter((f) => f.startsWith('{"kind":"state"')).at(-1)); return JSON.stringify(s).includes('prone'); };
const swing = async () => {
  await press(/^Longsword/);
  await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /^Goblin/ }).click();
  await press(/^Attack with Longsword/);
};

const box = (page, sel) => page.locator(sel).first().boundingBox();
const apart = (a, b) => a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;

// ---- the phone
await player.waitForTimeout(400);
await player.screenshot({ path: 'scratchpad/run186-phone-turn.png' });
const H = 844;
for (const name of ['Longsword', 'End turn', 'Dash']) {
  const at = await bar.getByRole('button', { name, exact: false }).first().boundingBox();
  say(at.y >= 0 && at.y + at.height <= H, `phone: ${name} is on the screen at ${Math.round(at.y)}`);
}
const token = await player.locator('.dmap-token').first().boundingBox();
const dock = await box(player, '.seat-dock');
say(token.y > 0 && token.y < dock.y, `phone: and so is the map, above a turn ${Math.round(dock.height)} tall`);
say(/\d+ ft left/.test(await bar.innerText()), 'phone: with the feet left');
await press(/^Longsword/);
await bar.getByRole('group', { name: 'Targets' }).getByRole('button', { name: /^Goblin/ }).click();
await player.screenshot({ path: 'scratchpad/run186-phone-aim.png' });
await press(/^Attack with Longsword/);
await player.screenshot({ path: 'scratchpad/run186-phone-hit.png' });
const added = await bar.getByRole('group', { name: 'You hit' }).getByRole('button').count();
if (!added && /miss/i.test(await player.locator('body').innerText())) console.log('  --  a natural 1: nothing to add this time, run it again');
else say(added >= 2, 'phone: what the hit can add is set apart');
say(await player.locator('.talk details').first().evaluate((d) => !d.open), 'phone: an empty chat is one line');
await other.screenshot({ path: 'scratchpad/run186-desktop-seat.png' });

// ---- what the second opinion found
const attack = bar.getByRole('button', { name: /^Longsword/ }).first();
await attack.focus();
await player.keyboard.press('Enter');
await player.waitForTimeout(400);
say(await player.evaluate(() => !!document.activeElement.closest('.seat-turn')), 'phone: the keyboard is still in the turn after a choice');
await bar.getByRole('button', { name: 'Never mind' }).click();
await player.setViewportSize({ width: 844, height: 390 });
await player.waitForTimeout(500);
await player.locator('.seat-board').evaluate((el) => el.scrollIntoView({ block: 'start' }));
await player.waitForTimeout(300);
say(apart(await box(player, '.seat-dock'), await box(player, '.seat-board')), 'phone on its side: the turn is beside the map');
await player.screenshot({ path: 'scratchpad/run186-phone-side.png' });
await player.setViewportSize({ width: 390, height: 844 });
const mine = player.locator('.pcard-turn');
say(await mine.getByRole('button', { name: 'Action', exact: true }).isDisabled() && !(await mine.getByRole('button', { name: 'New turn' }).count()), 'phone: a spent action cannot be taken back');

// ---- the DM's board
const view = await box(dm, '.btl-view');
say(apart(view, await box(dm, '.map-stage')), 'dm: the view controls are off the board');
const zoom = parseFloat(await dm.locator('.hud-zoom-n').innerText());
say(zoom > 1.5, `dm: it opened on the fight, at ${zoom}x`);
const stage = await box(dm, '.map-stage');
const tokens = await dm.locator('.dmap-token').all();
let seen = 0;
for (const t of tokens) { const b = await t.boundingBox(); if (b && b.x >= stage.x && b.y >= 62 && b.x + b.width <= stage.x + stage.width && b.y + b.height <= 846) seen++; }
say(seen === 4, `dm: all four are clear of the strip and the bar (${seen})`);
await dm.screenshot({ path: 'scratchpad/run186-dm-open.png' });
await endTurn();
await dm.getByRole('button', { name: /^Attack/ }).first().click();
await dm.getByRole('button', { name: 'vs…' }).first().click();
await dm.locator('button').filter({ hasText: /^Goblin/ }).last().click();
await dm.waitForTimeout(600);
say(await dm.locator('.cmd-hit').count() === 1, 'dm: the hit strip is up');
say(await dm.locator('.cmd-item.is-spent').count() >= 4 && !(await dm.locator('.cmd-item', { hasText: /^Attack/ }).first().getAttribute('class')).includes('is-spent'), 'dm: Dash and the rest are dim, the second swing is not');
await dm.screenshot({ path: 'scratchpad/run186-dm-spent.png' });
await dm.getByRole('button', { name: /^areas/i }).first().click();
await dm.waitForTimeout(400);
say(apart(await box(dm, '.btl-tail'), await box(dm, '.btl-drawer')), 'dm: the log is clear of the drawer');
say(apart(await box(dm, '.btl-tail'), await box(dm, '.btl-right')), 'dm: and of the cockpit');
say(apart(await box(dm, '.hud-hint'), await box(dm, '.btl-drawer')), 'dm: so is the hint');
await dm.screenshot({ path: 'scratchpad/run186-dm-drawer.png' });
await dm.keyboard.press('Escape');
await endTurn();
await dm.waitForTimeout(500);
await dm.screenshot({ path: 'scratchpad/run186-dm-monster.png' });
for (const v of ['3D view']) {
  const b = dm.getByRole('button', { name: v });
  if (!(await b.count())) continue;
  await b.click();
  await dm.waitForTimeout(1500);
  await dm.screenshot({ path: `scratchpad/run186-dm-${v.split(' ')[0].toLowerCase()}.png` });
}
await dm.setViewportSize({ width: 820, height: 1180 });
await dm.getByRole('button', { name: 'Plan view' }).click();
await dm.waitForTimeout(500);
say(apart(await box(dm, '.dmap'), await box(dm, '.btl-right')), 'tablet: the board is above the cockpit');
say(await dm.locator('.btl-bar .btl-cmd').evaluateAll((all) => all.every((b) => b.scrollWidth <= b.clientWidth + 1)), 'tablet: every word on the bar is whole');
await dm.screenshot({ path: 'scratchpad/run186-dm-tablet.png' });

// ---- the Builder on a phone
const desk = await open(PHONE, { 'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [wren] }) });
await desk.getByRole('button', { name: /^builder|build|character/i }).first().click();
await desk.waitForTimeout(800);
await desk.screenshot({ path: 'scratchpad/run186-builder-guided.png' });
await desk.locator('.gbar-more-btn').click();
await desk.screenshot({ path: 'scratchpad/run186-builder-menu.png' });
await desk.setViewportSize({ width: 320, height: 640 });
const menu = await box(desk, '.gbar-more-body');
say(menu.x >= 0 && menu.x + menu.width <= 320, `builder: at 320 the menu is on the screen (${Math.round(menu.x)} to ${Math.round(menu.x + menu.width)})`);
await desk.setViewportSize({ width: 390, height: 844 });
await desk.getByRole('button', { name: 'Dense page' }).click();
await desk.waitForTimeout(400);
if (await desk.locator('.gbar-more.is-open').count()) await desk.keyboard.press('Escape');
for (let i = 0; i < 3; i++) await desk.getByRole('button', { name: 'Next choice' }).click();
await desk.waitForTimeout(400);
await desk.screenshot({ path: 'scratchpad/run186-builder-next.png' });
const top = (await box(desk, '.gbar')).height + (await box(desk, '.flow-pending')).height;
say(top <= 130, `builder: the bar and the sections take ${Math.round(top)} of 844`);

for (const [who, p] of [['phone', player], ['desktop', other], ['dm', dm], ['builder', desk]]) {
  say((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${who}: nothing runs off the side`);
}
const errors = [dm, player, other, desk].flatMap((p) => p.errors);
say(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
