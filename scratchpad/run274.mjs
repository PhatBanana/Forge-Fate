import { chromium } from 'playwright-core';
import { ConeGeometry, SphereGeometry, TorusKnotGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
  Â§274. The DM gives the goblins a .glb, the ogre and Vex an .stl. Both are cut
  down, stand on the 3D board and reach the phones, the ogre's only once it is seen.

  Serve the build and a relay first:
    npx vite preview --port 4180
    node relay/server.mjs --port 4390
*/
const EXE = process.env.CHROME ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = `http://localhost:${process.env.BASE_PORT ?? 4180}`;
const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 4390}`;
const problems = [];
const say = (ok, what) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${what}`); if (!ok) problems.push(what); };
const browser = await chromium.launch({ executablePath: EXE });

// A squat green figure with a painted face, wrapped in one picture, as a .glb.
const artist = await browser.newPage();
const skin = await artist.evaluate(() => {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#5d8f3a'; g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = '#7a2020'; g.fillRect(0, 512, 1024, 512); // the lower half is a tunic
  g.fillStyle = '#fff'; g.fillRect(180, 180, 60, 60); g.fillRect(280, 180, 60, 60);
  g.fillStyle = '#111'; g.fillRect(200, 200, 25, 25); g.fillRect(300, 200, 25, 25);
  return c.toDataURL('image/png').split(',')[1];
});
await artist.close();
const pack = (geometry, png) => {
  const png64 = Buffer.from(png, 'base64');
  const [at, uv, index] = [geometry.attributes.position.array, geometry.attributes.uv.array, new Uint32Array(geometry.index.array)];
  const parts = [at, uv, index].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength));
  parts.push(Buffer.concat([png64, Buffer.alloc((4 - (png64.length % 4)) % 4)]));
  let from = 0;
  const bufferViews = parts.map((part) => { const view = { buffer: 0, byteOffset: from, byteLength: part.length }; from += part.length; return view; });
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }], images: [{ bufferView: 3, mimeType: 'image/png' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: at.length / 3, type: 'VEC3', min: min.toArray(), max: max.toArray() },
      { bufferView: 1, componentType: 5126, count: uv.length / 2, type: 'VEC2' },
      { bufferView: 2, componentType: 5125, count: index.length, type: 'SCALAR' },
    ],
    bufferViews, buffers: [{ byteLength: from }],
  }));
  const text = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(20); const mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + text.length + from, text.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  mid.writeUInt32LE(from, 0); mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, mid, ...parts]);
};
// u runs from -x through +z on a sphere, so the eyes painted a quarter of the way along look at us.
const goblinGlb = pack(mergeGeometries([
  new SphereGeometry(30, 64, 48).translate(0, 105, 0),
  new ConeGeometry(38, 90, 48).translate(0, 45, 0),
  new ConeGeometry(8, 40, 12).rotateZ(1.3).translate(-42, 112, 0),
  new ConeGeometry(8, 40, 12).rotateZ(-1.3).translate(42, 112, 0),
]), skin);
// And a printer's sculpt: z up, no colours, a quarter of a million triangles.
const knot = new TorusKnotGeometry(12, 4, 1000, 125).translate(0, 0, 20).toNonIndexed().attributes.position.array;
const stl = Buffer.alloc(84 + (knot.length / 9) * 50);
stl.writeUInt32LE(knot.length / 9, 80);
knot.forEach((v, i) => stl.writeFloatLE(v, 84 + Math.floor(i / 9) * 50 + 12 + (i % 9) * 4));

