// End-to-end pointer interaction with the menu painted on the 3D LCD.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

mkdirSync('tmp/gbc-shots', { recursive: true });

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle'] });
try {
  const width = Number(process.env.VIEWPORT_WIDTH ?? 1440);
  const height = Number(process.env.VIEWPORT_HEIGHT ?? 900);
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.__screenEvents = [];
    window.addEventListener('gbc:action', (event) => window.__screenEvents.push(event.detail));
  });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:4321/v1');
  await page.waitForFunction(() => window.__screenEvents.some((event) => event.type === 'boot-complete'), null, { timeout: 30000 });
  // Locate the live LCD from its 160x144 texture, then project a menu row
  // through the real model and camera; hardcoded viewport pixels drift on resize.
  const point = async (row) => page.evaluate(async (row) => {
    const resource = performance.getEntriesByType('resource').find((entry) => /react-three_fiber.*\.js/.test(entry.name));
    const { _roots } = await import(resource.name);
    const canvas = document.querySelector('.gbc-stage canvas');
    const { scene, camera } = _roots.get(canvas).store.getState();
    let lcd;
    scene.traverse((object) => {
      if (object.isMesh && object.material?.map?.image?.width === 160 && object.material.map.image.height === 144) lcd = object;
    });
    if (!lcd) throw new Error('Live LCD mesh not found');
    lcd.updateWorldMatrix(true, false);
    const p = lcd.localToWorld(lcd.position.clone().set(0, (72 - (38 + row * 20)) / 144 * 4, 0)).project(camera);
    const bounds = canvas.getBoundingClientRect();
    return { x: bounds.x + (p.x + 1) * bounds.width / 2, y: bounds.y + (1 - p.y) * bounds.height / 2 };
  }, row);
  const about = await point(1);
  await page.mouse.move(about.x, about.y);
  await page.waitForFunction(() => window.__screenEvents.some((event) => event.type === 'cursor' && event.index === 1), null, { timeout: 3000 });
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.gbc-stage canvas')).cursor), 'default');
  assert.equal(await page.evaluate(() => document.body.style.cursor), '');
  await page.screenshot({ path: 'tmp/gbc-shots/menu-pointer-hover.png' });
  await page.mouse.move(about.x, about.y - 80);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.gbc-stage canvas')).cursor === 'grab');

  const controls = await point(2);
  await page.mouse.move(controls.x, controls.y);
  await page.waitForFunction(() => window.__screenEvents.some((event) => event.type === 'cursor' && event.index === 2));
  await page.mouse.click(controls.x, controls.y);
  await page.waitForFunction(() => window.__screenEvents.some((event) => event.type === 'screen' && event.screen === 'controls'));
  await page.keyboard.press('z'); // B returns from the controls screen.
  await page.waitForFunction(() => window.__screenEvents.some((event) => event.type === 'screen' && event.screen === 'menu'));
  console.log('PASS: CONTROLS opens by mouse and keyboard B returns');

  // A drag beginning on the LCD still spins, without activating a menu row.
  const before = await page.evaluate(() => window.__screenEvents.filter((event) => event.type === 'navigate').length);
  await page.mouse.move(about.x, about.y);
  await page.mouse.down();
  await page.mouse.move(about.x + 80, about.y + 20, { steps: 8 });
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__screenEvents.filter((event) => event.type === 'navigate').length), before);
  await page.waitForTimeout(3200);
  console.log('PASS: dragging from the LCD does not activate a link');

  const aboutAfterDrag = await point(1);
  await page.mouse.click(aboutAfterDrag.x, aboutAfterDrag.y);
  await page.waitForFunction(() => document.querySelector('.home')?.dataset.panel === '/about', null, { timeout: 3000 });
  assert.equal(new URL(page.url()).hash, '#about');
  console.log('PASS: hover selects ABOUT ME and clicking opens its panel');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  const projects = await point(0);
  await page.mouse.click(projects.x, projects.y);
  await page.waitForFunction(() => document.querySelector('.home')?.dataset.panel === '/projects', null, { timeout: 3000 });
  console.log('PASS: clicking PROJECTS opens its panel');
  await browser.close();
} catch (error) {
  await browser.close();
  throw error;
}
