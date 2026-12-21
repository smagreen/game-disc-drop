/** Normalise degrees to [0, 360). */
export function norm(deg: number): number {
  const r = deg % 360
  return r < 0 ? r + 360 : r === 0 ? 0 : r
}

/** Smallest absolute difference between two angles, 0-180. */
export function angDiff(a: number, b: number): number {
  const d = norm(a - b)
  return d > 180 ? 360 - d : d
}

/** Clock angle (0 = up, clockwise) of a vector in board coords (y down). */
export function clockAngle(dx: number, dy: number): number {
  return norm((Math.atan2(dx, -dy) * 180) / Math.PI)
}
