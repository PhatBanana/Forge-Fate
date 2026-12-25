import { chromium } from 'playwright-core';

/*
  §221. Somebody who has never opened the app sets up the first game, walks to
  the steps and takes the party down. Then the same guide on paper.

  Serve the build first: npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

for (const [device, options, theme, rules] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark', 1],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light', 0],
]) {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((t) => localStorage.setItem('dnd-forge:theme:v1', t), theme);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const shot = (what, more) => page.screenshot({ path: `scratchpad/run221-${device}-${what}.png`, ...more });

  await page.getByRole('button', { name: /use these rules/i }).nth(rules).click();
  await shot('start');
  await page.getByRole('button', { name: 'Show me the game' }).click();
  const set = page.getByRole('button', { name: 'Set the table' });
  await page.locator('button:enabled', { hasText: 'Set the table' }).waitFor();
  await shot('guide');
  await shot('guide-all', { fullPage: true });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  say(wide <= 0, `${device}: nothing runs off the side (${wide})`);
  const tall = (await set.boundingBox()).height;
  say(device !== 'phone' || Math.round(tall) >= 40, `${device}: the button is ${Math.round(tall)} px high`);
  if (device === 'desktop') {
    await page.emulateMedia({ media: 'print' });
    say(!(await set.isVisible()) && (await page.locator('.first-game-part').first().isVisible()), 'paper: the words and no buttons');
    await shot('print', { fullPage: true });
    await page.emulateMedia({ media: null });
  }

  await set.click();
  await page.locator('.dmap-token').first().waitFor({ state: 'attached' });
  await page.waitForTimeout(1500);
  const tokens = () => page.locator('.dmap-token').evaluateAll((all) => all.map((t) => t.dataset.at));
  const before = await tokens();
  say(['7,12', '7,13', '6,12', '6,13'].every((s) => before.includes(s)), `${device}: four on the road: ${before.join(' ')}`);
  await shot('mill');

  const cell = (x, y) => page.locator('.dmap').first().evaluate((el, [x, y]) => {
    const p = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [p.x, p.y];
  }, [x, y]);
  if (device === 'desktop') {
    await page.mouse.move(...(await cell(7, 12)));
    await page.mouse.down();
    await page.mouse.move(...(await cell(30, 12)), { steps: 8 });
    await page.mouse.up();
    const through = page.getByRole('button', { name: 'Take the party through' });
    await through.waitFor();
    await shot('steps');
    await through.click();
    await page.waitForTimeout(1500);
    const below = await tokens();
    say(below.length === 4, `${device}: four down in the chapel, and nothing else to be seen yet: ${below.join(' ')}`);
    say(await page.getByText('Ghoul').first().isVisible() && await page.getByText('Skeleton B').first().isVisible(), `${device}: the DM is told who is waiting`);
    await shot('chapel');
    await page.getByRole('button', { name: /^3D/ }).first().click();
    await page.waitForTimeout(2500);
    await shot('chapel-3d');
  }
  if (device === 'phone') {
    say(await page.getByText('wants a tablet or wider').isVisible(), 'phone: held upright, it says to use something wider');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(800);
    await shot('sideways');
  }
  await page.locator('button', { hasText: /^Journal$/ }).first().click();
  await page.waitForTimeout(500);
  say((await page.getByText('Snik', { exact: true }).count()) > 0, `${device}: Snik is in the journal`);
  await shot('journal');
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await page.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
