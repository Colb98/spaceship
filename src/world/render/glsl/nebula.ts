import { NOISE_GLSL } from './noise';

export const MAX_LOBES = 4;
export const MAX_NEBULA_LIGHTS = 4;

/**
 * Marches through a shell of gas around the viewer: billows and threads lit by young stars
 * inside, with dust in front that cuts dark lanes out of them. Colour is linear light, alpha is
 * the share of the star light behind that gets through.
 */
export const NEBULA_FRAGMENT = `
${NOISE_GLSL}
varying vec3 vDirection;
uniform vec3 deep;
uniform vec3 thin;
uniform vec3 dense;
uniform vec3 accent;
uniform vec3 offset;
/** brightness, coverage, scale, turbulence */
uniform vec4 shape;
/** filaments, dust, band strength, band width */
uniform vec4 shape2;
uniform vec3 bandNormal;
uniform float contrast;
#ifdef RIFT
/** middle and half length */
uniform vec4 riftAt;
uniform vec3 riftAlong;
/** color and half width */
uniform vec4 riftColor;
#endif
uniform vec4 lobes[${String(MAX_LOBES)}];
uniform float lobeStrength[${String(MAX_LOBES)}];
uniform vec4 lights[${String(MAX_NEBULA_LIGHTS)}];
uniform vec3 lightColors[${String(MAX_NEBULA_LIGHTS)}];

const int STEPS = 48;
const float NEAR = 1.0;
const float FAR = 2.3;

/** Where the chapter wants gas: soft banks around chosen directions. */
float macro(vec3 d) {
  float sum = 0.0;
  for (int i = 0; i < ${String(MAX_LOBES)}; i++) {
    float angle = acos(clamp(dot(d, lobes[i].xyz), -1.0, 1.0));
    float x = angle / max(lobes[i].w, 0.01);
    sum = max(sum, lobeStrength[i] * exp(-x * x * 1.1));
  }
  return sum;
}

float gasBody(vec3 q, vec3 w, float filaments) {
  float billow = fbm(q, 8) * 0.5 + 0.5;
  float thread = ridged(q * 1.15 + w * 1.7 + 9.0, 7);
  return mix(billow, billow * 0.45 + thread * 0.62, filaments);
}

void main() {
  vec3 d = normalize(vDirection);
  float brightness = shape.x;
  float coverage = shape.y;
  float scale = shape.z;
  float turbulence = shape.w;
  float filaments = shape2.x;
  float dustAmount = shape2.y;

  // The banks get ragged outlines from a very low noise, or their round shape would show.
  vec3 low = warp3(d * 1.3 + offset, 3);
  float bank = macro(normalize(d + low * 0.55));

  float stepSize = (FAR - NEAR) / float(STEPS);
  // A different start per pixel turns the layers of the march into fine grain.
  float jitter = hash3(ivec3(gl_FragCoord.xy, int(vDirection.z * 7.0 + vDirection.x * 13.0))).x;
  float threshold = 1.0 - coverage * 0.62 - bank * 0.3;
  float presence = smoothstep(0.02, 0.45, bank + coverage * 0.35);
  float T = 1.0;
  vec3 light = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    // Open sky, or gas so thick that nothing behind it shows.
    if (presence < 0.003 || T < 0.015) break;
    float t = NEAR + (float(i) + jitter) * stepSize;
    vec3 p = d * t;
    vec3 q = p * scale * 1.5 + offset;
    vec3 w = warp3(q * 0.75, 3);
    q += w * turbulence * 1.25;
    float body = gasBody(q, w, filaments);
    float gas = smoothstep(threshold - 0.1, threshold + 0.42, body) * presence;
    // Soft ends of the shell.
    float s = (t - NEAR) / (FAR - NEAR);
    gas *= smoothstep(0.0, 0.12, s) * smoothstep(1.0, 0.8, s);

    // Dust gathers in banks of its own in front of the glowing gas.
    float lanes = fbm(q * 0.62 + vec3(5.0, 61.0, -20.0) + w * 0.9, 7) * 0.5 + 0.5;
    float dust = smoothstep(0.53, 0.72, lanes) * dustAmount * smoothstep(0.7, 0.15, s) * presence;
    if (gas + dust < 0.003) continue;

    vec3 own = mix(thin, dense, smoothstep(0.05, 0.7, gas));
    vec3 glow = own * 0.2;
    vec3 onDust = vec3(0.0);
    float here = fbm(q, 4);
    for (int j = 0; j < ${String(MAX_NEBULA_LIGHTS)}; j++) {
      vec3 at = lights[j].xyz * mix(NEAR, FAR, lights[j].w);
      vec3 toLight = at - p;
      float r2 = dot(toLight, toLight);
      float power = max(lightColors[j].r, max(lightColors[j].g, lightColors[j].b));
      if (power <= 0.0) continue;
      float reach = 1.0 / (1.0 + r2 * 4.5 + r2 * r2 * 5.0);
      // Fades to nothing instead of stopping, so the saving leaves no edge.
      float used = smoothstep(0.025, 0.06, reach);
      if (used <= 0.0) continue;
      reach *= used;
      // Gas between here and the light keeps its light away: this gives the billows their form.
      vec3 dir = normalize(toLight);
      float between = max(fbm(q + dir * 0.16, 4) - here + 0.12, 0.0) * 3.4
        + smoothstep(threshold - 0.1, threshold + 0.4, fbm(q + dir * 0.55, 3) * 0.5 + 0.5);
      float shade = exp(-between * 2.4);
      // Close to a light the gas takes its colour, further out it keeps its own.
      vec3 lit = mix(own * 2.6 * power, lightColors[j], smoothstep(0.2, 0.95, reach));
      glow += lit * reach * (0.05 + shade * 1.9);
      // Thin fronts facing a light glow in the accent colour.
      glow += accent * reach * shade * smoothstep(0.03, 0.2, gas) * smoothstep(0.6, 0.2, gas) * 0.9;
      onDust += mix(own, lightColors[j], 0.5) * reach * shade;
    }
    float thick = (gas * (2.4 + 6.0 * coverage * coverage) + dust * 15.0) * stepSize;
    float hidden = 1.0 - exp(-thick);
    vec3 color = (glow * gas + onDust * dust * 0.5) / max(gas + dust * 2.6, 1e-3);
    light += T * color * hidden * 1.35;
    T *= 1.0 - hidden;
  }

  // Unresolved stars of the galaxy, cut by their own dark lanes.
  float across = dot(d, bandNormal) + fbm(d * 2.2 + offset, 4) * 0.16;
  float width = shape2.w;
  float band = exp(-across * across / (width * width));
  float clumps = 0.45 + 0.9 * smoothstep(-0.35, 0.55, fbm(d * 3.4 - offset, 6));
  float rift = exp(-across * across / (width * width * 0.14));
  float lane = smoothstep(-0.12, 0.3, fbm(d * vec3(4.6) + offset * 1.7, 6) + rift * 0.24 - 0.06);
  vec3 bandLight = mix(vec3(0.75, 0.83, 1.0), vec3(1.0, 0.82, 0.64), rift) * 0.034;
  bandLight = mix(bandLight, bandLight * (thin + dense * 0.5) * 9.0, 0.35);
  float through = 1.0 - lane * rift * 0.85;
  vec3 back = deep + bandLight * band * clumps * shape2.z * through;

  vec3 color = back * T + light * brightness;
  // Deepens the shadows and lifts the lit fronts, which gives the banks their depth.
  float bright = dot(color, vec3(0.3, 0.55, 0.15));
  color *= clamp(pow(bright / 0.11 + 0.02, contrast), 0.3, 2.6);
#ifdef RIFT
  {
    // A crack in space: a jagged line, black inside, with torn light along its lips.
    vec3 side = normalize(cross(riftAt.xyz, riftAlong));
    float along = dot(d, riftAlong) / riftAt.w;
    float bend = fbm(vec3(along * 2.1, offset.x, 4.0), 6) * 0.34 + fbm(vec3(along * 9.0, offset.y, 9.0), 4) * 0.07;
    float off = dot(d, side) - bend * riftAt.w * 0.55;
    float front = smoothstep(0.0, 0.3, dot(d, riftAt.xyz));
    float taper = pow(max(1.0 - along * along, 0.0), 0.8) * front;
    // The two lips are torn independently, so the gap opens and closes.
    float left = riftColor.a * taper * taper * (0.35 + 1.5 * abs(fbm(vec3(along * 3.7, 2.0, offset.z), 7)) * 2.0);
    float right = riftColor.a * taper * taper * (0.35 + 1.5 * abs(fbm(vec3(along * 4.3, 31.0, offset.z), 7)) * 2.0);
    float x = off > 0.0 ? off - right : -off - left;
    float ragged = fbm(vec3(d * 30.0) + low, 5) * 0.012 * taper;
    x += ragged;
    float inside = smoothstep(0.0015, -0.0015, x) * step(0.001, taper);
    float heat = 0.35 + 0.65 * smoothstep(-0.15, 0.35, fbm(d * 14.0 - offset, 5));
    float lips = exp(-abs(x) / 0.0016) * heat * smoothstep(0.0, 0.25, taper);
    // Cracks that branch off into the space around it.
    float branch = abs(fbm(d * 7.5 + low * 1.5 + offset, 6));
    float cracks = smoothstep(0.012, 0.0, branch) * exp(-max(x, 0.0) / 0.055) * taper;
    float glow = exp(-max(x, 0.0) / 0.05) * taper;
    float smoke = 0.5 + fbm(d * 11.0 + low * 2.0, 6);
    vec3 far = (dense.bgr * 0.5 + riftColor.rgb * 0.12) * pow(max(fbm(d * 6.0 + offset.zxy, 7) + 0.35, 0.0), 2.6);
    color = mix(color, far * 0.55, inside);
    T *= 1.0 - inside * 0.35;
    color += riftColor.rgb * (lips * 3.2 + cracks * 0.75 * (1.0 - inside) + glow * smoke * 0.1 * (1.0 - inside));
  }
#endif
  gl_FragColor = vec4(max(color, 0.0), T * mix(1.0, through, band));
}
`;
