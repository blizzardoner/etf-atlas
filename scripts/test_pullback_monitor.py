import datetime as dt
import importlib.util
import math
import pathlib
import unittest

ROOT = pathlib.Path(__file__).parent


def load_module():
    spec = importlib.util.spec_from_file_location('build_data', ROOT / 'build_data.py')
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def make_bars(points):
    """Build daily bar list from (date_str, close) pairs."""
    return [
        {
            'date': d,
            'open': c,
            'high': c,
            'low': c,
            'close': float(c),
            'adjustedClose': float(c),
            'volume': 1000.0,
        }
        for d, c in points
    ]


class PullbackMonitorTests(unittest.TestCase):
    def test_backtest_episodes_p75_thresholds_and_monotonic_scoring(self):
        m = load_module()
        # Four completed pullbacks (>=5% drop, completed by recovering peak or >=15% rebound):
        # Ep1: 100 -> 92 (-8%, 10d) -> 100 (recover)
        # Ep2: 100 -> 90 (-10%, 20d) -> 100 (recover)
        # Ep3: 100 -> 86 (-14%, 40d) -> 100 (recover)
        # Ep4: 100 -> 80 (-20%, 60d) -> 93 (+16.25% rebound >= 15%, closes without reclaiming 100)
        start = dt.date(2023, 1, 1)
        def d(offset):
            return (start + dt.timedelta(days=offset)).isoformat()

        base_points = [
            (d(0), 100.0), (d(10), 92.0), (d(15), 100.0),
            (d(20), 100.0), (d(40), 90.0), (d(50), 100.0),
            (d(60), 100.0), (d(100), 86.0), (d(120), 100.0),
            (d(130), 100.0), (d(190), 80.0), (d(205), 93.0),
            # Active peak at 100 on day 220
            (d(220), 100.0),
        ]

        # At peak -> score 0
        at_peak = m.compute_pullback_monitor(make_bars(base_points))
        self.assertIsNotNone(at_peak)
        self.assertEqual(at_peak['sampleCount'], 4)
        self.assertAlmostEqual(at_peak['depthThreshold'], 0.155, places=6)  # P75 of [0.08,0.10,0.14,0.20]
        self.assertEqual(at_peak['daysThreshold'], 45)  # round(P75 of [10,20,40,60])
        self.assertAlmostEqual(at_peak['medianDepth'], 0.12, places=6)
        self.assertEqual(at_peak['medianDays'], 30)
        self.assertAlmostEqual(at_peak['maxDepth'], 0.20, places=6)
        self.assertEqual(at_peak['maxDays'], 60)
        self.assertEqual(at_peak['score'], 0.0)
        self.assertEqual(at_peak['zone'], 'near-peak')
        self.assertEqual(len(at_peak['recentEpisodes']), 3)
        self.assertEqual(at_peak['recentEpisodes'][-1]['troughDate'], d(190))

        # Halfway to threshold: -7.75% over 22 days
        half = m.compute_pullback_monitor(make_bars(base_points + [(d(242), 92.25)]))
        # Right at threshold: -15.5% over 45 days -> score == 80.0, zone == 'exceeded'
        at_thresh = m.compute_pullback_monitor(make_bars(base_points + [(d(265), 84.5)]))
        # Beyond threshold: -25% over 60 days -> score > 80
        beyond = m.compute_pullback_monitor(make_bars(base_points + [(d(280), 75.0)]))
        # Deeper beyond threshold: -35% over 90 days -> strictly higher score than beyond
        deeper = m.compute_pullback_monitor(make_bars(base_points + [(d(310), 65.0)]))

        self.assertGreater(half['score'], 0.0)
        self.assertLess(half['score'], 80.0)
        self.assertAlmostEqual(at_thresh['score'], 80.0, places=1)
        self.assertEqual(at_thresh['zone'], 'exceeded')
        self.assertAlmostEqual(at_thresh['targetPrice'], 84.5, places=6)
        self.assertGreater(beyond['score'], at_thresh['score'])
        self.assertGreater(deeper['score'], beyond['score'])
        self.assertLessEqual(deeper['score'], 100.0)

    def test_dead_cat_bounce_does_not_reset_crash_and_tiny_dip_is_depth_gated(self):
        m = load_module()
        start = dt.date(2023, 1, 1)
        def d(offset):
            return (start + dt.timedelta(days=offset)).isoformat()

        # 3 completed episodes of -10% / 20d each
        pts = [
            (d(0), 100), (d(20), 90), (d(30), 100),
            (d(40), 100), (d(60), 90), (d(70), 100),
            (d(80), 100), (d(100), 90), (d(110), 100),
            (d(120), 100),
        ]
        # Tiny -1% dip over 200 days should NOT get a high score from time alone
        sideways = m.compute_pullback_monitor(make_bars(pts + [(d(320), 99.0)]))
        self.assertLess(sideways['score'], 15.0)
        self.assertEqual(sideways['zone'], 'near-peak')

        # Deep -40% crash (100 -> 60) with a +10% dead-cat bounce to 66 (<15% rebound, <100 peak) then 62
        crash = m.compute_pullback_monitor(
            make_bars(pts + [(d(160), 60.0), (d(170), 66.0), (d(180), 62.0)])
        )
        self.assertEqual(crash['peakDate'], d(120))
        self.assertAlmostEqual(crash['currentDepth'], 0.38, places=6)
        self.assertEqual(crash['currentDays'], 60)
        self.assertGreater(crash['score'], 90.0)

    def test_insufficient_samples_or_unverified_splits_return_none(self):
        m = load_module()
        start = dt.date(2024, 1, 1)
        def d(offset):
            return (start + dt.timedelta(days=offset)).isoformat()

        # Only 2 completed episodes -> insufficient (<3)
        two_eps = make_bars([
            (d(0), 100), (d(10), 90), (d(20), 100),
            (d(30), 100), (d(40), 90), (d(50), 100),
            (d(60), 92),
        ])
        self.assertIsNone(m.compute_pullback_monitor(two_eps))

        # 3 completed episodes but unverified splits -> None
        three_eps = two_eps + make_bars([(d(70), 100), (d(80), 90), (d(90), 100), (d(100), 92)])
        self.assertIsNotNone(m.compute_pullback_monitor(three_eps))
        self.assertIsNone(m.compute_pullback_monitor(three_eps, unverified_actions=True))

    def test_summarize_attaches_pullback_monitor(self):
        m = load_module()
        start = dt.date(2023, 1, 1)
        def d(offset):
            return (start + dt.timedelta(days=offset)).isoformat()
        bars = make_bars([
            (d(0), 100), (d(20), 90), (d(30), 100),
            (d(40), 100), (d(60), 88), (d(70), 100),
            (d(80), 100), (d(100), 85), (d(110), 100),
            (d(400), 100), (d(420), 88),
        ])
        history = {
            'id': 'x',
            'bars': bars,
            'dividends': [],
            'adjustment': 'provider-adjusted-close',
            'sourceUrl': 'https://example.com',
        }
        config = {
            'id': 'x',
            'symbol': 'X',
            'name': '测试',
            'country': 'US',
            'kind': 'etf',
            'benchmark': 'test',
            'currency': 'USD',
        }
        item = m.summarize(config, history, now=1709300000)
        self.assertIn('pullbackMonitor', item)
        self.assertIsNotNone(item['pullbackMonitor'])
        self.assertEqual(item['pullbackMonitor']['sampleCount'], 3)
        self.assertTrue(math.isfinite(item['pullbackMonitor']['score']))


if __name__ == '__main__':
    unittest.main()
