import type { HudState } from '@/contracts/hud';

import { portraitUrl } from '../art';
import { el, LiveClass, LiveText, restartAnimation } from '../dom';
import { LiveRichText } from '../hints';
import { onLanguageChange, tId } from '../i18n';

/** Radio call: portrait, name and text, at the left. */
export class MessagePanel {
  readonly root = el('div', 'message');
  private readonly image = el('img', 'message-image');
  private readonly nameNode = el('div', 'message-name');
  private readonly textNode = el('div', 'message-text');
  private readonly name = new LiveText(this.nameNode);
  private readonly text = new LiveRichText(this.textNode);
  private readonly isVisible = new LiveClass(this.root, 'is-visible');
  private readonly isAlien = new LiveClass(this.root, 'is-alien');
  private speaker = '';
  private lastText = '';
  private readonly stopListening = onLanguageChange(() => {
    if (this.speaker) this.name.set(tId('speaker', this.speaker));
  });

  constructor() {
    this.image.alt = '';
    this.root.append(
      el('div', 'message-portrait', this.image, el('div', 'message-scan')),
      el('div', 'message-body', this.nameNode, this.textNode),
    );
  }

  update(state: HudState): void {
    const { message } = state;
    this.isVisible.set(message !== null);
    if (!message) {
      this.lastText = '';
      return;
    }
    if (message.speaker !== this.speaker) {
      this.speaker = message.speaker;
      this.name.set(tId('speaker', message.speaker));
      const url = portraitUrl(message.speaker);
      if (url) this.image.src = url;
      this.image.classList.toggle('is-missing', !url);
      this.isAlien.set(message.speaker === 'alien');
    }
    if (message.text !== this.lastText) {
      this.lastText = message.text;
      this.text.set(message.text);
      restartAnimation(this.root, 'is-new');
    }
  }

  dispose(): void {
    this.stopListening();
  }
}
