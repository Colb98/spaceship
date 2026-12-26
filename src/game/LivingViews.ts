import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { Mycelion, NODES, STRIKE_SECONDS } from '@/gameplay/enemies/Mycelion';
import type { Tentacle } from '@/gameplay/enemies/Mycelion';
import { NerveKnot } from '@/gameplay/enemies/NerveKnot';
import { SporeNest } from '@/gameplay/enemies/SporeNest';
import { Grazer, PROBE_RANGE } from '@/gameplay/Grazer';
import { SporeField } from '@/gameplay/hazards/SporeField';
import { SporeBlister } from '@/gameplay/InfectedStation';
import { dampFactor, rotateToRef, smoothstep } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';
import type { ModelInstance, ModelLibrary } from '@/view/ModelLibrary';
import { createLimb, LimbView } from '@/world/render/places/LimbView';
import type { Limb } from '@/world/render/places/LimbView';
import { MarkLights } from '@/world/render/places/MarkLights';
import { ORGAN_AMBER, ORGAN_GREEN, OrganView } from '@/world/render/places/OrganView';
import { SporeCloudView } from '@/world/render/places/SporeCloudView';
import type { SystemView } from '@/world/render/SystemView';

const MAX_LIMBS = 48;
const MAX_ORGANS = 40;
/** Petals around the heart of a nest, and its root. */
const PETALS = 7;
/** Feelers around the lips of Mycelion. */
const FEELERS = 14;
const PROBE_COLOR = new Color3(0.35, 0.85, 1);
const PULSE_COLOR = new Color3(0.75, 1, 0.55);
/** Seconds a tentacle needs for most of its way: slow to rise, fast to strike. */
const PACE = { idle: 0.55, raise: 0.34, strike: 0.035, back: 0.5 } as const;
/** Size of an organ against the ball that shots hit. */
const ORGAN_SHARE = 0.88;

/** Whether the mission has anything of what these views draw. */
export function hasLivingThings(kinds: readonly string[]): boolean {
  return kinds.some((kind) => LIVING_KINDS.has(kind));
}

const LIVING_KINDS: ReadonlySet<string> = new Set([
  'alien_spore_nest',
  'boss_mycelion',
  'grazer',
  'nerve_knot',
  'spore_blister',
]);

/**
 * Draws what grows in chapter 4: clouds of spores, nests, tentacles, nodes and the giants. All of
 * it moves all the time, so it is drawn from curves instead of rigid models.
 */
export class LivingViews {
  /** Green light of the spores on the ship, 0 to 1. */
  haze = 0;
  private readonly clouds: SporeCloudView;
  private readonly limbs: LimbView;
  /** Everything worth a shot glows like embers; the green lanterns on the walls are harmless. */
  private readonly organs: OrganView;
  /** Harmless green lights. */
  private readonly lanterns: OrganView;
  private readonly marks: MarkLights;
  private readonly shown: Limb[] = [];
  private readonly nests = new Map<number, Limb[]>();
  private readonly grazers = new Map<number, Limb[]>();
  private arms: Limb[] = [];
  private feelers: Limb[] = [];
  /** Teeth, thorns and roots of Mycelion. They stay when he is dead. */
  private crown: { boss: Mycelion; model: ModelInstance } | null = null;

  constructor(
    private readonly world: World,
    scene: Scene,
    system: SystemView,
    private readonly library: ModelLibrary,
  ) {
    const { star } = system.description;
    const sun = {
      direction: system.sunDirection,
      color: system.sunLight.diffuse.scale(star.light),
    };
    this.clouds = new SporeCloudView(scene, sun, system.environment);
    this.limbs = new LimbView(scene, MAX_LIMBS, sun, system.environment);
    this.organs = new OrganView(scene, MAX_ORGANS, ORGAN_AMBER);
    this.lanterns = new OrganView(scene, 26, ORGAN_GREEN);
    this.marks = new MarkLights(scene, 8);
  }

