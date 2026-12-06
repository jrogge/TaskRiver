// A tiny helper for building DOM nodes without a framework.
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** Keeps a floating panel inside the window when it is placed at (x, y). */
export function placeNear(node: HTMLElement, x: number, y: number): void {
  node.style.left = `${Math.min(x + 12, innerWidth - node.offsetWidth - 8)}px`;
  node.style.top = `${Math.min(y + 12, innerHeight - node.offsetHeight - 8)}px`;
}
