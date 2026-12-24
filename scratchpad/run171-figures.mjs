/*
  §171. Looking at the miniatures, which no unit test can do: every class,
  family and monster shape on a disc, from the tactical angle, up close, from
  behind and from about as far off as the board is ever played.

    CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe" \
      node scratchpad/run171-figures.mjs [shot,names]

  It serves the project with vite on 4311 itself and stops it afterwards.
*/
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const EXE = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const HERE = fileURLToPath(new URL('.', import.meta.url));

const HEROES = ['artificer', 'barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger',
  'rogue', 'sorcerer', 'warlock', 'wizard', 'reckoner', 'harrier', 'marshal', 'adept', 'commoner'];
const BEASTS = ['humanoid', 'beast', 'dragon', 'undead', 'giant', 'fiend', 'celestial', 'fey', 'elemental',
  'construct', 'plant', 'ooze', 'aberration', 'swarm', 'monstrosity'];

/** name, query, width, height */
const shots = [
  ['tactical', { set: 'all', cols: 7 }, 1600, 1100],
  ['heroes-a', { only: HEROES.slice(0, 6), cols: 3, down: 28, yaw: 32 }, 1500, 1100],
  ['heroes-b', { only: HEROES.slice(6, 12), cols: 3, down: 28, yaw: 32 }, 1500, 1100],
  ['heroes-c', { only: HEROES.slice(12), cols: 3, down: 28, yaw: 32 }, 1500, 1100],
  ['beasts-a', { only: BEASTS.slice(0, 6), cols: 3, down: 28, yaw: 32 }, 1500, 1100],
  ['beasts-b', { only: BEASTS.slice(6, 12), cols: 3, down: 28, yaw: 32 }, 1500, 1100],
  ['beasts-c', { only: BEASTS.slice(12), cols: 3, down: 28, yaw: 32 }, 1500, 800],
  ['side', { set: 'all', cols: 7, down: 20, yaw: 75 }, 1800, 1200],
  ['back', { set: 'all', cols: 7, down: 40, yaw: 180 }, 1800, 1200],
  ['far', { set: 'all', cols: 7, down: 55 }, 800, 560],
  ['sizes', { set: 'sizes', cols: 4, down: 45 }, 1500, 1200],
  /* every monster shape, five pages of them */
  ...[0, 1, 2, 3, 4].map((page) => [`shapes-${page + 1}`, { set: 'shapes', page, cols: 5, down: 48 }, 1500, 1150]),
  ...[0, 1, 2, 3, 4].map((page) => [`turned-${page + 1}`, { set: 'shapes', page, cols: 5, down: 30, yaw: 55 }, 1500, 1150]),
];

const only = process.argv[2]?.split(',');
const server = await createServer({ server: { port: 4311, strictPort: true }, logLevel: 'warn' });
await server.listen();
const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const problems = [];
try {
  for (const [name, query, width, height] of shots) {
    if (only && !only.includes(name)) continue;
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(`${name}: ${m.text()}`);
      else if (m.text().startsWith('figures')) console.log(`${name}: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    await page.goto(`http://localhost:4311/scratchpad/figures.html?${new URLSearchParams(query)}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 90_000 });
    await page.screenshot({ path: `${HERE}run171-figures-${name}.png` });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(problems.length ? problems.join('\n') : 'no console problems');
