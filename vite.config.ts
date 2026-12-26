import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

/*
  §102: the version the title screen shows, derived rather than typed.
  This project's real version is its shipped-section number - the §s the
  code comments cite - so the newest `## N.` heading in HISTORY.md IS the
  version, and the short commit ties a screenshot of the screen to the
  build it came from. package.json stays 0.0.0: a second number to bump
  by hand is a second number that drifts.
*/
const version = (() => {
  const section = (() => {
    try {
      const history = readFileSync(new URL('./docs/HISTORY.md', import.meta.url), 'utf8')
      return [...history.matchAll(/^## (\d+)\./gm)].reduce((max, m) => Math.max(max, Number(m[1])), 0)
    } catch {
      return 0
    }
  })()
  const commit = (() => {
    try {
      return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim()
    } catch {
      return '' // a tarball without .git still builds, just unstamped
    }
  })()
  if (!section) return ''
  return `§${section}${commit ? ` · ${commit}` : ''}`
})()

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    // The libraries inside are MIT, which asks that its notice travels along.
    license: { fileName: 'licences.md' },
    /*
      Rollup applies one warning limit to every chunk, which stopped saying
      anything useful once `srd-2014-text` became a deliberate 524 kB that is
      fetched only when somebody opens a description. At the 500 kB default the
      build warns on every run about the one chunk whose size is the point,
      which teaches everyone to skim past the warning on the day it is real.

      Raised past that chunk, and the actual per-chunk budgets live in
      `scripts/bundle-budget.mjs`, which `npm run build` runs. That is where a
      chunk growing - especially `data`, which every visitor pays for - gets
      caught.
    */
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        /*
          Two chunks that are not app code, pulled out by hand.

          `data` is the rules: spells, feats, magic items, subclass features,
          the lineage matrices. It is most of the bundle and it changes far less
          often than the app around it, so a deploy that only touches components
          leaves a returning visitor's copy of it still valid. Left to itself
          the bundler hoists it into a shared chunk named after whichever module
          happened to be first, which was `jsx-runtime` - a 470 kB file whose
          name said nothing about what was in it.

          `vendor` is React, for the same reason and more so.
        */
        manualChunks: (id: string) => {
          // §171: the 3D library is fetched by the 3D board and nobody else.
          // §274: what opens a model file goes with the one button that does. Named, it
          // would take the library along with it.
          if (/\/three\/examples\/jsm\/(loaders|libs|utils\/SkeletonUtils)/.test(id)) return undefined;
          if (/\/node_modules\/three\//.test(id)) return 'three';
          if (id.includes('/node_modules/')) return 'vendor';
          /*
            Four SRD fixtures are excluded before the `data` rule can claim them.
            `srd-2014-text.json` is 544 kB of rules text, `srd-2024-text.json`
            another 250 kB, and the two `-monsters.json` files are half a megabyte of stat blocks each; all are imported
            dynamically - by `rulesText.ts` and `monsters.ts` - so they cost
            nothing until somebody opens a description or a bestiary. Folding
            either into `data` would put it in front of every visitor instead,
            including the ones who never run a game.

            The rest of `src/data/srd/` is either read only by the audit test,
            and so never reaches the bundle, or is a table the app genuinely
            uses - starting equipment - which belongs in `data` with every
            other table. Naming the files rather than the directory is what
            keeps those two cases apart.
          */
          if (id.includes('/src/data/srd/srd-2014-text.json')) return undefined;
          if (id.includes('/src/data/srd/srd-2024-text.json')) return undefined;
          if (id.includes('/src/data/srd/srd-2014-monsters.json')) return undefined;
          if (id.includes('/src/data/srd/srd-2024-monsters.json')) return undefined;
          // §202: what a casting does to somebody is only asked in a fight, so
          // these go where the battle screen goes.
          if (/\/src\/data\/(spellConditions|spellAreas|hitPointSpells)\./.test(id)) return undefined;
          // §231: and the kits go with the one panel that offers them.
          if (/\/src\/data\/(startingEquipment\.|srd\/srd-starting-equipment)/.test(id)) return undefined;
          // §239: reading a stat block's sentences is a job of its own, and only a
          // fight does it. Apart, so `TableTab`'s budget watches the screen. §253: and
          // so are the beasts a Druid turns into, which is mostly a list.
          if (/\/src\/engine\/(monsterHolds|saveAttack|swallow|beasts)\./.test(id)) return 'statBlocks';
          // What that reads with is already in the first download. Left unnamed,
          // it would be folded in above and pull the whole of it forward.
          if (/\/src\/engine\/strikes\./.test(id)) return 'data';
          if (/\/src\/data\/|\/src\/engine\/(race|background)Matrix\./.test(id)) return 'data';
          return undefined;
        },
      },
    },
  },
  server: {
    proxy: {
      // D&D Beyond's character service sends no CORS headers, so a page cannot
      // call it directly. During `npm run dev` this proxy stands in, which
      // makes "import by URL" work with no extra setup. A static production
      // build falls back to the paste-JSON path.
      '/ddb': {
        target: 'https://character-service.dndbeyond.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ddb/, ''),
      },
    },
  },
  test: {
    // The engine tests are pure and run far faster without a DOM, so node stays
    // the default. Component tests opt in per file with an
    // `@vitest-environment jsdom` docblock.
    environment: 'node',
    /*
      §217: a whole battle clicked through in jsdom takes two or three seconds
      here and over five on GitHub's machine when it is busy. At the default
      limit of five, §216 passed every check at home and never deployed.
    */
    testTimeout: 30000,
    /*
      §117: `relay/` is tested too. It is shipped code with a property
      worth asserting - many tables on one relay, none of them hearing
      each other - and a test that only runs when somebody remembers to
      run it is not a gate.
    */
    include: ['src/**/*.test.{ts,tsx}', 'relay/**/*.test.mjs'],
    setupFiles: ['./src/test/setup.ts'],
    /*
      Vitest stubs CSS imports to an empty string by default, which is right
      for component tests - they assert behaviour, not styling, and processing
      the stylesheet for each one would be pure cost. But `theme.test.ts` reads
      the palettes out of `index.css?raw` so the contrast assertions are made
      against the values that actually ship rather than a copy that can drift,
      and that needs the real file.
    */
    css: true,
  },
})
