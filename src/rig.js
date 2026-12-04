// World units are metres. The bicycle faces +X, with its right pedal at +Z.
export const WHEEL_RADIUS = 0.71;
export const CRANK_CENTER = Object.freeze({ x: -0.08, y: 0.8 });
export const CRANK_RADIUS = 0.23;
export const PEDAL_LATERAL_OFFSET = 0.29;
export const PEDAL_TOP_HEIGHT = 0.042; // Top of the grip, measured from the pedal spindle.
export const CHAINRING_RADIUS = 0.179;
export const SPROCKET_RADIUS = 0.087;
export const GEAR_RATIO = CHAINRING_RADIUS / SPROCKET_RADIUS;
export const BASE_SPEED_MPS = 3.55;

// Write into the supplied Three.js vector to avoid allocating on each animation frame.
export function setPedalPosition(position, angle, side) {
  return position.set(
    CRANK_CENTER.x + side * CRANK_RADIUS * Math.cos(angle),
    CRANK_CENTER.y + side * CRANK_RADIUS * Math.sin(angle),
    side * PEDAL_LATERAL_OFFSET,
  );
}
