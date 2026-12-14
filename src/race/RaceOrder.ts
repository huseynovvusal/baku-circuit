import type { Car } from '@/sim/Car';

/**
 * Who is ahead of whom. Each car's progress is the distance it has covered along the lap since the order
 * started watching it, counted through the start line, so it also works for cars on different laps.
 */
export class RaceOrder {
  private readonly progress = new Map<number, number>();
  private readonly last = new Map<number, number>();

  constructor(private readonly trackLength: number) {}

  /** Call once per simulation step, or at least several times per lap. */
  update(cars: readonly Car[]): void {
    for (const car of cars) {
      const before = this.last.get(car.id);
      this.last.set(car.id, car.lapDistance);
      if (before === undefined) {
        this.progress.set(car.id, car.lapDistance);
        continue;
      }
      let step = car.lapDistance - before;
      if (step > this.trackLength / 2) step -= this.trackLength;
      else if (step < -this.trackLength / 2) step += this.trackLength;
      this.progress.set(car.id, (this.progress.get(car.id) ?? 0) + step);
    }
  }

  /** 1 for the leader. A car the order has not seen yet is last. */
  positionOf(carId: number): number {
    const mine = this.progress.get(carId);
    if (mine === undefined) return this.progress.size + 1;
    let ahead = 0;
    for (const [id, p] of this.progress) if (id !== carId && p > mine) ahead++;
    return ahead + 1;
  }

  get size(): number {
    return this.progress.size;
  }
}
