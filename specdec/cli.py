#!/usr/bin/env python3
"""CLI runner for SpecDec-Bench: Frontier AI Speculative Decoding Evaluator."""

import argparse
import json
import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from specdec.engine import SpeculativeEngine

def main():
    parser = argparse.ArgumentParser(description="SpecDec-Bench: Frontier AI Speculative Decoding Benchmark")
    parser.add_argument("--domain", choices=["code", "structured_json", "prose", "reasoning_math", "all"], default="all")
    parser.add_argument("--tokens", type=int, default=100, help="Target tokens to generate")
    parser.add_argument("--target-ms", type=float, default=30.0, help="Target forward pass ms")
    parser.add_argument("--draft-ms", type=float, default=6.0, help="Draft forward pass ms")
    parser.add_argument("--gamma", type=int, default=4, help="Draft lookahead window gamma")
    parser.add_argument("--format", choices=["json", "table"], default="table")
    parser.add_argument("--seed", type=int, default=42)
    
    args = parser.parse_args()
    engine = SpeculativeEngine(target_ms_per_step=args.target_ms, draft_ms_per_step=args.draft_ms, gamma=args.gamma)
    
    domains = ["code", "structured_json", "prose", "reasoning_math"] if args.domain == "all" else [args.domain]
    results = {}
    
    for d in domains:
        res = engine.benchmark_workload(token_count_target=args.tokens, domain_entropy=d, random_seed=args.seed)
        results[d] = {
            "tokens_generated": res.total_tokens_generated,
            "acceptance_rate": res.acceptance_rate,
            "effective_speedup": res.effective_speedup,
            "theoretical_speedup": res.theoretical_speedup,
            "tokens_per_sec_spec": res.tokens_per_second_spec,
            "tokens_per_sec_base": res.tokens_per_second_baseline,
            "time_spec_ms": res.simulated_wall_time_ms,
            "time_base_ms": res.baseline_wall_time_ms
        }
        
    if args.format == "json":
        print(json.dumps({"config": vars(args), "results": results}, indent=2))
    else:
        print(f"\n=== SpecDec-Bench v0.1.0 (gamma={args.gamma}, draft_ms={args.draft_ms}, target_ms={args.target_ms}) ===")
        print(f"{'Domain':<18} | {'Accept Rate':<12} | {'Eff Speedup':<12} | {'Spec TPS':<10} | {'Base TPS':<10}")
        print("-" * 72)
        for d, r in results.items():
            print(f"{d:<18} | {r['acceptance_rate']*100:>10.1f}% | {r['effective_speedup']:>11.2f}x | {r['tokens_per_sec_spec']:>10.1f} | {r['tokens_per_sec_base']:>10.1f}")
        print("=" * 72 + "\n")

if __name__ == "__main__":
    main()
