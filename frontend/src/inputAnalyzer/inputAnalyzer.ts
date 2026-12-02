// Input Analyzer (Tools menu): fits distributions to sample data on the
// server (POST /api/fit) and shows the histogram, the fitted curve and the
// ranked fits, like Arena's Input Analyzer "Fit All".

export interface FitTest { statistic: number; pValue: number; df?: number; cells?: number }

export interface FitRow {
  distribution: string;
  expression: string;
  squareError: number;
  chiSquare: FitTest | null;
  ks: FitTest | null;
  params: Record<string, number>;
  cellProbabilities: number[];
  curve: [number, number][];
}

export interface FitResult {
  summary: { count: number; minimum: number; maximum: number; mean: number; stdDev: number; integer: boolean };
  histogram: { edges: number[]; counts: number[]; relative: number[] };
  fits: FitRow[];
  empirical: Record<string, string>;
}

export const MAX_VALUES = 100_000;

/** Numbers separated by whitespace, commas or semicolons (the free format Arena reads). */
export function parseValues(text: string): { values: number[]; error?: string } {
  const values: number[] = [];
  for (const tok of text.split(/[\s,;]+/)) {
    if (!tok) continue;
    const v = Number(tok);
    if (!Number.isFinite(v)) return { values, error: `"${tok.slice(0, 30)}" is not a number.` };
    values.push(v);
  }
  if (values.length > MAX_VALUES) return { values, error: `At most ${MAX_VALUES.toLocaleString('en-US')} values are supported.` };
  return { values };
}

/** Arena-style p-value text: "< 0.005" for very small values. */
export function pText(t: FitTest | null): string {
  if (!t) return '—';
  if (t.pValue < 0.005) return '< 0.005';
  if (t.pValue > 0.75) return '> 0.75';
  return t.pValue.toFixed(3);
}

export async function fitData(values: number[], intervals?: number): Promise<FitResult> {
  let res: Response;
  try {
    res = await fetch('/api/fit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values, intervals: intervals || null }),
    });
  } catch {
    throw new Error('The simulation server is not reachable. Start the backend and try again.');
  }
  let body: unknown = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    if (detail && typeof detail === 'object' && 'message' in detail) throw new Error(String((detail as { message: string }).message));
    if (Array.isArray(detail)) throw new Error('The data could not be read (check the number of intervals and values).');
    throw new Error(`Fitting failed (HTTP ${res.status}).`);
  }
  return body as FitResult;
}