  /** `blend` is how far the frame lies between the last two simulation steps. */
  update(blend: number, dt: number): void {
    const { world, organs, lanterns, marks, shown } = this;
    shown.length = 0;
    organs.begin();
    lanterns.begin();
    marks.begin();
    for (const entity of world.entities) {
      if (!entity.isAlive) continue;
      Vector3.LerpToRef(entity.previousPosition, entity.position, blend, place);
      if (entity instanceof SporeNest) this.drawNest(entity);
      else if (entity instanceof Grazer) this.drawGrazer(entity);
      else if (entity instanceof Mycelion) this.drawMycelion(entity, dt);
      else if (entity instanceof NerveKnot) {
        rotateToRef(UP, entity.rotation, out);
        place.addInPlace(out.scaleToRef(8 * entity.bareness - 8, offset));
        organs.add(place, out, 7.5 * (0.45 + 0.55 * entity.bareness), entity.id);
      } else if (entity instanceof SporeBlister) {
        rotateToRef(UP, entity.rotation, out);
        organs.add(place, out, entity.radius * ORGAN_SHARE, entity.id);
      }
    }
    this.updateCrown();
    this.forget(this.nests);
    this.forget(this.grazers);
    const field = world.hazards.find((hazard) => hazard instanceof SporeField);
    this.haze = field?.density ?? 0;
    this.clouds.update(field?.clouds ?? [], world.time);
    this.limbs.update(shown, world.time);
    organs.end(world.time);
    lanterns.end(world.time);
    marks.end(world.time);
  }

  dispose(): void {
    this.clouds.dispose();
    this.limbs.dispose();
    this.organs.dispose();
    this.lanterns.dispose();
    this.marks.dispose();
  }

  private updateCrown(): void {
    if (!this.crown) return;
    const { boss, model } = this.crown;
    const left = boss.isAlive ? boss.parts.conditionOf('heart') : 0;
    const breath = 0.75 + 0.25 * Math.sin(this.world.time * 1.7);
    model.setStripGlow(boss.isAlive ? breath : 0.05);
    for (const part of model.parts.values()) part.setDamage(0.75 * (1 - left));
  }

  private forget(known: Map<number, Limb[]>): void {
    for (const id of known.keys()) if (!this.world.entity(id)?.isAlive) known.delete(id);
  }

  /** Petals that close over the heart, and a root below. */
  private drawNest(nest: SporeNest): void {
    let limbs = this.nests.get(nest.id);
    if (!limbs) {
      limbs = [
        ...Array.from({ length: PETALS }, () =>
          createLimb(11, 2.5, { swelling: 6, flatness: 0.8 }),
        ),
        createLimb(17, 3, { swelling: 5 }),
      ];
      this.nests.set(nest.id, limbs);
    }
    const { openness } = nest;
    const breath = 0.04 * Math.sin(this.world.time * 1.3 + nest.id);
    const spread = openness + breath;
    limbs.forEach((limb, i) => {
      const [a, b, c, d] = limb.points;
      if (i === PETALS) {
        a.set(0, -4, 0);
        b.set(0, -34, 0);
        c.set(9 * Math.sin(this.world.time * 0.6), -62, 6);
        d.set(16 * Math.sin(this.world.time * 0.6 - 0.8), -96, 10);
        limb.back.set(0, 0, 1);
      } else {
        const angle = (i / PETALS) * 2 * Math.PI + (i % 2) * 0.06;
        const x = Math.cos(angle);
        const z = Math.sin(angle);
        const wide = 17 + 25 * spread;
        a.set(x * 8, -20, z * 8);
        b.set(x * (31 + 15 * spread), -8 - 4 * spread, z * (31 + 15 * spread));
        c.set(x * (29 + 40 * spread), 29 - 14 * spread, z * (29 + 40 * spread));
        d.set(x * (wide - 14 + 58 * spread), 42 - 26 * spread, z * (wide - 14 + 58 * spread));
        limb.back.set(x, 0.3, z).normalize();
      }
      for (const point of limb.points) point.addInPlace(place);
      this.shown.push(limb);
    });
    offset.copyFrom(place).addInPlaceFromFloats(0, -4, 0);
    this.organs.add(offset, UP, 15 + openness * 2, nest.id);
  }

