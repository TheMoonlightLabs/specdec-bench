(() => {
  "use strict";

  const API_BASE = "https://an-maya-specdec-bench.moonlightlabs.workers.dev";
  const SVG_NS = "http://www.w3.org/2000/svg";

  const DOMAIN_ORDER = ["code", "structured_json", "prose", "reasoning_math"];
  const DOMAIN_META = {
    code: { label: "Code Generation", short: "Code" },
    structured_json: { label: "Structured JSON", short: "JSON" },
    prose: { label: "Natural Prose", short: "Prose" },
    reasoning_math: { label: "Reasoning & Math", short: "Math" }
  };

  const state = {
    configurations: [],
    timestamp: null,
    activeConfigIndex: 0,
    activeDomain: "code",
    simParams: {
      target_ms: 28.5,
      draft_ms: 4.8,
      acceptance_rate: 0.74,
      gamma: 5
    },
    simTimer: null,
    simAbort: null,
    lastChartPoints: []
  };

  const dom = {};

  function cacheDom() {
    dom.statusDot = document.getElementById("api-status-dot");
    dom.syncStatus = document.getElementById("sync-status");
    dom.refreshBtn = document.getElementById("refresh-benchmarks-btn");
    dom.retryBtn = document.getElementById("retry-benchmarks-btn");
    dom.benchmarksError = document.getElementById("benchmarks-error");
    dom.benchmarksErrorText = document.getElementById("benchmarks-error-text");
    dom.timestamp = document.getElementById("benchmark-timestamp");
    dom.modelPairsGrid = document.getElementById("model-pairs-grid");
    dom.activePairPill = document.getElementById("active-pair-pill");
    dom.domainCardsGrid = document.getElementById("domain-cards-grid");
    dom.chartStage = document.getElementById("chart-stage");
    dom.chartSvg = document.getElementById("benchmark-chart");
    dom.chartTooltip = document.getElementById("chart-tooltip");
    dom.presetsBar = document.getElementById("simulator-presets");

    dom.simForm = document.getElementById("simulator-form");
    dom.resetSimBtn = document.getElementById("reset-sim-btn");

    dom.rangeTarget = document.getElementById("input-target-ms");
    dom.numTarget = document.getElementById("num-target-ms");
    dom.rangeDraft = document.getElementById("input-draft-ms");
    dom.numDraft = document.getElementById("num-draft-ms");
    dom.rangeAlpha = document.getElementById("input-acceptance-rate");
    dom.numAlpha = document.getElementById("num-acceptance-rate");
    dom.alphaPctLabel = document.getElementById("acceptance-pct-label");
    dom.rangeGamma = document.getElementById("input-gamma");
    dom.numGamma = document.getElementById("num-gamma");

    dom.simRequestStatus = document.getElementById("sim-request-status");
    dom.simBeneficialBadge = document.getElementById("sim-beneficial-badge");
    dom.simError = document.getElementById("sim-error");
    dom.simErrorText = document.getElementById("sim-error-text");
    dom.speedupCard = document.getElementById("speedup-card");
    dom.outSpeedup = document.getElementById("out-effective-speedup");
    dom.outSpeedupDelta = document.getElementById("out-speedup-delta");
    dom.outSpecTps = document.getElementById("out-spec-tps");
    dom.outTpsDelta = document.getElementById("out-tps-delta");
    dom.outBaseTps = document.getElementById("out-base-tps");
    dom.outExpectedTokens = document.getElementById("out-expected-tokens");
    dom.outBreakevenAlpha = document.getElementById("out-breakeven-alpha");
    dom.outLatencyRatio = document.getElementById("out-latency-ratio");

    dom.gaugeTpsSummary = document.getElementById("gauge-tps-summary");
    dom.barSimBase = document.getElementById("bar-sim-base");
    dom.barSimSpec = document.getElementById("bar-sim-spec");
    dom.barLabelBase = document.getElementById("bar-label-base");
    dom.barLabelSpec = document.getElementById("bar-label-spec");

    dom.gaugeAlphaMargin = document.getElementById("gauge-alpha-margin");
    dom.thresholdAlphaFill = document.getElementById("threshold-alpha-fill");
    dom.thresholdMarker = document.getElementById("threshold-breakeven-marker");
    dom.markerAlphaLabel = document.getElementById("marker-alpha-label");
    dom.payloadPreview = document.getElementById("sim-payload-preview");
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs = {}, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function formatPct(rate, digits = 0) {
    return `${(Number(rate) * 100).toFixed(digits)}%`;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function getOrderedDomains(domainsObj) {
    if (!domainsObj || typeof domainsObj !== "object") return [];
    const keys = Object.keys(domainsObj);
    return keys.sort((a, b) => {
      const ia = DOMAIN_ORDER.indexOf(a);
      const ib = DOMAIN_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  }

  function getDomainLabel(slug) {
    return DOMAIN_META[slug]?.label || slug.replace(/_/g, " ");
  }

  function getDomainShort(slug) {
    return DOMAIN_META[slug]?.short || slug;
  }

  function getActiveConfig() {
    return state.configurations[state.activeConfigIndex] || null;
  }

  function setApiStatus(mode, text) {
    dom.statusDot.classList.remove("online", "error");
    if (mode === "online") dom.statusDot.classList.add("online");
    if (mode === "error") dom.statusDot.classList.add("error");
    dom.syncStatus.textContent = text;
  }

  async function fetchBenchmarks() {
    setApiStatus("syncing", "Syncing /benchmarks…");
    dom.benchmarksError.classList.add("hidden");
    const started = performance.now();

    try {
      const res = await fetch(`${API_BASE}/benchmarks`, {
        method: "GET",
        headers: { Accept: "application/json" }
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      if (!Array.isArray(data.configurations) || data.configurations.length === 0) {
        throw new Error("Invalid /benchmarks payload: missing configurations[]");
      }

      const latencyMs = Math.round(performance.now() - started);
      state.configurations = data.configurations;
      state.timestamp = data.timestamp || null;

      if (state.activeConfigIndex >= state.configurations.length) {
        state.activeConfigIndex = 0;
      }

      const activeCfg = getActiveConfig();
      const domains = getOrderedDomains(activeCfg?.domains);
      if (!domains.includes(state.activeDomain)) {
        state.activeDomain = domains[0] || "code";
      }

      setApiStatus("online", `LIVE · ${latencyMs} ms`);
      dom.timestamp.textContent = state.timestamp
        ? `SNAPSHOT: ${state.timestamp}`
        : "SNAPSHOT: LIVE";

      renderAllBenchmarks();
      syncSimulatorFromSelection(true);
    } catch (err) {
      setApiStatus("error", "OFFLINE / ERROR");
      dom.benchmarksErrorText.textContent = err instanceof Error ? err.message : String(err);
      dom.benchmarksError.classList.remove("hidden");
    }
  }

  function renderAllBenchmarks() {
    renderModelPairs();
    renderDomainCards();
    renderChart();
    renderPresets();
  }

  function renderModelPairs() {
    dom.modelPairsGrid.textContent = "";

    state.configurations.forEach((cfg, idx) => {
      const isActive = idx === state.activeConfigIndex;
      const card = el("button", `model-card${isActive ? " active" : ""}`);
      card.type = "button";
      card.setAttribute("role", "radio");
      card.setAttribute("aria-checked", String(isActive));

      const top = el("div", "model-card-top");
      const titles = el("div");
      titles.appendChild(el("div", "model-title", cfg.target_model));
      titles.appendChild(el("div", "model-draft", `Draft: ${cfg.draft_model}`));

      const domainEntries = Object.values(cfg.domains || {});
      const peakSpeedup = domainEntries.reduce(
        (max, d) => Math.max(max, Number(d?.speedup || 0)),
        0
      );
      const badge = el(
        "span",
        `badge ${isActive ? "badge-info" : "badge-neutral"}`,
        isActive ? "ACTIVE PAIR" : `PEAK ${peakSpeedup.toFixed(2)}×`
      );

      top.appendChild(titles);
      top.appendChild(badge);
      card.appendChild(top);

      const specs = el("div", "model-specs");
      const ratio = cfg.draft_ms > 0 ? cfg.target_ms / cfg.draft_ms : 0;
      const baseTps = domainEntries[0]?.base_tps ?? (1000 / cfg.target_ms);

      const specItems = [
        ["TARGET STEP", `${Number(cfg.target_ms).toFixed(1)} ms`],
        ["DRAFT STEP", `${Number(cfg.draft_ms).toFixed(1)} ms`],
        ["T/D RATIO", `${ratio.toFixed(2)}×`],
        ["PEAK SPEEDUP", `${peakSpeedup.toFixed(2)}×`],
        ["BASE TPS", `${Number(baseTps).toFixed(1)}/s`]
      ].slice(0, 4);

      specItems.forEach(([label, val]) => {
        const cell = el("div", "spec-cell");
        cell.appendChild(el("span", "spec-label", label));
        cell.appendChild(el("span", "spec-val mono", val));
        specs.appendChild(cell);
      });

      card.appendChild(specs);
      card.addEventListener("click", () => {
        state.activeConfigIndex = idx;
        const nextCfg = getActiveConfig();
        const ordered = getOrderedDomains(nextCfg?.domains);
        if (!ordered.includes(state.activeDomain)) {
          state.activeDomain = ordered[0] || "code";
        }
        renderAllBenchmarks();
        syncSimulatorFromSelection(true);
      });

      dom.modelPairsGrid.appendChild(card);
    });
  }

  function renderDomainCards() {
    const cfg = getActiveConfig();
    dom.domainCardsGrid.textContent = "";

    if (!cfg) {
      dom.activePairPill.textContent = "—";
      return;
    }

    dom.activePairPill.textContent = `${cfg.target_model.split(" ")[0]} + ${cfg.draft_model.split(" ")[0]}`;
    const domains = getOrderedDomains(cfg.domains);

    domains.forEach((slug) => {
      const m = cfg.domains[slug];
      if (!m) return;

      const isActive = slug === state.activeDomain;
      const isBeneficial = Number(m.speedup) >= 1.0;

      const card = el("button", `domain-card${isActive ? " active" : ""}`);
      card.type = "button";
      card.setAttribute("aria-pressed", String(isActive));

      const head = el("div", "domain-card-head");
      const nameWrap = el("div");
      nameWrap.appendChild(el("div", "domain-name", getDomainLabel(slug)));
      nameWrap.appendChild(el("div", "domain-slug", slug));

      const speedupBadge = el(
        "span",
        `badge ${isBeneficial ? "badge-good" : "badge-bad"}`,
        `${Number(m.speedup).toFixed(2)}×`
      );

      head.appendChild(nameWrap);
      head.appendChild(speedupBadge);
      card.appendChild(head);

      const alphaWrap = el("div", "alpha-bar-wrap");
      const alphaTop = el("div", "alpha-bar-top mono");
      alphaTop.appendChild(el("span", null, "ACCEPTANCE α"));
      alphaTop.appendChild(el("span", null, `${Number(m.acceptance_rate).toFixed(2)} (${formatPct(m.acceptance_rate)})`));

      const track = el("div", "alpha-track");
      const fill = el("div", "alpha-fill");
      fill.style.width = `${clamp(Number(m.acceptance_rate) * 100, 0, 100)}%`;
      track.appendChild(fill);
      alphaWrap.appendChild(alphaTop);
      alphaWrap.appendChild(track);
      card.appendChild(alphaWrap);

      const metrics = el("div", "domain-metrics");

      const baseCell = el("div");
      baseCell.appendChild(el("span", "dm-label", "BASE TPS"));
      baseCell.appendChild(el("span", "dm-val mono", `${Number(m.base_tps).toFixed(1)} tok/s`));

      const specCell = el("div");
      specCell.appendChild(el("span", "dm-label", "SPEC TPS"));
      specCell.appendChild(el("span", "dm-val spec mono", `${Number(m.spec_tps).toFixed(1)} tok/s`));

      metrics.appendChild(baseCell);
      metrics.appendChild(specCell);
      card.appendChild(metrics);

      card.addEventListener("click", () => {
        state.activeDomain = slug;
        renderDomainCards();
        renderChart();
        renderPresets();
        syncSimulatorFromSelection(true);
      });

      dom.domainCardsGrid.appendChild(card);
    });
  }

  function renderChart() {
    const svg = dom.chartSvg;
    const cfg = getActiveConfig();

    // Preserve title and desc nodes for accessibility
    const titleEl = svg.querySelector("title");
    const descEl = svg.querySelector("desc");
    svg.textContent = "";
    if (titleEl) svg.appendChild(titleEl);
    if (descEl) svg.appendChild(descEl);

    if (!cfg || !cfg.domains) return;

    const domains = getOrderedDomains(cfg.domains);
    if (domains.length === 0) return;

    const W = 760;
    const H = 390;
    const pad = { top: 28, right: 64, bottom: 64, left: 64 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const maxTpsRaw = domains.reduce((acc, slug) => {
      const d = cfg.domains[slug];
      return Math.max(acc, Number(d.base_tps || 0), Number(d.spec_tps || 0));
    }, 10);
    const yMaxTps = Math.ceil((maxTpsRaw * 1.15) / 20) * 20;

    // Defs for crisp bar gradients
    const defs = svgEl("defs");
    const gradCyan = svgEl("linearGradient", { id: "grad-spec-bar", x1: "0", y1: "0", x2: "0", y2: "1" });
    gradCyan.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#38bdf8" }));
    gradCyan.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#0284c7" }));
    defs.appendChild(gradCyan);

    const gradRed = svgEl("linearGradient", { id: "grad-spec-slow", x1: "0", y1: "0", x2: "0", y2: "1" });
    gradRed.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#fb7185" }));
    gradRed.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#be123c" }));
    defs.appendChild(gradRed);
    svg.appendChild(defs);

    // Horizontal gridlines & dual Y-axes labels (5 steps: 0..100% alpha, 0..yMaxTps)
    const ticks = 5;
    for (let i = 0; i <= ticks; i++) {
      const ratio = i / ticks;
      const y = pad.top + plotH - ratio * plotH;
      const tpsVal = Math.round(ratio * yMaxTps);
      const pctVal = Math.round(ratio * 100);

      svg.appendChild(
        svgEl("line", {
          x1: pad.left,
          y1: y,
          x2: pad.left + plotW,
          y2: y,
          stroke: i === 0 ? "rgba(148, 163, 184, 0.35)" : "rgba(148, 163, 184, 0.12)",
          "stroke-dasharray": i === 0 ? "" : "4 4"
        })
      );

      // Left axis TPS label
      svg.appendChild(
        svgEl(
          "text",
          {
            x: pad.left - 10,
            y: y + 4,
            "text-anchor": "end",
            fill: "#94a3b8",
            "font-size": "11",
            "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace"
          },
          String(tpsVal)
        )
      );

      // Right axis Acceptance Rate % label
      svg.appendChild(
        svgEl(
          "text",
          {
            x: pad.left + plotW + 10,
            y: y + 4,
            "text-anchor": "start",
            fill: "#f59e0b",
            "font-size": "11",
            "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace"
          },
          `${pctVal}%`
        )
      );
    }

    // Axis titles
    svg.appendChild(
      svgEl(
        "text",
        {
          x: 16,
          y: pad.top + plotH / 2,
          transform: `rotate(-90 16 ${pad.top + plotH / 2})`,
          "text-anchor": "middle",
          fill: "#94a3b8",
          "font-size": "11",
          "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace"
        },
        "THROUGHPUT (TOK/S)"
      )
    );

    svg.appendChild(
      svgEl(
        "text",
        {
          x: W - 14,
          y: pad.top + plotH / 2,
          transform: `rotate(90 ${W - 14} ${pad.top + plotH / 2})`,
          "text-anchor": "middle",
          fill: "#f59e0b",
          "font-size": "11",
          "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace"
        },
        "ACCEPTANCE RATE α (%)"
      )
    );

    const colWidth = plotW / domains.length;
    const barW = Math.min(34, colWidth * 0.24);
    const barGap = 8;
    const alphaPoints = [];

    domains.forEach((slug, i) => {
      const m = cfg.domains[slug];
      const baseTps = Number(m.base_tps || 0);
      const specTps = Number(m.spec_tps || 0);
      const alpha = clamp(Number(m.acceptance_rate || 0), 0, 1);
      const speedup = Number(m.speedup || 0);

      const colX = pad.left + i * colWidth;
      const cx = colX + colWidth / 2;

      const baseH = (baseTps / yMaxTps) * plotH;
      const specH = (specTps / yMaxTps) * plotH;
      const baseY = pad.top + plotH - baseH;
      const specY = pad.top + plotH - specH;
      const alphaY = pad.top + plotH - alpha * plotH;

      alphaPoints.push({ slug, cx, alphaY, m });

      const group = svgEl("g", {
        class: `chart-col-group${slug === state.activeDomain ? " active" : ""}`,
        tabindex: "0",
        role: "button",
        "aria-label": `${getDomainLabel(slug)}: Base ${baseTps.toFixed(1)} tok/s, Spec ${specTps.toFixed(1)} tok/s, Acceptance ${formatPct(alpha)}, Speedup ${speedup.toFixed(2)}x`
      });

      // Hit target & active column backdrop
      group.appendChild(
        svgEl("rect", {
          class: "chart-col-bg",
          x: colX + 6,
          y: pad.top,
          width: colWidth - 12,
          height: plotH,
          rx: 8
        })
      );

      // Base TPS bar
      group.appendChild(
        svgEl("rect", {
          x: cx - barGap / 2 - barW,
          y: baseY,
          width: barW,
          height: Math.max(2, baseH),
          rx: 4,
          fill: "#475569",
          stroke: "rgba(148, 163, 184, 0.45)",
          "stroke-width": 1
        })
      );

      // Spec TPS bar
      const specFill = specTps >= baseTps ? "url(#grad-spec-bar)" : "url(#grad-spec-slow)";
      group.appendChild(
        svgEl("rect", {
          x: cx + barGap / 2,
          y: specY,
          width: barW,
          height: Math.max(2, specH),
          rx: 4,
          fill: specFill
        })
      );

      // Value labels above bars
      group.appendChild(
        svgEl(
          "text",
          {
            x: cx - barGap / 2 - barW / 2,
            y: baseY - 6,
            "text-anchor": "middle",
            fill: "#94a3b8",
            "font-size": "10",
            "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace"
          },
          baseTps.toFixed(1)
        )
      );

      group.appendChild(
        svgEl(
          "text",
          {
            x: cx + barGap / 2 + barW / 2,
            y: specY - 6,
            "text-anchor": "middle",
            fill: specTps >= baseTps ? "#7dd3fc" : "#fda4af",
            "font-size": "10",
            "font-weight": "700",
            "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace"
          },
          specTps.toFixed(1)
        )
      );

      // X-axis domain label + speedup sublabel
      group.appendChild(
        svgEl(
          "text",
          {
            x: cx,
            y: pad.top + plotH + 22,
            "text-anchor": "middle",
            fill: slug === state.activeDomain ? "#f8fafc" : "#cbd5e1",
            "font-size": "12",
            "font-weight": slug === state.activeDomain ? "700" : "500"
          },
          getDomainShort(slug)
        )
      );

      group.appendChild(
        svgEl(
          "text",
          {
            x: cx,
            y: pad.top + plotH + 39,
            "text-anchor": "middle",
            fill: speedup >= 1 ? "#34d399" : "#fda4af",
            "font-size": "11",
            "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace"
          },
          `${speedup.toFixed(2)}× · α=${formatPct(alpha)}`
        )
      );

      const activate = () => {
        state.activeDomain = slug;
        renderDomainCards();
        renderChart();
        renderPresets();
        syncSimulatorFromSelection(true);
      };

      group.addEventListener("mouseenter", () => showTooltip(slug, m, cx, alphaY, W, H));
      group.addEventListener("focus", () => showTooltip(slug, m, cx, alphaY, W, H));
      group.addEventListener("mouseleave", hideTooltip);
      group.addEventListener("blur", hideTooltip);
      group.addEventListener("click", activate);
      group.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          activate();
        }
      });

      svg.appendChild(group);
    });

    // Acceptance rate polyline + telemetry nodes drawn on top
    if (alphaPoints.length > 1) {
      const pathData = alphaPoints
        .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.cx.toFixed(1)} ${p.alphaY.toFixed(1)}`)
        .join(" ");

      svg.appendChild(
        svgEl("path", {
          d: pathData,
          fill: "none",
          stroke: "#f59e0b",
          "stroke-width": 2.4,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "pointer-events": "none"
        })
      );
    }

    alphaPoints.forEach((p) => {
      svg.appendChild(
        svgEl("circle", {
          cx: p.cx,
          cy: p.alphaY,
          r: p.slug === state.activeDomain ? 6.5 : 5,
          fill: "#060a10",
          stroke: "#fbbf24",
          "stroke-width": 2.5,
          "pointer-events": "none"
        })
      );
    });

    state.lastChartPoints = alphaPoints;
  }

  function showTooltip(slug, m, svgX, svgY, svgW, svgH) {
    const tip = dom.chartTooltip;
    tip.textContent = "";

    tip.appendChild(el("div", "tooltip-title", getDomainLabel(slug)));

    const rows = [
      ["Base TPS", `${Number(m.base_tps).toFixed(1)} tok/s`],
      ["Spec TPS", `${Number(m.spec_tps).toFixed(1)} tok/s`],
      ["Speedup", `${Number(m.speedup).toFixed(2)}×`],
      ["Acceptance α", `${Number(m.acceptance_rate).toFixed(2)} (${formatPct(m.acceptance_rate)})`]
    ];

    rows.forEach(([k, v]) => {
      const row = el("div", "tooltip-row");
      row.appendChild(el("span", null, k));
      row.appendChild(el("strong", null, v));
      tip.appendChild(row);
    });

    tip.classList.remove("hidden");

    const pctX = (svgX / svgW) * 100;
    const pctY = clamp((svgY / svgH) * 100, 12, 74);
    tip.style.left = pctX > 62 ? "auto" : `${pctX + 4}%`;
    tip.style.right = pctX > 62 ? `${100 - pctX + 4}%` : "auto";
    tip.style.top = `${pctY}%`;
  }

  function hideTooltip() {
    dom.chartTooltip.classList.add("hidden");
  }

  function renderPresets() {
    const cfg = getActiveConfig();
    dom.presetsBar.textContent = "";
    dom.presetsBar.appendChild(el("span", "preset-label", "LOAD PRESET:"));

    if (!cfg || !cfg.domains) return;

    getOrderedDomains(cfg.domains).forEach((slug) => {
      const btn = el(
        "button",
        `preset-pill${slug === state.activeDomain ? " active" : ""}`,
        getDomainShort(slug)
      );
      btn.type = "button";
      btn.addEventListener("click", () => {
        state.activeDomain = slug;
        renderDomainCards();
        renderChart();
        renderPresets();
        syncSimulatorFromSelection(true);
      });
      dom.presetsBar.appendChild(btn);
    });
  }

  function syncSimulatorFromSelection(runNow = false) {
    const cfg = getActiveConfig();
    if (!cfg) return;

    const domainMetrics = cfg.domains?.[state.activeDomain];
    state.simParams.target_ms = Number(cfg.target_ms);
    state.simParams.draft_ms = Number(cfg.draft_ms);
    if (domainMetrics && typeof domainMetrics.acceptance_rate === "number") {
      state.simParams.acceptance_rate = Number(domainMetrics.acceptance_rate);
    }

    writeSimControls();
    if (runNow) {
      runSimulation();
    }
  }

  function writeSimControls() {
    const p = state.simParams;
    dom.rangeTarget.value = String(p.target_ms);
    dom.numTarget.value = p.target_ms.toFixed(1);

    dom.rangeDraft.value = String(p.draft_ms);
    dom.numDraft.value = p.draft_ms.toFixed(1);

    dom.rangeAlpha.value = String(p.acceptance_rate);
    dom.numAlpha.value = p.acceptance_rate.toFixed(2);
    dom.alphaPctLabel.textContent = `(${Math.round(p.acceptance_rate * 100)}%)`;

    dom.rangeGamma.value = String(p.gamma);
    dom.numGamma.value = String(p.gamma);

    dom.payloadPreview.textContent = JSON.stringify({
      target_ms: Number(p.target_ms.toFixed(2)),
      draft_ms: Number(p.draft_ms.toFixed(2)),
      acceptance_rate: Number(p.acceptance_rate.toFixed(2)),
      gamma: Math.round(p.gamma)
    });
  }

  function bindSliderPair(rangeEl, numEl, key, min, max, decimals, onChange) {
    const updateFromValue = (raw) => {
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) return;
      const clamped = clamp(parsed, min, max);
      const rounded = decimals === 0 ? Math.round(clamped) : Number(clamped.toFixed(decimals));
      state.simParams[key] = rounded;
      writeSimControls();
      onChange();
    };

    rangeEl.addEventListener("input", () => updateFromValue(rangeEl.value));
    numEl.addEventListener("input", () => {
      const val = Number(numEl.value);
      if (Number.isFinite(val) && val >= min && val <= max) {
        state.simParams[key] = decimals === 0 ? Math.round(val) : Number(val.toFixed(decimals));
        rangeEl.value = String(state.simParams[key]);
        if (key === "acceptance_rate") {
          dom.alphaPctLabel.textContent = `(${Math.round(state.simParams[key] * 100)}%)`;
        }
        dom.payloadPreview.textContent = JSON.stringify({
          target_ms: Number(state.simParams.target_ms.toFixed(2)),
          draft_ms: Number(state.simParams.draft_ms.toFixed(2)),
          acceptance_rate: Number(state.simParams.acceptance_rate.toFixed(2)),
          gamma: Math.round(state.simParams.gamma)
        });
        onChange();
      }
    });
    numEl.addEventListener("blur", () => updateFromValue(numEl.value));
  }

  function scheduleSimulation() {
    if (state.simTimer) {
      clearTimeout(state.simTimer);
    }
    state.simTimer = setTimeout(() => {
      runSimulation();
    }, 110);
  }

  async function runSimulation() {
    if (state.simAbort) {
      state.simAbort.abort();
    }
    state.simAbort = new AbortController();

    const payload = {
      target_ms: Number(state.simParams.target_ms.toFixed(2)),
      draft_ms: Number(state.simParams.draft_ms.toFixed(2)),
      acceptance_rate: Number(state.simParams.acceptance_rate.toFixed(2)),
      gamma: Math.round(state.simParams.gamma)
    };

    dom.payloadPreview.textContent = JSON.stringify(payload);
    dom.simRequestStatus.textContent = "POST /simulate · Running…";
    dom.simError.classList.add("hidden");
    const started = performance.now();

    try {
      const res = await fetch(`${API_BASE}/simulate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(payload),
        signal: state.simAbort.signal
      });

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`HTTP ${res.status}: ${errBody || res.statusText}`);
      }

      const data = await res.json();
      const latencyMs = Math.round(performance.now() - started);
      const metrics = data.metrics || data;

      renderSimulationResult(metrics, payload, latencyMs);
    } catch (err) {
      if (err && err.name === "AbortError") return;
      dom.simRequestStatus.textContent = "POST /simulate · Request failed";
      dom.simErrorText.textContent = err instanceof Error ? err.message : String(err);
      dom.simError.classList.remove("hidden");
    }
  }

  function renderSimulationResult(metrics, payload, latencyMs) {
    const speedup = Number(metrics.effective_speedup ?? 0);
    const specTps = Number(metrics.spec_tokens_per_sec ?? metrics.spec_tps ?? 0);
    const baseTps = Number(metrics.base_tokens_per_sec ?? metrics.target_tps ?? 0);
    const expectedTokens = Number(metrics.expected_tokens_per_step ?? 0);
    const breakevenAlpha = Number(metrics.breakeven_acceptance_rate ?? 0);
    const isBeneficial = Boolean(metrics.is_beneficial);

    dom.simRequestStatus.textContent = `POST /simulate · 200 OK · ${latencyMs} ms`;
    dom.simBeneficialBadge.className = `badge ${isBeneficial ? "badge-good" : "badge-bad"}`;
    dom.simBeneficialBadge.textContent = isBeneficial ? "NET GAIN" : "NET LOSS";

    dom.speedupCard.classList.remove("beneficial", "degraded");
    dom.speedupCard.classList.add(isBeneficial ? "beneficial" : "degraded");

    dom.outSpeedup.textContent = `${speedup.toFixed(3)}×`;
    const pctChange = (speedup - 1) * 100;
    dom.outSpeedupDelta.textContent = `${pctChange >= 0 ? "+" : ""}${pctChange.toFixed(1)}% vs baseline`;

    dom.outSpecTps.textContent = `${specTps.toFixed(2)} tok/s`;
    const tpsDiff = specTps - baseTps;
    dom.outTpsDelta.textContent = `${tpsDiff >= 0 ? "+" : ""}${tpsDiff.toFixed(2)} tok/s delta`;

    dom.outBaseTps.textContent = `${baseTps.toFixed(2)} tok/s`;
    dom.outExpectedTokens.textContent = `${expectedTokens.toFixed(3)}`;
    dom.outBreakevenAlpha.textContent = `${(breakevenAlpha * 100).toFixed(1)}%`;

    const ratio = payload.draft_ms > 0 ? payload.target_ms / payload.draft_ms : 0;
    dom.outLatencyRatio.textContent = `${ratio.toFixed(2)}×`;

    // Throughput comparison bars
    const maxBarTps = Math.max(baseTps, specTps, 1);
    dom.barSimBase.style.width = `${clamp((baseTps / maxBarTps) * 100, 2, 100)}%`;
    dom.barSimSpec.style.width = `${clamp((specTps / maxBarTps) * 100, 2, 100)}%`;
    dom.barSimSpec.classList.toggle("degraded", !isBeneficial);
    dom.barLabelBase.textContent = `${baseTps.toFixed(1)} /s`;
    dom.barLabelSpec.textContent = `${specTps.toFixed(1)} /s`;
    dom.gaugeTpsSummary.textContent = `${specTps.toFixed(1)} vs ${baseTps.toFixed(1)} tok/s`;

    // Acceptance vs Breakeven marker
    const alphaPct = clamp(payload.acceptance_rate * 100, 0, 100);
    const breakevenPct = clamp(breakevenAlpha * 100, 0, 100);
    const marginPts = (payload.acceptance_rate - breakevenAlpha) * 100;

    dom.thresholdAlphaFill.style.width = `${alphaPct}%`;
    dom.thresholdMarker.style.left = `${breakevenPct}%`;
    dom.markerAlphaLabel.textContent = `α* ${breakevenPct.toFixed(1)}%`;
    dom.gaugeAlphaMargin.textContent = `${marginPts >= 0 ? "+" : ""}${marginPts.toFixed(1)} pts margin`;
  }

  function wireEvents() {
    dom.refreshBtn.addEventListener("click", fetchBenchmarks);
    dom.retryBtn.addEventListener("click", fetchBenchmarks);

    bindSliderPair(dom.rangeTarget, dom.numTarget, "target_ms", 5, 100, 1, scheduleSimulation);
    bindSliderPair(dom.rangeDraft, dom.numDraft, "draft_ms", 0.5, 30, 1, scheduleSimulation);
    bindSliderPair(dom.rangeAlpha, dom.numAlpha, "acceptance_rate", 0.05, 0.99, 2, scheduleSimulation);
    bindSliderPair(dom.rangeGamma, dom.numGamma, "gamma", 1, 12, 0, scheduleSimulation);

    dom.simForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (state.simTimer) clearTimeout(state.simTimer);
      runSimulation();
    });

    dom.resetSimBtn.addEventListener("click", () => {
      syncSimulatorFromSelection(true);
    });
  }

  function init() {
    cacheDom();
    wireEvents();
    writeSimControls();
    fetchBenchmarks();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
