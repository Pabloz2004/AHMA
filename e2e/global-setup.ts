// Before the browser tests: draws a plain appliance rating plate and writes it as a Y4M video,
// which Chromium's fake camera plays (--use-file-for-fake-video-capture). The label has no logo
// or brand, and its model matches the details typed in the camera tests (EX-DW450).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

export const FAKE_CAMERA_FILE = path.join(__dirname, '..', '.test-output', 'fake-camera.y4m');
const WIDTH = 1280;
const HEIGHT = 720;

const LABEL = `<!doctype html><html><body style="margin:0;width:${WIDTH}px;height:${HEIGHT}px;
  background:linear-gradient(135deg,#9aa3ad,#c9ced4 45%,#8d959f);display:flex;align-items:center;justify-content:center;
  font-family:'DejaVu Sans',Arial,sans-serif">
  <div style="width:760px;padding:34px 44px;background:#f4f1e8;border:3px solid #444;border-radius:10px;
    box-shadow:0 8px 18px rgba(0,0,0,.35);color:#1a1a1a;transform:rotate(-1.5deg)">
    <div style="font-size:30px;font-weight:700;letter-spacing:2px;border-bottom:2px solid #444;padding-bottom:10px;margin-bottom:18px">
      DISHWASHER — RATING PLATE</div>
    <table style="font-size:28px;line-height:1.55;border-collapse:collapse">
      <tr><td style="padding-right:40px;font-weight:700">MODEL</td><td>EX-DW450</td></tr>
      <tr><td style="font-weight:700">SERIAL NO.</td><td>SN 4501-2207-1183</td></tr>
      <tr><td style="font-weight:700">RATING</td><td>120 V ~ 60 Hz 12.0 A</td></tr>
      <tr><td style="font-weight:700">MFD.</td><td>03/2024</td></tr>
    </table>
    <div style="font-size:18px;margin-top:16px;color:#444">Connect to a grounded outlet only. Read the owner's manual.</div>
  </div></body></html>`;

function toY4m(png: PNG): Buffer {
  const { width, height, data } = png;
  const y = Buffer.alloc(width * height);
  const u = Buffer.alloc((width / 2) * (height / 2));
  const v = Buffer.alloc((width / 2) * (height / 2));
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const i = (row * width + col) * 4;
      y[row * width + col] = clamp(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
  }
  for (let row = 0; row < height; row += 2) {
    for (let col = 0; col < width; col += 2) {
      let r = 0, g = 0, b = 0;
      for (const [dy, dx] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
        const i = ((row + dy) * width + col + dx) * 4;
        r += data[i]; g += data[i + 1]; b += data[i + 2];
      }
      r /= 4; g /= 4; b /= 4;
      const k = (row / 2) * (width / 2) + col / 2;
      u[k] = clamp(-0.168736 * r - 0.331264 * g + 0.5 * b + 128);
      v[k] = clamp(0.5 * r - 0.418688 * g - 0.081312 * b + 128);
    }
  }
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, u, v]);
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F30:1 Ip A1:1 C420jpeg\n`);
  return Buffer.concat([header, frame, frame]);
}

export default async function globalSetup(): Promise<void> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    await page.setContent(LABEL);
    const png = PNG.sync.read(await page.screenshot());
    mkdirSync(path.dirname(FAKE_CAMERA_FILE), { recursive: true });
    writeFileSync(FAKE_CAMERA_FILE, toY4m(png));
  } finally {
    await browser.close();
  }
}
