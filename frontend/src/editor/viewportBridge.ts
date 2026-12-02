// Lets commands outside the canvas read and change the canvas view (Named Views,
// zoom buttons, placing new objects in the middle of the visible area).
export interface ViewportValue { x: number; y: number; zoom: number }

export interface ViewportApi {
  get: () => ViewportValue;
  set: (v: ViewportValue) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomTo: (zoom: number) => void;
  fit: () => void;
  /** Centre of the visible canvas, in flow coordinates. */
  center: () => { x: number; y: number };
}

let api: ViewportApi | null = null;

export function registerViewport(a: ViewportApi | null) { api = a; }
export const getViewport = (): ViewportValue | null => api?.get() ?? null;
export function setViewport(v: ViewportValue) { api?.set(v); }
export const viewportApi = () => api;
