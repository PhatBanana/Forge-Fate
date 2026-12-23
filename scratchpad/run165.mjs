import { chromium } from 'playwright-core';

/*
  §165. The 2024 spell list, in a real browser: the same Cleric under each
  edition is offered that edition's Cure Wounds, with that SRD's words under it.

  Serve the build first: npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

for (const [theme, edition] of [['dark', '2024'], ['light', '2024'], ['dark', '2014']]) {
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  /* A saved Cleric, seeded rather than walked through the guided flow: every
     field left out is one `hydrateBuild` fills. */
  await page.addInitScript(([t, ruleset]) => {
    localStorage.setItem('dnd-forge:theme:v1', t);
    localStorage.setItem('dnd-forge:roster:v1', JSON.stringify({
      activeId: 'c1',
      entries: [{ id: 'c1', updatedAt: 1, build: {
        name: 'Wren', ruleset, raceId: 'dwarf-hill', classes: [{ classId: 'cleric', level: 5 }],
        baseScores: { str: 10, dex: 12, con: 14, int: 8, wis: 16, cha: 10 },
      } }],
    }));
  }, [theme, edition]);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /build a character/i }).click();
  await page.waitForTimeout(700);
  await page.locator('.gbar-views button', { hasText: /dense page/i }).click();
  await page.waitForTimeout(600);
  if (!(await page.getByPlaceholder(/search every spell/i).count())) {
    await page.locator('button, summary').filter({ hasText: /^\W*Spells/ }).first().click();
    await page.waitForTimeout(400);
  }
  await page.getByPlaceholder(/search every spell/i).fill('cure wounds');
  await page.waitForTimeout(400);
  const card = page.locator('details.suggestion', { hasText: 'Cure Wounds' }).last();
  await card.locator('summary').first().click();
  await card.getByText(/full description/i).first().click();
  await page.waitForTimeout(900);
  const text = await card.innerText();
  say(new RegExp(edition === '2024' ? '2d8 \\+ modifier' : '1d8 \\+ modifier').test(text), `${edition} ${theme}: heals its edition's dice`);
  say((edition === '2024' ? /healing increases by 2d8/ : /healing increases by 1d8/).test(text), `${edition} ${theme}: quotes its edition's SRD`);
  await card.screenshot({ path: `scratchpad/run165-${edition}-${theme}.png` });
  if (edition === '2024') {
    await page.getByPlaceholder(/search every spell/i).fill('starry');
    await page.waitForTimeout(300);
    say(await page.locator('details.suggestion', { hasText: 'Starry Wisp' }).count() === 0, `${edition} ${theme}: a Cleric is not offered a Druid's new cantrip`);
  }
  say(errors.length === 0, `${edition} ${theme}: no console errors ${errors.slice(0, 2).join(' | ')}`);
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
