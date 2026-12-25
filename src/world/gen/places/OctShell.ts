/** One flat side of an eight-sided shell, in the plane across the axis. */
export interface ShellSide {
  /** Ends in counter-clockwise order. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Outward normal, always a multiple of 45 degrees. */
  nx: number;
  ny: number;
  /** Along the side from the first end to the second. */
  tx: number;
  ty: number;
  length: number;
  /** Distance of the side from the axis. */
  distance: number;
}

export const SHELL_SIDES = 8;

/**
 * Box with cut corners, seen along the axis. All sides stand at multiples of 45 degrees, so
 * axis-aligned boxes in two frames are enough to collide with it.
 */
export class OctShell {
  readonly sides: readonly ShellSide[];

  constructor(
    readonly halfWidth: number,
    readonly halfHeight: number,
    readonly cut: number,
  ) {
    const w = halfWidth;
    const h = halfHeight;
    const c = cut;
    const corners = [
      [w, c - h],
      [w, h - c],
      [w - c, h],
      [c - w, h],
      [-w, h - c],
      [-w, c - h],
      [c - w, -h],
      [w - c, -h],
    ] as const;
    this.sides = corners.map(([x0, y0], k): ShellSide => {
      const [x1, y1] = corners[(k + 1) % SHELL_SIDES] ?? [0, 0];
      const length = Math.hypot(x1 - x0, y1 - y0);
      const tx = (x1 - x0) / length;
      const ty = (y1 - y0) / length;
      return { x0, y0, x1, y1, nx: ty, ny: -tx, tx, ty, length, distance: x0 * ty - y0 * tx };
    });
  }

  /** Regular shell with the given distance from the axis to every side. */
  static regular(distance: number): OctShell {
    return new OctShell(distance, distance, distance * (2 - Math.SQRT2));
  }

  /** Distance along a ray from a point inside to the shell; `hit` receives side and place. */
  exit(
    px: number,
    py: number,
    dx: number,
    dy: number,
    hit: { side: number; share: number },
  ): number {
    let nearest = Infinity;
    this.sides.forEach((side, k) => {
      const towards = dx * side.nx + dy * side.ny;
      if (towards <= 1e-6) return;
      const t = (side.distance - px * side.nx - py * side.ny) / towards;
      if (t < 0 || t >= nearest) return;
      nearest = t;
      hit.side = k;
      hit.share =
        ((px + dx * t - side.x0) * side.tx + (py + dy * t - side.y0) * side.ty) / side.length;
    });
    return nearest;
  }
}
