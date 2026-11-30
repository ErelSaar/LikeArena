import numpy as np
import pytest

from app.engine.expressions import ExpressionError, SymbolTable, compile_expression


class Ctx:
    def __init__(self) -> None:
        self.rng = np.random.default_rng(1)
        self.vars = {'x': 2.0, 'num in sys': 5.0, 'arr': [1.0, 4.0, 9.0]}

    def now(self): return 10.0
    def variable(self, n, i): return self.vars[n][i[0] - 1] if i else self.vars[n]
    def attribute(self, e, n): return e.get(n, 0.0)
    def entity_value(self, e, n): return 3.0 if n == 'entity.createtime' else 42.0
    def ref(self, f, n): return {'nq': 4.0, 'nr': 1.0, 'mr': 2.0, 'nc': 7.0}[f]


SYM = SymbolTable(variables={'x': (0, 0), 'num in sys': (0, 0), 'arr': (3, 0)}, attributes={'pri'},
                  queues={'process 1.queue'}, resources={'resource 1'}, counters={'done'})


def ev(text, entity=None):
    return compile_expression(text, SYM)(Ctx(), {'pri': 7} if entity is None else entity)


@pytest.mark.parametrize('text,expected', [
    ('1 + 2 * 3', 7), ('(1 + 2) * 3', 9), ('-2 ** 2', -4), ('2 ** 3 ** 2', 512), ('2 ^ -1', 0.5),
    ('7 / 2', 3.5), ('1e2 + .5', 100.5),
    ('x > 1 .AND. x < 3', 1), ('x == 2 && !(x <> 2)', 1), ('x .EQ. 3 .OR. x .GE. 2', 1), ('.NOT. 1', 0),
    ('x = 2', 1), ('x != 2', 0),
    ('MN(3, 1, 2) + MX(1, 5)', 6), ('ABS(-3) + SQRT(16)', 7), ('AINT(-2.7)', -2), ('ANINT(2.5)', 3),
    ('MOD(7, 3)', 1), ('AMOD(7.5, 2)', 1.5), ('LN(EP(2))', 2), ('LOG(1000)', 3),
    ('TNOW / 2', 5), ('Entity.CreateTime', 3), ('Entity.SerialNumber', 42),
    ('NQ(Process 1.Queue) + NR(Resource 1) + MR(resource 1) + NC(Done)', 14),
    ('Num in Sys * 2', 10), ('NUM IN SYS', 5), ('pri + 1', 8), ('Arr(3)', 9), ('X', 2),
])
def test_values(text, expected):
    assert ev(text) == pytest.approx(expected)


def test_unassigned_attribute_is_zero():
    assert ev('pri', {}) == 0


@pytest.mark.parametrize('text', ['EXPO(5)', 'NORM(10, 2)', 'TRIA(1, 2, 3)', 'UNIF(0, 1)', 'WEIB(2, 1.5)',
                                  'ERLA(2, 3)', 'LOGN(5, 1)', 'BETA(2, 3)', 'GAMM(2, 3)', 'POIS(4)',
                                  'DISC(0.3, 1, 1.0, 2)', 'CONT(0, 0, 1, 10)', 'EXPO(5, 10)'])
def test_distributions_sample(text):
    v = ev(text)
    assert isinstance(v, float)


def test_distribution_means():
    ctx = Ctx()
    for text, mean in [('EXPO(4)', 4), ('LOGN(5, 2)', 5), ('ERLA(2, 3)', 6), ('GAMM(2, 3)', 6), ('BETA(2, 6)', 0.25),
                       ('DISC(0.25, 1, 1, 3)', 2.5), ('CONT(0, 0, 1, 10)', 5)]:
        f = compile_expression(text, SYM)
        xs = [f(ctx, None) for _ in range(20000)]
        assert np.mean(xs) == pytest.approx(mean, rel=0.05), text


@pytest.mark.parametrize('text,message', [
    ('', 'empty'), ('1 +', 'ends unexpectedly'), ('(1 + 2', "Expected ')'"), ('1 2', 'Unexpected'),
    ('foo', "Unknown name 'foo'"), ('EXPO(1, 2, 3)', 'EXPO takes'), ('EXPO', "must be followed by '('"),
    ('NQ(Nowhere)', "no queue named 'Nowhere'"), ('Arr', 'needs an index'), ('x(1)', 'not an array'),
    ('TRIA(3, 2, 1)', None), ('1 / 0', 'Division by zero'), ('SQRT(-1)', 'undefined'),
    ('UNKNOWNFN(1)', "Unknown function or array 'UNKNOWNFN'"),
])
def test_errors(text, message):
    with pytest.raises(ExpressionError) as e:
        ev(text)
    if message:
        assert message in str(e.value)


@pytest.mark.parametrize('text', [
    '__import__("os").system("id")', '().__class__.__bases__[0]', 'x.__class__', "open('/etc/passwd')",
    'exec("1")', 'lambda: 1', '[1, 2]', '{1: 2}', 'x; 1', 'x # comment', '`x`',
])
def test_no_python_execution(text):
    with pytest.raises(ExpressionError):
        ev(text)


def test_without_symbols_names_resolve_at_runtime_as_variables():
    f = compile_expression('x * 2')
    assert f(Ctx(), None) == 4


def test_constant_detection_and_limits():
    assert compile_expression('2 * 3').constant == 6
    assert compile_expression('EXPO(1)').constant is None
    with pytest.raises(ExpressionError):
        compile_expression('1+' * 2000 + '1')
    with pytest.raises(ExpressionError):
        compile_expression('(' * 300 + '1' + ')' * 300)
