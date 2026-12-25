import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

interface Blocker {
  position: { x: number; y: number; z: number };
  radius: number;
}

/**
 * Picks the few large bodies that look biggest from the camera and hands them to a shader as
 * `vec4` with centre and radius. The volumes of the storms treat them as soft spheres, because
 * the scene has no depth picture of rocks and planets.
 */
export class NearBlockers {
  readonly list: number[];
  private readonly ranking: { blocker: Blocker; size: number }[];

  constructor(
    blockers: readonly Blocker[],
    private readonly count: number,
  ) {
    this.list = new Array<number>(count * 4).fill(0);
    this.ranking = blockers.map((blocker) => ({ blocker, size: 0 }));
  }

  update(eye: Vector3): void {
    const { ranking, list, count } = this;
    for (const entry of ranking) {
      const { position, radius } = entry.blocker;
      const x = position.x - eye.x;
      const y = position.y - eye.y;
      const z = position.z - eye.z;
      entry.size = radius / Math.sqrt(x * x + y * y + z * z + 1);
    }
    ranking.sort(bySize);
    for (let i = 0; i < count; i++) {
      const blocker = ranking[i]?.blocker;
      list[i * 4] = blocker?.position.x ?? 0;
      list[i * 4 + 1] = blocker?.position.y ?? 0;
      list[i * 4 + 2] = blocker?.position.z ?? 0;
      // A radius of 0 ends the list for the shader.
      list[i * 4 + 3] = blocker?.radius ?? 0;
    }
  }
}

/**
 * GLSL for a ray through soft blockers. `hideBehind` gives in x how much of the light behind the
 * nearest blocker is hidden, in y the distance from which on that is so.
 */
export function blockerGlsl(count: number): string {
  return `
uniform vec4 blockers[${String(count)}];
vec2 hideBehind(vec3 eye, vec3 ray) {
  vec2 found = vec2(0.0, 1e9);
  for (int i = 0; i < ${String(count)}; i++) {
    float radius = blockers[i].w;
    if (radius <= 0.0) break;
    vec3 d = eye - blockers[i].xyz;
    float b = dot(d, ray);
    if (b > 0.0) continue;
    float miss = sqrt(max(dot(d, d) - b * b, 0.0)) / radius;
    float hides = smoothstep(1.0, 0.78, miss);
    if (hides > found.x) found = vec2(hides, -b - radius * 0.5);
  }
  return found;
}
`;
}

const bySize = (a: { size: number }, b: { size: number }): number => b.size - a.size;
