import unittest
from specdec.engine import SpeculativeEngine

class TestOptimalGammaAndMath(unittest.TestCase):
    def test_high_acceptance_speedup(self):
        engine = SpeculativeEngine(target_ms_per_step=30.0, draft_ms_per_step=5.0, gamma=4)
        res = engine.benchmark_workload(100, domain_entropy="code", random_seed=42)
        self.assertGreater(res.effective_speedup, 1.0)
        self.assertGreater(res.tokens_per_second_spec, res.tokens_per_second_baseline)
        self.assertGreater(res.acceptance_rate, 0.5)

    def test_low_acceptance_penalty(self):
        engine = SpeculativeEngine(target_ms_per_step=30.0, draft_ms_per_step=5.0, gamma=4)
        res = engine.benchmark_workload(100, domain_entropy="reasoning_math", random_seed=42)
        self.assertLess(res.acceptance_rate, 0.5)

if __name__ == "__main__":
    unittest.main()
