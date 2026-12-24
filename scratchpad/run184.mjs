import { chromium } from 'playwright-core';

/*
  §184. A 2024 bladelock in the Builder and on the sheet: three swings on
  Charisma, the 2024 invocation list, and the Fiend's 2024 spells.

  Serve the build first:
    npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const vex = {
  id: 'a', updatedAt: 1,
  build: {
    ruleset: '2024', raceId: 'human-2024', name: 'Vex',
    baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
    classes: [{ classId: 'warlock', level: 12, subclassId: 'fiend' }],
    classOptionIds: ['pact-of-the-blade', 'thirsting-blade', 'devouring-blade', 'eldritch-smite'],
    weapons: { mainHandId: 'longsword', magicBonus: {} },
  },
};

for (const [shot, options, theme] of [
  ['desk', { viewport: { width: 1440, height: 900 } }, 'dark'],
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'light'],
]) {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(([entry, look]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2024');
    localStorage.setItem('dnd-forge:theme:v1', look);
    localStorage.setItem('dnd-forge:roster:v1', JSON.stringify({ activeId: 'a', entries: [entry] }));
  }, [vex, theme]);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: /build a character/i }).first().click();
  await page.waitForTimeout(800);
  // §186: on a phone the readings are behind a button.
  const more = page.locator('.gbar-more-btn');
  if (await more.isVisible()) await more.click();
  await page.getByRole('button', { name: /dense page/i }).first().click();
  await page.waitForTimeout(800);
  // Every folded section open, so the text is on the page whatever the layout.
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await page.waitForTimeout(500);
  const text = await page.locator('body').innerText();
  if (process.env.LOOK) console.log(text.slice(0, 14000));
  say(/CHA modifier \(Pact of the Blade\)/.test(text), `${shot}: the longsword is on Charisma`);
  const hand = await page.locator('select').filter({ hasText: 'nothing equipped' }).innerText();
  say(/Longsword[^\n]*slashing(?! \(not)/.test(hand) && /Longbow[^\n]*not proficient/.test(hand), `${shot}: the picker knows the pact trains the blade`);
  say(/Level 12[\s\S]*Devouring Blade/.test(text), `${shot}: Devouring Blade is among the features`);
  await page.getByText('Eldritch Invocations', { exact: true }).first().scrollIntoViewIfNeeded();
  await page.getByText('Eldritch Invocations', { exact: true }).first().click();
  await page.waitForTimeout(400);
  // It shows the best three until asked for the rest.
  await page.getByRole('button', { name: /show (all|\d+ more)|more/i }).first().click();
  await page.waitForTimeout(400);
  const list = await page.locator('body').innerText();
  say(/Gift of the Depths/.test(list), `${shot}: the 2024 list is offered`);
  say(!/Sculptor of Flesh|Mire the Mind/.test(list), `${shot}: what 2024 dropped is not`);
  await page.screenshot({ path: `scratchpad/run184-${shot}-invocations.png` });
  // On a phone the views are behind the header's one button.
  if (await more.isVisible()) await more.click();
  await page.getByRole('button', { name: /^guided$/i }).first().click();
  await page.waitForTimeout(600);
  const chips = await page.locator('body').innerText();
  say(/Suggestion/.test(chips) && /Insect Plague/.test(chips) && !/Hallow/.test(chips), `${shot}: the Fiend's 2024 spells are on the sheet`);
  await page.getByText('Insect Plague').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `scratchpad/run184-${shot}-sheet.png` });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  say(wide <= 0, `${shot}: nothing runs off the side`);
  say(errors.length === 0, `${shot}: no console errors ${errors.slice(0, 2).join(' / ')}`);
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall good');
process.exit(problems.length ? 1 : 0);
