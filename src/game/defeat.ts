import type { Text } from '@/contracts/text';
import type { Difficulty } from '@/gameplay/CombatDirector';
import type { Mission } from '@/gameplay/Mission';
import type { DefeatCause } from '@/ui';

const t = (vi: string, en: string): Text => ({ vi, en });

const TIPS: Readonly<Record<DefeatCause, readonly Text[]>> = {
  collision: [
    t(
      'Giữa đá và tàu lớn thì nhả {boost} trước khi bẻ lái, và giảm ga bằng {throttleDown}.',
      'Between rocks and large hulls let go of {boost} before you turn, and slow down with {throttleDown}.',
    ),
    t(
      'Lướt ngang bằng {strafe} đưa tàu lệch khỏi vật cản mà không phải đổi hướng ngắm.',
      'Sliding sideways with {strafe} takes you clear of an obstacle without losing your aim.',
    ),
  ],
  heavyAttack: [
    t(
      'Vùng đỏ cho biết chính xác nơi đòn mạnh đánh tới. Bay ngang ra ngoài, kịp thì {dodge}.',
      'The red volume is exactly where a heavy attack lands. Leave it sideways, and {dodge} at the last moment.',
    ),
    t(
      'Mũi tên đỏ ở rìa màn hình báo đòn mạnh từ ngoài tầm nhìn.',
      'A red arrow at the edge of the screen warns of a heavy attack from out of sight.',
    ),
  ],
  hull: [
    t(
      'Hết khiên thì tách khỏi giao tranh vài giây: khiên tự hồi khi không trúng đạn.',
      'When the shield is gone, break off for a few seconds: it comes back when nothing hits you.',
    ),
    t(
      '{repairKit} dùng bộ sửa khẩn cấp ngay giữa trận. Trạm viền hổ phách sửa toàn bộ con tàu.',
      '{repairKit} uses a repair kit in the middle of a fight. Stations with amber lights repair the whole ship.',
    ),
    t(
      'Nâng Thân và Lò phản ứng trong xưởng giúp tàu trụ lâu hơn hẳn.',
      'Better Hull and Reactor levels from the workshop keep the ship alive for much longer.',
    ),
  ],
  time: [
    t(
      'Bám đuôi ở tốc độ cao với {boost}. Động cơ cấp cao hơn thì tốn ít nhiên liệu hơn.',
      'Keep up with {boost}. Better engines make the fuel last longer.',
    ),
    t(
      'Đi thẳng tới mục tiêu có dấu. Những kẻ khác có thể để sau.',
      'Go straight for the marked target. The others can wait.',
    ),
  ],
  objective: [
    t(
      'Hạ trước những kẻ đang nhắm vào mục tiêu cần bảo vệ, chọn chúng bằng {nextTarget}.',
      'First take out whoever attacks the thing you protect. {nextTarget} selects them.',
    ),
    t(
      'Ở gần nơi cần bảo vệ. Đuổi theo một chiếc đi quá xa là để hở cho những chiếc còn lại.',
      'Stay close to what you protect. Chasing one ship too far leaves the door open for the rest.',
    ),
  ],
};

/** Why a mission was lost, as far as it can be told from the last hit and the clock. */
export function causeOf(mission: Mission, lastDamage: string): DefeatCause {
  if (mission.player.isAlive) return mission.deadline === null ? 'objective' : 'time';
  if (lastDamage === 'collision') return 'collision';
  return lastDamage === 'laser' || lastDamage === 'explosive' ? 'heavyAttack' : 'hull';
}

const BUY_TIP = t(
  'Bạn đủ tiền sắm thêm trong xưởng. Súng, loại đạn và thân tàu mới làm nên khác biệt lớn.',
  'You can pay for more in the workshop. New guns, ammunition and hulls make a great difference.',
);

/** Advice for the next attempt, another one after each defeat. */
export function tipFor(cause: DefeatCause, losses: number, canBuy = false): Text {
  // Somebody who keeps losing with money in hand has overlooked the workshop.
  if (canBuy && losses % 2 === 0) return BUY_TIP;
  const tips = TIPS[cause];
  return tips[Math.max(0, losses - 1) % tips.length] ?? TIPS.hull[0] ?? t('', '');
}

/** Defeats in the same mission before the game offers an easier one. */
const LOSSES_BEFORE_OFFER = 3;

export function easierAfter(losses: number, difficulty: Difficulty): Difficulty | null {
  if (losses < LOSSES_BEFORE_OFFER || difficulty === 'easy') return null;
  return difficulty === 'hard' ? 'normal' : 'easy';
}
