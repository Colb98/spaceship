import type { Text } from '@/contracts/text';
import { Cruiser } from '@/gameplay/enemies/Cruiser';
import { ForgeTitan, PLATES } from '@/gameplay/enemies/ForgeTitan';
import { Mycelion } from '@/gameplay/enemies/Mycelion';
import { COOLERS } from '@/gameplay/enemies/Smelter';
import type { Entity } from '@/gameplay/Entity';
import { OPEN_ARMOUR } from '@/gameplay/weakSpots';

const t = (vi: string, en: string): Text => ({ vi, en });

type Cover = Text | ((entity: Entity) => Text);

const PLATE = t('Chỉ mềm khi nó sáng rực lên', 'Soft only while it glows');
const SAIL = t('Hạ tấm buồm che nắng trước', 'Bring down the sunshade first');
const TWIN = t('Khiên đang ở tàu này: bắn tàu kia', 'This one holds the shield: shoot the other');

/** What has to happen before a covered part can be hurt, by kind and part without its number. */
const COVERS: Readonly<Record<string, Cover>> = {
  'alien_frigate/core': t('Phá bốn tháp pháo trước', 'Destroy four turrets first'),
  'alien_jammer/core': t('Phá ba chảo phát trước', 'Destroy the three dishes first'),
  'alien_smelter/furnace': (entity) =>
    COOLERS.some((id) => entity.parts.armourOf(id) > OPEN_ARMOUR)
      ? SAIL
      : t('Phá bốn giàn tản nhiệt trước', 'Destroy the four radiators first'),
  // Only the last one in 3-3, which a sail keeps cool.
  'alien_smelter/cooler': SAIL,
  'alien_spore_nest/heart': t(
    'Bắn mìn quanh nó để thổi tan bào tử',
    'Shoot its mines: the blasts blow the spores away',
  ),
  'alien_lightning_rod/collar': t(
    'Mở ra ngay sau khi nó truyền sét đi',
    'Opens right after it has passed the lightning on',
  ),
  'alien_anchor/core': t('Mở ra ngay sau khi trọng lực đổi hướng', 'Opens when gravity has turned'),
  'alien_crown_anchor/clamp': t(
    'Bay vút qua giếng để nó căng ra',
    'Fling yourself past the well: that strains it open',
  ),
  'alien_cruiser/core': (entity) =>
    entity instanceof Cruiser && entity.isShieldUp
      ? t('Phá bốn máy chiếu khiên trước', 'Destroy the four projectors first')
      : t('Phá bốn dàn pháo trước', 'Destroy four batteries first'),
  'boss_broodmother/core': t('Phá bốn khoang ấp trước', 'Destroy the four hatcheries first'),
  'boss_leviathan/core': t('Phá hết các khớp trước', 'Destroy all of its joints first'),
  'boss_forge_titan/furnace': (entity) =>
    entity instanceof ForgeTitan && entity.parts.countBroken(PLATES) < PLATES.length
      ? t(
          'Phá bốn tấm giáp trước, tấm nào sáng rực thì bắn',
          'Four plates first: shoot the one that glows',
        )
      : t('Mở ra khi nó xả nhiệt', 'Opens when it vents its heat'),
  'boss_forge_titan/plate': PLATE,
  'boss_forge_titan/hammer': PLATE,
  'boss_forge_titan/ladle': PLATE,
  'boss_mycelion/heart': (entity) =>
    entity instanceof Mycelion && entity.isGaping
      ? t('Đạn bắn từ ngoài không tới: bay vào', 'No shot gets there from outside: fly in')
      : t('Phá hết các nang, rồi bay vào miệng', 'Destroy all nodes, then fly into the maw'),
  'boss_prism_warden/core': t(
    'Bắn vỡ tấm gương đang hắt tia',
    'Break the mirror that its beam bends on',
  ),
  'boss_riftweaver/loom': t(
    'Bắn vào cổng mở ra sau lưng bạn',
    'Shoot into the portal that opens behind you',
  ),
  'boss_eclipse/core': t('Phá sáu máy phát trước', 'Destroy the six generators first'),
  'boss_eclipse/generator': t(
    'Chỉ lộ ra khi quầng sáng của nó tắt',
    'Bare only while her light is out',
  ),
  'boss_tempest_gale/*': TWIN,
  'boss_tempest_surge/*': TWIN,
};
const ANY = t('Phá các phần viền vàng trước', 'Destroy the parts marked in gold first');

/** One short line: what to do before shots at this part count. */
export function coverOf(entity: Entity, part: string): Text {
  const name = part.replace(/_\d+$/, '');
  const cover = COVERS[`${entity.kind}/${name}`] ?? COVERS[`${entity.kind}/*`] ?? ANY;
  return typeof cover === 'function' ? cover(entity) : cover;
}
