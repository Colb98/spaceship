import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import { clamp, smoothstep, upToRef } from '@/gameplay/mathUtils';
import type { SpotTracker, TrackedSpot } from '@/view/SpotTracker';
import { DEPTH_GLSL, FRAME_GLSL } from '@/vfx/glsl';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from '@/vfx/VfxFrame';

import type { HazardContext, HazardView } from './HazardContext';

const CAPACITY = 72;
/** The quad is larger than the ring, for the waves that close in on it. */
const MARGIN = 2.1;

/** Shapes of the batch. The numbers are used by the shader. */
const MarkKind = { Ring: 0, Chevron: 1, Gate: 2, Ricochet: 3 } as const;
type MarkKind = (typeof MarkKind)[keyof typeof MarkKind];

/** The ring hugs its part, and is never smaller than this many pixels in radius. */
const SNUG = 1.14;
const LEAST_PIXELS = { strong: 13, faint: 8 } as const;
/** Seconds between two waves of a part that has just opened, and the number of them. */
const WAVE_SECONDS = 0.8;
const WAVES = 2;
/** Frames along the way in: metres between two of them, half of their width. */
const GATE = { gap: 78, half: 24, most: 11, before: 70 } as const;
/** Arrows around the hull: size in metres and in pixels, whichever is more. */
const ARROW = { metres: 8, pixels: 9, count: 3 } as const;
const RICOCHETS = 6;
const RICOCHET_SECONDS = 0.34;

/** What can be shot. The same gold on the marks, on the models and in the HUD. */
export const WEAK_GOLD = new Color3(1, 0.62, 0.18);

