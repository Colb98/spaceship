const FOCUSABLE =
  'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

export type Direction = 'up' | 'down' | 'left' | 'right';

const KEYS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
};

/** Direction asked for by a key, or null. Text fields keep their keys. */
export function directionOf(event: KeyboardEvent): Direction | null {
  const target = event.target;
  const isText =
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && target.type === 'text');
  if (isText) return null;
  const direction = KEYS[event.code] ?? null;
  // Left and right belong to a slider that has the focus.
  const isSlider = target instanceof HTMLInputElement && target.type === 'range';
  if (isSlider && (direction === 'left' || direction === 'right')) return null;
  return direction;
}

/** Cost in pixels of leaving the row or column, so a far control in line still wins. */
const OUT_OF_LINE = 260;

/**
 * Moves the focus to the nearest control in a direction. A control can name where to go
 * instead with `data-left` or `data-right`: a list of `data-key` values, of which the first
 * usable one is taken.
 */
export function moveFocus(root: HTMLElement, direction: Direction): void {
  const controls = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (node) => node.offsetParent !== null || node.getClientRects().length > 0,
  );
  const current = document.activeElement;
  if (!(current instanceof HTMLElement) || !root.contains(current)) {
    focusFirst(root);
    return;
  }
  const named = direction === 'left' || direction === 'right' ? current.dataset[direction] : '';
  for (const key of named?.split(' ') ?? []) {
    const target = controls.find((control) => control.dataset.key === key);
    if (target) {
      target.focus();
      return;
    }
  }
  const from = current.getBoundingClientRect();
  const isVertical = direction === 'up' || direction === 'down';
  const sign = direction === 'down' || direction === 'right' ? 1 : -1;
  let best: HTMLElement | null = null;
  let bestCost = Infinity;
  for (const control of controls) {
    if (control === current) continue;
    const to = control.getBoundingClientRect();
    const alongX = to.left + to.width / 2 - (from.left + from.width / 2);
    const alongY = to.top + to.height / 2 - (from.top + from.height / 2);
    const along = (isVertical ? alongY : alongX) * sign;
    if (along < 4) continue;
    // Controls that share the row or column come before nearer ones that are out of line.
    const gap = isVertical
      ? Math.max(0, Math.max(from.left, to.left) - Math.min(from.right, to.right))
      : Math.max(0, Math.max(from.top, to.top) - Math.min(from.bottom, to.bottom));
    const across = Math.abs(isVertical ? alongX : alongY);
    const cost = along + (gap > 0 ? OUT_OF_LINE + gap * 3 : 0) + across * 0.15;
    if (cost < bestCost) {
      bestCost = cost;
      best = control;
    }
  }
  best?.focus();
}

/** Moves the slider that has the focus by one step. Returns false when there is none. */
export function moveSlider(direction: Direction): boolean {
  const slider = document.activeElement;
  if (!(slider instanceof HTMLInputElement) || slider.type !== 'range') return false;
  if (direction === 'left') slider.stepDown();
  else if (direction === 'right') slider.stepUp();
  else return false;
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/** Focus of a screen that just opened: the control marked `data-first`, or the first one. */
export function focusFirst(root: HTMLElement): void {
  const target =
    root.querySelector<HTMLElement>('[data-first]') ?? root.querySelector<HTMLElement>(FOCUSABLE);
  target?.focus({ preventScroll: true });
}
