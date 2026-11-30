"""
Safe parser and evaluator for Arena-style expressions.

Replaces Python ``eval``: expressions come from users and the API is public,
so they are tokenised, parsed into an AST and compiled into closures. Only the
operators, functions and symbols listed here exist — there is no way to reach
Python objects, attributes or builtins.

Supported (case-insensitive, like Arena):

* numbers ``1``, ``2.5``, ``1e-3``
* arithmetic ``+ - * /``, power ``**`` (also ``^``), unary ``-``
* comparison ``== <> != < <= > >= =`` and ``.EQ. .NE. .LT. .LE. .GT. .GE.``
* logic ``.AND. .OR. .NOT.`` (also ``&& || !``); true = 1, false = 0
* math ``ABS SQRT EP(exp) LN LOG(log10) MN MX AINT ANINT AMOD MOD SIN COS TAN
  ASIN ACOS ATAN`` (``EXP MIN MAX INT ROUND`` accepted as aliases)
* distributions ``EXPO NORM TRIA UNIF WEIB ERLA LOGN BETA GAMM POIS DISC CONT``
  with Arena's parameter order (a trailing stream argument is accepted and
  ignored: every replication uses one seeded stream)
* system values ``TNOW``, ``Entity.CreateTime``, ``Entity.SerialNumber``,
  ``NQ(queue)``, ``NR(resource)``, ``MR(resource)``, ``NC(counter)``
* variables (scalar or 1-/2-D arrays ``V(i)``, ``V(i, j)``) and entity
  attributes; names may contain spaces and dots (``NQ(Process 1.Queue)``).
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Optional, Protocol

MAX_EXPRESSION_LENGTH = 2000
MAX_DEPTH = 100


class ExpressionError(Exception):
    """Raised for syntax errors, unknown names and evaluation errors."""


class EvalContext(Protocol):
    """What a compiled expression needs from the simulation at run time."""

    rng: Any

    def now(self) -> float: ...
    def variable(self, name: str, indices: tuple[int, ...]) -> float: ...
    def attribute(self, entity: Any, name: str) -> float: ...
    def entity_value(self, entity: Any, name: str) -> float: ...
    def ref(self, func: str, name: str) -> float: ...


@dataclass
class SymbolTable:
    """Names known in the model (all stored lower-case)."""
    variables: dict[str, tuple[int, int]] = field(default_factory=dict)  # name -> (rows, cols); (0,0) scalar
    attributes: set[str] = field(default_factory=set)
    queues: set[str] = field(default_factory=set)
    resources: set[str] = field(default_factory=set)
    counters: set[str] = field(default_factory=set)
    # Named constants: station and sequence names evaluate to their number (as in Arena).
    constants: dict[str, float] = field(default_factory=dict)

    def multiword_names(self) -> list[str]:
        """Names containing spaces, longest first (for greedy tokenising)."""
        names = [n for n in list(self.variables) + list(self.attributes) + list(self.constants) if ' ' in n]
        return sorted(names, key=len, reverse=True)


Compiled = Callable[[EvalContext, Any], float]

# ---------------------------------------------------------------------------
# Tokeniser
# ---------------------------------------------------------------------------

_DOTTED_OPS = {
    'AND': '&&', 'OR': '||', 'NOT': '!',
    'EQ': '==', 'NE': '<>', 'LT': '<', 'LE': '<=', 'GT': '>', 'GE': '>=',
}
_DOTTED_RE = re.compile(r'\.(AND|OR|NOT|EQ|NE|LT|LE|GT|GE)\.', re.IGNORECASE)
_REF_FUNCS = {'nq', 'nr', 'mr', 'nc'}
_REF_START_RE = re.compile(r'\b(NQ|NR|MR|NC)\s*\(', re.IGNORECASE)

_NUMBER_RE = re.compile(r'(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?')
_NAME_RE = re.compile(r'[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*')
_OPERATORS = ['**', '==', '<>', '!=', '<=', '>=', '&&', '||', '+', '-', '*', '/', '^', '<', '>', '=', '!', '(', ')', ',']


@dataclass
class Token:
    kind: str   # 'num' | 'name' | 'ref' | 'op' | 'end'
    value: Any
    pos: int


def _extract_refs(text: str) -> tuple[str, list[tuple[str, str]]]:
    """Replaces NQ(name with spaces) etc. by placeholders; returns refs list."""
    refs: list[tuple[str, str]] = []
    out = []
    i = 0
    while True:
        m = _REF_START_RE.search(text, i)
        if not m:
            out.append(text[i:])
            break
        out.append(text[i:m.start()])
        depth, j = 1, m.end()
        while j < len(text) and depth:
            if text[j] == '(':
                depth += 1
            elif text[j] == ')':
                depth -= 1
            j += 1
        if depth:
            raise ExpressionError(f"Missing ')' after {m.group(1).upper()}(")
        name = text[m.end():j - 1].strip()
        if not name:
            raise ExpressionError(f'{m.group(1).upper()}() needs a name')
        refs.append((m.group(1).lower(), name))
        out.append(f' \x00{len(refs) - 1}\x00 ')
        i = j
    return ''.join(out), refs


def tokenize(text: str, symbols: Optional[SymbolTable] = None) -> list[Token]:
    if len(text) > MAX_EXPRESSION_LENGTH:
        raise ExpressionError('Expression is too long')
    text, refs = _extract_refs(text)
    text = _DOTTED_RE.sub(lambda m: f' {_DOTTED_OPS[m.group(1).upper()]} ', text)
    multi = symbols.multiword_names() if symbols else []
    lower = text.lower()
    tokens: list[Token] = []
    i = 0
    while i < len(text):
        c = text[i]
        if c.isspace():
            i += 1
            continue
        if c == '\x00':
            j = text.index('\x00', i + 1)
            func, name = refs[int(text[i + 1:j])]
            tokens.append(Token('ref', (func, name), i))
            i = j + 1
            continue
        m = _NUMBER_RE.match(text, i)
        if m and (c.isdigit() or c == '.'):
            tokens.append(Token('num', float(m.group(0)), i))
            i = m.end()
            continue
        if c.isalpha() or c == '_':
            matched = None
            for name in multi:
                end = i + len(name)
                if lower.startswith(name, i) and (end >= len(text) or not (text[end].isalnum() or text[end] == '_')):
                    matched = text[i:end]
                    break
            if matched is None:
                matched = _NAME_RE.match(text, i).group(0)  # type: ignore[union-attr]
            tokens.append(Token('name', matched, i))
            i += len(matched)
            continue
        for op in _OPERATORS:
            if text.startswith(op, i):
                tokens.append(Token('op', op, i))
                i += len(op)
                break
        else:
            raise ExpressionError(f"Unexpected character '{c}'")
    tokens.append(Token('end', None, len(text)))
    return tokens


# ---------------------------------------------------------------------------
# Functions
# ---------------------------------------------------------------------------

def _aint(x: float) -> float:
    return float(math.trunc(x))


def _anint(x: float) -> float:
    return float(math.floor(x + 0.5)) if x >= 0 else -float(math.floor(-x + 0.5))


def _amod(a: float, b: float) -> float:
    if b == 0:
        raise ExpressionError('Division by zero in AMOD')
    return a - b * math.trunc(a / b)


def _checked(name: str, fn: Callable[..., float]) -> Callable[..., float]:
    def wrapper(*args: float) -> float:
        try:
            return float(fn(*args))
        except (ValueError, OverflowError, ZeroDivisionError) as e:
            raise ExpressionError(f'{name}({", ".join(f"{a:g}" for a in args)}) is undefined: {e}') from None
    return wrapper


# name -> (min_args, max_args, implementation)
MATH_FUNCTIONS: dict[str, tuple[int, int, Callable[..., float]]] = {
    'abs': (1, 1, abs),
    'sqrt': (1, 1, _checked('SQRT', math.sqrt)),
    'ep': (1, 1, _checked('EP', math.exp)),
    'exp': (1, 1, _checked('EXP', math.exp)),
    'ln': (1, 1, _checked('LN', math.log)),
    'log': (1, 1, _checked('LOG', math.log10)),
    'mn': (1, 64, min),
    'mx': (1, 64, max),
    'min': (1, 64, min),
    'max': (1, 64, max),
    'aint': (1, 1, _aint),
    'int': (1, 1, _aint),
    'anint': (1, 1, _anint),
    'round': (1, 1, _anint),
    'amod': (2, 2, _amod),
    'mod': (2, 2, lambda a, b: float(int(_amod(a, b)))),
    'sin': (1, 1, math.sin),
    'cos': (1, 1, math.cos),
    'tan': (1, 1, _checked('TAN', math.tan)),
    'asin': (1, 1, _checked('ASIN', math.asin)),
    'acos': (1, 1, _checked('ACOS', math.acos)),
    'atan': (1, 1, math.atan),
}


def lognormal_params(mean: float, std: float) -> tuple[float, float]:
    """Arena LOGN(LogMean, LogStd) takes the mean and standard deviation of the
    lognormal itself; numpy wants those of the underlying normal."""
    if mean <= 0 or std <= 0:
        raise ExpressionError(f'LOGN requires mean > 0 and std > 0, got {mean:g}, {std:g}')
    sigma2 = math.log(1 + (std * std) / (mean * mean))
    return math.log(mean) - sigma2 / 2, math.sqrt(sigma2)


def _empirical(rng: Any, args: tuple[float, ...], continuous: bool) -> float:
    name = 'CONT' if continuous else 'DISC'
    if len(args) % 2 == 1:
        args = args[:-1]  # trailing stream argument
    if len(args) < 2:
        raise ExpressionError(f'{name} needs pairs of (cumulative probability, value)')
    probs, vals = list(args[0::2]), list(args[1::2])
    if any(b < a for a, b in zip(probs, probs[1:])) or abs(probs[-1] - 1.0) > 1e-9:
        raise ExpressionError(f'{name} cumulative probabilities must increase to 1')
    u = float(rng.random())
    for k, p in enumerate(probs):
        if u <= p:
            if not continuous or k == 0:
                return vals[k]
            p0, v0 = probs[k - 1], vals[k - 1]
            return v0 + (vals[k] - v0) * ((u - p0) / (p - p0) if p > p0 else 0.0)
    return vals[-1]


def sample_distribution(rng: Any, name: str, args: tuple[float, ...]) -> float:
    """Samples an Arena distribution by its function name and arguments."""
    n = name.lower()

    def need(lo: int, hi: int) -> tuple[float, ...]:
        if not lo <= len(args) <= hi + 1:  # +1: optional stream number
            raise ExpressionError(f'{name.upper()} takes {lo}{"" if lo == hi else f"-{hi}"} arguments')
        return args[:hi] if len(args) > hi else args

    if n == 'expo':
        (mean,) = need(1, 1)
        if mean <= 0:
            raise ExpressionError(f'EXPO mean must be > 0, got {mean:g}')
        return float(rng.exponential(mean))
    if n == 'norm':
        mean, sd = need(2, 2)
        if sd < 0:
            raise ExpressionError(f'NORM standard deviation must be >= 0, got {sd:g}')
        return float(rng.normal(mean, sd))
    if n == 'tria':
        lo, mode, hi = need(3, 3)
        if not lo <= mode <= hi or lo == hi:
            raise ExpressionError(f'TRIA requires min <= mode <= max and min < max, got {lo:g}, {mode:g}, {hi:g}')
        return float(rng.triangular(lo, mode, hi))
    if n == 'unif':
        lo, hi = need(2, 2)
        if lo > hi:
            raise ExpressionError(f'UNIF requires min <= max, got {lo:g}, {hi:g}')
        return float(rng.uniform(lo, hi)) if hi > lo else lo
    if n == 'weib':
        beta, alpha = need(2, 2)
        if beta <= 0 or alpha <= 0:
            raise ExpressionError('WEIB parameters must be > 0')
        return float(beta * rng.weibull(alpha))
    if n == 'erla':
        mean, k = need(2, 2)
        if mean <= 0 or k < 1 or k != int(k):
            raise ExpressionError('ERLA requires mean > 0 and a whole k >= 1')
        return float(rng.gamma(int(k), mean))
    if n == 'logn':
        mean, sd = need(2, 2)
        mu, sigma = lognormal_params(mean, sd)
        return float(rng.lognormal(mu, sigma))
    if n == 'beta':
        beta, alpha = need(2, 2)
        if beta <= 0 or alpha <= 0:
            raise ExpressionError('BETA parameters must be > 0')
        return float(rng.beta(beta, alpha))
    if n == 'gamm':
        beta, alpha = need(2, 2)
        if beta <= 0 or alpha <= 0:
            raise ExpressionError('GAMM parameters must be > 0')
        return float(rng.gamma(alpha, beta))
    if n == 'pois':
        (mean,) = need(1, 1)
        if mean <= 0:
            raise ExpressionError(f'POIS mean must be > 0, got {mean:g}')
        return float(rng.poisson(mean))
    if n in ('disc', 'cont'):
        return _empirical(rng, args, continuous=(n == 'cont'))
    raise ExpressionError(f'Unknown distribution {name.upper()}')


DISTRIBUTIONS = {'expo', 'norm', 'tria', 'unif', 'weib', 'erla', 'logn', 'beta', 'gamm', 'pois', 'disc', 'cont'}
SYSTEM_VALUES = {'tnow', 'entity.createtime', 'entity.serialnumber', 'entity.station', 'entity.sequence', 'entity.jobstep'}


# ---------------------------------------------------------------------------
# Parser (precedence climbing) producing closures
# ---------------------------------------------------------------------------

class _Parser:
    def __init__(self, text: str, tokens: list[Token], symbols: Optional[SymbolTable]):
        self.text = text
        self.tokens = tokens
        self.i = 0
        self.symbols = symbols
        self.depth = 0
        self.names_used: set[str] = set()

    # helpers
    def peek(self) -> Token:
        return self.tokens[self.i]

    def take(self) -> Token:
        t = self.tokens[self.i]
        self.i += 1
        return t

    def is_op(self, *ops: str) -> bool:
        t = self.peek()
        return t.kind == 'op' and t.value in ops

    def expect(self, op: str) -> None:
        t = self.take()
        if t.kind != 'op' or t.value != op:
            found = 'end of expression' if t.kind == 'end' else repr(str(t.value))
            raise ExpressionError(f"Expected '{op}' but found {found}")

    def enter(self) -> None:
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise ExpressionError('Expression is nested too deeply')

    # grammar
    def parse(self) -> Compiled:
        if self.peek().kind == 'end':
            raise ExpressionError('Expression is empty')
        node = self.parse_or()
        t = self.peek()
        if t.kind != 'end':
            raise ExpressionError(f"Unexpected {t.value!r} at position {t.pos + 1}")
        return node

    def parse_or(self) -> Compiled:
        left = self.parse_and()
        while self.is_op('||'):
            self.take()
            right = self.parse_and()
            left = (lambda a, b: lambda c, e: 1.0 if (a(c, e) != 0 or b(c, e) != 0) else 0.0)(left, right)
        return left

    def parse_and(self) -> Compiled:
        left = self.parse_not()
        while self.is_op('&&'):
            self.take()
            right = self.parse_not()
            left = (lambda a, b: lambda c, e: 1.0 if (a(c, e) != 0 and b(c, e) != 0) else 0.0)(left, right)
        return left

    def parse_not(self) -> Compiled:
        if self.is_op('!'):
            self.take()
            self.enter()
            inner = self.parse_not()
            self.depth -= 1
            return lambda c, e: 1.0 if inner(c, e) == 0 else 0.0
        return self.parse_comparison()

    _CMP: dict[str, Callable[[float, float], bool]] = {
        '==': lambda a, b: a == b, '=': lambda a, b: a == b,
        '<>': lambda a, b: a != b, '!=': lambda a, b: a != b,
        '<': lambda a, b: a < b, '<=': lambda a, b: a <= b,
        '>': lambda a, b: a > b, '>=': lambda a, b: a >= b,
    }

    def parse_comparison(self) -> Compiled:
        left = self.parse_additive()
        while self.peek().kind == 'op' and self.peek().value in self._CMP:
            fn = self._CMP[self.take().value]
            right = self.parse_additive()
            left = (lambda a, b, f: lambda c, e: 1.0 if f(a(c, e), b(c, e)) else 0.0)(left, right, fn)
        return left

    def parse_additive(self) -> Compiled:
        left = self.parse_multiplicative()
        while self.is_op('+', '-'):
            op = self.take().value
            right = self.parse_multiplicative()
            if op == '+':
                left = (lambda a, b: lambda c, e: a(c, e) + b(c, e))(left, right)
            else:
                left = (lambda a, b: lambda c, e: a(c, e) - b(c, e))(left, right)
        return left

    def parse_multiplicative(self) -> Compiled:
        left = self.parse_unary()
        while self.is_op('*', '/'):
            op = self.take().value
            right = self.parse_unary()
            if op == '*':
                left = (lambda a, b: lambda c, e: a(c, e) * b(c, e))(left, right)
            else:
                def div(a: Compiled, b: Compiled) -> Compiled:
                    def f(c: EvalContext, e: Any) -> float:
                        d = b(c, e)
                        if d == 0:
                            raise ExpressionError('Division by zero')
                        return a(c, e) / d
                    return f
                left = div(left, right)
        return left

    def parse_unary(self) -> Compiled:
        if self.is_op('-', '+'):
            op = self.take().value
            self.enter()
            inner = self.parse_unary()
            self.depth -= 1
            return (lambda a: lambda c, e: -a(c, e))(inner) if op == '-' else inner
        return self.parse_power()

    def parse_power(self) -> Compiled:
        base = self.parse_primary()
        if self.is_op('**', '^'):
            self.take()
            self.enter()
            exponent = self.parse_unary()  # right-associative, binds tighter than unary on the left
            self.depth -= 1

            def pw(a: Compiled, b: Compiled) -> Compiled:
                def f(c: EvalContext, e: Any) -> float:
                    x, y = a(c, e), b(c, e)
                    try:
                        r = x ** y
                    except (OverflowError, ZeroDivisionError):
                        raise ExpressionError(f'{x:g} ** {y:g} is undefined') from None
                    if isinstance(r, complex):
                        raise ExpressionError(f'{x:g} ** {y:g} is undefined')
                    return float(r)
                return f
            return pw(base, exponent)
        return base

    def parse_args(self) -> list[Compiled]:
        self.expect('(')
        args: list[Compiled] = []
        if self.is_op(')'):
            self.take()
            return args
        while True:
            self.enter()
            args.append(self.parse_or())
            self.depth -= 1
            if self.is_op(','):
                self.take()
                continue
            self.expect(')')
            return args

    def parse_primary(self) -> Compiled:
        t = self.take()
        if t.kind == 'num':
            v = float(t.value)
            return lambda c, e: v
        if t.kind == 'op' and t.value == '(':
            self.enter()
            inner = self.parse_or()
            self.depth -= 1
            self.expect(')')
            return inner
        if t.kind == 'ref':
            return self.ref(*t.value)
        if t.kind == 'name':
            return self.name(t.value)
        if t.kind == 'end':
            raise ExpressionError('Expression ends unexpectedly')
        raise ExpressionError(f"Unexpected '{t.value}' at position {t.pos + 1}")

    def ref(self, func: str, name: str) -> Compiled:
        key = name.lower()
        if self.symbols is not None:
            pool = {'nq': self.symbols.queues, 'nr': self.symbols.resources,
                    'mr': self.symbols.resources, 'nc': self.symbols.counters}[func]
            if key not in pool:
                kind = {'nq': 'queue', 'nr': 'resource', 'mr': 'resource', 'nc': 'counter'}[func]
                raise ExpressionError(f"{func.upper()}({name}): there is no {kind} named '{name}'")
        return lambda c, e: c.ref(func, key)

    def name(self, raw: str) -> Compiled:
        key = raw.lower()
        if self.is_op('('):
            args = self.parse_args()
            if key in MATH_FUNCTIONS:
                lo, hi, fn = MATH_FUNCTIONS[key]
                if not lo <= len(args) <= hi:
                    raise ExpressionError(f'{raw.upper()} takes {lo}{"" if lo == hi else f"-{hi}"} argument(s)')
                return (lambda fs, f: lambda c, e: float(f(*[a(c, e) for a in fs])))(args, fn)
            if key in DISTRIBUTIONS:
                # Validate argument count now, sample at run time.
                return (lambda fs, n: lambda c, e: sample_distribution(c.rng, n, tuple(a(c, e) for a in fs)))(args, key)
            if self.symbols is not None:
                dims = self.symbols.variables.get(key)
                if dims is None:
                    raise ExpressionError(f"Unknown function or array '{raw}'")
                needed = (1 if dims[1] == 0 else 2) if dims[0] else 0
                if needed == 0:
                    raise ExpressionError(f"Variable '{raw}' is not an array")
                if len(args) != needed:
                    raise ExpressionError(f"Variable '{raw}' needs {needed} index(es)")
            self.names_used.add(key)
            return (lambda fs, k: lambda c, e: c.variable(k, tuple(int(a(c, e)) for a in fs)))(args, key)

        if key == 'tnow':
            return lambda c, e: c.now()
        if key in SYSTEM_VALUES:
            return lambda c, e: c.entity_value(e, key)
        if self.symbols is not None:
            if key in self.symbols.constants and key not in self.symbols.variables and key not in self.symbols.attributes:
                v = self.symbols.constants[key]
                return lambda c, e: v
            if key in self.symbols.variables:
                if self.symbols.variables[key][0]:
                    raise ExpressionError(f"Array '{raw}' needs an index, e.g. {raw}(1)")
                self.names_used.add(key)
                return lambda c, e: c.variable(key, ())
            if key in self.symbols.attributes:
                self.names_used.add(key)
                return lambda c, e: c.attribute(e, key)
            if key in MATH_FUNCTIONS or key in DISTRIBUTIONS:
                raise ExpressionError(f"{raw.upper()} must be followed by '('")
            raise ExpressionError(f"Unknown name '{raw}' (not a variable or attribute)")
        self.names_used.add(key)
        return lambda c, e: c.variable(key, ())


@dataclass
class CompiledExpression:
    text: str
    fn: Compiled
    constant: Optional[float]

    def __call__(self, ctx: EvalContext, entity: Any = None) -> float:
        return self.fn(ctx, entity)


class _ConstContext:
    rng = None

    def now(self) -> float: raise _NotConstant()
    def variable(self, name: str, indices: tuple[int, ...]) -> float: raise _NotConstant()
    def attribute(self, entity: Any, name: str) -> float: raise _NotConstant()
    def entity_value(self, entity: Any, name: str) -> float: raise _NotConstant()
    def ref(self, func: str, name: str) -> float: raise _NotConstant()


class _NotConstant(Exception):
    pass


def compile_expression(text: Any, symbols: Optional[SymbolTable] = None) -> CompiledExpression:
    """Compiles an expression. With ``symbols`` every name is checked now."""
    if isinstance(text, (int, float)) and not isinstance(text, bool):
        v = float(text)
        return CompiledExpression(str(text), lambda c, e: v, v)
    if not isinstance(text, str):
        raise ExpressionError('Expression must be text or a number')
    src = text.strip()
    parser = _Parser(src, tokenize(src, symbols), symbols)
    fn = parser.parse()
    constant: Optional[float] = None
    if not parser.names_used and not re.search(r'[A-Za-z]', src.replace('e', '').replace('E', '')):
        try:
            constant = fn(_ConstContext(), None)  # type: ignore[arg-type]
        except (_NotConstant, ExpressionError):
            constant = None
    return CompiledExpression(src, fn, constant)
