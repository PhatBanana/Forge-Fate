import { chromium } from 'playwright-core';

/*
  §167. Conditions that spells cause, in a real browser: Hold Person is saved
  against, paralyzes, asks again at the end of the bandit's turn and lets go
  with the concentration; Blindness/Deafness asks which; an ogre is told it is
  not a humanoid. And the turn order tells two dragons apart.

  Serve the build first: npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

// The dice are held low below, so every save in here fails.
const party = [{
  id: 'w', updatedAt: 1,
  build: {
    name: 'Wren', ruleset: '2014', raceId: 'human', classes: [{ classId: 'wizard', level: 17 }],
    baseScores: { str: 8, dex: 14, con: 14, int: 30, wis: 12, cha: 10 }, weapons: { magicBonus: {} },
    spellIds: ['hold-person', 'blindness-deafness', 'hypnotic-pattern'],
    preparedIds: ['hold-person', 'blindness-deafness', 'hypnotic-pattern'],
  },
}];
const foe = (id, monsterId, label, hp, initiative) => ({
  kind: 'monster', id, monsterId, label, hp, maxHp: hp, initiative, tieBreak: 0, conditions: [],
});
const encounter = {
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'w', initiative: 20, tieBreak: 0 },
    foe('m1', 'bandit', 'Bandit', 11, 15),
    foe('m2', 'ogre', 'Ogre', 59, 10),
    foe('m3', 'young-red-dragon', 'Young Red Dragon', 178, 6),
    foe('m4', 'young-red-dragon', 'Young Red Dragon 2', 178, 5),
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};

for (const theme of ['dark', 'light']) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  // Not one constant: ids are drawn from it too.
  await page.addInitScript(() => { const roll = Math.random; Math.random = () => roll() * 0.04; });
  await page.addInitScript(([t, roster]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:theme:v1', t);
    localStorage.setItem('dnd-forge:roster:v1', roster);
  }, [theme, JSON.stringify({ activeId: 'w', entries: party, encounter })]);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /start the fight/i }).first().click();
  await page.waitForTimeout(600);

  const bar = page.locator('.hud-aim-row');
  const text = async () => page.locator('body').innerText();
  const show = async (name) => {
    await page.getByRole('button', { name: `Show ${name} in the rail`, exact: true }).first().click();
    await page.waitForTimeout(300);
  };
  const cast = async (spell) => {
    await page.getByRole('button', { name: /cast a spell/i }).first().click();
    await page.locator('.hud-spell-list button', { hasText: spell }).first().click();
    await page.waitForTimeout(300);
  };

  // Two dragons, two names, neither of them cut.
  const cut = await page.locator('.strip-name').evaluateAll((els) =>
    els.filter((e) => e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  say(cut.length === 0, `${theme}: no name in the turn order is cut ${cut}`);
  const spill = await page.evaluate(() => {
    const s = document.querySelector('.init-strip');
    return s.scrollHeight - s.clientHeight;
  });
  say(spill <= 1, `${theme}: and the strip did not grow a scrollbar (${spill})`);

  await cast('Hold Person');
  say(/WIS save DC \d+ · paralyzed/.test(await bar.innerText()), `${theme}: the banner says what failing does`);
  say(/not a humanoid/.test(await bar.locator('.hud-target', { hasText: 'Ogre' }).innerText()), `${theme}: the ogre is out of its reach`);
  await page.screenshot({ path: `scratchpad/run167-arm-${theme}.png` });
  await bar.locator('.hud-target', { hasText: 'Bandit' }).click();
  await page.waitForTimeout(300);
  say(/Bandit — WIS save -?\d+ vs DC \d+: FAIL, paralyzed\./.test(await text()), `${theme}: the bandit is held`);
  await show('Bandit');
  const rail = await page.locator('.rail-held').innerText();
  say(/Hold Person: paralyzed, WIS save DC \d+ at the end of each turn\. Ends with concentration/.test(rail), `${theme}: the rail says why, and until when`);
  await page.screenshot({ path: `scratchpad/run167-held-${theme}.png` });

  // Wren's turn ends, then the bandit's: they try again.
  await page.getByRole('button', { name: /end turn/i }).first().click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /end turn/i }).first().click();
  await page.waitForTimeout(400);
  say(/WIS save -?\d+ vs DC \d+: FAIL against Hold Person/.test(await text()), `${theme}: and saves again when its turn ends`);

  // Round to Wren, who takes up something else and lets the bandit go.
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: /end turn/i }).first().click();
    await page.waitForTimeout(300);
  }
  await show('Wren');
  await cast('Hypnotic Pattern');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  say(/Bandit is no longer paralyzed — Hold Person, concentration ended/.test(await text()), `${theme}: a new concentration frees them`);

  await show('Wren');
  await cast('Blindness/Deafness');
  await bar.getByRole('button', { name: 'deafened' }).click();
  say(/· deafened/.test(await bar.innerText()), `${theme}: blinded or deafened is a choice`);
  await page.screenshot({ path: `scratchpad/run167-either-${theme}.png` });
  await bar.locator('.hud-target', { hasText: 'Ogre' }).click();
  await page.waitForTimeout(300);
  say(/Ogre — CON save -?\d+ vs DC \d+: FAIL, deafened\./.test(await text()), `${theme}: and the choice is what lands`);

  say(errors.length === 0, `${theme}: no console errors ${errors.slice(0, 2).join(' | ')}`);
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
