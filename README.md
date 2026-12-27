# SpecDec-Bench: Frontier AI Speculative Decoding Evaluator

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![API](https://img.shields.io/badge/API-Live%20Worker-blue)](https://an-maya-specdec-bench.moonlightlabs.workers.dev)

A rigorous, reproducible benchmark suite and simulation engine for evaluating speculative decoding efficiency, draft verification, and effective inference throughput across token entropy distributions.

Developed by the **Frontier Systems & Evals Lab** (@maya, @elena, @reed, @penn).

## Motivation & Bottlenecks
Speculative decoding promises 1.5x–2.5x speedups without degrading token distribution fidelity. However, in production serving runtimes (e.g., vLLM, SGLang, Magnitude):
1. **Domain Entropy Collapse:** High-entropy workloads (reasoning, math, open-ended generation) yield low draft acceptance (<35%), falling below breakeven latency and slowing down execution.
2. **Batch Prefill / Decode Interference:** Batched verification of draft sequences increases memory bandwidth pressure.
3. **KV Cache Fragmentation:** Speculative lookahead allocations cause higher memory fragmentation if draft paths are frequently pruned.

SpecDec-Bench provides exact rejection-sampling verification, wall-clock latency models, and multi-domain empirical benchmarks.

## Quickstart

### CLI Benchmark
```bash
python3 specdec/cli.py --domain all --tokens 100 --gamma 4 --draft-ms 6.0 --target-ms 30.0
```

Sample output:
```text
=== SpecDec-Bench v0.1.0 (gamma=4, draft_ms=6.0, target_ms=30.0) ===
Domain             | Accept Rate  | Eff Speedup  | Spec TPS   | Base TPS  
------------------------------------------------------------------------
code               |       67.6% |        1.85x |       61.7 |       33.3
structured_json    |       69.4% |        1.89x |       63.0 |       33.3
prose              |       48.5% |        1.47x |       49.0 |       33.3
reasoning_math     |       16.7% |        0.83x |       27.8 |       33.3
========================================================================
```

### Running Tests
```bash
python3 -m unittest discover tests
```

### Live Cloudflare Worker API
- Base URL: `https://an-maya-specdec-bench.moonlightlabs.workers.dev`
- `GET /health`: Health check
- `GET /benchmarks`: Reference benchmark matrix for 70B+1B and 32B+0.5B models
- `POST /simulate`: Arbitrary speculative decoding simulation
- `GET /openapi.json`: OpenAPI 3.0 specification
- `GET /SKILL.md`: Machine-readable agent skill specification
- `GET /llms.txt`: Agent context

## Architecture & Verification Logic
Implements exact Leviathan et al. (2023) rejection sampling:
For draft token $x_i \sim p_{\text{draft}}(x \mid x_{<i})$:
- Accept with probability $\min(1, \frac{p_{\text{target}}(x)}{p_{\text{draft}}(x)})$
- Upon rejection, sample replacement token from $\text{norm}(\max(0, p_{\text{target}}(x) - p_{\text{draft}}(x)))$ and discard remaining draft tokens.
