/**
 * Records the README media from the production build.
 *
 *   npm run build && npm run capture
 *
 * Needs a Chromium-based browser and ffmpeg. CHROME_PATH and FFMPEG_PATH override the defaults.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(new URL('..', import.meta.url).pathname);
const media = resolve(root, 'docs/media');
const tmp = process.env.CAPTURE_TMP ?? '/tmp/lastspot/capture';
const port = Number(process.env.CAPTURE_PORT ?? 4446);
const origin = `http://localhost:${port}/`;
const chrome = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
const ffmpeg = process.env.FFMPEG_PATH ?? '/usr/local/bin/ffmpeg';
const TITLE = 'Lastspot: grab the first parking space, or drive on to the door?';

async function portAnswers() {
  try {
    await fetch(origin);
    return true;
  } catch {
    return false;
  }
}

function startPreview() {
  if (!existsSync(resolve(root, 'dist/index.html'))) {
    throw new Error('dist/ is missing. Run "npm run build" first.');
  }
  // Vite is started directly rather than through npx, so killing this process stops the server.
  return spawn(
    process.execPath,
    [
      resolve(root, 'node_modules/vite/bin/vite.js'),
      'preview',
      '--port',
      String(port),
      '--strictPort',
    ],
    { cwd: root, stdio: 'ignore' },
  );
}

async function waitForServer() {
  const built = readFileSync(resolve(root, 'dist/index.html'), 'utf8');
  for (let i = 0; i < 50; i++) {
    try {
      const response = await fetch(origin);
      if (response.ok) {
        const html = await response.text();
        // Another project answering on this port would end up in the GIFs.
        if (!html.includes(`<title>${TITLE}</title>`) || html !== built) {
          throw new Error(`Port ${port} is serving a different page. Nothing was recorded.`);
        }
        return;
      }
    } catch (error) {
      if (String(error.message).startsWith('Port')) throw error;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Preview server did not start');
}

/** Screenshots `locator` every `interval` ms until `done` resolves true, then holds the end. */
async function record(page, locator, name, { interval, done, holdFrames }) {
  const dir = resolve(tmp, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  // The area is fixed once: ffmpeg needs every frame to have the same size.
  const box = await locator.boundingBox();
  const clip = {
    x: Math.floor(box.x),
    y: Math.floor(box.y),
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
  };

  let frame = 0;
  const shoot = async () => {
    const path = resolve(dir, `${String(frame++).padStart(4, '0')}.png`);
    await page.screenshot({ path, clip });
  };

  let finished = false;
  while (!finished) {
    const started = Date.now();
    await shoot();
    finished = await done();
    const wait = interval - (Date.now() - started);
    if (wait > 0) await page.waitForTimeout(wait);
  }
  for (let i = 0; i < holdFrames; i++) await shoot();
  return { dir, frames: frame };
}

function toGif(dir, output, { fps, width, colours = 64 }) {
  const filter =
    `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];` +
    `[a]palettegen=max_colors=${colours}:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
  const result = spawnSync(
    ffmpeg,
    [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      resolve(dir, '%04d.png'),
      '-vf',
      filter,
      '-loop',
      '0',
      output,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  if (result.status !== 0) throw new Error(`ffmpeg failed:\n${result.stderr}`);
}

if (await portAnswers()) {
  throw new Error(
    `Port ${port} is already in use. Stop whatever runs there; nothing was recorded.`,
  );
}

const server = startPreview();
let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
  mkdirSync(media, { recursive: true });

  // Hero: the three default lots through one afternoon, following one driver. A narrow
  // viewport keeps the settings rail folded away so the lots fill the frame.
  {
    const context = await browser.newContext({
      viewport: { width: 760, height: 2400 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
    });
    const page = await context.newPage();
    await page.goto(`${origin}?speed=240&follow=140`);
    await page.evaluate(() => document.fonts.ready);
    const { dir, frames } = await record(page, page.locator('#lanes'), 'hero', {
      interval: 250,
      done: () => page.evaluate(() => document.getElementById('play').textContent === 'Replay'),
      holdFrames: 24,
    });
    toGif(dir, resolve(media, 'hero.gif'), { fps: 8, width: 680, colours: 48 });
    console.log(`hero.gif: ${frames} frames`);
    await context.close();
  }

  // The sweep filling in, level by level, until the crossovers are marked.
  {
    const context = await browser.newContext({
      viewport: { width: 980, height: 1000 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    // Scrolling the chart into view is what starts the run.
    await page.evaluate(() => document.getElementById('sweep').scrollIntoView({ block: 'center' }));
    const { dir, frames } = await record(page, page.locator('#sweep'), 'sweep', {
      interval: 50,
      done: () =>
        page.evaluate(() => document.getElementById('sweep-summary').textContent.length > 0),
      holdFrames: 40,
    });
    toGif(dir, resolve(media, 'sweep.gif'), { fps: 10, width: 900, colours: 32 });
    console.log(`sweep.gif: ${frames} frames`);
    await context.close();
  }

  // Stills: a finished afternoon in the light theme, the analysis panel in the dark one.
  {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(`${origin}?follow=140`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.locator('#stage').screenshot({ path: resolve(media, 'run-light.png') });
    await context.close();
    console.log('run-light.png');
  }
  {
    const context = await browser.newContext({
      viewport: { width: 1100, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => document.getElementById('analysis').scrollIntoView());
    await page.waitForFunction(
      () => document.getElementById('lone-summary').textContent.length > 0,
      null,
      { timeout: 120000 },
    );
    await page.waitForTimeout(200);
    await page.locator('#analysis').screenshot({ path: resolve(media, 'analysis-dark.png') });
    await context.close();
    console.log('analysis-dark.png');
  }

  // Social preview: the SVG is rendered inside the app's page so it picks up the same fonts.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 640 } });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    const svg = readFileSync(resolve(media, 'social-preview.svg'), 'utf8');
    await page.evaluate((markup) => {
      document.body.innerHTML = markup;
      document.body.style.margin = '0';
      document.body.style.overflow = 'hidden';
    }, svg);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(media, 'social-preview.png') });
    await page.screenshot({ path: resolve(root, 'public/social-preview.png') });
    await context.close();
    console.log('social-preview.png');
  }
} finally {
  await browser?.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
