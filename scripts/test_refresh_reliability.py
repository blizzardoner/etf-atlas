"""Regression tests for daily refresh reliability (AU duplicate rows, CN fallbacks, retries)."""
import contextlib
import copy
import datetime as dt
import io
import json
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch

import build_data as m

ROOT = Path(__file__).resolve().parents[1]
UNIVERSE = {
    c['id']: c
    for c in json.loads((ROOT / 'data/universe.json').read_text(encoding='utf-8'))['instruments']
}
VHY_PAYLOAD = json.loads((ROOT / 'scripts/fixtures/closing_vhy_actual_daily.json').read_bytes())
VHY_NOW = 1795225650  # 2026-11-21T02:27:30Z, after 2026-11-20 ASX close


def stamp(iso):
    return dt.datetime.fromisoformat(iso.replace('Z', '+00:00')).timestamp()


class YahooReliabilityTests(unittest.TestCase):
    def test_au_duplicate_same_day_null_close_accepted_when_later_row_has_close(self):
        # Real ASX post-close Yahoo shape: 10:00 row has O/H/L/V with null close,
        # while the 16:14 row on the exact same trade date carries the valid close.
        payload = copy.deepcopy(VHY_PAYLOAD)
        q = payload['chart']['result'][0]['indicators']['quote'][0]
        q['close'][-2] = None
        payload['chart']['result'][0]['indicators']['adjclose'][0]['adjclose'][-2] = None

        class Client:
            def get_json(self, url, params):
                return payload

        history = m.fetch_history(UNIVERSE['au-vhy'], Client(), VHY_NOW)
        self.assertEqual(history['bars'][-1]['date'], '2026-11-20')
        self.assertAlmostEqual(history['bars'][-1]['close'], 82.5199966430664)
        self.assertEqual(history['providerEvidence']['recoveredCloseCount'], 0)

    def test_au_true_historical_missing_close_still_rejected(self):
        # Null close on an earlier date (not superseded by a same-day valid row) must still fail.
        payload = copy.deepcopy(VHY_PAYLOAD)
        payload['chart']['result'][0]['indicators']['quote'][0]['close'][-3] = None

        class Client:
            def get_json(self, url, params):
                return payload

        with self.assertRaisesRegex(ValueError, 'missing historical close'):
            m.fetch_history(UNIVERSE['au-vhy'], Client(), VHY_NOW)

    def test_yahoo_stale_first_host_falls_back_to_fresh_second_host(self):
        fresh = copy.deepcopy(VHY_PAYLOAD)
        stale = copy.deepcopy(VHY_PAYLOAD)
        r = stale['chart']['result'][0]
        # Drop the two 2026-11-20 rows so query1 looks stale (ends at 2026-11-19).
        r['timestamp'] = r['timestamp'][:-2]
        for block in r['indicators']['quote'] + r['indicators']['adjclose']:
            for k in block:
                block[k] = block[k][:-2]

        calls = []

        class Client:
            def get_json(self, url, params):
                calls.append(url)
                return stale if 'query1.' in url else fresh

        history = m.fetch_history(UNIVERSE['au-vhy'], Client(), VHY_NOW)
        self.assertEqual(len(calls), 2)
        self.assertIn('query1.', calls[0])
        self.assertIn('query2.', calls[1])
        self.assertEqual(history['bars'][-1]['date'], '2026-11-20')


