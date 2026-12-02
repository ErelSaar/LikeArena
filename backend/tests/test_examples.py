"""The booklet example models shipped with the app (frontend/public/examples) compile and run,
and give the results the exercises expect."""
import json
from pathlib import Path

import pytest

from app.engine.model import compile_model
from app.engine.replication import run_replications

EXAMPLES = Path(__file__).resolve().parents[2] / 'frontend' / 'public' / 'examples'
INDEX = json.loads((EXAMPLES.parents[1] / 'src' / 'help' / 'examples.json').read_text(encoding='utf-8'))


def load(file: str) -> dict:
    return json.loads((EXAMPLES / file).read_text(encoding='utf-8'))['model']


def summary(out: dict, category: str, name: str, stat: str) -> float:
    row = next(r for r in out['results']['summary'][category] if r['name'] == name)
    return row['stats'][stat]['average']


def test_index_lists_every_example_file():
    assert sorted(e['file'] for e in INDEX) == sorted(p.name for p in EXAMPLES.glob('*.likearena'))


@pytest.mark.parametrize('file', [e['file'] for e in INDEX])
def test_example_has_no_errors(file):
    cm, errors, _ = compile_model(load(file))
    assert cm is not None and not errors


def test_bank_runs_until_300_regular_and_90_gold_are_served():
    out = run_replications(load('bank-1.likearena'), log_events=False)
    assert summary(out, 'counters', 'Regular Served', 'Value') >= 300
    assert summary(out, 'counters', 'Gold Served', 'Value') >= 90
    # Offered load: 20/h x 10 min / 4 tellers = 0.83 ; 6/h x 22 min / 4 tellers = 0.55
    assert summary(out, 'resources', 'Regular Tellers', 'InstantaneousUtilization') == pytest.approx(0.83, abs=0.08)
    assert summary(out, 'resources', 'Gold Tellers', 'InstantaneousUtilization') == pytest.approx(0.55, abs=0.08)


def test_falafel_never_has_more_than_7_customers_inside():
    out = run_replications(load('falafel-3.likearena'), log_events=False)
    assert summary(out, 'variables', 'InShop', 'Maximum') <= 7
    assert summary(out, 'counters', 'Went Hungry', 'Value') > 0


def test_cafeteria_serves_all_100_diners():
    out = run_replications(load('cafeteria-1.likearena'), log_events=False)
    assert summary(out, 'entities', 'Diner', 'NumberOut') == 100


def test_mumbai_minibus_waits_for_10_tourists():
    out = run_replications(load('mumbai-1.likearena'), log_events=False)
    assert summary(out, 'queues', 'Fill Minibus.Queue', 'MaxNumberWaiting') <= 10
    assert out['results']['endTimes'] == [600]


def test_inventory_stays_between_0_and_one_day_of_leftovers_plus_a_shipment():
    out = run_replications(load('inventory-1.likearena'), log_events=False)
    assert summary(out, 'variables', 'Inventory', 'Minimum') >= 0
    assert summary(out, 'variables', 'Inventory', 'Maximum') <= 7 * 20


def test_machane_yehuda_closes_above_50_people():
    out = run_replications(load('machane-yehuda.likearena'), log_events=False)
    assert summary(out, 'variables', 'People', 'Maximum') <= 50 + 5   # the last family to enter may pass 50
    assert summary(out, 'variables', 'InQueue', 'Maximum') <= 30 + 5
    assert summary(out, 'counters', 'People Went Home', 'Value') > 0
