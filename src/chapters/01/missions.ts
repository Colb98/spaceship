import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import type { Text } from '@/contracts/text';
import { Broodmother } from '@/gameplay/enemies/Broodmother';
import { Courier } from '@/gameplay/enemies/Courier';
import { Gatherer } from '@/gameplay/enemies/Gatherer';
import { PracticeDrone } from '@/gameplay/enemies/PracticeDrone';
import type { Entity } from '@/gameplay/Entity';
import { forwardToRef, rightToRef } from '@/gameplay/mathUtils';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';

const t = (vi: string, en: string): Text => ({ vi, en });

/** Metres. The practice drones of 1-1 fly round in a circle of this size. */
const RANGE_RADIUS = 750;

/** Bonus goal: the shield never goes down. */
function trackShield(m: Mission): void {
  m.bonusDone = true;
  m.world.events.on('shieldChanged', ({ entityId, isUp }) => {
    if (entityId === m.player.id && !isUp) m.bonusFailed = true;
  });
}

/** 1-1: learn to fly, shoot and dock. */
const patrol: MissionDef = {
  id: '1-1',
  chapter: 1,
  kind: 'patrol',
  title: t('Tuần tra vành đai', 'Belt patrol'),
  briefing: t(
    'Trạm Helios mất liên lạc với ba phao dẫn đường. Bay qua từng phao, tìm hiểu chuyện gì đang xảy ra, rồi về trạm.',
    'Helios Station has lost contact with three navigation buoys. Fly past each one, find out what is going on, then return to the station.',
  ),
  goal: t(
    'Kiểm tra ba phao dẫn đường rồi về trạm',
    'Check three navigation buoys, then return to the station',
  ),
  threats: ['alien_scavenger', 'alien_drone', 'alien_interceptor'],
  extras: ['practice_drone'],
  bonus: t('Không để khiên sập lần nào', 'Never let the shield collapse'),
  reward: 60,
  start: { position: new Vector3(0, 0, -900), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: new Vector3(420, -60, -1500), yaw: 0.4 }],
  clearings: [{ position: new Vector3(0, 0, -900), radius: 500 }],
  *script(m) {
    trackShield(m);
    const buoys = [
      new Vector3(200, 60, 700),
      new Vector3(-900, 220, 1900),
      new Vector3(300, -160, 3100),
    ];
    // All three were shot at; the first one took the worst of it.
    const wrecks = buoys.map((buoy, i) => m.prop('prop_buoy', buoy, 6, 0.8 - i * 0.2));
    yield 1;
    m.say(
      'commander',
      t(
        'Chào mừng tới Helios Reach. Làm quen với tàu đi đã, không ai giục cả.',
        'Welcome to Helios Reach. Get a feel for the ship first, nobody is in a hurry.',
      ),
      7,
    );
    yield 7;
    yield* practise(m);
    m.say(
      'commander',
      t(
        'Tay súng ổn đấy. Giờ tới phao đầu tiên xem có chuyện gì.',
        'Steady hands. Now head for the first buoy and see what is wrong.',
      ),
    );
    let reached = 0;
    m.goal(
      t('Kiểm tra các phao', 'Check the buoys'),
      t('Bay qua phao dẫn đường', 'Fly past the navigation buoys'),
      () => reached / buoys.length,
    );
    // They are at it already when the pilot comes into view.
    const [first] = wrecks;
    const gatherers = first ? gather(m, first, 3) : [];
    for (const [index, buoy] of buoys.entries()) {
      const marker = m.mark(
        buoy,
        'objective',
        t(`Phao ${String(index + 1)}`, `Buoy ${String(index + 1)}`),
      );
      yield () => m.distanceTo(buoy) < 150;
      m.unmark(marker);
      reached++;
      if (index === 0) {
        m.say(
          'commander',
          t(
            'Có thứ gì đó đang rỉa phao này! Chúng chậm và không có súng. Bắn đi!',
            'Something is picking this buoy apart! They are slow and unarmed. Guns free!',
          ),
        );
        yield m.gone(gatherers);
        m.say(
          'engineer',
          t(
            'Bọn nhặt xác. Bay ngang qua là hút được phế liệu của chúng, xưởng sẽ cần tới.',
            'Scavengers. Fly past what is left of them to pick up the scrap, the workshop can use it.',
          ),
        );
      } else if (index === 1) {
        m.say(
          'scout',
          t(
            'Drone, và lần này có súng! Chúng bay theo bầy: để ý lúc cả bầy cùng lao vào.',
            'Drones, and these have guns! They fly in swarms: watch for the moment they all dive.',
          ),
        );
        yield m.gone(m.drones(5, m.around(1000, -300, 100)));
        yield m.gone(m.drones(7, m.around(1000, 300, -100)), 1);
      }
    }
    m.say(
      'scout',
      t(
        'Tàu tiêm kích địch! Giữ chúng trước mũi tàu cho tới khi tên lửa khoá được mục tiêu.',
        'Enemy fighters! Keep them in front of you until your missiles have a lock.',
      ),
    );
    const fighters = m.interceptors(2, m.around(1100, 200, 60));
    m.goal(
      t('Tiêu diệt tiêm kích', 'Destroy the fighters'),
      t('Hạ hai Interceptor', 'Take down two Interceptors'),
      m.share(fighters),
    );
    yield m.gone(fighters);

    const station = m.station('repair');
    m.goal(
      t('Trở về trạm', 'Return to the station'),
      t('Tới gần rồi bấm {interact} để cập bến', 'Fly close, then press {interact} to dock'),
    );
    m.say(
      'commander',
      t(
        'Làm tốt lắm. Về trạm sửa chữa đi, thợ máy đang chờ.',
        'Well done. Return to the repair station, the mechanics are waiting.',
      ),
    );
    m.mark(station, 'station', t('Trạm sửa chữa', 'Repair station'));
    yield () => m.player.docking?.phase === 'service';
    yield 1.5;
  },
};

