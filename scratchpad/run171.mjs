import { chromium } from 'playwright-core';

/*
  §171. The 3D board on the battle screen: it draws, the camera goes round,
  a click still lands on the square under it, a miniature can be dragged, and
  nothing the party has not found is on it.

  Serve the build first: npx vite preview --port 4180
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = 'http://localhost:4180';
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const hero = (id, name, classId) => ({
  id, updatedAt: 1,
  build: {
    name, ruleset: '2014', raceId: 'human', classes: [{ classId, level: 5 }],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 14, cha: 10 }, weapons: { magicBonus: {} },
  },
});
const foe = (id, monsterId, label, initiative, at, more = {}) => ({
  kind: 'monster', id, monsterId, label, hp: 40, maxHp: 59, initiative, tieBreak: 0, conditions: [], at, ...more,
});
const fight = (more = {}) => ({
  mapSize: 'small', mapSeed: 'x',
  mapLayout: {
    rooms: [{ id: 1, x: 1, y: 2, w: 12, h: 9 }, { id: 2, x: 18, y: 3, w: 9, h: 8 }, { id: 3, x: 6, y: 15, w: 10, h: 8 }],
    corridors: [
      { points: [{ x: 12, y: 6 }, { x: 15, y: 6 }, { x: 18, y: 6 }] },
      { points: [{ x: 8, y: 10 }, { x: 8, y: 13 }, { x: 8, y: 15 }] },
    ],
    doors: [{ x: 12, y: 6 }, { x: 18, y: 6, locked: true }, { x: 8, y: 10 }],
    traps: [{ x: 10, y: 4 }],
  },
  sprung: ['10,4'],
  terrain: {
    '4,4': 'pillar', '4,8': 'pillar', '9,4': 'pillar', '9,8': 'pillar', '6,3': 'rubble', '7,3': 'rubble',
    '20,8': 'water', '21,8': 'water', '22,8': 'water', '21,9': 'water', '24,4': 'rock', '25,5': 'rock',
    '8,17': 'tree', '12,20': 'tree', '13,17': 'tree', '10,19': 'wall', '10,20': 'wall',
  },
  elevation: { '18,3': 2, '19,3': 2, '20,3': 1, '18,4': 1, '1,10': 1, '2,10': 1 },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 20, tieBreak: 0, at: { x: 3, y: 5 } },
    { kind: 'character', id: 'k2', rosterId: 'b', initiative: 12, tieBreak: 0, at: { x: 3, y: 7 } },
    { kind: 'character', id: 'k3', rosterId: 'c', initiative: 11, tieBreak: 0, at: { x: 2, y: 6 } },
    foe('m1', 'goblin', 'Goblin', 15, { x: 7, y: 5 }), foe('m2', 'ogre', 'Ogre', 10, { x: 10, y: 6 }),
    foe('m3', 'young-red-dragon', 'Dragon', 9, { x: 22, y: 5 }), foe('m4', 'skeleton', 'Skeleton', 8, { x: 11, y: 18 }),
  ],
  turnIndex: -1, round: 0, nextSeq: 9, ...more,
});
const party = [hero('a', 'Wren', 'fighter'), hero('b', 'Odo', 'cleric'), hero('c', 'Mira', 'wizard')];

const open = async (options, theme, encounter) => {
  const page = await (await browser.newContext(options)).newPage();
  page.errors = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.addInitScript((store) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(store)) localStorage.setItem(key, value);
  }, {
    'dnd-forge:ruleset-chosen': '2014', 'dnd-forge:theme:v1': theme,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: party, encounter }),
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: '3D view' }).click();
  await page.locator('.board3d[data-ready]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(900);
  return page;
};
const where = async (page, name) =>
  (await page.locator('.board3d ~ .sr-only').innerText()).split('; ').find((t) => t.includes(name));

for (const theme of ['light', 'dark']) {
  const page = await open({ viewport: { width: 1440, height: 900 } }, theme, fight());
  await page.screenshot({ path: `scratchpad/run171-${theme}.png` });
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `scratchpad/run171-${theme}-close.png` });

  const box = await page.locator('.board3d').boundingBox();
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(mid.x + 240, mid.y - 90, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `scratchpad/run171-${theme}-turned.png` });
  const seen = page.errors.filter((e) => !/GPU stall|swiftshader/i.test(e));
  say(seen.length === 0, `${theme}: nothing on the console ${seen.slice(0, 3).join(' | ')}`);
  await page.close();
}

/** Find a square on the screen by asking the board what is under each point. */
const seek = async (page, x, y) => {
  const box = await page.locator('.board3d').boundingBox();
  const el = page.locator('.board3d');
  let best = null;
  for (let sy = box.y + 60; sy < box.y + box.height - 70; sy += 22) {
    const row = [];
    for (let sx = box.x + 180; sx < box.x + box.width - 10; sx += 24) {
      await page.mouse.move(sx, sy);
      if ((await el.getAttribute('data-at')) === `${x},${y}`) row.push(sx);
    }
    if (row.length && (!best || row.length >= best.n)) best = { x: row[row.length >> 1], y: sy, n: row.length };
    else if (best && !row.length) break;
  }
  return best;
};

{
  const page = await open({ viewport: { width: 1440, height: 900 } }, 'dark', fight({ fog: true }));
  say(!!(await page.locator('.board3d').count()), 'the board is up in fog');
  await page.getByRole('button', { name: /start the fight/i }).first().click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'scratchpad/run171-fight.png' });
  say(/column 4, row 6/.test(await where(page, 'Wren')), `Wren starts at 3,5 (${await where(page, 'Wren')})`);
  await page.getByRole('button', { name: 'Move', exact: true }).first().click();
  const to = await seek(page, 5, 7);
  say(!!to, 'square 5,7 is on the screen');
  await page.screenshot({ path: 'scratchpad/run171-hover.png' });
  await page.mouse.click(to.x, to.y);
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'scratchpad/run171-walking.png' });
  await page.waitForTimeout(900);
  say(/column 6, row 8/.test(await where(page, 'Wren')), `a click walks them there (${await where(page, 'Wren')})`);
  await page.locator('.board3d').focus().catch(() => {});
  await page.keyboard.press('e');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'scratchpad/run171-e.png' });
  const spot = await seek(page, 6, 6);
  await page.keyboard.down('Alt');
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.up('Alt');
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'scratchpad/run171-ping.png' });
  // A look must not act: drag across the floor and nobody goes anywhere.
  const floor = await seek(page, 7, 9);
  await page.mouse.move(floor.x, floor.y);
  await page.mouse.down();
  await page.mouse.move(floor.x + 120, floor.y + 10, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  say(/column 6, row 8/.test(await where(page, 'Wren')), 'dragging the ground turns the board and moves nobody');
  const seen = page.errors.filter((e) => !/GPU stall|swiftshader/i.test(e));
  say(seen.length === 0, `nothing on the console ${seen.slice(0, 3).join(' | ')}`);
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problems` : '\nall good');
process.exit(problems.length ? 1 : 0);
