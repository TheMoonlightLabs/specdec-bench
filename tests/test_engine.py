"""Unit and integration tests for SpecDec-Bench engine."""

import unittest
from specdec.engine import SpeculativeEngine

class TestSpeculativeEngine(unittest.TestCase):
    def setUp(self):
        self.engine = SpeculativeEngine(target_ms_per_step=30.0, draft_ms_per_step=6.0, gamma=4)

    def test_verify_all_accepted(self):
        draft_tokens = [1, 2, 3, 4]
        draft_probs = [{1: 0.8}, {2: 0.8}, {3: 0.8}, {4: 0.8}]
        target_probs = [{1: 0.9}, {2: 0.9}, {3: 0.9}, {4: 0.9}]
        
        accepted, repl, count = self.engine.verify_tokens(draft_tokens, draft_probs, target_probs)
        self.assertEqual(count, 4)
        self.assertEqual(accepted, [1, 2, 3, 4])
        self.assertIsNone(repl)

    def test_verify_early_rejection(self):
        draft_tokens = [1, 2, 3, 4]
        # Token 1 has target prob 0.0 -> guaranteed rejection
        draft_probs = [{1: 0.9}, {2: 0.8}, {3: 0.8}, {4: 0.8}]
        target_probs = [{1: 0.0, 99: 1.0}, {2: 0.9}, {3: 0.9}, {4: 0.9}]
        
        accepted, repl, count = self.engine.verify_tokens(draft_tokens, draft_probs, target_probs)
        self.assertEqual(count, 0)
        self.assertEqual(accepted, [])
        self.assertEqual(repl, 99)

    def test_benchmark_workload_execution(self):
        for domain in ["code", "structured_json", "prose", "reasoning_math"]:
            result = self.engine.benchmark_workload(token_count_target=50, domain_entropy=domain, random_seed=42)
            self.assertGreaterEqual(result.total_tokens_generated, 50)
            self.assertGreater(result.acceptance_rate, 0.0)
            self.assertLessEqual(result.acceptance_rate, 1.0)
            self.assertGreater(result.tokens_per_second_spec, 0.0)
            self.assertGreater(result.tokens_per_second_baseline, 0.0)

    def test_speedup_differential(self):
        # Code domain should have significantly higher acceptance rate and speedup than reasoning_math
        code_res = self.engine.benchmark_workload(token_count_target=100, domain_entropy="code", random_seed=42)
        math_res = self.engine.benchmark_workload(token_count_target=100, domain_entropy="reasoning_math", random_seed=42)
        
        self.assertGreater(code_res.acceptance_rate, math_res.acceptance_rate)
        self.assertGreater(code_res.effective_speedup, math_res.effective_speedup)

if __name__ == "__main__":
    unittest.main()
