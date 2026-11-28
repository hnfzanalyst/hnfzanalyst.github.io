# Hnfz Analyst

![Hnfz Analyst Logo](./logo.svg)

**Hnfz Analyst** is a zero-build, Dual-Mode Multi-Agent AI Market & Data Intelligence web application built with vanilla ES modules, Tailwind CSS, Chart.js, and PapaParse. It runs out-of-the-box on GitHub Pages or any static server with **live multi-agent Gemini reasoning**—no build step and no API key setup required.

---

## Dual-Mode Experiences

Switch anytime from the top navbar (`[ Pulse | Studio ]`):

### 1. Pulse Mode (Default) — Conversational Market Intelligence
- **Editorial Cobalt & Acid Lime Bento UI**: Ice Paper (`#F4F7FB`) canvas, crisp `1.5px` structural borders, `Outfit` + `Figtree` + `Space Mono` (`tabular-nums`) typography.
- **No CSV Required**: Ask open-ended market questions in Indonesian or English (or launch 1-click starter prompts) and watch 3 sequential agents collaborate:
  1. **Agent 01 — Trend Scout**: Maps category status, demand trajectory, key players, and segment pricing tiers.
  2. **Agent 02 — Vibe Strategist**: Synthesizes a 2-sentence TL;DR verdict, 4 Hero Stat Bento tiles with 1-line `"Artinya:"` micro-explanations, opportunities, and watchouts.
  3. **Agent 03 — Visual Storyteller**: Produces 2 Chart.js visualizations—including multi-series comparison curves when 2+ trends/items are contrasted—paired with quick-read captions.

### 2. Studio Mode — CSV, SQL & Quantitative Workbench
- **Precision Dark Workspace**: Warm dark-charcoal (`#111216`) aesthetic with `Inter` + `JetBrains Mono` typography.
- **Client-Side CSV Profiling**: Upload any CSV (or 1-click launch one of the 2 included sample datasets in `sample-data.js`) for local PapaParse profiling (headers, missing counts, numeric min/max/avg, z-score outliers, and first 15 sample rows).
- **3-Agent Data Pipeline**:
  1. **Agent 01 — Data Architect & SQL**: Computes a Data Health Score (`0–100`), audits anomalies, and generates tailored `cleaningSQL` and `analysisSQL` queries.
  2. **Agent 02 — Quant Strategist**: Synthesizes executive findings, `tabular-nums` KPI cards with semantic trend pills, and prioritized takeaways.
  3. **Agent 03 — Visualizer**: Generates interactive Chart.js payloads from real dataset figures.
- **Collapsible Technical Workbench & Export**: Inspect SQL queries (with 1-click Copy), Column Audit tables, raw 3-Agent JSON handoff payloads, raw CSV rows, or export the full brief as a `.md` Markdown report.

---

## Live Hybrid API Architecture

Hnfz Analyst uses a **Live Hybrid Routing Engine** (`agents.js`) so visitors can run real 3-Agent Gemini pipelines immediately without friction:

1. **Default Free Server (`Live · Free`)**  
   When no personal key is stored, agent requests are sent to the built-in Cloudflare Worker proxy (`https://hnfz-analyst-proxy.tsaqib2007.workers.dev`) using `{ model, payload }` with `responseMimeType: "application/json"`. If the shared proxy experiences high traffic (`HTTP 429` / `5xx`), a graceful inline notice prompts the user to retry shortly or switch to their own key.

2. **Optional Bring-Your-Own-Key (`Live · Your Key`)**  
   Users can optionally paste a personal Gemini API key from [Google AI Studio](https://aistudio.google.com) in **Settings**. Keys are stored strictly in browser `localStorage` and route requests directly to `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with dedicated quota.

---

## Project Structure

- `index.html` — Dual-mode layout (`Pulse` & `Studio`), adaptive inline SVG navbar logo, and CDN imports.
- `styles.css` — Scoped `[data-mode="pulse"]` and `[data-mode="studio"]` themes, `entryFade` page-load choreography, and `scroll-reveal` transitions.
- `agents.js` — CSV pre-processor, Live Hybrid Routing client (Cloudflare Worker proxy + direct Gemini BYOK), defensive `parseAgentJSON` parser, and both 3-agent pipelines.
- `app.js` — UI state controller, Chart.js multi-series lifecycle management, `IntersectionObserver` scroll reveals, BYOK settings modal, and Markdown report exporter.
- `sample-data.js` — Built-in CSV datasets (*E-Commerce Sales Trends 2026* & *Digital Marketplace Item Prices*) for instant 1-click Studio testing.
- `logo.svg` — Standalone adaptive vector wordmark.

---

## Running Locally

Serve the root folder over `http://localhost` (required for ES modules and Cloudflare Worker CORS origin checks):

```bash
# Python
python -m http.server 8765

# Or Node
npx serve -l 8765 .
```

Then open `http://localhost:8765`.
