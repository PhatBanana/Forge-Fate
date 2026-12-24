import { chromium } from 'playwright-core';

/*
  §169. A paralyzed bandit's turn in a real browser: no plan, no attacks, and a
  line saying why. And a 2024 cleric's Divine Order, chosen in the builder.

  Serve the build first: npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

const party = [{
  id: 'c', updatedAt: 1,
  build: {
    name: 'Wren', ruleset: '2024', raceId: 'human', classes: [{ classId: 'cleric', level: 5 }],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 16, cha: 10 }, weapons: { magicBonus: {} },
  },
}];
const foe = (id, label, initiative, conditions, at) => ({
  kind: 'monster', id, monsterId: 'bandit', label, hp: 11, maxHp: 11, initiative, tieBreak: 0, conditions, at,
});
const encounter = {
  combatants: [
    foe('m1', 'Held Bandit', 20, ['paralyzed'], { x: 6, y: 6 }),
    foe('m2', 'Free Bandit', 15, [], { x: 6, y: 9 }),
    { kind: 'character', id: 'k1', rosterId: 'c', initiative: 5, tieBreak: 0, at: { x: 8, y: 8 } },
  ],
  turnIndex: -1, round: 0, nextSeq: 9, mapRooms: 0,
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
  }, [theme, JSON.stringify({ activeId: 'c', entries: party, encounter })]);
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await page.getByRole('button', { name: /build a character/i }).click();
  await page.waitForTimeout(800);
  const row = page.getByRole('button', { name: /divine order/i }).first();
  await row.click();
  const order = page.getByRole('button', { name: 'Apply' }).nth(1); // Thaumaturge ranks first for a caster
  say(/Protector/.test(await page.locator('body').innerText()), `${theme}: Divine Order is offered in the builder`);
  if (await order.count()) {
    await order.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `scratchpad/run169-order-${theme}.png` });
    await order.click();
    await page.waitForTimeout(300);
    await page.reload({ waitUntil: 'networkidle' });
    // The roster lives in IndexedDB, so every store is read back.
    const ids = await page.evaluate(async () => {
      const ask = (r) => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
      const all = [];
      for (const { name } of await indexedDB.databases()) {
        const db = await ask(indexedDB.open(name));
        for (const s of db.objectStoreNames) all.push(...await ask(db.transaction(s).objectStore(s).getAll()));
        db.close();
      }
      return all.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join('\n');
    });
    say(/classOptionIds[^\]]*protector/.test(ids), `${theme}: and the choice survives a reload`);
  }

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /start the fight/i }).first().click();
  await page.waitForTimeout(600);
  const text = async () => page.locator('body').innerText();
  say(/Paralyzed: no actions, bonus actions or reactions\./.test(await text()), `${theme}: the held bandit's tray says why it is empty`);
  say(await page.locator('.rail-plan').count() === 0, `${theme}: and nothing plans its turn`);
  await page.screenshot({ path: `scratchpad/run169-held-${theme}.png` });
  await page.getByRole('button', { name: /end turn/i }).first().click();
  await page.waitForTimeout(400);
  say(!/Paralyzed: no actions/.test(await text()), `${theme}: the free bandit is not told so`);
  say(await page.locator('.rail-plan').count() === 1, `${theme}: and has a plan`);
  say(errors.length === 0, `${theme}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await page.close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