const vertexSource = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec4 place;
attribute vec4 across;
attribute vec4 upward;
attribute vec4 look;
attribute vec4 mood;
varying vec2 vUv;
varying float vKind;
varying float vAlpha;
varying vec4 vLook;
varying vec4 vMood;
varying float vView;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = position.xy * ${MARGIN.toFixed(2)};
  vKind = across.w;
  vAlpha = upward.w;
  vLook = look;
  vMood = mood;
  vView = 0.0;
  if (place.w <= 0.0) return;
  vec3 p = place.xyz + (across.xyz * vUv.x + upward.xyz * vUv.y) * place.w;
  gl_Position = viewProjection * vec4(p, 1.0);
  vView = dot(p - eye, eyeForward);
}`;

const fragmentSource = `
precision highp float;
${DEPTH_GLSL}
varying vec2 vUv;
varying float vKind;
varying float vAlpha;
/** condition 0..3, focus, wave (below 0 for none), flash of a hit */
varying vec4 vLook;
/** sight, softness, turn, radius in pixels */
varying vec4 vMood;
varying float vView;
const float THIRD = 2.0943951;
const vec3 GOLD = vec3(${WEAK_GOLD.r.toFixed(2)}, ${WEAK_GOLD.g.toFixed(2)}, ${WEAK_GOLD.b.toFixed(2)});
/** Coverage of a stroke of half width w at distance d. */
float stroke(float d, float w, float px) { return 1.0 - smoothstep(w - px * 0.6, w + px * 0.6, d); }
float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
}
/** Three brackets around the part, one for each step of its condition. x lit, y shade. */
vec2 brackets(vec2 p, float px) {
  float focus = vLook.y;
  float r = length(p);
  float turned = atan(p.y, p.x) + vMood.z;
  float index = floor(turned / THIRD);
  float a = turned - (index + 0.5) * THIRD;
  float left = mod(index, 3.0) < vLook.x ? 1.0 : 0.0;
  float reach = mix(0.80, 0.90, focus);
  float width = max(mix(1.15, 1.9, focus) * (1.0 + 0.3 * vLook.w) * px, 0.014);
  // The way along the ring in units of its radius, so that strokes keep their width.
  float over = max(abs(a) - reach, 0.0) * r;
  float arc = length(vec2(r - 1.0, over));
  // Hooks at both ends: brackets, and never mistaken for the even circle of a warning.
  vec2 q = vec2((reach - abs(a)) * r, r);
  float hook = segment(q, vec2(0.0, 1.0), vec2(0.0, 0.84 - 0.04 * focus));
  // A tooth in the middle that points at the part once the crosshair is on it.
  float tooth = abs(a) * r - (r - 0.72) * 0.42;
  tooth = max(tooth, max(0.72 - r, r - 0.95));
  float d = min(arc, hook);
  float lit = stroke(d, width, px) * mix(0.22, 1.0, left);
  lit = max(lit, stroke(tooth, 0.0, px) * smoothstep(0.35, 0.9, focus) * left);
  float shade = stroke(d, width + 2.0 * px, px * 2.4) * mix(0.4, 0.8, left);
  return vec2(lit, shade);
}
void main() {
  float px = 1.0 / max(vMood.w, 1.0);
  float light = 0.0;
  float shade = 0.0;
  vec3 color = GOLD;
  if (vKind < 0.5) {
    vec2 marks = brackets(vUv, px);
    float r = length(vUv);
    float dashes = step(0.45, fract((atan(vUv.y, vUv.x) + vMood.z) * 24.0 / 6.2831853));
    float outline = stroke(abs(r - 1.0), 0.75 * px, px) * dashes;
    // Behind the hull nothing is left of it but a broken line.
    light = mix(outline * 0.42, marks.x, vMood.x);
    shade = mix(outline * 0.3, marks.y, vMood.x);
    if (vLook.z >= 0.0) {
      // Three arcs that close in: they lead the eye to the part, a blast would run away from it.
      float at = 1.0 + 0.95 * (1.0 - vLook.z) * (1.0 - vLook.z);
      float turned = atan(vUv.y, vUv.x) + vMood.z;
      float beside = abs(turned - (floor(turned / THIRD) + 0.5) * THIRD);
      float arcs = 1.0 - smoothstep(0.42, 0.46, beside);
      float wave = stroke(abs(r - at), 1.3 * px, px) * arcs * smoothstep(0.0, 0.35, vLook.z);
      light = max(light, wave * mix(0.4, 0.9, vMood.x));
    }
    color = mix(color, vec3(1.0, 0.93, 0.78), clamp(0.12 * vLook.y + 0.5 * vLook.w, 0.0, 1.0));
    color *= 1.0 + 0.2 * vLook.y + 0.6 * vLook.w;
  } else if (vKind < 1.5) {
    vec2 p = vec2(abs(vUv.x), vUv.y);
    float d = segment(p, vec2(0.0, 0.62), vec2(0.82, -0.36));
    float w = max(1.3 * px, 0.16);
    light = stroke(d, w, px);
    shade = stroke(d, w + 1.8 * px, px * 2.0) * 0.6;
  } else if (vKind < 2.5) {
    vec2 p = abs(vUv);
    float d = min(segment(p, vec2(1.0, 0.52), vec2(1.0, 1.0)), segment(p, vec2(0.52, 1.0), vec2(1.0, 1.0)));
    float w = clamp(0.02, 1.0 * px, 2.2 * px);
    light = stroke(d, w, px);
    shade = stroke(d, w + 1.6 * px, px * 2.0) * 0.45;
  } else {
    // A small shut shield where the shot glanced off.
    vec2 p = vec2(abs(vUv.x), vUv.y);
    float d = min(segment(p, vec2(0.0, 0.92), vec2(0.72, 0.66)), segment(p, vec2(0.72, 0.66), vec2(0.66, -0.1)));
    d = min(d, segment(p, vec2(0.66, -0.1), vec2(0.0, -0.95)));
    float w = max(1.2 * px, 0.085);
    light = stroke(d, w, px);
    shade = stroke(d, w + 2.0 * px, px * 2.0) * 0.6;
    color = vec3(0.6, 0.68, 0.76);
  }
  // Not over the ship of the player, which is closer than anything that is marked.
  float free = vView > 90.0 ? smoothstep(34.0, 42.0, sceneDistance()) : 1.0;
  light *= vAlpha * free;
  shade *= vAlpha * free;
  if (light + shade < 0.004) discard;
  gl_FragColor = vec4(color * 1.25 * light, max(light, shade));
}`;

interface Ricochet {
  readonly position: Vector3;
  birth: number;
}

/**
 * Gold brackets around the parts of large enemies that can be hit now, arrows to those on the far
 * side, frames along the way in to a hidden heart, and a small grey shield where armour has stopped
 * a shot. All of it is one draw call.
 */
export class WeakSpotMarks implements HazardView {
  private readonly quads: InstancedQuads<'place' | 'across' | 'upward' | 'look' | 'mood'>;
  private readonly ricochets: Ricochet[] = Array.from({ length: RICOCHETS }, () => ({
    position: new Vector3(),
    birth: -Infinity,
  }));
  private readonly unsubscribe: () => void;
  private count = 0;
  private cursor = 0;

  constructor(
    private readonly context: HazardContext,
    private readonly spots: SpotTracker,
  ) {
    const { world, vfx } = context;
    const { frame } = vfx;
    const material = frame.createMaterial('weakSpotMarks', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'place', 'across', 'upward', 'look', 'mood'],
      alphaMode: Constants.ALPHA_PREMULTIPLIED,
      usesDepth: true,
    });
    // Part of the instruments: the hull dims a mark, it does not cut it.
    material.depthFunction = Constants.ALWAYS;
    this.quads = new InstancedQuads(
      'weakSpotMarks',
      CAPACITY,
      { place: 4, across: 4, upward: 4, look: 4, mood: 4 },
      material,
      frame.scene,
    );
    this.quads.mesh.renderingGroupId = EFFECT_GROUP;
    // Under the warnings, which nothing may hide.
    this.quads.mesh.alphaIndex = EFFECT_ORDER.telegraphs - 1;
    this.unsubscribe = world.events.on('hit', ({ sourceId, faction, isDeflected, position }) => {
      if (!isDeflected || faction !== 'alien' || sourceId !== world.player?.id) return;
      const entry = this.ricochets[this.cursor];
      this.cursor = (this.cursor + 1) % RICOCHETS;
      if (!entry) return;
      entry.position.copyFrom(position);
      entry.birth = vfx.birth;
    });
  }

  update(now: number, dt: number, blend: number): void {
    const { eye, eyeForward, eyeUp, pixel } = this.context.kit.frame;
    this.spots.update(eye, eyeForward, pixel, blend, dt);
    this.count = 0;
    Vector3.CrossToRef(eyeUp, eyeForward, eyeRight);
    for (const spot of this.spots.spots) this.drawSpot(spot, now);
    this.drawLane(now);
    this.drawWayRound(now);
    for (const { position, birth } of this.ricochets) {
      const age = (now - birth) / RICOCHET_SECONDS;
      if (age < 0 || age >= 1) continue;
      const size = Math.max(2.2, this.metresPerPixel(position) * 9) * (0.8 + 0.5 * age);
      this.add(MarkKind.Ricochet, position, size, eyeRight, eyeUp, (1 - age) ** 1.5);
      this.look(0, 0, -1, 0, 1, 1, 0);
    }
    this.quads.upload(this.count);
  }

  warmUp(): void {
    this.quads.warmUp();
  }

  dispose(): void {
    this.unsubscribe();
    this.quads.dispose();
  }

  private drawSpot(spot: TrackedSpot, now: number): void {
    const { presence, weight, focus, sight, position, openFor, state } = spot;
    if (presence < 0.02) return;
    const { eyeUp } = this.context.kit.frame;
    const least = LEAST_PIXELS.faint + (LEAST_PIXELS.strong - LEAST_PIXELS.faint) * weight;
    const pixel = this.metresPerPixel(position);
    // Comes in from outside, and closes around the part when the crosshair gets there.
    const settle = 1 + 0.6 * (1 - presence) + 0.16 * (1 - focus);
    const size = Math.max(spot.girth * SNUG, least * pixel) * settle;
    const calls = openFor / WAVE_SECONDS;
    const wave = spot.isKey && calls < WAVES ? calls % 1 : -1;
    // A joint that is only half open gets half of the attention.
    const soft = 0.55 + 0.45 * smoothstep(0.45, 0.9, spot.softness);
    const alpha = presence * Math.max(weight, focus) * soft;
    this.add(MarkKind.Ring, position, size, eyeRight, eyeUp, alpha);
    const turn = (now % 1000) * 0.32;
    this.look(PartState.Broken - state, focus, wave, spot.hit, sight, spot.softness, turn);
  }

  /** Frames that lead inside, one after the other lit. Those behind the pilot are gone. */
  private drawLane(now: number): void {
    const { lane, laneOwner } = this.spots;
    if (!lane || !laneOwner) return;
    lane.to.subtractToRef(lane.from, way);
    const length = way.length() - GATE.before;
    if (length < GATE.gap) return;
    way.normalize();
    upToRef(laneOwner.rotation, up);
    Vector3.CrossToRef(up, way, right);
    right.normalize();
    Vector3.CrossToRef(way, right, up);
    const { eye } = this.context.kit.frame;
    eye.subtractToRef(lane.from, at);
    const passed = Vector3.Dot(at, way);
    const aside = Math.sqrt(Math.max(at.lengthSquared() - passed * passed, 0));
    const count = Math.min(Math.floor(length / GATE.gap) + 1, GATE.most);
    const gap = length / Math.max(count - 1, 1);
    for (let i = 0; i < count; i++) {
      const along = i * gap;
      const ahead = aside < 150 ? smoothstep(20, 90, along - passed) : 1;
      if (ahead <= 0) continue;
      const beat = ((((now * 0.75 - i / count) % 1) + 1) % 1) ** 2.2;
      way.scaleToRef(along, at).addInPlace(lane.from);
      const size = GATE.half * (1 - 0.25 * (i / count));
      const near = smoothstep(50, 170, Vector3.Distance(at, eye));
      this.add(MarkKind.Gate, at, size, right, up, ahead * near * (0.3 + 0.7 * beat));
      this.look(3, 0, -1, 0, 1, 1, 0);
    }
  }

  private drawWayRound(now: number): void {
    const { at: edge, direction, strength } = this.spots.wayRound;
    if (strength < 0.03) return;
    const pixel = this.metresPerPixel(edge);
    const size = Math.max(ARROW.metres, ARROW.pixels * pixel);
    const { eyeForward } = this.context.kit.frame;
    Vector3.CrossToRef(direction, eyeForward, right);
    right.normalize();
    for (let i = 0; i < ARROW.count; i++) {
      const beat = clamp(1 - Math.abs(((now * 1.5) % 1.6) * 2.4 - i - 0.4), 0, 1);
      direction.scaleToRef(size * (1.6 + i * 1.15), at).addInPlace(edge);
      this.add(MarkKind.Chevron, at, size, right, direction, strength * (0.4 + 0.6 * beat));
      this.look(3, 0, -1, 0, 1, 1, 0);
    }
  }

  private metresPerPixel(place: Vector3): number {
    const { eye, eyeForward, pixel } = this.context.kit.frame;
    place.subtractToRef(eye, toPlace);
    return Math.max(Vector3.Dot(toPlace, eyeForward), 1) * pixel;
  }

  private add(
    kind: MarkKind,
    place: Vector3,
    size: number,
    across: Vector3,
    upward: Vector3,
    alpha: number,
  ): void {
    if (this.count >= CAPACITY) return;
    const { data, stride } = this.quads;
    const i = this.count++ * stride;
    data[i] = place.x;
    data[i + 1] = place.y;
    data[i + 2] = place.z;
    data[i + 3] = size;
    data[i + 4] = across.x;
    data[i + 5] = across.y;
    data[i + 6] = across.z;
    data[i + 7] = kind;
    data[i + 8] = upward.x;
    data[i + 9] = upward.y;
    data[i + 10] = upward.z;
    data[i + 11] = alpha;
    data[i + 19] = size / this.metresPerPixel(place);
  }

  /** The rest of the mark that was added last. */
  private look(
    condition: number,
    focus: number,
    wave: number,
    hit: number,
    sight: number,
    softness: number,
    turn: number,
  ): void {
    const { data, stride } = this.quads;
    const i = (this.count - 1) * stride;
    data[i + 12] = condition;
    data[i + 13] = focus;
    data[i + 14] = wave;
    data[i + 15] = hit;
    data[i + 16] = sight;
    data[i + 17] = softness;
    data[i + 18] = turn;
  }
}

const eyeRight = new Vector3();
const toPlace = new Vector3();
const way = new Vector3();
const right = new Vector3();
const up = new Vector3();
const at = new Vector3();
