import type { CarInput } from '@/sim/types';
import type { Driver } from './Driver';

type Action = 'left' | 'right' | 'throttle' | 'brake' | 'overtake';

const KEYMAP: Readonly<Record<string, Action>> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  ArrowDown: 'brake',
  KeyS: 'brake',
  Space: 'brake',
  KeyO: 'overtake',
};

/** Arrow keys or WASD. Space also brakes. O held: Overtake Mode (when the car has earned it). */
export class KeyboardDriver implements Driver {
  private readonly held = new Set<Action>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      const a = KEYMAP[e.code];
      if (!a) return;
      this.held.add(a);
      e.preventDefault();
    });
    target.addEventListener('keyup', (e) => {
      const a = KEYMAP[e.code];
      if (a) this.held.delete(a);
    });
    target.addEventListener('blur', () => {
      this.held.clear();
    });
  }

  control(): CarInput {
    return {
      steer: (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0),
      throttle: this.held.has('throttle') ? 1 : 0,
      brake: this.held.has('brake') ? 1 : 0,
      ...(this.held.has('overtake') ? { overtake: true } : {}),
    };
  }
}