class CNReliabilityTests(unittest.TestCase):
    def test_industry_new_year_waits_for_first_completed_session(self):
        # The eighth calendar year would start an empty Tencent page on Jan 1.
        config = {'id':'cn-512170', 'tencent':'sh512170', 'industry':True,
                  'country':'CN', 'kind':'etf', 'expectedFirstDate':'2019-06-17'}
        requests = []
        class Client:
            def get_json(self, url, params):
                requests.append(params['param'])
                return {'code':0, 'data':{'sh512170':{'day':[['2019-06-17','0.988','0.983','0.999','0.971','856967']]}}}
        with patch.object(m, 'validate_history', side_effect=lambda h, c: h):
            m.fetch_tencent(config, Client(), now=stamp('2026-01-01T04:00:00Z'))
        self.assertEqual(requests, ['sh512170,day,2019-01-01,2025-12-31,2000,'])

    def test_industry_rejects_late_slices_and_requests_only_listed_years(self):
        funds = json.loads((ROOT/'data/industry.json').read_text(encoding='utf8'))
        config = next(c for c in m.industry_configs(funds) if c['symbol'] == '512170')
        late = {'bars': [{'date': '2020-02-26', 'close': 1.0}]}
        with self.assertRaisesRegex(ValueError, 'beginning'):
            m.validate_history(late, config)
        requests = []
        class Client:
            def get_json(self, url, params):
                requests.append(params['param'])
                return {'code':0, 'data':{'sh512170':{'day':[['2019-06-17', '0.988', '0.983', '0.999', '0.971', '856967']]}}}
        result = m.fetch_tencent(config, Client(), now=stamp('2019-06-17T11:00:00Z'))
        self.assertEqual(len(requests), 1)
        self.assertEqual(result['bars'][0]['date'], '2019-06-17')

    def test_tencent_list_data_payload_raises_value_error_not_attribute_error(self):
        payload = {'code': 0, 'msg': '', 'data': []}
        with self.assertRaises(ValueError):
            m.parse_tencent(payload, 'shH30269', 'cn-index-h30269', 'https://example.com')

        class Client:
            def get_json(self, url, params):
                return payload

        with self.assertRaises(ValueError):
            m.fetch_tencent({'id': 'cn-index-h30269', 'tencent': 'shH30269', 'kind': 'index'}, Client(), now=stamp('2026-12-11T10:00:00Z'))

    def test_csindex_fallback_and_independent_audit_accept_valid_and_reject_tampered(self):
        cfg = UNIVERSE['cn-index-h30269']
        now = stamp('2026-12-11T10:00:00Z')
        # Generate realistic trading dates from 2013-12-19 through 2026-12-11
        start = dt.date(2013, 12, 19)
        end = dt.date(2026, 12, 11)
        rows = []
        d = start
        val = 4600.0
        while d <= end:
            if d.weekday() < 5:
                val += 1.5
                rows.append({
                    'tradeDate': d.strftime('%Y%m%d'),
                    'indexCode': 'H30269',
                    'open': val - 5,
                    'high': val + 5,
                    'low': val - 10,
                    'close': val,
                    'tradingVol': 1000000.0,
                })
            d += dt.timedelta(days=1)

        calls = []

        class Client:
            def get_json(self, url, params):
                calls.append(url)
                if 'eastmoney.com' in url:
                    raise ValueError('Remote end closed connection')
                return {'code': '200', 'msg': 'Success', 'data': rows}

        history = m.fetch_history(cfg, Client(), now)
        self.assertEqual(history['providerEvidence']['provider'], 'CSIndex')
        self.assertEqual(history['bars'][0]['date'], '2013-12-19')
        self.assertEqual(history['bars'][-1]['date'], '2026-12-11')
        self.assertTrue(any('csindex.com.cn' in u for u in calls))

        item = m.summarize(cfg, history, now)
        self.assertEqual(item['status'], 'fresh')
        market = {'generatedAt': m.iso_time(now), 'failures': [], 'instruments': [item]}

        def run_audit(mutated_history):
            original_read = Path.read_text

            def read(path, *args, **kwargs):
                if path.name == 'market.json':
                    return json.dumps(market)
                if path.name == 'universe.json':
                    return json.dumps({'instruments': [cfg]})
                if path.name == 'cn-index-h30269.json':
                    return json.dumps(mutated_history)
                return original_read(path, *args, **kwargs)

            with patch.object(Path, 'read_text', read), patch('sys.argv', ['audit']), patch('time.time', return_value=now), contextlib.redirect_stdout(io.StringIO()):
                runpy.run_path(str(ROOT / 'qa/audit.py'))

        run_audit(history)
        tampered = copy.deepcopy(history)
        tampered['providerEvidence']['indexCode'] = 'OTHER'
        with self.assertRaises(AssertionError):
            run_audit(tampered)

    def test_sohu_fallback_maps_ohlcv_and_passes_independent_audit(self):
        cfg = UNIVERSE['cn-index-399006']
        now = stamp('2026-12-11T10:00:00Z')
        start = dt.date(2010, 6, 1)
        end = dt.date(2026, 12, 11)
        hq = []
        d = end
        val = 2316.96
        while d >= start:
            if d.weekday() < 5:
                # Sohu order: [date, open, close, change, pct, low, high, volume]
                hq.append([d.isoformat(), f'{val - 10:.2f}', f'{val:.2f}', '0.00', '0.00%', f'{val - 20:.2f}', f'{val + 15:.2f}', '1000000'])
                val = max(500.0, val - 0.1)
            d -= dt.timedelta(days=1)

        class Client:
            def get_json(self, url, params):
                if 'eastmoney.com' in url:
                    raise ValueError('Remote end closed connection')
                return [{'status': 0, 'code': 'zs_399006', 'hq': hq}]

        history = m.fetch_history(cfg, Client(), now)
        self.assertEqual(history['providerEvidence']['provider'], 'Sohu')
        self.assertEqual(history['bars'][-1]['date'], '2026-12-11')
        self.assertAlmostEqual(history['bars'][-1]['high'], 2331.96)
        self.assertAlmostEqual(history['bars'][-1]['low'], 2296.96)

        item = m.summarize(cfg, history, now)
        market = {'generatedAt': m.iso_time(now), 'failures': [], 'instruments': [item]}
        original_read = Path.read_text

        def read(path, *args, **kwargs):
            if path.name == 'market.json':
                return json.dumps(market)
            if path.name == 'universe.json':
                return json.dumps({'instruments': [cfg]})
            if path.name == 'cn-index-399006.json':
                return json.dumps(history)
            return original_read(path, *args, **kwargs)

        with patch.object(Path, 'read_text', read), patch('sys.argv', ['audit']), patch('time.time', return_value=now), contextlib.redirect_stdout(io.StringIO()):
            runpy.run_path(str(ROOT / 'qa/audit.py'))

    def test_cn_etf_f10_falls_back_from_https_to_http(self):
        cfg = UNIVERSE['cn-515180']
        now = stamp('2026-12-11T10:00:00Z')
        klines = ['2026-12-10,1.35,1.36,1.37,1.34,100', '2026-12-11,1.36,1.37,1.38,1.35,120']
        f10_html = (
            '<table><tr><th>年份</th><th>权益登记日</th><th>除息日</th><th>每10份分红</th><th>分红发放日</th></tr>'
            '<tr><td colspan="5">暂无分红信息!</td></tr></table>'
            '<table><tr><th>拆分折算日</th><th>拆分折算比例</th></tr><tr><td>暂无拆分信息!</td></tr></table>'
        ).encode('utf-8')
        text_calls = []

        class Client:
            def get_json(self, url, params):
                return {'data': {'code': '515180', 'dktotal': 2, 'klines': klines}}

            def get_text(self, url):
                text_calls.append(url)
                if url.startswith('https://'):
                    raise ValueError('HTTPS timeout')
                return f10_html

        history = m.fetch_history(cfg, Client(), now)
        self.assertEqual(len(text_calls), 2)
        self.assertTrue(text_calls[0].startswith('https://'))
        self.assertTrue(text_calls[1].startswith('http://'))
        self.assertFalse(history.get('priceComparisonUnavailable', False))
        self.assertEqual(history['dividends'], [])

    def test_build_retry_pass_recovers_transient_failure(self):
        cfg = UNIVERSE['au-vhy']
        attempts = {'n': 0}

        class Client:
            def get_json(self, url, params):
                attempts['n'] += 1
                if attempts['n'] <= 2:
                    raise ValueError('transient network error')
                return VHY_PAYLOAD

        with tempfile.TemporaryDirectory() as out:
            market = m.build([cfg], Path(out), Client(), now=VHY_NOW, retry_passes=1, retry_delay=0)
            self.assertEqual(market['failures'], [])
            self.assertEqual(market['instruments'][0]['status'], 'fresh')
            self.assertEqual(market['instruments'][0]['lastDate'], '2026-11-20')


if __name__ == '__main__':
    unittest.main()
