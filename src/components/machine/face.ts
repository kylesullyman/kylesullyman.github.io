/**
 * What the CRT shows. A tiny 2D canvas used as the monitor's texture: a ^w^
 * that follows the pointer, or a heart when it is clicked.
 */

export const FACE_W = 128;
export const FACE_H = 96;

export const BLUE = '#1f1fff';
const PALE = '#f1f1ec';

const HEART = ['01100110', '11111111', '11111111', '11111111', '01111110', '00111100', '00011000'];

export class Face {
  readonly canvas = document.createElement('canvas');
  /** Off under reduced motion, where a paused frame could catch it shut. */
  blinks = true;
  private ctx: CanvasRenderingContext2D;
  private heartUntil = 0;
  private nextBlink = 2.5;

  constructor() {
    this.canvas.width = FACE_W;
    this.canvas.height = FACE_H;
    this.ctx = this.canvas.getContext('2d')!;
  }

  love(time: number) {
    this.heartUntil = time + 2.2;
  }

  /** lookX / lookY are -1..1. */
  draw(time: number, lookX: number, lookY: number) {
    const { ctx } = this;
    ctx.fillStyle = BLUE;
    ctx.fillRect(0, 0, FACE_W, FACE_H);

    if (time < this.heartUntil) this.drawHeart(time);
    else this.drawFace(time, lookX, lookY);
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

  private drawFace(time: number, lookX: number, lookY: number) {
    const { ctx } = this;
    if (time > this.nextBlink + 0.2) this.nextBlink = time + 2 + Math.random() * 4;
    const shut = this.blinks && time > this.nextBlink;

    ctx.save();
    ctx.translate(Math.round(FACE_W / 2 + lookX * 9), Math.round(FACE_H / 2 + lookY * 7));
    ctx.strokeStyle = PALE;
    ctx.lineWidth = 7;
    const line = (...points: [number, number][]) => {
      ctx.beginPath();
      points.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.stroke();
    };
    for (const x of [-35, 35]) {
      if (shut) line([x - 13, -2], [x + 13, -2]);
      else line([x - 12, 6], [x, -13], [x + 12, 6]);
    }
    line([-15, 0], [-8, 14], [0, 1], [8, 14], [15, 0]);
    ctx.restore();
  }
}
