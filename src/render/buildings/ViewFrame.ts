import type { FollowCamera } from '../FollowCamera';

/**
 * The camera of one frame as a plain matrix: screen = (a x + c y + e, b x + d y + f) for world metres.
 * Read once per frame from the camera, so the hot loops do not go through method calls.
 */
export class ViewFrame {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;
  /** world metres that one pixel straight down the screen stands for */
  downX = 0;
  downY = 1;
  width = 0;
  height = 0;

  update(cam: FollowCamera, width: number, height: number): void {
    this.e = cam.screenX(0, 0);
    this.f = cam.screenY(0, 0);
    this.a = cam.screenX(1, 0) - this.e;
    this.c = cam.screenX(0, 1) - this.e;
    this.b = cam.screenY(1, 0) - this.f;
    this.d = cam.screenY(0, 1) - this.f;
    const det = this.a * this.d - this.b * this.c;
    this.downX = -this.c / det;
    this.downY = this.a / det;
    this.width = width;
    this.height = height;
  }

  screenX(wx: number, wy: number): number {
    return this.a * wx + this.c * wy + this.e;
  }

  screenY(wx: number, wy: number): number {
    return this.b * wx + this.d * wy + this.f;
  }

  /** Screen position back to world metres, ground level. */
  worldX(sx: number, sy: number): number {
    const det = this.a * this.d - this.b * this.c;
    return (this.d * (sx - this.e) - this.c * (sy - this.f)) / det;
  }

  worldY(sx: number, sy: number): number {
    const det = this.a * this.d - this.b * this.c;
    return (-this.b * (sx - this.e) + this.a * (sy - this.f)) / det;
  }
}
