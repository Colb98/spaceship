type Child = Node | string | null | undefined | false;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Creates an HTML element. Empty children are skipped, so conditions can be written inline. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  append(node, children);
  return node;
}

/** Creates an SVG element with attributes. */
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Readonly<Record<string, string | number>> = {},
  ...children: Child[]
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NAMESPACE, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  append(node, children);
  return node;
}

function append(node: Element, children: readonly Child[]): void {
  for (const child of children) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
}

/** Text that is written every frame but only touches the page when it changes. */
export class LiveText {
  private value = '';

  constructor(readonly node: Element) {}

  set(value: string): void {
    if (value === this.value) return;
    this.value = value;
    this.node.textContent = value;
  }
}

/** A class that is switched every frame but only touches the page when it changes. */
export class LiveClass {
  /** `isOn` tells whether the element has the class already. */
  constructor(
    private readonly node: Element,
    private readonly name: string,
    private isOn = false,
  ) {}

  set(isOn: boolean): void {
    if (isOn === this.isOn) return;
    this.isOn = isOn;
    this.node.classList.toggle(this.name, isOn);
  }
}

/** A number driving a style, written only when it moved by at least `step`. */
export class LiveNumber {
  private value = Number.NaN;

  constructor(
    private readonly write: (value: number) => void,
    private readonly step = 0.004,
  ) {}

  set(value: number): void {
    if (Math.abs(value - this.value) < this.step) return;
    this.value = value;
    this.write(value);
  }
}

/** Runs a CSS animation class again from its start. */
export function restartAnimation(node: HTMLElement, name: string): void {
  node.classList.remove(name);
  // Reading a layout value is what makes the browser notice that the class was gone.
  node.getBoundingClientRect();
  node.classList.add(name);
}