  /** A long body with two broad fins and a fluke, all of it swimming. */
  private drawGrazer(grazer: Grazer): void {
    let limbs = this.grazers.get(grazer.id);
    const s = grazer.scale;
    if (!limbs) {
      limbs = [
        createLimb(29 * s, 4 * s, { swelling: 17 * s, flatness: 0.12 }),
        createLimb(19 * s, 3.5 * s, { swelling: 6 * s, flatness: 0.95 }),
        createLimb(19 * s, 3.5 * s, { swelling: 6 * s, flatness: 0.95 }),
        createLimb(9 * s, 2.5 * s, { swelling: 4 * s, flatness: 0.95 }),
        createLimb(9 * s, 2.5 * s, { swelling: 4 * s, flatness: 0.95 }),
        // Whiskers, and a crest of soft fins along the back.
        ...Array.from({ length: 4 }, () => createLimb(3.4 * s, 0.7 * s, { swelling: 0.6 * s })),
        ...Array.from({ length: 4 }, () => createLimb(8 * s, 2 * s, { flatness: 0.95 })),
      ];
      this.grazers.set(grazer.id, limbs);
    }
    const beat = this.world.time * (0.9 / Math.sqrt(s)) + grazer.id;
    const tail = 9 * Math.sin(beat - 1.2);
    const flap = 20 * Math.sin(beat);
    const set = (index: number, points: readonly (readonly [number, number, number])[]): void => {
      const limb = limbs[index];
      if (!limb) return;
      points.forEach(([x, y, z], k) => {
        const point = limb.points[k];
        if (!point) return;
        offset.set(x * s, y * s, z * s);
        rotateToRef(offset, grazer.rotation, point).addInPlace(place);
      });
      rotateToRef(UP, grazer.rotation, limb.back);
      this.shown.push(limb);
    };
    set(0, [
      [0, -4, 146],
      [0, 5, 52],
      [0, -2, -70],
      [0, 8 + tail, -172],
    ]);
    for (const side of [-1, 1]) {
      set(side < 0 ? 1 : 2, [
        [side * 14, -2, 36],
        [side * 48, 3 + flap * 0.15, 36],
        [side * 80, 2 + flap * 0.6, 14],
        [side * 108, flap, -26],
      ]);
      set(side < 0 ? 3 : 4, [
        [side * 1, 7 + tail * 0.9, -158],
        [side * 14, 8 + tail, -168],
        [side * 32, 8 + tail * 1.5, -184],
        [side * 50, 8 + tail * 2.1, -206],
      ]);
    }
    for (let i = 0; i < 4; i++) {
      const x = [-1, -0.4, 0.4, 1][i] ?? 0;
      const wave = 8 * Math.sin(beat * 1.3 + i * 1.4);
      set(5 + i, [
        [x * 14, -14, 138],
        [x * 26, -26 + wave * 0.3, 168],
        [x * 34, -40 + wave, 176],
        [x * 38 + wave, -58 + wave * 1.4, 160],
      ]);
      const z = 62 - i * 44;
      const lean = 6 * Math.sin(beat - i * 0.5);
      set(9 + i, [
        [0, 24, z + 8],
        [lean * 0.2, 42, z + 2],
        [lean * 0.6, 56 - i * 3, z - 12],
        [lean, 64 - i * 5, z - 34],
      ]);
      const crest = limbs[9 + i];
      if (crest) rotateToRef(offset.set(1, 0, 0), grazer.rotation, crest.back);
    }
    // Rows of small lights along the flanks, and an eye on each side.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const z = i === 0 ? 112 : 86 - i * 30;
        const girth = i === 0 ? 25 : 34 - Math.max(0, i - 2) * 4;
        offset.set(side * girth * s, (i === 0 ? 2 : -9) * s, z * s);
        rotateToRef(offset, grazer.rotation, offset).addInPlace(place);
        rotateToRef(out.set(side, i === 0 ? 0.15 : -0.3, 0).normalize(), grazer.rotation, out);
        this.lanterns.add(offset, out, (i === 0 ? 5 : 2.6) * s, beat + i * 0.9);
      }
    }
    const { pulse } = grazer;
    if (grazer.isSampled) return;
    const glow = pulse.isRunning ? 0.8 : 0.45 + 0.3 * Math.sin(this.world.time * 5);
    this.marks.add('ball', pulse.spot, 21, PULSE_COLOR, glow);
    // A guide from afar; whoever is inside the ring does not need it across the picture.
    this.marks.add('ring', pulse.place, PROBE_RANGE, PROBE_COLOR, pulse.isInRange ? 0.22 : 0.6);
  }

  private drawMycelion(boss: Mycelion, dt: number): void {
    const { world, library } = this;
    if (!this.crown && library.isLoaded('mycelion_crown')) {
      this.crown = { boss, model: library.create('mycelion_crown') };
      this.crown.model.root.position.copyFrom(boss.position);
    }
    if (this.arms.length === 0) {
      this.arms = Array.from({ length: NODES }, () => createLimb(19, 5, { swelling: 4 }));
      this.feelers = Array.from({ length: FEELERS }, () => createLimb(8, 1.6, { swelling: 1.5 }));
      boss.tentacles.forEach((tentacle, i) => {
        const limb = this.arms[i];
        if (limb) this.pose(tentacle, limb, 1);
      });
    }
    boss.tentacles.forEach((tentacle, i) => {
      const limb = this.arms[i];
      if (!limb) return;
      this.pose(tentacle, limb, dt);
      this.shown.push(limb);
      const isAlive = boss.isNodeAlive(i);
      const share = !boss.isAwake(i) ? 0.45 : isAlive ? 1 : 0.2 + 0.6 * (boss.regrowth[i] ?? 0);
      const size = 17 * share;
      tentacle.root.subtractToRef(tentacle.out.scaleToRef(size * 0.65, offset), offset);
      this.organs.add(offset, tentacle.out, size, i);
    });
    // The heart hangs from the roof of the stomach.
    offset.copyFrom(boss.position).addInPlaceFromFloats(0, 15, 0);
    this.organs.add(offset, DOWN, 22, 0);

    const pull = boss.mood === 'inhaling' ? 1 : 0;
    this.feelers.forEach((limb, i) => {
      const angle = (i / FEELERS) * 2 * Math.PI;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      const wave = Math.sin(world.time * 0.9 + i * 1.7);
      const [a, b, c, d] = limb.points;
      const reach = 112 + 16 * (i % 3);
      a.set(x * 98, y * 98 - 30, -222);
      b.set(x * (118 - 20 * pull), y * (118 - 20 * pull) - 30, -262);
      c.set(x * (122 - 74 * pull) + wave * 9, y * (122 - 74 * pull) - 30, -222 - reach * 0.75);
      d.set(
        x * (104 - 96 * pull) + wave * 24,
        y * (104 - 96 * pull) - 30 + wave * 14,
        -222 - reach + 130 * pull,
      );
      limb.back.set(x, y, 0);
      for (const point of limb.points) point.addInPlace(boss.position);
      this.shown.push(limb);
    });
  }

  /** Moves a tentacle towards the pose that fits its state. */
  private pose(tentacle: Tentacle, limb: Limb, dt: number): void {
    const { root, out: away, strike, landsAt, index, isLimp } = tentacle;
    const { time } = this.world;
    const [a, b, c, d] = limb.points;
    // It grows out of the skin beside its node, so the node stays in sight.
    a.copyFrom(root).subtractInPlace(away.scaleToRef(52, offset));
    a.z += index % 2 === 0 ? 44 : -44;
    side.set(-away.y, away.x, 0).normalize();
    limb.back.copyFrom(side);
    const wave = Math.sin(time * 0.7 + index * 2.1);
    const curl = Math.cos(time * 0.52 + index * 1.3);
    let pace: number = PACE.idle;
    if (strike && time < landsAt) {
      // Leans back against the blow, higher and higher.
      const rise = smoothstep(0, 1, 1 - (landsAt - time) / 1.4);
      pace = PACE.raise;
      goalB.copyFrom(away).scaleInPlace(130);
      goalC
        .copyFrom(away)
        .scaleInPlace(270)
        .addInPlace(strike.direction.scaleToRef(-70 * rise, offset));
      goalD
        .copyFrom(away)
        .scaleInPlace(330)
        .addInPlace(strike.direction.scaleToRef(-230 * rise, offset));
    } else if (strike && time < landsAt + STRIKE_SECONDS) {
      const isDown = time < landsAt + STRIKE_SECONDS * 0.55;
      pace = isDown ? PACE.strike : PACE.back;
      const { direction, length } = strike;
      const reach = isDown ? 1 : 0.6;
      goalB.copyFrom(direction).scaleInPlace(length * 0.33);
      goalC.copyFrom(direction).scaleInPlace(length * 0.68 * reach);
      goalD.copyFrom(direction).scaleInPlace(length * reach);
      if (!isDown) goalD.addInPlace(away.scaleToRef(120, offset));
    } else if (isLimp) {
      goalB.copyFrom(away).scaleInPlace(46).addInPlaceFromFloats(0, 0, 30);
      goalC
        .copyFrom(away)
        .scaleInPlace(58)
        .addInPlaceFromFloats(wave * 6, -26, 110);
      goalD
        .copyFrom(away)
        .scaleInPlace(44)
        .addInPlaceFromFloats(wave * 14, -60, 185);
    } else {
      goalB.copyFrom(away).scaleInPlace(125);
      goalC
        .copyFrom(away)
        .scaleInPlace(225)
        .addInPlace(side.scaleToRef(70 * wave, offset));
      goalD
        .copyFrom(away)
        .scaleInPlace(262)
        .addInPlace(side.scaleToRef(150 * wave, offset));
      goalC.z += 40 * curl;
      goalD.z += 110 * curl;
    }
    const share = dampFactor(pace, dt);
    Vector3.LerpToRef(b, goalB.addInPlace(root), share, b);
    Vector3.LerpToRef(c, goalC.addInPlace(root), share, c);
    Vector3.LerpToRef(d, goalD.addInPlace(root), share, d);
  }
}

const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);
const place = new Vector3();
const out = new Vector3();
const side = new Vector3();
const offset = new Vector3();
const goalB = new Vector3();
const goalC = new Vector3();
const goalD = new Vector3();
