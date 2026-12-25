// A star with its corona, for the pictures of the missions (skykit.py). It paints one still picture,
// so it needs no maps of its own like the stars of the game (src/world/render/glsl/star.ts).
void main() {
  vec3 ray = normalize(vWorld - eye);
  vec3 oc = eye - center;
  float b = dot(oc, ray);
  vec3 closest = oc + ray * -b;
  float miss = length(closest) / radius;
  float edge = max(fwidth(miss), 1e-5);
  float inside = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, miss);

  vec3 disc = vec3(0.0);
  if (miss < 1.0 + edge) {
    float depth = sqrt(max(radius * radius - dot(closest, closest), 0.0));
    vec3 n = normalize(closest - ray * depth);
    float mu = max(dot(n, -ray), 0.0);
    vec3 q = n * surface.y;
    vec3 flow = warp3(q * 0.35 + vec3(0.0, time * 0.012, 0.0), 3);
    // Convection cells: bright middles, dark seams, moving slowly.
    vec4 cell = cells(q * 2.2 + flow * 1.6 + vec3(time * 0.03, 0.0, 0.0));
    float seams = smoothstep(0.0, 0.42, cell.y - cell.x);
    float grain = fbm(q * 5.0 + flow * 3.0 - time * 0.02, 4);
    float heat = 0.62 + 0.4 * seams + 0.4 * grain + flow.x * 0.55;
    float spots = smoothstep(0.24, 0.42, fbm(n * 2.3 + 8.0, 4)) * surface.z;
    heat *= 1.0 - 0.8 * spots;
    // Bright loops around the spots.
    heat += surface.z * 0.8 * pow(ridged(n * 3.1 + flow, 4), 4.0);
    float limb = 0.36 + 0.64 * pow(mu, 0.55);
    // Cooler light is redder: dark parts keep the colour, hot parts go to white.
    vec3 tone = pow(max(color, 0.02), vec3(mix(2.1, 0.75, clamp(heat, 0.0, 1.3))));
    disc = tone * heat * limb * surface.x;
  }

  // Corona: a steep inner glow and long streamers that follow the magnetic field.
  float r = max(miss, 1.0);
  vec3 dir = closest / max(length(closest), 1e-4);
  float fade = 1.0 - smoothstep(0.45, 1.0, miss * radius / extent);
  vec3 glowTone = pow(max(color, 0.02), vec3(0.9));
  vec3 corona = vec3(0.0);
  if (inside < 1.0) {
    vec3 stream = dir * 2.4 + vec3(0.0, time * 0.006, 0.0);
    float rays = fbm(stream + warp3(dir * 1.7 + time * 0.01, 2) * 0.8, 5) * 0.5 + 0.5;
    rays = mix(0.55, 1.55, smoothstep(0.28, 0.72, rays));
    float inner = 0.85 * exp(-(r - 1.0) * 9.0);
    float outer = 0.24 * rays / (r * r * r) + 0.028 / (r * r);
    corona = glowTone * (inner + outer) * surface.w * fade;
    // Flames standing on the limb.
    if (r < 1.16 && surface.z > 0.0) {
      float flame = ridged(dir * 7.0 + vec3(time * 0.02, 0.0, r * 0.7), 4);
      float height = 0.035 + 0.09 * smoothstep(0.15, 0.5, fbm(dir * 2.1 + 3.0, 3));
      float prominence = smoothstep(height, 0.0, r - 1.0) * smoothstep(0.35, 0.95, flame) * 1.1;
      corona += glowTone * prominence * surface.x * 0.4;
    }
  }

  // Beams of a pulsar, sweeping like a lighthouse.
  if (beams > 0.0) {
    float turn = time * 0.55;
    vec3 axis = normalize(vec3(sin(turn) * 0.42, 1.0, cos(turn) * 0.42));
    float along = dot(dir, axis);
    float off = sqrt(max(1.0 - along * along, 0.0));
    float width = 0.05 + 0.012 * r;
    float wisps = 0.7 + 0.6 * fbm(vec3(dir * 6.0) + vec3(0.0, 0.0, r * 0.35 - time * 1.4), 3);
    float beam = exp(-off * off / (width * width)) * wisps / (1.0 + r * 0.32);
    corona += glowTone * beam * beams * fade;
  }
  gl_FragColor = vec4(mix(corona, disc, inside), inside);
}