const defenses = { armorId: 'none', shield: false, armorMagicBonus: 0, shieldMagicBonus: 0, miscAcBonus: 0, hpMode: 'average', miscHpBonus: 0 };
const vex = {
  id: 'a', updatedAt: 1,
  build: { name: 'Vex', ruleset: '2014', raceId: 'human', baseScores: { str: 8, dex: 14, con: 18, int: 10, wis: 8, cha: 16 }, weapons: { magicBonus: {} }, defenses, classes: [{ classId: 'warlock', level: 11 }], spellIds: [], details: {} },
};
const monster = (id, monsterId, label, hp, maxHp, x, y) => ({ kind: 'monster', id, monsterId, label, hp, maxHp, initiative: 10, tieBreak: 0, conditions: [], at: { x, y } });
const encounter = {
  mapSize: 'small', mapSeed: 'SECRETSEED', fog: true,
  mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 9, h: 8 }, { id: 2, x: 16, y: 1, w: 6, h: 8 }], corridors: [], doors: [], traps: [] },
  combatants: [
    { kind: 'character', id: 'k1', rosterId: 'a', initiative: 15, tieBreak: 0, at: { x: 3, y: 3 } },
    monster('g1', 'goblin', 'Goblin 1', 7, 7, 6, 3),
    monster('g2', 'goblin', 'Goblin 2', 3, 7, 6, 5),
    monster('g3', 'goblin', 'Goblin 3', 0, 7, 8, 4),
    monster('w1', 'wolf', 'Wolf', 11, 11, 4, 6),
    monster('SECRETOGRE', 'ogre', 'Ogre', 57, 59, 18, 4),
  ],
  turnIndex: -1, round: 0, nextSeq: 9,
};

const open = async (options, store) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.frames_ = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('websocket', (ws) => ws.on('framereceived', (f) => page.frames_.push(String(f.payload).replace(/^[^{]*/, ''))));
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dnd-forge:ruleset-chosen', '2014');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, store);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return page;
};