/** Three targets of the firing range, just ahead of the ship wherever it flies. */
function* practise(m: Mission): Script {
  m.say(
    'engineer',
    t(
      'Trạm vừa thả ba bia tập màu cam. Chúng lượn vòng trước mũi tàu và không bắn trả: ngắm vào chấm nhỏ phía trước chúng.',
      'The station has sent three orange practice drones. They circle ahead of you and never shoot back: aim at the small mark in front of them.',
    ),
    9,
  );
  const { heading } = m.player.flight;
  const onward = forwardToRef(heading, new Vector3());
  // Round to the left: the station and the buoys lie elsewhere.
  const out = rightToRef(heading, new Vector3()).scaleInPlace(RANGE_RADIUS);
  const range = { center: m.player.position.subtract(out), out, onward };
  // Each a little livelier than the one before.
  const targets = [
    { lead: 230, height: 8, sway: 26, seconds: 5 },
    { lead: 300, height: 40, sway: -50, seconds: 4.5 },
    { lead: 360, height: -24, sway: 80, seconds: 4 },
  ].map((run) => m.world.spawn(new PracticeDrone(range, run)));
  m.goal(
    t('Khởi động', 'Warm up'),
    t('Bắn hạ ba bia tập', 'Shoot down three practice drones'),
    m.share(targets),
  );
  yield m.gone(targets);
}

/** Scavengers around something that they take apart. */
function gather(m: Mission, victim: Entity, count: number, from?: Vector3): Gatherer[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const reach = victim.boundingRadius + 30;
    const place = from
      ? from.add(new Vector3((i - (count - 1) / 2) * 70, (i % 2) * 40, 0))
      : victim.position.add(new Vector3(Math.sin(angle) * reach, 0, Math.cos(angle) * reach));
    return m.enter(new Gatherer(victim, i), place);
  });
}

