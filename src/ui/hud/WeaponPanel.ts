import { PartState } from '@/contracts/parts';
import type { HudAbility, HudState } from '@/contracts/hud';

import { glyph } from '../art';
import { el, LiveClass, LiveNumber, LiveText, restartAnimation, svg } from '../dom';
import { hint } from '../hints';
import type { HintId } from '../hints';
import { onLanguageChange, tId } from '../i18n';

const ABILITY_KEYS = ['ability1', 'ability2'] as const;
const LOW_AMMO = 3;

/** Weapons, ammunition, abilities and repair kits, at the bottom right. */
export class WeaponPanel {
  readonly root = el('div', 'weapons');
  private readonly slots = ABILITY_KEYS.map((key) => new AbilitySlot(key));
  private readonly primary = new WeaponLine('primary');
  private readonly secondary = new WeaponLine('secondary');
  private readonly kitCount = el('span', 'kit-count');
  private readonly kitText = new LiveText(this.kitCount);
  private readonly kit = el('div', 'slot slot-kit', glyph('repairKit'), this.kitCount);
  private readonly hasNoKit = new LiveClass(this.kit, 'is-empty');
  private readonly isBroken = new LiveClass(this.secondary.root, 'is-broken');
  private readonly stopListening = onLanguageChange(() => {
    this.primary.forget();
    this.secondary.forget();
  });

  constructor() {
    this.kit.append(hint('repairKit'));
    this.root.append(
      el('div', 'slots', this.kit, ...this.slots.map((slot) => slot.root)),
      this.secondary.root,
      this.primary.root,
    );
  }

  update(state: HudState): void {
    this.primary.update(state.primaryWeapon, state.ammo ?? 'standard', null);
    this.secondary.update(state.secondaryWeapon, null, state.secondaryAmmo);
    this.isBroken.set(state.parts.weapons === PartState.Broken);
    for (const [index, slot] of this.slots.entries()) slot.update(state.abilities[index] ?? null);
    this.kitText.set(String(state.repairKits));
    this.hasNoKit.set(state.repairKits === 0);
  }

  dispose(): void {
    this.stopListening();
  }
}

class WeaponLine {
  readonly root: HTMLElement;
  private readonly nameNode = el('span', 'weapon-name');
  private readonly ammoNode = el('span', 'weapon-ammo');
  private readonly countNode = el('span', 'weapon-count');
  private readonly iconNode = el('span', 'weapon-icon');
  private readonly count = new LiveText(this.countNode);
  private readonly isLow = new LiveClass(this.countNode, 'is-low');
  private readonly isEmpty: LiveClass;
  private weapon = '';
  private ammo = '';

  constructor(kind: 'primary' | 'secondary') {
    this.root = el(
      'div',
      `weapon weapon-${kind}`,
      kind === 'secondary' ? this.countNode : null,
      el('span', 'weapon-text', this.nameNode, this.ammoNode),
      this.iconNode,
    );
    this.isEmpty = new LiveClass(this.root, 'is-empty');
  }

  update(weapon: string, ammo: string | null, count: number | null): void {
    if (weapon !== this.weapon) {
      this.weapon = weapon;
      this.nameNode.textContent = tId('weapon', weapon);
      this.iconNode.replaceChildren(glyph(weapon));
      restartAnimation(this.root, 'is-new');
    }
    if (ammo !== null && ammo !== this.ammo) {
      this.ammo = ammo;
      // Standard rounds need no words: only what is special is named.
      this.ammoNode.replaceChildren(
        ...(ammo === 'standard' ? [] : [glyph(ammo), document.createTextNode(tId('ammo', ammo))]),
      );
    }
    if (count !== null) {
      this.count.set(String(count));
      this.isLow.set(count <= LOW_AMMO);
      this.isEmpty.set(count === 0);
    }
  }

  /** Writes the names again at the next update, after a change of language. */
  forget(): void {
    this.weapon = '';
    this.ammo = '';
  }
}

class AbilitySlot {
  readonly root = el('div', 'slot');
  private readonly icon = el('span', 'slot-icon');
  private readonly ring = svg('circle', { class: 'slot-ring', r: 21, pathLength: 1 });
  private readonly setRing = new LiveNumber((value) => {
    this.ring.style.strokeDashoffset = (1 - value).toFixed(3);
  });
  private readonly isReady = new LiveClass(this.root, 'is-ready');
  private readonly isActive = new LiveClass(this.root, 'is-active');
  private readonly isEmpty = new LiveClass(this.root, 'is-empty');
  private id: string | null = null;
  private wasReady = false;

  constructor(key: HintId) {
    this.root.append(
      svg(
        'svg',
        { class: 'slot-dial', viewBox: '-24 -24 48 48' },
        svg('circle', { class: 'slot-track', r: 21 }),
        this.ring,
      ),
      this.icon,
      hint(key),
    );
    this.isEmpty.set(true);
  }

  update(ability: HudAbility | null): void {
    this.isEmpty.set(ability === null);
    const id = ability?.id ?? null;
    if (id !== this.id) {
      this.id = id;
      this.icon.replaceChildren(...(id ? [glyph(id)] : []));
    }
    if (!ability) return;
    const isReady = ability.readiness >= 1;
    this.setRing.set(ability.readiness);
    this.isReady.set(isReady);
    this.isActive.set(ability.isActive);
    if (isReady && !this.wasReady) restartAnimation(this.root, 'is-new');
    this.wasReady = isReady;
  }
}