for (const [device, options, theme] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'dark'],
  ['desktop', { viewport: { width: 1440, height: 900 } }, 'light'],
]) {
  const relay = JSON.stringify({ url: RELAY, room: device === 'phone' ? 'MNNSAA' : 'MNNSBB' });
  const dm = await open({ viewport: { width: 1440, height: 900 } }, {
    'dnd-forge:theme:v1': theme,
    'dnd-forge:relay:v1': relay,
    'dnd-forge:roster:v1': JSON.stringify({ activeId: 'a', entries: [vex], encounter }),
  });
  const shot = (p, what) => p.screenshot({ path: `scratchpad/run274-${device}-${what}.png` });
  await dm.getByRole('button', { name: /run a battle|resume the fight/i }).first().click();
  await dm.waitForTimeout(1500);
  const sit = async () => {
    const page = await open(options, { 'dnd-forge:theme:v1': theme, 'dnd-forge:relay:v1': relay });
    const start = page.getByRole('button', { name: /take a seat/i }).first();
    if (await start.count()) await start.click();
    await page.getByRole('button', { name: 'Sit as Vex' }).click();
    await page.waitForTimeout(1200);
    return page;
  };
  const player = await sit();
  // By name: they are said again whenever anybody comes in.
  const facesOf = (page) => [...new Map(page.frames_.filter((f) => f.startsWith('{"kind":"face"')).map((f) => [JSON.parse(f).name, JSON.parse(f)])).values()];
  const minis = (page) => facesOf(page).filter((f) => f.src.startsWith('data:model/'));
  const triangles = (f) => Buffer.from(f.src.split(',')[1], 'base64').readUInt32LE(4);
  const in3d = async (page, what) => {
    const button = page.getByRole('button', { name: /^3D/ }).first();
    if (await button.count()) await button.click();
    await page.waitForTimeout(3000);
    await page.locator('canvas').first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, what);
  };
  const plan = async (page) => {
    const button = page.getByRole('button', { name: 'Plan view', exact: true }).first();
    if (await button.count()) await button.click();
    await page.waitForTimeout(400);
  };
  await plan(dm);
  await dm.locator('.dmap-token[data-at="6,3"]').dblclick();
  await dm.waitForTimeout(500);
  const alert = () => dm.locator('.mon-mini [role=alert]').innerText({ timeout: 3000 }).catch(() => '');
  const give = async (name, file, buffer) => {
    const t = Date.now();
    const appearance = dm.locator('.token-appearance:visible').first();
    if ((await appearance.getAttribute('open')) === null) await appearance.locator('summary').click();
    await dm.getByLabel(`Choose a mini for ${name}`).setInputFiles({ name: file, mimeType: 'application/octet-stream', buffer });
    await dm.locator('.mon-mini img').waitFor({ timeout: 60000 }).catch(() => {});
    return Date.now() - t;
  };
  await give('Goblin', 'notes.glb', Buffer.from('not a model at all'));
  say(/\.glb/.test(await alert()), `${device}: a text file is refused: ${await alert()}`);
  const took = await give('Goblin', 'goblin.glb', goblinGlb);
  say(!(await alert()) && (await dm.locator('.mon-mini img').count()) === 1, `${device}: the .glb opened in ${took} ms ${await alert()}`);
  await dm.locator('.mon-mini').scrollIntoViewIfNeeded();
  await dm.locator('.mon-mini').screenshot({ path: `scratchpad/run274-${device}-chooser.png` });
  await dm.waitForTimeout(1000);
  say(minis(player).length === 1 && triangles(minis(player)[0]) <= 12000, `${device}: the player was sent one mini, ${minis(player).map((f) => `${triangles(f)} triangles, ${f.src.length} characters`)}`);

  await dm.locator('.strip-tile', { hasText: 'Ogre' }).dblclick();
  await dm.waitForTimeout(500);
  const slow = await give('Ogre', 'ogre.stl', stl);
  say(await dm.getByLabel("Colour of Ogre's mini").count() === 1, `${device}: ${(stl.length / 1e6).toFixed(1)} MB of .stl opened in ${slow} ms, and asks for a colour ${await alert()}`);
  await dm.getByLabel("Colour of Ogre's mini").fill('#a05050');
  await dm.waitForTimeout(800);
  await dm.locator('.mon-mini').screenshot({ path: `scratchpad/run274-${device}-ogre-chooser.png` });
  say(minis(player).length === 1, `${device}: the ogre is out of sight, and so is its mini (${minis(player).length})`);
  await dm.locator('.dmap-token[data-at="3,3"]').dblclick();
  await dm.waitForTimeout(500);
  await give('Vex', 'vex.stl', stl);
  await dm.waitForTimeout(1500);
  say(minis(player).length === 2, `${device}: Vex's own came (${minis(player).length})`);
  await in3d(dm, 'dm-3d');
  await in3d(player, 'player-3d');
  await plan(dm);

  const heard = player.frames_.join('\n');
  const leaked = ['SECRETSEED', 'SECRETOGRE', 'Ogre', '"maxHp":59', '"figure":"data'].filter((s) => heard.includes(s));
  say(heard.length > 1000 && !leaked.length, `${device}: nothing of the ogre in ${Math.round(heard.length / 1024)} kB received ${leaked}`);

  const late = await sit();
  await late.waitForTimeout(1000);
  say(minis(late).length === 2, `${device}: one who comes late has ${minis(late).length} minis`);
  const box = (at) => dm.locator('svg.dmap').first().evaluate((el, [x, y]) => {
    const p = new DOMPoint((x + 0.5) * 14, (y + 0.5) * 14).matrixTransform(el.getScreenCTM());
    return [p.x, p.y];
  }, at);
  await dm.locator('svg.dmap').first().scrollIntoViewIfNeeded();
  await dm.locator('.strip-tile', { hasText: 'Ogre' }).click();
  await dm.waitForTimeout(500);
  await dm.mouse.click(...(await box([8, 7])));
  await dm.waitForTimeout(2000);
  say(minis(player).length === 3, `${device}: the ogre walks in with its own (${minis(player).length})`);
  await in3d(player, 'player-3d-ogre');
  await dm.reload({ waitUntil: 'networkidle' });
  const back = await dm.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('dnd-forge', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('kv');
      const store = tx.objectStore('kv');
      const faces = store.get('dnd-forge:faces:v1');
      const models = [];
      faces.onsuccess = () => {
        for (const [name, id] of Object.entries(JSON.parse(faces.result ?? '{}'))) {
          if (!name.startsWith('mini:')) continue;
          const model = store.get('dnd-forge:map-art:' + id);
          model.onsuccess = () => {
            if (model.result?.startsWith('data:model/x-forge-mini;')) models.push(name);
          };
        }
      };
      tx.oncomplete = () => { db.close(); resolve(models.sort()); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }));
  say(back.length === 3, `${device}: kept over a reload: ${back}`);
  const errors = [...dm.errors, ...player.errors, ...late.errors];
  say(!errors.length, `${device}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await dm.context().close();
  await player.context().close();
  await late.context().close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
