/** Everything that decides how the pigeon feels. Metres, seconds, radians. */
export const TUNING = {
  /** Collision sphere; the feet are exactly this far below the centre. */
  radius: 0.12,
  gravity: 9.8,

  flight: {
    /** Below this speed the wings no longer carry the full weight. */
    stallSpeed: 5.5,
    /** Flapping stops accelerating at this speed. */
    flapTopSpeed: 17,
    flapThrust: 14,
    /** Share of the missing lift that flapping makes up for; above 1 it can climb from a hover. */
    flapSupport: 1.25,
    /** Air resistance growing with speed and the one dominating slow flight. */
    drag: 0.0058,
    inducedDrag: 60,
    maxSpeed: 32,
    /** How quickly the flight path follows the beak. */
    alignment: 5,
    turnRate: 2.7,
    pitchRate: 3.2,
    rollPerTurn: 0.42,
    maxRoll: 1.15,
    /** Extra turning with A / D. */
    steerRate: 1.7,
  },

  dive: { lift: 0.4, drag: 0.35 },
  brake: { drag: 0.09, base: 4, sinkSpeed: 2, sinkResponse: 5 },

  landing: {
    /** Steepest surface that can be stood on, as the y component of its normal. */
    minNormalY: 0.6,
    /** Without braking the pigeon only settles when it is slower than this. */
    maxSpeed: 7,
    /** Hitting anything harder than this knocks the pigeon back. */
    maxImpact: 6.5,
    bounce: 0.45,
    stunTime: 0.5,
  },

  takeoff: { up: 4.6, forward: 3.2, boostTime: 0.45 },

  ground: {
    walkSpeed: 0.9,
    runSpeed: 2.4,
    acceleration: 9,
    turnRate: 9,
    /** Tallest edge that is walked over in one go. */
    stepHeight: 0.16,
    /** Losing the ground by more than this means falling off. */
    dropHeight: 0.3,
  },

  bounds: { margin: 45, ceiling: 170, push: 14 },
};
