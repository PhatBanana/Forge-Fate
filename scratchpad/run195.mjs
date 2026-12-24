import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

/*
  §195. A long spell list on a phone, over a real relay: a level 9 wizard finds
  a fireball among dozens by typing, a warlock reads what the pact has left, a
  caster with three spells gets the row they had, and a keyboard does it all.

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

// Every 2014 spell up to 5th level that a class can learn, so the list is as long as they come.
const book = readFileSync(new URL('../src/data/spells.ts', import.meta.url), 'utf8');
const spellsOf = (classId) =>
  [...book.matchAll(/id: '([^']+)', name: (?:'[^']*'|"[^"]*"), level: (\d),[^\n]*\n\s*classes: ([^\n]*)/g)]
    .filter(([, , level, classes]) => Number(level) <= 5 && (classes.includes(classId) || classes.includes('ARCANE')))
    .map(([, id]) => id);

const hero = (name, classes, spellIds, play) => ({
  id: 'b', updatedAt: 1, ...(play ? { play } : {}),
  build: {
    name, ruleset: '2014', raceId: 'human', classes, spellIds, preparedIds: spellIds,
    baseScores: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 16 }, weapons: { magicBonus: {} },
  },
});
const other = { id: 'a', updatedAt: 1, build: { name: 'Odo', ruleset: '2014', raceId: 'human', classes: [{ classId: 'fighter', level: 5 }], baseScores: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 } } };
const foe = (id, label, initiative, at) => ({ kind: 'monster', id, monsterId: 'goblin', label, hp: 40, maxHp: 40, initiative, tieBreak: 0, conditions: [], at });
const encounter = {
  mapSize: 'small', mapSeed: 'S', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 10, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 12, tieBreak: 0, at: { x: 3, y: 3 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 20, tieBreak: 0, at: { x: 3, y: 6 } },
    foe('m1', 'Goblin', 15, { x: 4, y: 3 }),
    foe('m2', 'Goblin B', 10, { x: 8, y: 5 }),
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};

const open = async (options, store) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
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
/** A DM and one player sat down, with the fight begun on the player's turn. */
const sit = async (device, theme, character) => {
  const room = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
  const relay = JSON.stringify({ url: RELAY, room });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': 'dark',
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [other, character], encounter }),
  });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const player = await open(device, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
  const start = player.getByRole('button', { name: /take a seat/i }).first();
  if (await start.count()) await start.click();
  await player.getByRole('button', { name: `Sit as ${character.build.name}` }).click();
  await player.waitForTimeout(800);
  await dm.getByRole('button', { name: /start the fight/i }).first().click();
  await player.waitForTimeout(1200);
  const bar = player.getByRole('region', { name: 'Your turn' });
  const spells = bar.getByRole('group', { name: 'Spells', exact: true });
  const done = async (who) => {
    say((await player.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${who}: nothing runs off the side`);
    const errors = [...dm.errors, ...player.errors];
    say(errors.length === 0, `${who}: no console errors ${errors.slice(0, 2).join(' | ')}`);
    await player.context().close();
    await dm.context().close();
  };
  return { dm, player, bar, spells, done };
};
const headings = (spells) => spells.locator('h4').evaluateAll((all) => all.map((h) => h.textContent.trim()));
const box = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; });
const small = (spells) => spells.locator('button, input').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height).filter((h) => h < 40).length);
const dockAt = (player) => player.locator('.seat-dock').evaluate((el) => getComputedStyle(el).position);

// ---- a level 9 wizard on a phone, in the dark
{
  const wizard = hero('Wren', [{ classId: 'wizard', level: 9 }], spellsOf('wizard'), { slotsSpent: [1, 3, 0, 0, 0, 0, 0, 0, 0] });
  const { player, bar, spells, done } = await sit(PHONE, 'dark', wizard);
  const search = player.getByRole('searchbox', { name: 'Search spells' });
  const count = await spells.locator('.seat-spell-scroll button').count();
  say(count >= 24, `wizard: ${count} spells listed`);
  const heads = await headings(spells);
  say(heads[0] === 'Cantrips' && heads.includes('Level 1 3 slots left') && heads.includes('Level 2 no slots left'), `wizard: by level, with what is left - ${heads.join(', ')}`);
  say((await small(spells)) === 0, 'wizard: nothing to touch is under 40px');
  const dock = await box(player.locator('.seat-dock'));
  const map = await box(player.locator('.seat-board'));
  say(map.top >= 0 && dock.top - map.top >= 320, `wizard: ${Math.round(dock.top - map.top)}px of map above the turn`);
  say((await box(spells.locator('.seat-spell-scroll'))).height <= 200, 'wizard: the list keeps to its box');
  await player.screenshot({ path: 'scratchpad/run195-phone-long.png' });

  await spells.locator('.seat-spell-scroll').evaluate((el) => (el.scrollTop = 260));
  await player.screenshot({ path: 'scratchpad/run195-phone-scrolled.png' });
  await spells.locator('.seat-spell-scroll').evaluate((el) => (el.scrollTop = 0));

  await search.tap();
  await player.waitForTimeout(300);
  say((await dockAt(player)) === 'static', 'wizard: the turn lets go for the keyboard');
  // A software keyboard takes the bottom 340px or so.
  let at = await box(search);
  say(at.top >= 0 && at.bottom <= 300, `wizard: and the search box stays in sight, at ${Math.round(at.top)}`);
  await search.pressSequentially('fire', { delay: 40 });
  await player.waitForTimeout(300);
  at = await box(search);
  const results = await box(spells.locator('.seat-spell-scroll'));
  say(at.top >= 0 && at.bottom <= 300 && results.bottom <= 504, `wizard: typed into, box at ${Math.round(at.top)}, results to ${Math.round(results.bottom)}`);
  const names = await spells.locator('.seat-spell-scroll button').allInnerTexts();
  say(names.length >= 2 && names.every((n) => /fire/i.test(n)), `wizard: only those - ${names.map((n) => n.split('\n')[0]).join(', ')}`);
  say(await spells.locator('.seat-spell-scroll').evaluate((el) => el.scrollHeight <= el.clientHeight + 1), 'wizard: all of them shown');
  await player.screenshot({ path: 'scratchpad/run195-phone-filtered.png' });

  await bar.getByRole('button', { name: 'Clear search' }).tap();
  await player.waitForTimeout(300);
  say((await search.inputValue()) === '' && (await search.evaluate((el) => el === document.activeElement)), 'wizard: cleared, still typing');
  await search.pressSequentially('zzz');
  say(await bar.getByText('No spell by that name.').isVisible(), 'wizard: nothing found is said');
  await search.fill('');
  await search.pressSequentially('missile');
  await search.evaluate((el) => el.blur());
  await player.waitForTimeout(400);
  say((await dockAt(player)) === 'fixed' && (await search.inputValue()) === 'missile', 'wizard: keyboard away, the turn is pinned again');
  await search.tap();
  await player.waitForTimeout(300);
  await spells.getByRole('button', { name: /Magic Missile/ }).tap();
  await player.waitForTimeout(600);
  say(/aim all 3/.test(await bar.innerText()), 'wizard: one tap on a result takes it up');
  say((await dockAt(player)) === 'fixed', 'wizard: and the turn is pinned');
  const back = await box(player.locator('.seat-board'));
  say(back.top >= -2 && back.top < 200, `wizard: with the map back on screen, at ${Math.round(back.top)}`);
  await player.screenshot({ path: 'scratchpad/run195-phone-taken.png' });
  await bar.getByRole('button', { name: 'Never mind' }).tap();
  say((await search.inputValue()) === '', 'wizard: and a fresh search after');

  await player.setViewportSize({ width: 320, height: 640 });
  await player.waitForTimeout(400);
  say((await player.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'wizard: fits the narrowest phone');
  await player.setViewportSize({ width: 844, height: 390 });
  await player.locator('.seat-board').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await player.waitForTimeout(400);
  const side = await box(spells.locator('.seat-spell-scroll'));
  say(side.height >= 100 && (await box(player.locator('.seat-dock'))).height <= 390, `wizard: on its side the list is ${Math.round(side.height)}px beside the map`);
  await player.screenshot({ path: 'scratchpad/run195-phone-side.png' });
  await done('wizard');
}

// ---- a sorcerer and warlock, in the light
{
  const both = hero('Vex', [{ classId: 'sorcerer', level: 3 }, { classId: 'warlock', level: 5 }], [...new Set([...spellsOf('sorcerer'), ...spellsOf('warlock')])]);
  const { player, spells, done } = await sit(PHONE, 'light', both);
  const heads = await headings(spells);
  say(heads.includes('Level 1 4 slots + 2 pact left') && heads.includes('Level 3 2 pact slots left'), `warlock: ${heads.join(', ')}`);
  say((await small(spells)) === 0, 'warlock: nothing to touch is under 40px');
  await player.screenshot({ path: 'scratchpad/run195-phone-pact.png' });
  await done('warlock');
}

// ---- three spells: nothing heavier than the row it was
{
  const few = hero('Pip', [{ classId: 'wizard', level: 3 }], ['fire-bolt', 'ray-of-frost', 'magic-missile']);
  const { player, spells, done } = await sit(PHONE, 'light', few);
  say((await player.getByRole('searchbox').count()) === 0, 'few: no search');
  const heads = await headings(spells);
  say(heads.join() === 'Cantrips,Level 1 4 slots left', `few: ${heads.join(', ')}`);
  say((await box(spells)).height <= 52, `few: one row, ${Math.round((await box(spells)).height)}px`);
  say((await small(spells)) === 0, 'few: nothing to touch is under 40px');
  await player.screenshot({ path: 'scratchpad/run195-phone-few.png' });
  await done('few');
}

// ---- a desktop, by keyboard alone
{
  const wizard = hero('Wren', [{ classId: 'wizard', level: 9 }], spellsOf('wizard'));
  const { player, bar, spells, done } = await sit({ viewport: { width: 1440, height: 900 } }, 'light', wizard);
  const search = player.getByRole('searchbox', { name: 'Search spells' });
  await search.focus();
  const before = await player.evaluate(() => scrollY);
  await player.keyboard.type('fireball');
  say((await player.evaluate(() => scrollY)) === before, 'desktop: typing moves no page');
  await player.screenshot({ path: 'scratchpad/run195-desktop-filtered.png' });
  await player.keyboard.press('Tab'); // the cross
  await player.keyboard.press('Tab');
  say(/Fireball/.test(await player.evaluate(() => document.activeElement.innerText)), 'desktop: Tab reaches the result');
  await player.keyboard.press('Enter');
  await player.waitForTimeout(500);
  say(/where\?/.test(await bar.innerText()), 'desktop: Enter takes it up');
  await bar.getByRole('button', { name: 'Never mind' }).press('Enter');
  say((await spells.getByRole('group', { name: 'Level 3 3 slots left' }).count()) === 1, 'desktop: each level is a named group');
  await player.screenshot({ path: 'scratchpad/run195-desktop-long.png' });
  await done('desktop');
}

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
