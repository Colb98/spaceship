// Stand-in footage until the shots are filmed: old screenshots and mission pictures with a slow
// camera move, one picture per film frame, written to .trailer/standin/<shot>/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const PICTURES = {
  dawn: 'assets/ui/art/title.webp',
  abyss: 'assets/ui/missions/10-1.webp',
  ignite: 'assets/ui/missions/1-1.webp',
  boost: '.shots/1-1_20.png',
  dogfight: '.shots/1-1_explosion.png',
  missiles: '.shots/2-4_25.png',
  crystals: 'assets/ui/missions/5-1.webp',
  portal: 'assets/ui/missions/8-1.webp',
  firestorm: '.shots/3-1_42.png',
  lightning: 'assets/ui/missions/7-4.webp',
  broodmother: 'assets/ui/missions/1-5.webp',
  leviathan: 'assets/ui/missions/2-5.webp',
  titan: 'assets/ui/missions/3-5.webp',
  mycelion: 'assets/ui/missions/4-5.webp',
  prism: 'assets/ui/missions/5-5.webp',
  revenant: 'assets/ui/missions/6-5.webp',
  weaver: 'assets/ui/missions/8-5.webp',
  twins: 'assets/ui/missions/7-5.webp',
  bastion: 'assets/ui/missions/9-5.webp',
  torn: '.shots/6-1_40.png',
  drift: 'assets/ui/missions/6-1.webp',
  trench: '.shots/8-2_12.png',
  crown: 'assets/ui/missions/10-5.webp',
  finale: '.shots/1-1_explosion.png',
};
const FALLBACK = 'assets/ui/missions/4-1.webp';

export async function makeStandins({ root, work, cues }) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage();
  await page.evaluate(() => {
    window.open_ = async (url) => {
      const picture = new Image();
      picture.src = url;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      const c = canvas.getContext('2d');
      c.imageSmoothingQuality = 'high';
      window.shoot = (frame, side, sunrise) => {
        const t = frame / 60;
        if (sunrise) {
          // The night side of a planet, its air as an arc, and the sun coming up over it.
          c.fillStyle = '#020306';
          c.fillRect(0, 0, 1920, 1080);
          const up = 1 - Math.exp(-t * 3);
          const y = 380 - 30 * up;
          const sun = c.createRadialGradient(960, y, 0, 960, y, 700);
          sun.addColorStop(0, `rgb(255 250 240 / ${up})`);
          sun.addColorStop(0.05, `rgb(255 236 200 / ${0.9 * up})`);
          sun.addColorStop(0.3, `rgb(90 130 190 / ${0.35 * up})`);
          sun.addColorStop(1, 'rgb(0 0 0 / 0)');
          c.fillStyle = sun;
          c.fillRect(0, 0, 1920, 1080);
          const air = c.createRadialGradient(960, 3360, 2960, 960, 3360, 3060);
          air.addColorStop(0, 'rgb(3 6 12)');
          air.addColorStop(0.35, 'rgb(12 34 70)');
          air.addColorStop(0.42, 'rgb(120 190 255)');
          air.addColorStop(1, 'rgb(20 60 120 / 0)');
          c.fillStyle = air;
          c.fillRect(0, 0, 1920, 1080);
          return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
        }
        const cover = Math.max(1920 / picture.width, 1080 / picture.height);
        const zoom = cover * (1.04 + 0.05 * t);
        const w = picture.width * zoom;
        const h = picture.height * zoom;
        c.drawImage(picture, (1920 - w) / 2 + side * 24 * t, (1080 - h) / 2, w, h);
        return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
      };
    };
  });
  for (const clip of cues.clips) {
    const folder = join(work, 'standin', clip.shot);
    mkdirSync(folder, { recursive: true });
    const wanted = PICTURES[clip.shot] ?? FALLBACK;
    const file = join(root, existsSync(join(root, wanted)) ? wanted : FALLBACK);
    const data = readFileSync(file).toString('base64');
    const type = file.endsWith('.png') ? 'image/png' : 'image/webp';
    await page.evaluate((url) => window.open_(url), `data:${type};base64,${data}`);
    const last = clip.from + clip.end - clip.start + 40;
    for (let frame = clip.from; frame < last; frame++) {
      const path = join(folder, `${String(frame).padStart(5, '0')}.jpg`);
      if (existsSync(path)) continue;
      const picture = await page.evaluate(
        ([number, side, sunrise]) => window.shoot(number, side, sunrise),
        [frame, clip.index % 2 ? 1 : -1, clip.shot === 'logo'],
      );
      writeFileSync(path, Buffer.from(picture, 'base64'));
    }
    console.log(folder);
  }
  await browser.close();
}
