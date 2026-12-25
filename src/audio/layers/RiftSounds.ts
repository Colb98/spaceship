import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { Boulder } from '@/gameplay/Boulder';
import { Riftweaver } from '@/gameplay/enemies/Riftweaver';
import { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import { CrownAnchor } from '@/gameplay/enemies/CrownAnchor';
import { TurningGravity } from '@/gameplay/hazards/TurningGravity';
import { clamp } from '@/gameplay/mathUtils';
import type { Portal, PortalMouth } from '@/gameplay/PortalSystem';

import { Changes } from './Stage';
import type { SoundLayer, Stage } from './Stage';

/** Pull that a ship at full throttle just gets away from: the loudest it can sound. */
const FULL_PULL = 85;
const PORTAL_REACH = 130;
const WEAVER_REACH = 380;
/** A falling rock is heard once it is this close, metres. */
const ROCK_RANGE = 190;

/** Chapter 8: portals, turning gravity, rift anchors, and the Riftweaver. */
export class RiftSounds implements SoundLayer {
  private readonly anchors: readonly RiftAnchor[];
  private readonly crowns: readonly CrownAnchor[];
  private readonly weavers: readonly Riftweaver[];
  private readonly rocks: readonly Boulder[];
  private readonly claws = new Changes<boolean>();
  /** Portals by id: once one is closed the world has forgotten where it was. */
  private readonly open = new Map<number, Portal>();
  private readonly passing = new WeakSet<Boulder>();

  constructor(private readonly stage: Stage) {
    const { audio, roster, world } = stage;
    this.anchors = roster.of(RiftAnchor);
    this.crowns = roster.of(CrownAnchor);
    this.weavers = roster.of(Riftweaver);
    this.rocks = roster.of(Boulder);
    stage.on('portalOpened', ({ portalId }) => {
      const portal = world.portals.find(portalId);
      const mouth = portal && stage.nearest(portal.mouths);
      if (!portal || !mouth) return;
      this.open.set(portalId, portal);
      const name = portal.kind === 'thread' ? 'weaverThread' : 'portalOpen';
      audio.play(name, { at: mouth.position, volume: 1.1, reach: 420, reverb: 0.4 });
    });
    stage.on('portalClosed', ({ portalId }) => {
      const mouth = stage.nearest(this.open.get(portalId)?.mouths ?? []);
      this.open.delete(portalId);
      if (!mouth) return;
      audio.play('portalClose', { at: mouth.position, volume: 1, reach: 320, reverb: 0.4 });
    });
    stage.on('portalPassed', ({ entityId, portalId, to }) => {
      if (stage.isPlayer(entityId)) {
        // Swapping places with the Riftweaver goes through no portal at all.
        audio.play(portalId === 0 ? 'weaverSwap' : 'portalPass', { volume: 0.95, reverb: 0.5 });
      } else audio.play('portalPass', { at: to, volume: 0.7, rate: 1.3 });
    });
    stage.on('shotWarped', ({ faction, from }) => {
      if (faction !== 'player') return;
      audio.play('portalPass', { at: from, volume: 0.15, rate: 1.9, reverb: 0 });
    });
    stage.on('gravityTurning', ({ strength }) => {
      audio.play('gravityTurn', { volume: 0.55 + 0.4 * clamp(strength / FULL_PULL, 0, 1) });
    });
    stage.on('abilityUsed', ({ ability, position: at }) => {
      if (ability === 'blink') audio.play('blink', { at, volume: 1.1, reach: 260, reverb: 0.3 });
      else if (ability === 'flinch') {
        audio.play('weaverVoice', { at, volume: 1.2, rate: 1.4, reach: 700, reverb: 0.4 });
      }
    });
  }

  update(): void {
    const { audio, ear } = this.stage;
    this.hum();
    const gravity = this.stage.hazard(TurningGravity);
    if (gravity) {
      const share = clamp(gravity.pullAtToRef(ear, pull).length() / FULL_PULL, 0, 1);
      if (share > 0.05) audio.loop('falling', 0.4 * share, 0.75 + 0.45 * share);
    }
    const anchor = this.stage.nearest(this.anchors);
    if (anchor) {
      const rate = anchor.isOpen ? 1.2 : 0.9;
      audio.loop('anchor', 0.7, rate, anchor.orb, 220);
    }
    for (const each of this.anchors) this.watchClaws(each, each.isOpen, each.orb);
    for (const rock of this.rocks) {
      // Tons of stone that miss by a wing's width.
      if (this.passing.has(rock) || this.stage.distanceTo(rock.position) > ROCK_RANGE) continue;
      this.passing.add(rock);
      audio.play('dodge', { at: rock.position, volume: 1.4, rate: 0.55 });
    }
    for (const crown of this.crowns) {
      const { position: at, isStrained, isCollapsing } = crown;
      this.watchClaws(crown, isStrained, at);
      const rate = isCollapsing ? 1.5 : isStrained ? 1.2 : 0.75;
      if (!crown.isAsleep) audio.loop('anchor', 0.8, rate, at, 320);
    }
    for (const weaver of this.weavers) {
      const rate = weaver.dazed > 0 ? 0.6 : 0.85 + 0.12 * weaver.phase;
      audio.loop('weaver', 0.8, rate, weaver.position, WEAVER_REACH);
    }
  }

  onBeam({ damage, origin, end }: GameEvents['beamFired']): boolean {
    if (damage !== 'rift') return false;
    const at = this.stage.passing(origin, end);
    this.stage.audio.play('threadBeam', { at, volume: 1.1, reach: 260, reverb: 0.4 });
    return true;
  }

  private watchClaws(anchor: object, isOpen: boolean, at: Vector3): void {
    if (!this.claws.of(anchor, isOpen) || !isOpen) return;
    this.stage.audio.play('anchorOpen', { at, volume: 1.2, reach: 520, reverb: 0.4 });
  }

  /** The nearest mouth of all. A ring that is shut only murmurs. */
  private hum(): void {
    const { audio, world } = this.stage;
    let near: PortalMouth | null = null;
    let least = Infinity;
    let isOpen = false;
    for (const portal of world.portals.active) {
      for (const mouth of portal.mouths) {
        const gap = this.stage.distanceTo(mouth.position);
        if (gap >= least) continue;
        least = gap;
        near = mouth;
        isOpen = portal.isOpen(world.time);
      }
    }
    if (!near) return;
    const rate = isOpen ? 1 : 0.6;
    audio.loop('portal', isOpen ? 0.9 : 0.3, rate, near.position, PORTAL_REACH);
  }
}

const pull = new Vector3();
