import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Boulder } from '@/gameplay/Boulder';
import { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import type { Entity } from '@/gameplay/Entity';
import { TideCycle } from '@/gameplay/hazards/TideCycle';
import { TurningGravity } from '@/gameplay/hazards/TurningGravity';
import type { MissionDef } from '@/gameplay/Mission';

import { blinkers, t } from './common';

const ANCHORS = [
  { at: new Vector3(-820, -160, 350), up: new Vector3(0.4, 1, 0) },
  { at: new Vector3(860, 220, 500), up: new Vector3(-0.6, 1, 0.2) },
  { at: new Vector3(0, -40, 1300), up: new Vector3(0, 1, -0.4) },
] as const;
/** The claws stay open this long after the pull begins to turn. */
const OPEN_SECONDS = 11;

/** 8-2: a fight in a place where down is somewhere else every twenty seconds. */
export const tides: MissionDef = {
  id: '8-2',
  chapter: 8,
  kind: 'patrol',
  title: t('Khi trọng lực đảo chiều', 'When down turns over'),
  briefing: t(
    'Giữa hai mặt trời, địch dựng ba neo trọng lực và bẻ hướng rơi theo ý chúng. Mỗi lần trọng lực đảo, đá rơi ngang qua cả vùng, nhưng vuốt của các neo cũng phải mở ra. Hãy bắn vào lúc đó.',
    'Between the two suns the enemy has set up three gravity anchors and bends the pull at will. Whenever it turns, rocks fall across the whole place, but the claws of the anchors have to open as well. That is when to shoot.',
  ),
  goal: t('Phá ba neo trọng lực', 'Destroy three gravity anchors'),
  threats: ['alien_anchor', 'alien_blinker', 'alien_interceptor', 'alien_drone'],
  bonus: t('Bắn vỡ bốn tảng đá đang rơi', 'Shoot four falling rocks to pieces'),
  reward: 350,
  start: { position: new Vector3(0, 0, -1900), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-900, 250, -2500), yaw: 0.35 },
  ],
  clearings: [
    { position: new Vector3(0, 0, -1900), radius: 420 },
    { position: new Vector3(0, 0, 350), radius: 1500 },
  ],
  *script(m) {
    const { world } = m;
    let shattered = 0;
    world.events.on('explosion', ({ entityId }) => {
      const rock = world.entity(entityId);
      if (!(rock instanceof Boulder) || !rock.parts.isDestroyed) return;
      shattered++;
      m.bonusDone ||= shattered >= 4;
    });
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    const anchors = ANCHORS.map(({ at, up }) => {
      const anchor = new RiftAnchor({ toughness: 1600, isOpen: false, volleyEvery: 5 });
      return world.spawn(anchor.settle(at, up));
    });
    const gravity = new TurningGravity(new Vector3(0, 0, 400), 2100);
    world.hazards.push(gravity);

    m.goal(
      t('Tiến vào vùng giữa hai mặt trời', 'Enter the space between the suns'),
      t('Coi chừng: ở đây hướng rơi thay đổi', 'Careful: down does not stay down here'),
    );
    m.say(
      'scientist',
      t(
        'Trọng lực ở đây đổi hướng liên tục. Bụi trôi về phía nào thì mọi thứ rơi về phía đó.',
        'The pull keeps changing here. Whichever way the dust drifts, that is where everything falls.',
      ),
      8,
    );
    const entry = m.mark(new Vector3(0, 0, -700), 'objective', t('Lối vào', 'Way in'), 'fly');
    yield () => m.distanceTo(new Vector3(0, 0, -700)) < 260;
    m.unmark(entry);

    const tide = new TideCycle(world, gravity, { period: 22, strength: 62, rocks: 3 });
    world.hazards.push(tide);
    const guard = [
      ...m.drones(6, new Vector3(500, 100, 300)),
      ...m.interceptors(2, new Vector3(-300, 200, 700)),
    ];
    m.goal(
      t('Đánh trong lúc rơi', 'Fight while falling'),
      t('Vệt đỏ là đường đá rơi', 'Red lines show where the rocks will fall'),
      m.share(guard),
    );
    m.say(
      'commander',
      t(
        'Sắp đảo chiều! Bay xuôi theo lực kéo thì nhanh, ngược thì chậm. Địch cũng vậy.',
        'It is about to turn! With the pull you are fast, against it you crawl. So do they.',
      ),
      7,
    );
    yield m.gone(guard, 2);

    m.say(
      'engineer',
      t(
        'Thấy chưa? Vuốt của các neo mở ra mỗi khi trọng lực đảo. Bắn vào quả cầu bên trong!',
        'See that? The claws open whenever the pull turns. Shoot the orb inside!',
      ),
      8,
    );
    const isStanding = (): RiftAnchor[] => anchors.filter((anchor) => anchor.isAlive);
    /** Opens and closes the claws, and points out the nearest anchor that is open. */
    const breathe = (last: boolean): void => {
      const since = tide.sinceTurn(world);
      const isOpen = last || (since >= 0 && since < OPEN_SECONDS);
      for (const anchor of isStanding()) if (anchor.isOpen !== isOpen) anchor.setOpen(isOpen);
      const nearest = isStanding().sort(
        (a, b) => m.distanceTo(a.position) - m.distanceTo(b.position),
      );
      for (const marker of m.markers) {
        if (marker.kind !== 'elite') continue;
        if (isOpen && marker.target === nearest[0]) marker.order = 'shoot';
        else delete marker.order;
      }
    };
    for (const anchor of anchors) m.mark(anchor, 'elite', t('Neo trọng lực', 'Gravity anchor'));
    m.goal(
      t('Phá các neo trọng lực', 'Destroy the gravity anchors'),
      t('Vuốt chỉ mở ngay sau mỗi lần đảo chiều', 'Their claws only open right after a turn'),
      m.share(anchors),
    );

    const help: ((at: Vector3) => Entity[])[] = [
      (at) => blinkers(m, 2, at),
      (at) => [...blinkers(m, 1, at), ...m.interceptors(2, at.add(new Vector3(0, 200, 0)))],
    ];
    for (const [index, call] of help.entries()) {
      yield () => {
        breathe(false);
        return isStanding().length <= 2 - index;
      };
      const at = m.around(900, index === 0 ? 300 : -300, 150);
      call(at);
      if (index === 0) {
        tide.options = { period: 19, strength: 78, rocks: 4 };
        m.say(
          'scout',
          t(
            'Một neo đã sập! Blinker tới bảo vệ hai cái còn lại.',
            'One anchor down! Blinkers are coming to guard the other two.',
          ),
        );
      }
    }

    // The turn: nothing holds the pull any more, and everything falls towards the last anchor.
    const last = isStanding()[0];
    if (last) {
      tide.stop();
      gravity.turnTo(world, Vector3.Down(), 85, { warning: 3, seconds: 4, well: last.orb });
      m.goal(
        t('Phá neo cuối cùng', 'Destroy the last anchor'),
        t('Mọi thứ đang rơi về phía nó, cả bạn nữa', 'Everything falls towards it, you included'),
        () => 1 - last.parts.conditionOf('core'),
      );
      m.say(
        'scientist',
        t(
          'Mất cân bằng rồi! Neo cuối đang hút tất cả về phía nó. Giữ khoảng cách và bắn!',
          'It is out of balance! The last anchor drags everything in. Keep your distance and shoot!',
        ),
        8,
      );
      yield () => {
        breathe(true);
        return !last.isAlive;
      };
    }
    gravity.turnTo(world, Vector3.Down(), 0, { warning: 0.5, seconds: 2 });
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Hết rơi rồi. Nhìn kìa, đá đứng yên trở lại.',
        'It is over. Look, the rocks hang still again.',
      ),
    );
    yield 4;
    gravity.isActive = false;
  },
};