/** 1-2: a chase at full speed through the belt. */
const chase: MissionDef = {
  id: '1-2',
  chapter: 1,
  kind: 'race',
  title: t('Rượt đuổi trong vành đai', 'Chase through the belt'),
  briefing: t(
    'Một tàu trinh sát địch vừa chép xong bản đồ phòng thủ của ta. Bám theo nó qua vành đai thiên thạch và hạ nó trước khi nó nhảy warp.',
    'An enemy courier has copied our defence charts. Follow it through the asteroid belt and bring it down before it jumps to warp.',
  ),
  goal: t(
    'Hạ tàu đưa tin trước khi nó nhảy warp',
    'Bring down the courier before it jumps to warp',
  ),
  threats: ['alien_courier', 'alien_drone'],
  bonus: t('Hạ mục tiêu khi còn trên 40 giây', 'Bring it down with more than 40 seconds left'),
  reward: 80,
  start: { position: new Vector3(0, 0, -2600), yaw: 0 },
  stations: [{ id: 'fuel', service: 'fuel', position: new Vector3(-700, 120, -2900), yaw: 0.2 }],
  clearings: [{ position: new Vector3(0, 0, -2600), radius: 420 }],
  *script(m) {
    yield 0.5;
    const courier = m.enter(new Courier(), m.around(950, 60, 30));
    // It is already running away when the chase begins.
    courier.rotation.copyFrom(m.player.rotation);
    courier.velocity.scaleInPlace(-1);
    const chaser = m.mark(courier, 'elite', t('Tàu đưa tin', 'Courier'));
    const deadline = m.world.time + 185;
    m.deadline = deadline;
    m.loseWhen(
      () => courier.isAlive && m.world.time > deadline,
      t('Tàu đưa tin đã nhảy warp', 'The courier jumped to warp'),
    );
    m.goal(
      t('Hạ tàu đưa tin', 'Bring down the courier'),
      t('Nó chạy nhanh hơn bạn: giữ {boost}', 'It outruns you: hold {boost}'),
      () => 1 - courier.parts.conditionOf('hull'),
    );
    m.say(
      'scout',
      t(
        'Nó kia rồi! Bám sát, coi chừng thiên thạch.',
        'There it goes! Stay close and mind the rocks.',
      ),
    );
    const isDown = m.gone([courier]);
    for (const threshold of [0.75, 0.45]) {
      yield () => isDown() || courier.parts.conditionOf('hull') < threshold;
      if (isDown()) break;
      m.say(
        'scout',
        t(
          'Nó gọi hộ tống! Đừng để bị giữ chân.',
          'It called for escorts! Do not let them hold you.',
        ),
      );
      m.drones(5, courier.position.add(new Vector3(0, 120, 200)));
    }
    yield isDown;
    const left = deadline - m.world.time;
    m.bonusDone = left > 40;
    m.deadline = null;
    m.unmark(chaser);
    m.say(
      'commander',
      t('Mục tiêu đã hạ. Bản đồ an toàn rồi.', 'Target down. The charts are safe.'),
    );
    yield 3;
  },
};

/** 1-3: hold the fuel station against bombing runs. */
const defence: MissionDef = {
  id: '1-3',
  chapter: 1,
  kind: 'defend',
  title: t('Bảo vệ trạm nhiên liệu', 'Hold the fuel station'),
  briefing: t(
    'Địch đang dồn quân về trạm nhiên liệu Tern. Giữ trạm qua ba đợt tấn công. Trạm vẫn tiếp nhiên liệu cho bạn giữa các đợt.',
    'The enemy is massing around fuel station Tern. Hold it through three waves. The station can refuel you in between.',
  ),
  goal: t('Giữ trạm Tern qua ba đợt tấn công', 'Hold Station Tern through three waves'),
  threats: ['alien_scavenger', 'alien_drone', 'alien_interceptor'],
  bonus: t('Trạm còn trên 60% kết cấu', 'Keep the station above 60% integrity'),
  reward: 110,
  start: { position: new Vector3(0, 40, -500), yaw: 0 },
  stations: [{ id: 'fuel', service: 'fuel', position: new Vector3(0, 0, 0), yaw: Math.PI }],
  clearings: [{ position: Vector3.Zero(), radius: 1100 }],
  *script(m) {
    const station = m.station('fuel');
    m.mark(station, 'station', t('Trạm Tern', 'Station Tern'));
    m.loseWhen(() => !station.isAlive, t('Trạm Tern đã bị phá huỷ', 'Station Tern was destroyed'));
    m.say(
      'trader',
      t(
        'Bọn tôi có 40 người trên này. Đừng để chúng lại gần!',
        'There are forty of us in here. Do not let them get close!',
      ),
    );
    yield 4;
    const waves: ((prey: Entity) => Entity[])[] = [
      (prey) => [
        // The slow ones want to take the station apart, the fast ones keep the pilot busy.
        ...gather(m, prey, 4, new Vector3(900, 120, 650)),
        ...m.drones(6, new Vector3(1700, 0, 700)),
      ],
      (prey) => [
        ...m.interceptors(3, new Vector3(-1600, 250, 600), prey),
        ...m.drones(6, new Vector3(-1500, -200, 900)),
      ],
      (prey) => [
        ...m.interceptors(2, new Vector3(400, 500, 1900), prey),
        ...m.interceptors(2, new Vector3(-400, -300, 1900)),
        ...m.drones(8, new Vector3(0, 100, 1800), prey),
      ],
    ];
    for (const [index, launch] of waves.entries()) {
      const enemies = launch(station);
      m.goal(
        t(`Đợt ${String(index + 1)} trên 3`, `Wave ${String(index + 1)} of 3`),
        t('Đừng để trạm bị phá', 'Do not let the station fall'),
        m.share(enemies),
      );
      m.say(
        'commander',
        index === 2
          ? t('Đợt cuối, và là đợt đông nhất. Trụ vững!', 'Last wave, and the largest. Hold on!')
          : index === 0
            ? t(
                'Bọn nhặt xác nhắm vào trạm! Chặn chúng trước khi chúng bám được vào.',
                'Scavengers, and they want the station! Stop them before they get their claws in.',
              )
            : t('Địch đang tới. Chặn chúng lại!', 'Enemies inbound. Cut them off!'),
      );
      yield m.gone(enemies);
      if (index === 2) break;
      m.goal(
        t('Tạm yên', 'A moment of calm'),
        t(
          'Cần thì về trạm tiếp nhiên liệu: {interact}',
          'Refuel at the station if you need to: {interact}',
        ),
      );
      yield 9;
    }
    m.bonusDone = station.parts.conditionOf('hull') > 0.6;
    m.concludeGoals();
    m.say('trader', t('Cả trạm nợ bạn một chầu!', 'The whole station owes you a drink!'));
    yield 3;
  },
};

