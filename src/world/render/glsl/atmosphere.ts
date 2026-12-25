/** Light scattered by thin air on a sphere of radius 1. Shared by planet surfaces and sky shells. */
export const ATMOSPHERE_GLSL = `
/** Scattered colour and density. */
uniform vec4 air;
/** Height of the shell and share of haze. */
uniform vec2 airShape;

/**
 * Air between a point and space, in units of the air straight above the ground (after
 * C. Schueler). x is the planet radius and h the altitude in scale heights, c the cosine of the
 * angle to the zenith.
 */
float airMass(float x, float h, float c) {
  float s = sqrt(1.5708 * (x + h));
  if (c >= 0.0) return s / (s * c + 1.0) * exp(-h);
  float x0 = sqrt(max(1.0 - c * c, 0.0)) * (x + h);
  return 2.0 * sqrt(1.5708 * x0) * exp(min(x - x0, 40.0)) - s / (1.0 - s * c) * exp(-h);
}

vec3 airExtinction() {
  return air.rgb * air.a * 0.085 + air.a * airShape.y * 0.026;
}

/** Share of the sun light that reaches a point on the ground. */
vec3 sunThroughAir(float cosine) {
  float x = 5.5 / airShape.x;
  return exp(-min(airExtinction() * max(airMass(x, 0.0, cosine), 0.0), 50.0));
}

/** Adds the glow of the air along a ray from t0 to t1 and dims the light behind it. */
vec3 airLight(vec3 o, vec3 ray, float t0, float t1, vec3 toSun, vec3 sun, int steps, inout vec3 through) {
  float x = 5.5 / airShape.x;
  vec3 beta = air.rgb * air.a * 0.085;
  float haze = air.a * airShape.y * 0.026;
  float mu = dot(ray, toSun);
  float phase = 0.75 * (1.0 + mu * mu);
  // Haze shines around the sun.
  float g = 0.76;
  float forward = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.55;
  float dt = (t1 - t0) / float(steps);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < steps; i++) {
    vec3 p = o + ray * (t0 + (float(i) + 0.5) * dt);
    float r = length(p);
    float h = max((r - 1.0) * x, 0.0);
    float mass = exp(-h) * dt * x;
    float c = dot(p, toSun) / r;
    vec3 lit = exp(-min((beta + haze) * max(airMass(x, h, c), 0.0), 50.0));
    vec3 scattered = beta * phase + haze * forward;
    // Light that was scattered before softens the edge of the night.
    vec3 again = beta * 0.16 * smoothstep(-0.16, 0.25, c);
    vec3 step = (scattered * lit + again) * mass;
    vec3 dim = exp(-(beta + haze) * mass);
    sum += through * step;
    through *= dim;
  }
  return sum * sun;
}

/** Near and far crossing of a ray with a sphere around the origin; x > y means a miss. */
vec2 crossSphere(vec3 o, vec3 ray, float radius) {
  float b = dot(o, ray);
  float h = b * b - dot(o, o) + radius * radius;
  if (h < 0.0) return vec2(1.0, -1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
`;
