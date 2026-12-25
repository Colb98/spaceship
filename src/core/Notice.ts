import type { Text } from '@/contracts/text';

/*
 * Pages of plain text for the moments in which the game itself cannot speak: before it is
 * loaded, on machines it does not run on, and after the graphics card gave up.
 */

const t = (vi: string, en: string): Text => ({ vi, en });

const NOTICES = {
  noWebGl: {
    title: t('Trình duyệt này không chạy được game', 'This browser cannot run the game'),
    text: t(
      'Game cần WebGL 2. Hãy mở bằng Chrome, Edge hoặc Firefox bản mới, và bật tăng tốc phần cứng trong cài đặt của trình duyệt.',
      'The game needs WebGL 2. Open it in a current version of Chrome, Edge or Firefox, with hardware acceleration switched on in the settings of the browser.',
    ),
    button: null,
  },
  phone: {
    title: t('Hãy mở trên máy tính', 'Please open it on a computer'),
    text: t(
      'Con tàu này cần chuột và bàn phím, hoặc tay cầm. Trên điện thoại bạn chỉ xem được màn hình đầu.',
      'This ship needs a mouse and a keyboard, or a gamepad. On a phone there is little more to see than the first screen.',
    ),
    button: t('Vẫn mở', 'Open it anyway'),
  },
  graphicsLost: {
    title: t('Card đồ hoạ vừa ngắt kết nối', 'The graphics card has let go of the game'),
    text: t(
      'Việc này có thể xảy ra khi máy ngủ dậy, đổi màn hình hoặc cập nhật driver. Tải lại trang để chơi tiếp. Các ải đã xong vẫn còn.',
      'This happens after sleep, with a change of the screen or an update of its driver. Load the page again to go on. Finished missions are safe.',
    ),
    button: t('Tải lại', 'Load again'),
  },
  failed: {
    title: t('Không khởi động được game', 'The game could not start'),
    text: t(
      'Hãy tải lại trang. Nếu vẫn vậy, thử đóng bớt các thẻ khác hoặc mở bằng trình duyệt khác.',
      'Load the page again. If that does not help, close some other tabs or try another browser.',
    ),
    button: t('Tải lại', 'Load again'),
  },
} as const;

export type NoticeId = keyof typeof NOTICES;

/** Covers the page with a notice. Resolves when its button is pressed. */
export function showNotice(id: NoticeId): Promise<void> {
  const { title, text, button } = NOTICES[id];
  const language = spokenLanguage();
  const root = document.createElement('div');
  root.className = 'notice';
  root.setAttribute('role', 'alertdialog');
  const heading = document.createElement('h1');
  heading.textContent = title[language];
  const body = document.createElement('p');
  body.textContent = text[language];
  root.append(heading, body);
  document.querySelector('.notice')?.remove();
  document.body.append(root);
  return new Promise((resolve) => {
    if (!button) return;
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = button[language];
    node.addEventListener('click', () => {
      root.remove();
      resolve();
    });
    root.append(node);
    node.focus();
  });
}

/** The language of the settings if there are any, or else that of the browser. */
function spokenLanguage(): keyof Text {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('spaceship.settings') ?? 'null');
    if (typeof saved === 'object' && saved !== null && 'language' in saved) {
      return saved.language === 'vi' ? 'vi' : 'en';
    }
  } catch {
    // Storage may be blocked.
  }
  return navigator.language.startsWith('vi') ? 'vi' : 'en';
}

export function hasWebGl2(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  // Browsers only keep a few contexts alive: this one was just a question.
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return context !== null;
}

/** A device that has nothing but a touch screen. */
export function isTouchOnly(): boolean {
  return (
    navigator.maxTouchPoints > 0 &&
    window.matchMedia('(pointer: coarse)').matches &&
    !window.matchMedia('(any-pointer: fine)').matches
  );
}
