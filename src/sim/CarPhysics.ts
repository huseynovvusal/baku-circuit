import { clamp, sign } from '@/core/math';
import type { Car } from './Car';
import { towDragFactor } from './Slipstream';
import type { CarInput } from './types';

const G = 9.81;

/**
 * Arcade car model in the spirit of the Dustline engine, retuned for a formula car in SI units:
 * the steering sets a yaw rate, the tyres pull the sideways speed back in line up to a grip limit, and
 * that limit grows with the square of the speed (downforce). Deterministic: same state and input, same result.
 */
export class CarPhysics {
  /** Available grip in m/s^2 at a speed, before any driver-induced loss. */
  static gripAt(car: Car, speed: number, base: number): number {
    const s = car.spec;
    return G * (base + s.aeroGrip * (speed / s.aeroRefSpeed) ** 2);
  }

  step(car: Car, input: CarInput, surfaceGrip: number, dt: number): void {
    const s = car.spec;
    this.smoothInputs(car, input, dt);
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    let vf = car.vx * ca + car.vy * sa;
    let vl = -car.vx * sa + car.vy * ca;
    const speed = Math.abs(vf);
    const prevVf = vf;

    vf = this.driveAndBrake(car, vf, surfaceGrip, dt);

    // sideways grip
    let latMax = CarPhysics.gripAt(car, speed, s.gripLateral) * surfaceGrip;
    car.slide = clamp(
      car.slide + (Math.abs(vl) * s.corneringStiffness > latMax ? 4 : -2.5) * dt,
      0,
      1,
    );
    // tyres that have let go hold less than just before: a slide carries on until the car slows or straightens
    latMax *= 1 - 0.18 * car.slide;
    const turning = clamp(Math.abs(car.steer) * 1.6, 0, 1);
    // braking with the wheel turned unloads the rear, power at low speed spins it up
    const trail = car.brake * car.brakeBite * turning * clamp((speed - 12) / 20, 0, 1);
    const powerSlide = car.throttle * turning * clamp(1 - speed / 40, 0, 1);
    latMax *= 1 - 0.4 * trail - 0.3 * powerSlide;
    const dv = clamp(-vl * Math.min(1, s.corneringStiffness * dt), -latMax * dt, latMax * dt);
    // gripping tyres bend the path without costing much speed, only a real slide scrubs it off
    if (vf > 0)
      vf = Math.sqrt(Math.max(0, vf * vf + (0.9 - 0.5 * car.slide) * (vl * vl - (vl + dv) ** 2)));
    vl += dv;
    if (Math.abs(vl) > 1)
      vf -= sign(vf) * Math.min(Math.abs(vf), Math.abs(vl) * 0.5 * car.slide * dt);

    // steering: never asks for more than about the grip can give, so the car understeers at the limit
    const av = Math.abs(vf);
    let yawMax = Math.min(
      s.maxYawRate * clamp(av / s.steerFadeSpeed, 0, 1),
      (1.1 * CarPhysics.gripAt(car, av, s.gripLateral) * surfaceGrip) / Math.max(av, 4),
    );
    yawMax *= 1 + 0.25 * trail + 0.3 * powerSlide;
    const target = car.steer * yawMax * (vf >= -0.5 ? 1 : -1);
    car.yawRate += (target - car.yawRate) * Math.min(1, 12 * dt);
    if (Math.abs(car.steer) < 0.15 && av > 8 && Math.abs(vl) > 1.5)
      car.yawRate += clamp(Math.atan2(vl, av), -0.6, 0.6) * 2.5 * dt; // self-straighten
    car.heading += car.yawRate * dt;

    car.vx = ca * vf - sa * vl;
    car.vy = sa * vf + ca * vl;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.forwardSpeed = vf;
    car.sideSpeed = vl;

    // body attitude, only for drawing
    const latAcc = -dv / dt;
    const longAcc = (vf - prevVf) / dt;
    car.roll += (clamp(latAcc / 420 + vl / 60, -0.16, 0.16) - car.roll) * Math.min(1, 10 * dt);
    car.pitch += (clamp(-longAcc / 520, -0.14, 0.14) - car.pitch) * Math.min(1, 8 * dt);
    car.hitCooldown = Math.max(0, car.hitCooldown - dt);
  }

  private smoothInputs(car: Car, input: CarInput, dt: number): void {
    const want = clamp(input.steer, -1, 1);
    // returning to centre is quicker than winding lock on
    const rate = want === 0 || sign(want) !== sign(car.steer) ? 9 : 5.5;
    car.steer += clamp(want - car.steer, -rate * dt, rate * dt);
    car.throttle = clamp(input.throttle, 0, 1);
    car.brake = clamp(input.brake, 0, 1);
    car.brakeBite = car.brake > 0 ? Math.min(1, car.brakeBite + dt * 6) : 0;
  }

  private driveAndBrake(car: Car, vfIn: number, surfaceGrip: number, dt: number): number {
    const s = car.spec;
    let vf = vfIn;
    const speed = Math.abs(vf);
    if (car.throttle > 0) {
      const traction = CarPhysics.gripAt(car, speed, s.gripTraction) * surfaceGrip;
      const engine = (s.powerToWeight * car.powerFactor) / Math.max(speed, 6);
      vf += Math.min(traction, engine) * car.throttle * dt;
    }
    if (car.brake > 0) {
      const decel =
        CarPhysics.gripAt(car, speed, s.gripBraking) * surfaceGrip * car.brake * car.brakeBite;
      if (vf > 0.5) vf = Math.max(0, vf - decel * dt);
      else if (car.throttle === 0) vf = Math.max(-s.reverseSpeed, vf - 4 * car.brake * dt); // reverse gear
    }
    const drag = s.dragCoef * towDragFactor(car.tow) * car.dragFactor;
    vf -= sign(vf) * Math.min(Math.abs(vf), (drag * vf * vf + s.rolling) * dt);
    return vf;
  }
}
