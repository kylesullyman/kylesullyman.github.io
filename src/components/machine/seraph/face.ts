/**
 * What the CRT shows. A tiny 2D canvas used as the monitor's texture: an eye
 * that follows the pointer, a heart when it is clicked, or whatever is typed.
 */

export const FACE_W = 128;
export const FACE_H = 96;

export const BLUE = '#1f1fff';
const PALE = '#f1f1ec';
const INK = '#0c0c0d';

const HEART = ['01100110', '11111111', '11111111', '11111111', '01111110', '00111100', '00011000'];

export class Face {
  readonly canvas = document.createElement('canvas');
  /** Off under reduced motion, where a paused frame could catch it shut. */
  blinks = true;
  private ctx: CanvasRenderingContext2D;
  private typed = '';
  private typedUntil = 0;
  private heartUntil = 0;
  private nextBlink = 2.5;

  constructor() {
    this.canvas.width = FACE_W;
    this.canvas.height = FACE_H;
    this.ctx = this.canvas.getContext('2d')!;
  }

  love(time: number) {
    this.heartUntil = time + 2.2;
    this.typedUntil = 0;
  }

  type(char: string, time: number) {
    if (time > this.typedUntil) this.typed = '';
    this.typed = (this.typed + char).slice(-18);
    this.typedUntil = time + 2.6;
    this.heartUntil = 0;
  }

  /** lookX / lookY are -1..1. */
  draw(time: number, lookX: number, lookY: number) {
    const { ctx } = this;
    ctx.fillStyle = BLUE;
    ctx.fillRect(0, 0, FACE_W, FACE_H);

    if (time < this.heartUntil) this.drawHeart(time);
    else if (time < this.typedUntil) this.drawTyped(time);
    else this.drawEye(time, lookX, lookY);
  }

  private drawHeart(time: number) {
    const { ctx } = this;
    const s = Math.sin(time * 9) > 0 ? 9 : 8;
    const ox = Math.round(FACE_W / 2 - 4 * s);
    const oy = Math.round(FACE_H / 2 - 3.5 * s);
    ctx.fillStyle = PALE;
    HEART.forEach((row, y) =>
      [...row].forEach((on, x) => on === '1' && ctx.fillRect(ox + x * s, oy + y * s, s, s)),
    );
  }

  private drawTyped(time: number) {
    const { ctx } = this;
    ctx.fillStyle = PALE;
    ctx.font = 'bold 26px "Courier New", monospace';
    ctx.textBaseline = 'top';
    const lines = this.typed.match(/.{1,6}/g) ?? [];
    lines.forEach((line, i) => ctx.fillText(line, 16, 12 + i * 25));
    if (time % 0.6 < 0.35) {
      const last = lines[lines.length - 1] ?? '';
      const full = last.length === 6 && lines.length < 3;
      ctx.fillRect(full ? 16 : 17 + last.length * 15.6, 12 + (lines.length - (full ? 0 : 1)) * 25, 12, 21);
    }
  }

  private drawEye(time: number, lookX: number, lookY: number) {
    const { ctx } = this;
    if (time > this.nextBlink + 0.22) this.nextBlink = time + 2 + Math.random() * 4;
    const t = (time - this.nextBlink) / 0.22;
    const open = this.blinks && t > 0 && t < 1 ? Math.max(0.06, Math.abs(t * 2 - 1)) : 1;

    ctx.save();
    ctx.translate(FACE_W / 2, FACE_H / 2);

    // Rays, like a devotional print.
    ctx.strokeStyle = PALE;
    ctx.lineWidth = 2;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + 0.11;
      const r = i % 2 ? 42 : 47;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 58 * 0.86, Math.sin(a) * 33);
      ctx.lineTo(Math.cos(a) * (r + 13), Math.sin(a) * r);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(-44, 0);
    ctx.quadraticCurveTo(0, -48 * open, 44, 0);
    ctx.quadraticCurveTo(0, 48 * open, -44, 0);
    ctx.fillStyle = PALE;
    ctx.fill();
    ctx.clip();

    const x = lookX * 17;
    const y = lookY * 7;
    const disc = (r: number, color: string, dx = 0, dy = 0) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      ctx.fill();
    };
    disc(19, INK);
    disc(16, BLUE);
    disc(9, INK);
    disc(4, PALE, 6, -6);
    ctx.restore();
  }
}
