import { chromium } from 'playwright-core';

/*
  §166. Spells that resolve, in a real browser: a Wizard's Fireball is put on
  the ground, catches who is standing there and rolls their saves; Scorching
  Ray goes one ray at a time; a heal lands on an ally; a dragon breathes back.

  Serve the build first: npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const person = (id, name, build) => ({ id, updatedAt: 1, build: { name, ruleset: '2014', raceId: 'human', ...build } });
const party = [
  person('w', 'Wren', {
    classes: [{ classId: 'wizard', level: 9 }],
    baseScores: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
    weapons: { magicBonus: {} },
    spellIds: ['fire-bolt', 'fireball', 'scorching-ray', 'magic-missile'],
    preparedIds: ['fireball', 'scorching-ray', 'magic-missile'],
  }),
  person('c', 'Odo', {
    classes: [{ classId: 'cleric', level: 5 }],
    baseScores: { str: 12, dex: 10, con: 14, int: 8, wis: 16, cha: 10 },
    weapons: { magicBonus: {} },
    spellIds: ['cure-wounds'],
  }),
];
const foe = (id, monsterId, label, hp, initiative) => ({
  kind: 'monster', id, monsterId, label, hp, maxHp: hp, initiative, tieBreak: 0, conditions: [],
});
const encounter = {
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'w', initiative: 20, tieBreak: 0 },
    { kind: 'character', id: 'k2', rosterId: 'c', initiative: 18, tieBreak: 0 },
    foe('m1', 'ogre', 'Ogre', 59, 10),
    foe('m2', 'young-red-dragon', 'Young Red Dragon', 178, 5),
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};

for (const theme of ['dark', 'light']) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(([t, roster]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:theme:v1', t);
    localStorage.setItem('dnd-forge:roster:v1', roster);
  }, [theme, JSON.stringify({ activeId: 'w', entries: party, encounter })]);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await page.waitForTimeout(1200);
  await page.locator('.btl-bar').getByRole('button', { name: 'Field' }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /put everyone on the map/i }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /start the fight/i }).first().click();
  // §186: it opens on the fight, and this one is spread over the map.
  await page.getByRole('button', { name: 'Fit the whole map' }).click();
  await page.waitForTimeout(600);

  const bar = page.locator('.hud-aim-row');
  const cast = async (spell) => {
    await page.getByRole('button', { name: /cast a spell/i }).first().click();
    await page.locator('.hud-spell-list button', { hasText: spell }).first().click();
    await page.waitForTimeout(300);
  };
  const log = async () => (await page.locator('body').innerText());

  // Fireball: an area, so nothing is chosen until it is put down.
  await cast('Fireball');
  say(/DEX save DC 15 · 8d6 fire/.test(await bar.innerText()), `${theme}: the banner reads the save and the dice`);
  say(await bar.getByRole('button', { name: /^Resolve on 0/ }).isDisabled(), `${theme}: nothing to resolve yet`);
  await page.screenshot({ path: `scratchpad/run166-arm-${theme}.png` });
  // The middle of the map is solid rock: put down, and nobody is in it.
  const map = await page.locator('.dmap, canvas').first().boundingBox();
  await page.mouse.click(map.x + map.width / 2, map.y + map.height / 2);
  await page.waitForTimeout(300);
  const picked = async () => bar.locator('.hud-target[aria-pressed=true] b').allInnerTexts();
  say((await picked()).length === 0, `${theme}: nobody is caught by an empty square`);
  // On the ogre: a click on somebody is a click on their ground.
  await page.locator('.dmap-token.monster').first().click();
  await page.waitForTimeout(300);
  say((await picked()).join() === 'Ogre', `${theme}: put down on the ogre, it catches the ogre: ${await picked()}`);
  await page.screenshot({ path: `scratchpad/run166-placed-${theme}.png` });
  // Whoever it caught, make it exactly the two monsters.
  for (const [name, want] of [['Wren', 'false'], ['Odo', 'false'], ['Ogre', 'true'], ['Young Red Dragon', 'true']]) {
    const chip = bar.locator('.hud-target', { hasText: name }).first();
    if ((await chip.count()) && (await chip.getAttribute('aria-pressed')) !== want) await chip.click();
  }
  await bar.getByRole('button', { name: /^Resolve on 2/ }).click();
  await page.waitForTimeout(500);
  const after = await log();
  say(/Wren — Fireball: \d+ fire\./.test(after), `${theme}: the damage is rolled once`);
  say(/Ogre — DEX save -?\d+ vs DC 15: (pass|FAIL), takes \d+\./.test(after), `${theme}: the ogre saved for itself`);
  say(/Young Red Dragon — .*no damage.*immune to fire/.test(after), `${theme}: the dragon does not mind fire`);
  await page.screenshot({ path: `scratchpad/run166-after-${theme}.png` });

  // Rays, one at a time, then the rest together.
  await cast('Scorching Ray');
  say(/Scorching Ray ×3/.test(await bar.innerText()), `${theme}: three rays in hand`);
  await bar.locator('.hud-target', { hasText: 'Ogre' }).click();
  await page.waitForTimeout(300);
  say(/Scorching Ray ×2/.test(await bar.innerText()), `${theme}: one loosed, two left`);
  await page.screenshot({ path: `scratchpad/run166-rays-${theme}.png` });
  await bar.getByRole('button', { name: /all 2 at one/i }).click();
  await bar.locator('.hud-target', { hasText: 'Young Red Dragon' }).click();
  await page.waitForTimeout(300);
  say((await bar.count()) === 0, `${theme}: and the hand is empty`);

  // Darts simply land. Upcast, so there are four of them.
  await page.getByRole('button', { name: /cast a spell/i }).first().click();
  await page.getByRole('button', { name: /^L2 / }).click();
  await page.locator('.hud-spell-list button', { hasText: 'Magic Missile' }).click();
  say(/Magic Missile ×4 · 1d4\+1 force/.test(await bar.innerText()), `${theme}: a second-level slot is four darts`);
  await bar.locator('.hud-target', { hasText: 'Ogre' }).click();
  await page.waitForTimeout(300);
  say(/Ogre — takes [2-5]\./.test(await log()), `${theme}: a dart lands without a roll`);
  await page.keyboard.press('Escape');

  // The dragon breathes: a cone from its own square.
  await page.getByRole('button', { name: /show young red dragon in the rail/i }).first().click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /^Abilities/ }).first().click();
  await page.getByRole('button', { name: /^Fire Breath/ }).first().click();
  await page.waitForTimeout(300);
  say(/DEX save DC 17 · 16d6 fire/.test(await bar.innerText()), `${theme}: a breath is a cast too`);
  // Its cone starts at its own square, so one click points it.
  const box = await page.locator('.dmap, canvas').first().boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `scratchpad/run166-breath-${theme}.png` });
  say(!/Young Red Dragon/.test((await picked()).join()), `${theme}: it does not breathe on itself`);
  const over = await page.evaluate(() => {
    const a = document.querySelector('.btl-tail').getBoundingClientRect();
    const b = document.querySelector('.hud-aim-row').getBoundingClientRect();
    return a.bottom > b.top;
  });
  say(!over, `${theme}: the log does not cover the row of targets`);
  await bar.locator('.hud-target', { hasText: 'Odo' }).click();
  await bar.getByRole('button', { name: /^Resolve on 1/ }).click();
  await page.waitForTimeout(400);
  say(/Odo — DEX save \d+ vs DC 17/.test(await log()), `${theme}: and Odo rolls against it`);

  // And Odo mends himself: one target, one click.
  await page.getByRole('button', { name: /show odo in the rail/i }).first().click();
  await page.waitForTimeout(300);
  await cast('Cure Wounds');
  await page.screenshot({ path: `scratchpad/run166-heal-${theme}.png` });
  await bar.locator('.hud-target', { hasText: 'Odo' }).click();
  await page.waitForTimeout(300);
  say(/Odo — Cure Wounds: \d+ back to Odo\./.test(await log()), `${theme}: the heal lands`);

  say(errors.length === 0, `${theme}: no console errors ${errors.slice(0, 2).join(' | ')}`);
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
