/** Everything that makes one car type drive the way it does. SI units. */
export interface CarSpec {
  /** engine power per kilogram, W/kg */
  powerToWeight: number;
  /** air drag deceleration = dragCoef * v^2 */
  dragCoef: number;
  /** rolling resistance, m/s^2 */
  rolling: number;
  /** grip in g without downforce: sideways, under power, under braking */
  gripLateral: number;
  gripTraction: number;
  gripBraking: number;
  /** extra g of grip from downforce at aeroRefSpeed (grows with v^2) */
  aeroGrip: number;
  aeroRefSpeed: number;
  /** tightest turning the steering allows, rad/s */
  maxYawRate: number;
  /** speed below which steering authority fades to zero, m/s */
  steerFadeSpeed: number;
  /** how quickly sideways speed is pulled back in line, 1/s */
  corneringStiffness: number;
  reverseSpeed: number;
  /** body length and width, metres */
  length: number;
  width: number;
}

/** A current formula car: about 1000 hp per tonne, 340 km/h, 5 g in fast corners and under braking. */
export const FORMULA_SPEC: CarSpec = {
  powerToWeight: 900,
  dragCoef: 0.00105,
  rolling: 0.3,
  gripLateral: 1.9,
  gripTraction: 1.15,
  gripBraking: 1.9,
  aeroGrip: 3.1,
  aeroRefSpeed: 90,
  maxYawRate: 2.4,
  steerFadeSpeed: 7,
  corneringStiffness: 14,
  reverseSpeed: 8,
  length: 5.6,
  width: 2.0,
};
