import { chromium } from 'playwright-core';

/*
  §164. The 2024 bestiary, in a real browser: a 2024 table is offered the 5.2
  stat blocks, adds one, reads its block and its choice of rounds; a 2014 table
  still gets the 5.1 ones.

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
  await page.addInitScript((t) => localStorage.setItem('dnd-forge:theme:v1', t), theme);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /use these rules/i }).nth(edition === '2024' ? 1 : 0).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /show me an example/i }).first().click();
  await page.waitForTimeout(900);
  await page.locator('.gbar-home').first().click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await page.waitForTimeout(1000);
  await page.locator('.btl-bar').getByRole('button', { name: 'Fighters' }).click();
  await page.waitForTimeout(500);
  const count = edition === '2024' ? /341 stat blocks from SRD 5\.2/ : /334 stat blocks from SRD 5\.1/;
  say(await page.getByText(count).count() === 1, `${edition} ${theme}: the panel names its source`);
  await page.getByLabel(/search the bestiary/i).fill(edition === '2024' ? 'scout' : 'goblin');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `scratchpad/s164-list-${edition}-${theme}.png` });
  await page.locator('.mon-list li').first().getByRole('button', { name: 'Add' }).click();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.locator('.btl-bar').getByRole('button', { name: 'Order' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `scratchpad/s164-order-${edition}-${theme}.png` });
  say(errors.length === 0, `${edition} ${theme}: no console errors ${errors.slice(0, 2).join(' | ')}`);
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
