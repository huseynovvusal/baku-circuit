/** What a particle is decides how it moves and how it is drawn. */
export const enum ParticleKind {
  /** grows, fades, drifts and rises a little */
  Smoke = 0,
  /** fast and bright, falls, bounces once, dies on the second touch */
  Spark,
  /** a piece of bodywork: flies, falls, bounces, then lies on the road before it fades */
  Chip,
  /** rubber crumbs and grit: small, low, gone when they land */
  Dust,
  /** a tongue of exhaust flame: bright, gone in a tenth of a second, floats without falling */
  Flame,
  /** a fleck of shimmering hot air behind the exhaust: faint, short-lived, floats */
  Haze,
}
export const PARTICLE_KINDS = 6;
