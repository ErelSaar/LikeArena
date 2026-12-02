"""
Input Analyzer: fits Arena distributions to sample data (Arena Input Analyzer,
"Fit All").

For every candidate distribution the parameters are estimated (maximum
likelihood, or Arena's simple estimators for UNIF / TRIA / ERLA), and the fit
is ranked by the *square error*: the sum over histogram cells of
(observed relative frequency - fitted cell probability)^2, as in Arena. Each
fit also gets a chi-square test (cells with an expected count below 5 are
merged) and a Kolmogorov-Smirnov test.

Distributions bounded below by zero (EXPO, ERLA, GAMM, WEIB, LOGN) are also
tried with an offset, a round number at or below the data minimum, giving
expressions such as ``2 + EXPO(3.1)``. BETA is scaled to the histogram range:
``a + (b - a) * BETA(Beta, Alpha)``. Every expression uses the parameter
conventions of the LikeArena engine (see expressions.sample_distribution), so
it can be pasted into any delay or time field.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

import numpy as np
from scipy import stats

MAX_VALUES = 100_000
MIN_VALUES = 5
CURVE_POINTS = 120


class FitError(ValueError):
    pass


@dataclass
class Fit:
    name: str                       # EXPO, NORM, ...
    expression: str                 # Arena expression, e.g. "2 + EXPO(3.1)"
    cdf: Callable[[np.ndarray], np.ndarray]
    pdf: Optional[Callable[[np.ndarray], np.ndarray]]
    n_params: int
    params: dict[str, float] = field(default_factory=dict)
    discrete: bool = False


def _g(v: float, digits: int = 4) -> str:
    """Number for an expression: `digits` significant digits, no exponent for normal ranges."""
    if v == 0 or not math.isfinite(v):
        return '0'
    s = f'{v:.{digits}g}'
    if 'e' in s:
        mag = math.floor(math.log10(abs(v)))
        s = f'{v:.{max(0, digits - 1 - mag)}f}'
    return s


def _step(lo: float, hi: float) -> float:
    """A round step for histogram bounds and offsets."""
    span = hi - lo if hi > lo else (abs(hi) or 1.0)
    return 10.0 ** (math.floor(math.log10(span)) - 1)


def nice_bounds(lo: float, hi: float) -> tuple[float, float]:
    step = _step(lo, hi)
    a = math.floor(lo / step + 1e-9) * step
    b = math.ceil(hi / step - 1e-9) * step
    if b <= a:
        b = a + step
    return round(a, 12), round(b, 12)


def _offset_text(offset: float, body: str) -> str:
    if offset == 0:
        return body
    return f'{_g(offset)} + {body}'


# --- candidate fits -------------------------------------------------------------

def _shift(x: np.ndarray, offset: float, name: str, dist: Any, args: tuple, text: str, n_params: int,
           params: dict[str, float]) -> Fit:
    return Fit(name, _offset_text(offset, text),
               lambda v, d=dist, a=args, o=offset: d.cdf(v - o, *a),
               lambda v, d=dist, a=args, o=offset: d.pdf(v - o, *a),
               n_params, {'offset': offset, **params})


def _fit_expo(y: np.ndarray, offset: float) -> Optional[Fit]:
    mean = float(y.mean())
    if mean <= 0:
        return None
    return _shift(y, offset, 'EXPO', stats.expon, (0, mean), f'EXPO({_g(mean)})', 1, {'mean': mean})


def _fit_erla(y: np.ndarray, offset: float) -> Optional[Fit]:
    mean, var = float(y.mean()), float(y.var(ddof=1)) if len(y) > 1 else 0.0
    if mean <= 0 or var <= 0:
        return None
    k = max(1, round(mean * mean / var))
    if k == 1:
        return None   # ERLA with k = 1 is EXPO
    m = mean / k
    return _shift(y, offset, 'ERLA', stats.gamma, (k, 0, m), f'ERLA({_g(m)}, {k})', 2, {'expMean': m, 'k': k})


def _fit_gamm(y: np.ndarray, offset: float) -> Optional[Fit]:
    if y.min() <= 0:
        return None
    a, _, scale = stats.gamma.fit(y, floc=0)
    return _shift(y, offset, 'GAMM', stats.gamma, (a, 0, scale), f'GAMM({_g(scale)}, {_g(a)})', 2,
                  {'beta': scale, 'alpha': a})


def _fit_weib(y: np.ndarray, offset: float) -> Optional[Fit]:
    if y.min() <= 0:
        return None
    c, _, scale = stats.weibull_min.fit(y, floc=0)
    return _shift(y, offset, 'WEIB', stats.weibull_min, (c, 0, scale), f'WEIB({_g(scale)}, {_g(c)})', 2,
                  {'beta': scale, 'alpha': c})


def _fit_logn(y: np.ndarray, offset: float) -> Optional[Fit]:
    if y.min() <= 0:
        return None
    logs = np.log(y)
    mu, sigma = float(logs.mean()), float(logs.std())
    if sigma <= 0:
        return None
    mean = math.exp(mu + sigma * sigma / 2)
    sd = mean * math.sqrt(math.exp(sigma * sigma) - 1)
    # Arena LOGN(LogMean, LogStd): mean and standard deviation of the lognormal variable itself.
    return _shift(y, offset, 'LOGN', stats.lognorm, (sigma, 0, math.exp(mu)), f'LOGN({_g(mean)}, {_g(sd)})', 2,
                  {'logMean': mean, 'logStdDev': sd})


def _fit_norm(x: np.ndarray) -> Optional[Fit]:
    mean, sd = float(x.mean()), float(x.std(ddof=1))
    if sd <= 0:
        return None
    return Fit('NORM', f'NORM({_g(mean)}, {_g(sd)})',
               lambda v: stats.norm.cdf(v, mean, sd), lambda v: stats.norm.pdf(v, mean, sd), 2,
               {'mean': mean, 'stdDev': sd})


def _fit_unif(x: np.ndarray) -> Optional[Fit]:
    lo, hi = float(x.min()), float(x.max())
    if hi <= lo:
        return None
    return Fit('UNIF', f'UNIF({_g(lo)}, {_g(hi)})',
               lambda v: stats.uniform.cdf(v, lo, hi - lo), lambda v: stats.uniform.pdf(v, lo, hi - lo), 2,
               {'min': lo, 'max': hi})


def _fit_tria(x: np.ndarray, mode: float) -> Optional[Fit]:
    lo, hi = float(x.min()), float(x.max())
    if hi <= lo:
        return None
    mode = min(max(mode, lo), hi)
    c = (mode - lo) / (hi - lo)
    return Fit('TRIA', f'TRIA({_g(lo)}, {_g(mode)}, {_g(hi)})',
               lambda v: stats.triang.cdf(v, c, lo, hi - lo), lambda v: stats.triang.pdf(v, c, lo, hi - lo), 3,
               {'min': lo, 'mode': mode, 'max': hi})


def _fit_beta(x: np.ndarray, a: float, b: float) -> Optional[Fit]:
    z = (x - a) / (b - a)
    eps = 1e-9
    z = np.clip(z, eps, 1 - eps)
    try:
        p, q, _, _ = stats.beta.fit(z, floc=0, fscale=1)
    except Exception:   # noqa: BLE001 - scipy optimizer failures: skip this distribution
        return None
    if not (p > 0 and q > 0 and math.isfinite(p) and math.isfinite(q)):
        return None
    scale = b - a
    body = f'BETA({_g(p)}, {_g(q)})'
    text = f'{_g(a)} + {_g(scale)} * {body}' if a != 0 else f'{_g(scale)} * {body}'
    return Fit('BETA', text, lambda v: stats.beta.cdf(v, p, q, a, scale), lambda v: stats.beta.pdf(v, p, q, a, scale),
               2, {'min': a, 'max': b, 'beta': p, 'alpha': q})


def _fit_pois(x: np.ndarray) -> Optional[Fit]:
    mean = float(x.mean())
    if mean <= 0:
        return None
    return Fit('POIS', f'POIS({_g(mean)})', lambda v: stats.poisson.cdf(np.floor(v + 1e-9), mean), None, 1,
               {'mean': mean}, discrete=True)


# --- goodness of fit ---------------------------------------------------------------

def _cell_probs(fit: Fit, edges: np.ndarray) -> np.ndarray:
    return np.clip(np.diff(fit.cdf(edges)), 0.0, 1.0)


def _chi_square(observed: np.ndarray, probs: np.ndarray, n: int, n_params: int) -> Optional[dict[str, float]]:
    expected = probs * n
    obs_m: list[float] = []
    exp_m: list[float] = []
    o_acc = e_acc = 0.0
    for o, e in zip(observed, expected):
        o_acc += o
        e_acc += e
        if e_acc >= 5:
            obs_m.append(o_acc)
            exp_m.append(e_acc)
            o_acc = e_acc = 0.0
    if e_acc > 0 or o_acc > 0:
        if exp_m:
            obs_m[-1] += o_acc
            exp_m[-1] += e_acc
        else:
            obs_m.append(o_acc)
            exp_m.append(e_acc)
    df = len(obs_m) - 1 - n_params
    if df < 1 or min(exp_m) <= 0:
        return None
    stat = float(sum((o - e) ** 2 / e for o, e in zip(obs_m, exp_m)))
    return {'statistic': stat, 'df': df, 'pValue': float(stats.chi2.sf(stat, df)), 'cells': len(obs_m)}


def _ks(x: np.ndarray, fit: Fit) -> Optional[dict[str, float]]:
    if fit.discrete:
        return None   # the KS test assumes a continuous distribution
    res = stats.kstest(x, fit.cdf)
    return {'statistic': float(res.statistic), 'pValue': float(res.pvalue)}


# --- main ---------------------------------------------------------------------------

def parse_values(text: str) -> list[float]:
    """Numbers separated by whitespace, commas or semicolons (Arena reads free-format text files)."""
    out: list[float] = []
    for tok in text.replace(',', ' ').replace(';', ' ').split():
        try:
            v = float(tok)
        except ValueError:
            raise FitError(f"'{tok[:30]}' is not a number.") from None
        if not math.isfinite(v):
            raise FitError(f"'{tok[:30]}' is not a finite number.")
        out.append(v)
    return out


def fit_all(values: list[float], intervals: Optional[int] = None) -> dict[str, Any]:
    if len(values) < MIN_VALUES:
        raise FitError(f'At least {MIN_VALUES} data values are needed (got {len(values)}).')
    if len(values) > MAX_VALUES:
        raise FitError(f'At most {MAX_VALUES:,} data values are supported (got {len(values):,}).')
    x = np.asarray(values, dtype=float)
    if not np.all(np.isfinite(x)):
        raise FitError('All data values must be finite numbers.')
    n = len(x)
    xmin, xmax = float(x.min()), float(x.max())
    if xmax == xmin:
        raise FitError(f'All values are equal ({_g(xmin)}): use the constant {_g(xmin)}.')
    integer = bool(np.all(x == np.round(x)))

    # Histogram: round bounds; Arena's default number of intervals is about sqrt(n).
    k = int(intervals) if intervals else int(min(40, max(5, round(math.sqrt(n)))))
    k = min(max(k, 2), 100)
    if integer and xmax - xmin + 1 <= 40 and not intervals:
        edges = np.arange(xmin - 0.5, xmax + 1.0, dtype=float)   # one cell per integer value, centred on it
    else:
        lo, hi = nice_bounds(xmin, xmax)
        edges = np.linspace(lo, hi, k + 1)
    counts, _ = np.histogram(x, bins=edges)
    rel = counts / n
    mode_cell = int(np.argmax(counts))
    mode = float((edges[mode_cell] + edges[mode_cell + 1]) / 2)

    candidates: list[Fit] = []

    def add(f: Optional[Fit]) -> None:
        if f is not None:
            candidates.append(f)

    try:
        add(_fit_norm(x))
        add(_fit_unif(x))
        add(_fit_tria(x, mode))
        add(_fit_beta(x, float(edges[0]), float(edges[-1])))
        if integer and xmin >= 0:
            add(_fit_pois(x))
        # Offsets: 0 when the data are non-negative, and round numbers at and just below the minimum
        # (an offset equal to the minimum suits EXPO; GAMM / WEIB / LOGN need one strictly below it).
        step = _step(xmin, xmax)
        offsets = [0.0] if xmin >= 0 else []
        floor = round(math.floor(xmin / step + 1e-9) * step, 12)
        below = (round(floor - step / 10, 12), round(floor - step, 12)) if floor >= xmin else ()
        for off in (floor, *below):
            if (off > 0 or xmin < 0) and off not in offsets:
                offsets.append(off)
        for name, fn in (('EXPO', _fit_expo), ('ERLA', _fit_erla), ('GAMM', _fit_gamm),
                         ('WEIB', _fit_weib), ('LOGN', _fit_logn)):
            best: Optional[tuple[float, Fit]] = None
            for off in offsets:
                y = x - off
                if y.min() < 0:
                    continue
                with np.errstate(all='ignore'):
                    f = fn(y, off)
                if f is None:
                    continue
                se = float(np.sum((rel - _cell_probs(f, edges)) ** 2))
                if best is None or se < best[0]:
                    best = (se, f)
            if best:
                candidates.append(best[1])
    except FloatingPointError:
        pass

    fits: list[dict[str, Any]] = []
    for f in candidates:
        with np.errstate(all='ignore'):
            probs = _cell_probs(f, edges)
            se = float(np.sum((rel - probs) ** 2))
            if not math.isfinite(se):
                continue
            fits.append({
                'distribution': f.name,
                'expression': f.expression,
                'squareError': se,
                'chiSquare': _chi_square(counts, probs, n, f.n_params),
                'ks': _ks(x, f),
                'params': {k_: float(v) for k_, v in f.params.items()},
                'cellProbabilities': [float(p) for p in probs],
                'curve': _curve(f, edges),
            })
    fits.sort(key=lambda r: r['squareError'])

    return {
        'summary': {
            'count': n, 'minimum': xmin, 'maximum': xmax, 'mean': float(x.mean()),
            'stdDev': float(x.std(ddof=1)), 'integer': integer,
        },
        'histogram': {'edges': [float(e) for e in edges], 'counts': [int(c) for c in counts],
                      'relative': [float(r) for r in rel]},
        'fits': fits,
        'empirical': _empirical(x, edges, counts, integer),
    }


def _curve(f: Fit, edges: np.ndarray) -> list[list[float]]:
    """Fitted density scaled to cell probabilities (pdf * cell width), for drawing over the histogram."""
    if f.pdf is None:
        return []
    width = float(edges[1] - edges[0])
    xs = np.linspace(edges[0], edges[-1], CURVE_POINTS)
    ys = f.pdf(xs) * width
    return [[float(a), float(b) if math.isfinite(b) else 0.0] for a, b in zip(xs, ys)]


def _empirical(x: np.ndarray, edges: np.ndarray, counts: np.ndarray, integer: bool) -> dict[str, str]:
    """Empirical distributions from the histogram: CONT(cumP, value, ...) and, for integer data, DISC."""
    n = len(x)
    cum = np.cumsum(counts) / n
    parts = [f'0, {_g(edges[0], 6)}'] + [f'{_g(p, 4) if p < 1 else "1"}, {_g(e, 6)}' for p, e in zip(cum, edges[1:])]
    out = {'CONT': f'CONT({", ".join(parts)})'}
    if integer:
        vals, cnt = np.unique(x, return_counts=True)
        if len(vals) <= 60:
            c = np.cumsum(cnt) / n
            out['DISC'] = 'DISC(' + ', '.join(f'{_g(p, 4) if p < 1 else "1"}, {_g(v, 6)}' for p, v in zip(c, vals)) + ')'
    return out
