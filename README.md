# Ludens Benchmark Showcase

A standalone, schema-driven static benchmark website for comparing LLM models running inside the **Ludens** autonomous agent framework across multiple game/environment **Adapters**.

## Architecture

- **Data producer (`../ludens-minecraft-benchmark`)**: runs evaluations and emits raw `scorecard.json` and `details.json` artifacts.
- **Showcase site (`E:\LudensAgent\benchmark`)**: pure static frontend (Vite + React + TypeScript) reading `public/data/registry.json` and `public/data/adapters/<id>.json`.
- **Zero-code Adapter expansion**: registering a new game/environment Adapter only requires adding its dataset JSON under `public/data/adapters/` and listing it in `public/data/registry.json`.

## Quick start

```bash
npm install
npm run sync:minecraft   # sync runs from ../ludens-minecraft-benchmark/runs
npm run dev              # start local dev server
npm run build            # typecheck + build static dist/ for GitHub Pages / Cloudflare Pages
npm test                 # verify dataset schema and Pareto invariants
```
