import type { HudState, RadarContact } from '@/contracts/hud';

import { el } from '../dom';

const COLOURS: Readonly<Record<RadarContact['kind'], string>> = {
  enemy: '#e08bff',
  elite: '#f3b8ff',
  boss: '#f3b8ff',
  objective: '#ffbe5c',
  target: '#ffbe5c',
  lightGoal: '#ffe9b8',
  cover: '#6dffae',
  station: '#6fe3ff',
  pickup: '#ffe2ae',
  ally: '#a9f0ff',
  // Not drawn: red is kept for the arrows and the warnings in space.
  danger: '',
};

/** Height of a contact that is as far above the ship as the radar reaches, part of the width. */
const STEM = 0.15;
/** How flat the disc looks. */
const TILT = 0.34;

/**
 * Tilted disc seen from behind the ship: near and far lie on the disc, a stem shows how far
 * above or below the ship a contact is.
 */
export class Radar {
  readonly root = el('div', 'radar');
  private readonly canvas = el('canvas', 'radar-canvas');
  private readonly context = this.canvas.getContext('2d');
  private width = 0;
  private height = 0;

  constructor() {
    this.root.append(this.canvas);
  }

  /** Reads the size from the page. Call when the window changes, never per frame. */
  measure(): void {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * scale);
    this.canvas.height = Math.round(this.height * scale);
    this.context?.setTransform(scale, 0, 0, scale, 0, 0);
  }

  update(state: HudState): void {
    const { context, width, height } = this;
    if (!context || width === 0) return;
    const cx = width / 2;
    const cy = height * 0.55;
    const rx = width * 0.47;
    const ry = rx * TILT;
    context.clearRect(0, 0, width, height);

    context.fillStyle = 'rgba(4, 10, 16, 0.5)';
    ellipse(context, cx, cy, rx, ry);
    context.fill();
    context.lineWidth = 1;
    context.strokeStyle = 'rgba(168, 220, 236, 0.5)';
    ellipse(context, cx, cy, rx, ry);
    context.stroke();
    context.strokeStyle = 'rgba(168, 220, 236, 0.2)';
    ellipse(context, cx, cy, rx * 0.5, ry * 0.5);
    context.stroke();
    // What lies between these two lines is in view.
    context.beginPath();
    context.moveTo(cx - rx * 0.6, cy - ry * 0.8);
    context.lineTo(cx, cy);
    context.lineTo(cx + rx * 0.6, cy - ry * 0.8);
    context.stroke();
    context.fillStyle = '#e8f7fb';
    context.beginPath();
    context.moveTo(cx, cy - 4.5);
    context.lineTo(cx + 4, cy + 3.5);
    context.lineTo(cx, cy + 1.5);
    context.lineTo(cx - 4, cy + 3.5);
    context.fill();

    for (const contact of state.radar) {
      const colour = COLOURS[contact.kind];
      if (!colour) continue;
      const x = cx + contact.x * rx;
      const ground = cy - contact.z * ry;
      const y = ground - contact.y * width * STEM;
      context.strokeStyle = colour;
      context.fillStyle = colour;
      context.globalAlpha = 0.45;
      context.beginPath();
      context.moveTo(x, ground);
      context.lineTo(x, y);
      context.stroke();
      context.globalAlpha = 1;
      drawContact(context, contact.kind, x, y);
    }
  }
}

function drawContact(
  context: CanvasRenderingContext2D,
  kind: RadarContact['kind'],
  x: number,
  y: number,
): void {
  if (kind === 'target') {
    // Two brackets around a point, as in space.
    context.lineWidth = 1.4;
    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(x + side * 2, y - 4);
      context.lineTo(x + side * 4.5, y - 4);
      context.lineTo(x + side * 4.5, y + 4);
      context.lineTo(x + side * 2, y + 4);
      context.stroke();
    }
    context.lineWidth = 1;
    context.fillRect(x - 1, y - 1, 2, 2);
    return;
  }
  if (kind === 'objective' || kind === 'station' || kind === 'cover') {
    context.lineWidth = 1.6;
    const r = 4;
    context.beginPath();
    context.moveTo(x, y - r);
    context.lineTo(x + r, y);
    context.lineTo(x, y + r);
    context.lineTo(x - r, y);
    context.closePath();
    context.stroke();
    context.lineWidth = 1;
    return;
  }
  const size = kind === 'boss' ? 4.6 : kind === 'elite' ? 3.2 : kind === 'pickup' ? 1.5 : 2.3;
  context.beginPath();
  context.arc(x, y, size, 0, Math.PI * 2);
  context.fill();
}

function ellipse(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
): void {
  context.beginPath();
  context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}
