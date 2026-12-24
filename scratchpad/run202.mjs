import { chromium } from 'playwright-core';

/*
  §200 and §202. What a hit, a mark and an aura leave behind, in a real browser: a
  ghoul's claws paralyze, Hex adds its die to the next hit, Spirit Guardians asks who
  to spare and bites whoever starts in it, a Fireball is sculpted round a friend, and
  a dragon's Wing Attack is a save that knocks people down.

  Serve the build first: npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const hero = (id, name, classId, level, subclassId, spellIds) => ({
  id, updatedAt: 1,
  build: {
    name, ruleset: '2014', raceId: 'human', classes: [{ classId, level, ...(subclassId ? { subclassId } : {}) }],
    baseScores: { str: 10, dex: 14, con: 14, int: 16, wis: 16, cha: 16 }, weapons: { magicBonus: {} },
    spellIds, preparedIds: spellIds,
  },
});
const party = [
  hero('w', 'Wren', 'wizard', 10, 'evocation', ['fireball']),
  hero('m', 'Moss', 'warlock', 5, undefined, ['eldritch-blast', 'hex']),
  hero('a', 'Ash', 'cleric', 9, undefined, ['spirit-guardians']),
];
const pc = (id, rosterId, initiative, x, y) => ({ kind: 'character', id, rosterId, initiative, tieBreak: 0, at: { x, y } });
const foe = (id, monsterId, label, hp, initiative, x, y) => ({
  kind: 'monster', id, monsterId, label, hp, maxHp: hp, initiative, tieBreak: 0, conditions: [], at: { x, y },
});
const encounter = {
  mapSize: 'small', mapSeed: 'S', fog: false,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 18, h: 12 }], corridors: [], doors: [], traps: [] },
  combatants: [
    pc('k1', 'm', 20, 3, 3), pc('k2', 'a', 18, 9, 6), pc('k3', 'w', 16, 3, 10),
    foe('m1', 'ghoul', 'Ghoul', 200, 14, 10, 6),
    foe('m2', 'adult-red-dragon', 'Red Dragon', 256, 10, 16, 4),
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};

for (const theme of ['dark', 'light']) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  // Low dice, unless a test has put some in front. Not one constant: ids are drawn from it too.
  await page.addInitScript(() => {
    const roll = Math.random;
    window.dice = [];
    Math.random = () => (window.dice.length ? window.dice.shift() : roll() * 0.04);
  });
  await page.addInitScript(([t, roster]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    localStorage.setItem('dnd-forge:theme:v1', t);
    localStorage.setItem('dnd-forge:roster:v1', roster);
  }, [theme, JSON.stringify({ activeId: 'w', entries: party, encounter })]);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /start the fight/i }).first().click();
  await page.waitForTimeout(700);

  const bar = page.locator('.hud-aim-row');
  const text = async () => page.locator('body').innerText();
  const settle = () => page.waitForTimeout(400);
  const dice = (list) => page.evaluate((next) => { window.dice = next; }, list);
  const endTurn = async () => { await page.getByRole('button', { name: /end turn/i }).first().click(); await settle(); };
  const cast = async (spell, menu) => {
    if (menu) await page.getByRole('button', { name: menu, exact: true }).first().click();
    await page.getByRole('button', { name: /cast a spell/i }).first().click();
    await page.locator('.hud-spell-list button', { hasText: spell }).first().click();
    await settle();
  };
  const cell = (x, y) => page.locator('.dmap').first().evaluate((el, [x, y]) => {
    const at = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [at.x, at.y];
  }, [x, y]);
  const shot = (what) => page.screenshot({ path: `scratchpad/run202-${what}-${theme}.png` });
  const target = (name) => bar.locator('.hud-target', { hasText: name });

  // ---- Moss marks the ghoul, and the blast carries the die
  await cast('Hex', 'Bonus');
  say(/Mark a creature/.test(await bar.innerText()), `${theme}: Hex asks for a creature`);
  await target('Ghoul').click();
  await settle();
  await cast('Eldritch Blast', 'Action');
  await dice([0.95]);
  await target('Ghoul').click();
  await settle();
  say(/Eldritch Blast[^\n]*necrotic/.test(await text()), `${theme}: and the next hit has a necrotic die in it`);
  await shot('hex');
  await page.keyboard.press('Escape');
  await endTurn();

  // ---- Ash puts up the aura, sparing friends
  await cast('Spirit Guardians');
  say(/Choose creatures to spare/.test(await text()), `${theme}: Spirit Guardians asks who to spare`);
  await shot('spare');
  for (const friend of ['Wren', 'Moss']) if (await target(friend).count()) await target(friend).click();
  await bar.getByRole('button', { name: /^Cast Spirit Guardians/ }).click();
  await settle();
  await endTurn();

  // ---- Wren burns the ghoul with Ash beside it
  await cast('Fireball');
  await page.mouse.click(...(await cell(10, 6)));
  await settle();
  const sculpt = bar.getByRole('group', { name: 'Sculpt Spells' });
  say(await sculpt.count() === 1, `${theme}: a Fireball can be sculpted`);
  await sculpt.getByRole('button', { name: 'Spare Ash' }).click();
  await shot('sculpt');
  await bar.getByRole('button', { name: /^Resolve on/ }).click();
  await settle();
  const burnt = await text();
  say(/Ash — automatically saves, no damage \(Sculpt Spells\)/.test(burnt), `${theme}: and Ash is untouched`);
  say(/Ghoul — DEX save[^\n]*takes \d+/.test(burnt), `${theme}: and the ghoul is not`);
  await endTurn();

  // ---- the ghoul starts in the aura, then paralyzes the cleric
  say(/Ghoul[^\n]*Spirit Guardians|Spirit Guardians[^\n]*Ghoul/.test(await text()), `${theme}: the ghoul starts its turn in the aura`);
  const menu = page.locator('.rail-monster .cmd-menu');
  await menu.getByRole('button', { name: /^Attack/ }).click();
  await menu.getByRole('button', { name: /^Claws/ }).first().click();
  await settle();
  // A crit, four dice, and a concentration save good enough: the claws are what end it.
  await dice([0.95, 0.1, 0.1, 0.1, 0.1, 0.9]);
  await target('Ash').click();
  await settle();
  say(/Ash — CON save -?\d+ vs DC 10: FAIL, paralyzed\./.test(await text()), `${theme}: its claws paralyze`);
  await shot('claws');
  say(/Ash loses concentration on Spirit Guardians/.test(await text()), `${theme}: which ends the aura`);
  await endTurn();

  // ---- a legendary save
  await page.getByRole('button', { name: /^Wing Attack/ }).first().click();
  await settle();
  say(/DEX save DC 22[^\n]*prone/.test(await bar.innerText()), `${theme}: Wing Attack is in hand - ${(await bar.innerText()).split('\n')[0]}`);
  await shot('wing');

  say(errors.length === 0, `${theme}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await page.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
