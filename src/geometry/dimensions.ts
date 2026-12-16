/**
 * Shared non-client geometry constants. Kept free of React and three.js so
 * both the client geometry and the pure camera framing / extents modules
 * sample the same pond and stair dimensions.
 */

/** Overhang of the pond coping past the bank face (metres). */
export const POND_COPING_OVERHANG = 0.06;

/** Height of the pond railing above the bank top (metres). */
export const POND_RAILING_HEIGHT = 0.6;

/** Thickness of each stair side wall; the pond railing gap is sized to match. */
export const STEP_WALL_THICKNESS = 0.16;