/** Metres at which the main gun of the frigate begins to matter. */
const LANCE_RANGE = 1450;

/** 1-4: take a warship apart, gun by gun. */
const assault: MissionDef = {
  id: '1-4',
  chapter: 1,
  kind: 'assault',
  title: t('Đột kích Frigate', 'Strike on the frigate'),
  briefing: t(
    'Một Frigate đang che chở cho đợt tấn công lớn. Phá các tháp pháo để lộ lõi năng lượng rồi kết liễu nó. Vệt đỏ là đường bắn của pháo chính: tránh ra ngay.',
    'A frigate covers the coming assault. Destroy its turrets to expose the core, then finish it. The red beam marks its main gun: get out of the way.',
  ),
  goal: t(
    'Phá tháp pháo, rồi bắn nổ lõi của Frigate',
    'Destroy the turrets, then the core of the frigate',
  ),
  threats: ['alien_frigate', 'alien_drone', 'alien_interceptor'],
  bonus: t('Phá cả sáu tháp pháo', 'Destroy all six turrets'),
  reward: 150,
  start: { position: new Vector3(0, 0, -2200), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(900, 100, -2700), yaw: -0.5 },
  ],
  clearings: [
    { position: new Vector3(0, 0, -2200), radius: 400 },
    { position: new Vector3(0, 0, 0), radius: 900 },
  ],
  *script(m) {
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    const frigate = m.frigate(new Vector3(0, 60, 100), new Vector3(0, 60, 100));
    const guard = m.drones(6, new Vector3(0, 100, -500));
    m.mark(frigate, 'elite', t('Frigate', 'Frigate'));
    const turrets = [1, 2, 3, 4, 5, 6].map((n) => `turret_${String(n)}`);
    m.goal(
      t('Phá tháp pháo', 'Destroy the turrets'),
      t(
        'Bắn bốn trong sáu ụ pháo tròn viền vàng, trên lưng và dưới bụng nó',
        'Four of the six round guns marked in gold, on its back and belly',
      ),
      () => Math.min(1, frigate.parts.countBroken(turrets) / 4),
    );
    m.say(
      'engineer',
      t(
        'Đạn sẽ nảy khỏi lớp giáp của nó. Nhắm vào các ụ pháo tròn viền vàng: vỡ bốn ụ là lõi lộ ra.',
        'Shots bounce off its armour. Aim for the round guns marked in gold: four of them gone, and the core lies open.',
      ),
      9,
    );
    const isThin = m.gone(guard, 2);
    yield () => isThin() || m.distanceTo(frigate.position) < LANCE_RANGE;
    m.say(
      'commander',
      t(
        'Pháo chính của nó bắn xuyên mọi thứ. Thấy vệt đỏ là né!',
        'Its main gun cuts through anything. When you see red, move!',
      ),
      8,
    );
    yield isThin;
    m.interceptors(2, new Vector3(500, 200, 700));
    yield () => frigate.isCoreOpen || !frigate.isAlive;
    if (frigate.isAlive) {
      m.goal(
        t('Bắn vào lõi', 'Hit the core'),
        t('Quả cầu vàng giữa lưng tàu', 'The golden ball in the middle of its back'),
        () => 1 - frigate.parts.conditionOf('core'),
      );
      m.say(
        'engineer',
        t(
          'Lõi hở rồi! Quả cầu vàng trên lưng nó: dồn hết hoả lực vào đó.',
          'The core is open! The golden ball on its back: give it all you have.',
        ),
      );
      m.drones(6, new Vector3(0, 300, 900));
    }
    yield () => {
      m.bonusDone ||= frigate.parts.countBroken(turrets) === 6;
      return !frigate.isAlive;
    };
    m.concludeGoals();
    m.say('commander', t('Frigate đã nổ tung. Đẹp lắm!', 'Frigate destroyed. Beautiful!'));
    yield 4;
  },
};

