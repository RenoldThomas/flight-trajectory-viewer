/**
 * jsdom has no canvas. uPlot (the dashboard charts) draws through a 2D context, so tests get a
 * stand-in that accepts every call and property and draws nothing. Layout and data wiring are
 * still exercised; pixels are checked in the browser (see README "Measured").
 */
export function installFakeCanvasContext(): void {
  const noop = () => undefined;
  const make = (canvas: HTMLCanvasElement) => {
    const state: Record<PropertyKey, unknown> = { canvas };
    return new Proxy(state, {
      get: (target, key) => {
        if (key in target) return target[key];
        if (key === 'measureText') return () => ({ width: 0, actualBoundingBoxAscent: 0 });
        if (key === 'getLineDash') return () => [];
        return noop;
      },
      set: (target, key, value) => {
        target[key] = value;
        return true;
      },
    });
  };
  // uPlot builds line paths as Path2D objects; jsdom has none either.
  if (!('Path2D' in globalThis)) {
    (globalThis as { Path2D?: unknown }).Path2D = class {
      moveTo = noop;
      lineTo = noop;
      bezierCurveTo = noop;
      quadraticCurveTo = noop;
      arc = noop;
      rect = noop;
      closePath = noop;
      addPath = noop;
    };
  }
  const contexts = new WeakMap<HTMLCanvasElement, unknown>();
  HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement) {
    if (!contexts.has(this)) contexts.set(this, make(this));
    return contexts.get(this);
  } as unknown as HTMLCanvasElement['getContext'];
}
