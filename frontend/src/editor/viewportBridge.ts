// Lets commands outside the canvas read and set the canvas viewport (Named Views).
export interface ViewportValue { x: number; y: number; zoom: number }

let api: { get: () => ViewportValue; set: (v: ViewportValue) => void } | null = null;

export function registerViewport(a: typeof api) { api = a; }
export const getViewport = (): ViewportValue | null => api?.get() ?? null;
export function setViewport(v: ViewportValue) { api?.set(v); }
