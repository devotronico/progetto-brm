/** Small helpers for building the interface with plain DOM calls. */

export type Child = Node | string | null | undefined | false;

/** Attributes for h(): `class` and any plain attribute; undefined and false values are skipped. */
export type Attributes = Readonly<Record<string, string | number | boolean | undefined>>;

function applyAttributes(element: Element, attributes: Attributes): void {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    element.setAttribute(name, value === true ? '' : String(value));
  }
}

/** Creates an element: h('button', { class: 'mc-button', type: 'button' }, 'Gioca'). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  applyAttributes(element, attributes);
  append(element, ...children);
  return element;
}

export function append(parent: Element, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child);
  }
}

/** Replaces the children of an element. */
export function setChildren(parent: Element, ...children: Child[]): void {
  parent.replaceChildren();
  append(parent, ...children);
}

/** Writes text only when it changed, so per-tick updates do not touch the DOM for nothing. */
export function setText(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export function setVisible(element: HTMLElement, visible: boolean): void {
  if (element.hidden === visible) element.hidden = !visible;
}

/** Restarts the CSS animation tied to a class (removes it, forces a style flush, adds it back). */
export function replayAnimation(element: HTMLElement, className: string): void {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

const svgParser = typeof document === 'undefined' ? null : document.createElement('template');

/** Builds an SVG element from trusted, static markup (the icon set). */
export function svg(markup: string, className?: string): SVGSVGElement {
  if (svgParser === null) throw new Error('svg() needs a document');
  svgParser.innerHTML = markup.trim();
  const element = svgParser.content.firstElementChild;
  if (!(element instanceof SVGSVGElement)) throw new Error('svg() expects a single <svg> root');
  svgParser.innerHTML = '';
  element.setAttribute('aria-hidden', 'true');
  element.setAttribute('focusable', 'false');
  if (className !== undefined) element.setAttribute('class', className);
  return element;
}