/** 1-5: the Broodmother. */
const boss: MissionDef = {
  id: '1-5',
  chapter: 1,
  kind: 'boss',
  title: t('Tàu mẹ Broodmother', 'The Broodmother'),
  briefing: t(
    'Mọi bầy drone ở Helios Reach đều từ nó mà ra. Phá bốn khoang ấp hai bên hông. Khi cửa sau mở, bay vào trong và bắn lõi.',
    'Every swarm in Helios Reach comes from her. Destroy the four hatcheries on her sides. When the rear door opens, fly inside and shoot the core.',
  ),
  goal: t(
    'Phá bốn khoang ấp, bay vào trong và bắn lõi',
    'Destroy four hatcheries, fly inside and hit the core',
  ),
  threats: ['boss_broodmother', 'alien_drone'],
  bonus: t('Phá dàn laser, bệ phóng và máy phát EMP', 'Destroy laser, launcher and EMP emitter'),
  reward: 320,
  start: { position: new Vector3(0, 100, -2400), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-1300, -100, -2700), yaw: 0.5 },
    { id: 'fuel', service: 'fuel', position: new Vector3(1300, 80, -2700), yaw: -0.5 },
  ],
  clearings: [
    { position: new Vector3(0, 100, -2400), radius: 400 },
    { position: Vector3.Zero(), radius: 1700 },
  ],
  *script(m) {
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const mother = new Broodmother();
    m.enter(mother, new Vector3(0, 0, 200));
    mother.velocity.setAll(0);
    m.mark(mother, 'boss', t('Broodmother', 'Broodmother'));
    const bays = ['bay_1', 'bay_2', 'bay_3', 'bay_4'];
    const guns = ['laser', 'launcher', 'emitter'];
    m.goal(
      t('Phá các khoang ấp', 'Destroy the hatcheries'),
      t('Bốn khoang tròn viền vàng, hai bên hông', 'Four round ones marked in gold, on her sides'),
      () => mother.parts.countBroken(bays) / 4,
    );
    m.say(
      'commander',
      t(
        'Nó to hơn cả trạm của ta, và giáp dày khắp người. Chỉ bốn khoang ấp tròn viền vàng hai bên hông là mềm. Phá từng cái một.',
        'She is larger than our station, and armoured all over. Only the four round hatcheries on her sides are soft, marked in gold. One at a time.',
      ),
      8,
    );
    const watchGuns = (isDone: () => boolean) => (): boolean => {
      m.bonusDone ||= guns.every((id) => mother.parts.stateOf(id) === PartState.Broken);
      return isDone();
    };
    yield watchGuns(() => mother.phase >= 2 || !mother.isAlive);
    if (mother.isAlive) {
      m.say(
        'scientist',
        t(
          'Nó đang nạp xung EMP. Ra khỏi quả cầu đỏ, không là mất khiên!',
          'She is charging an EMP pulse. Leave the red sphere or lose your shield!',
        ),
      );
    }
    yield watchGuns(() => mother.phase >= 3 || !mother.isAlive);
    if (mother.isAlive) {
      m.goal(
        t('Bay vào trong', 'Fly inside'),
        t(
          'Bay theo các khung vàng qua cửa sau, tới lõi ở cuối đường hầm',
          'Follow the golden frames through the rear door, to the core at the end',
        ),
        () => 1 - mother.parts.conditionOf('core'),
      );
      m.say(
        'commander',
        t(
          'Cửa sau mở rồi! Vào trong và kết thúc nó!',
          'The rear door is open! Get in there and end this!',
        ),
      );
    }
    if (mother.lane) m.mark(mother.lane.from, 'objective', t('Lối vào', 'Way in'));
    yield watchGuns(() => !mother.isAlive);
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Broodmother đã bị tiêu diệt. Mảnh khoá đầu tiên thuộc về chúng ta.',
        'The Broodmother is no more. The first key shard is ours.',
      ),
      8,
    );
    yield 7;
  },
};

export const CHAPTER_1: readonly MissionDef[] = [patrol, chase, defence, assault, boss];
