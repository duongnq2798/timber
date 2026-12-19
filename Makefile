SHELL := /bin/bash
MONUMENT ?= chua-mot-cot
PORT ?= 3000
RESEARCH_MODE ?= auto

.PHONY: install data/collect model/build model/sync texture/eval texture/build texture/sync \
	sculpts/build sculpts/sync sculpts/balance sculpts/dry-run sculpts/generate \
	monument/build monument/init monument/research monument/auto monument/auto-dry-run \
	monument/detail monument/detail/dry-run \
	monument/vlm-review monument/vlm-review/dry-run orchestrator/verify-sentry \
	verify/all viewer/dev viewer/build

install:
	npm ci
	cd source-scraper && npm ci
	cd model-builder && npm ci
	cd texture-pipeline && npm ci
	cd orchestrator && npm ci

# Block 1: source-scraper -> data/*.json (extract needs NEXUS_API_KEY).
data/collect:
	cd source-scraper && npm run crawl -- --monument $(MONUMENT) && npm run clean-text -- --monument $(MONUMENT) && npm run extract -- --monument $(MONUMENT) && npm run validate -- --monument $(MONUMENT) && npm run report -- --monument $(MONUMENT)

# Block 3: data -> 13 Sculta GLBs + previews/blueprint/lint report -> public/models.
model/build:
	cd model-builder && $(MAKE) pipeline sync MONUMENT=$(MONUMENT)

model/sync:
	cd model-builder && $(MAKE) sync MONUMENT=$(MONUMENT)

# Block 4: texture-pipeline 6-gate quantitative PBR eval (needs packed maps).
texture/eval:
	cd texture-pipeline && $(MAKE) eval MONUMENT=$(MONUMENT)

# Block 4: ref-crops -> fetch -> calibrate -> pack -> eval, then sync to public/textures.
texture/build:
	cd texture-pipeline && $(MAKE) pipeline sync MONUMENT=$(MONUMENT)

texture/sync:
	cd texture-pipeline && $(MAKE) sync MONUMENT=$(MONUMENT)

# Block 4: normalize Meshy sculpts and sync the heritage GLBs to public/models.
sculpts/build:
	cd texture-pipeline && $(MAKE) sculpts sculpts-sync MONUMENT=$(MONUMENT)

sculpts/sync:
	cd texture-pipeline && $(MAKE) sculpts-sync MONUMENT=$(MONUMENT)

# Block 4: Meshy API sculpt automation (balance is free; dry-run calls no API).
sculpts/balance:
	cd texture-pipeline && npx tsx src/meshy-sculpts.ts --balance

sculpts/dry-run:
	cd texture-pipeline && npx tsx src/meshy-sculpts.ts --monument $(MONUMENT) --dry-run

sculpts/generate:
	cd texture-pipeline && npx tsx src/meshy-sculpts.ts --monument $(MONUMENT)
	$(MAKE) sculpts/build MONUMENT=$(MONUMENT)

# Blocks 3-4: full model + texture + sculpt pipeline for one monument.
monument/build:
	$(MAKE) model/build MONUMENT=$(MONUMENT)
	$(MAKE) texture/build MONUMENT=$(MONUMENT)
	$(MAKE) sculpts/build MONUMENT=$(MONUMENT)

# Scaffold a new monument (data + SOURCES templates, never overwrites).
monument/init:
	node scripts/new-monument.mjs $(MONUMENT)

# v3.1 Stage 0: research only (plan, Wikipedia/Wikimedia discovery, extract, judge, 7-gate eval).
monument/research:
	cd orchestrator && npx tsx src/cli.ts --monument $(MONUMENT) --research-only --research-mode $(RESEARCH_MODE)

# v3.0 orchestrator: run every stage for one monument in a sandbox (Meshy needs --approve-meshy).
monument/auto:
	cd orchestrator && npx tsx src/cli.ts --monument $(MONUMENT)

# v3.0 orchestrator dry run: plans every stage, calls no paid API.
monument/auto-dry-run:
	cd orchestrator && npx tsx src/cli.ts --monument $(MONUMENT) --dry-run

# Replay a reviewed local capture set through the same research and CAD gates.
.PHONY: monument/component-scan monument/evidence monument/rebuild monument/review monument/check-all
monument/evidence:
	cd orchestrator && npx tsx src/verify-monument.ts research $(MONUMENT)

monument/rebuild: monument/evidence
	$(MAKE) model/build MONUMENT=$(MONUMENT)
	cd orchestrator && npx tsx src/verify-monument.ts cad $(MONUMENT)
	node scripts/bake-$(MONUMENT)-materials.mjs
	cd model-builder && npx tsx src/$(MONUMENT)/build-heritage.ts
	cd orchestrator && npx tsx src/verify-monument.ts digest $(MONUMENT)

monument/component-scan:
	cd orchestrator && npx tsx src/detail/scan.ts $(MONUMENT)

monument/review:
	cd orchestrator && npx tsx src/verify-monument.ts all $(MONUMENT)

monument/check-all:
	cd orchestrator && npx tsx src/verify-monument.ts all

# v5.0 Stage 3.5: deterministic silhouette gate ($0, <1 s; no API key).
monument/silhouette-gate:
	cd orchestrator && npx tsx src/cli.ts silhouette $(MONUMENT)

# v4.3 Stage 6.5: Nano Banana 3 modular reliefs + PBR bake (needs GEMINI_API_KEY; budget-gated).
monument/detail:
	cd orchestrator && npx tsx src/cli.ts detail $(MONUMENT)

# v4.3 Stage 6.5 dry run: plans Nano Banana 3 calls and cost without calling any API.
monument/detail/dry-run:
	cd orchestrator && npx tsx src/cli.ts detail $(MONUMENT) --dry-run

# v4.4 Stage 8: live Fireworks Nexus VLM vision review (NEXUS_API_KEY; no Gemini key).
monument/vlm-review:
	cd orchestrator && npx tsx src/cli.ts vlm-review $(MONUMENT) --strict-views --out ../data/research/$(MONUMENT)/vlm-report.json

# v4.4 Stage 8 dry run: lists discovered GPU renders and references with 0 API calls.
monument/vlm-review/dry-run:
	cd orchestrator && npx tsx src/cli.ts vlm-review $(MONUMENT) --dry-run

# v3.0 orchestrator: send one sample agent trace and one verification error to Sentry.
orchestrator/verify-sentry:
	cd orchestrator && npx tsx src/cli.ts --verify-sentry

# Blocks 2-5: every check in one target (lint, types, unit, build, e2e, scraper, builder).
verify/all:
	npm run lint
	npm run typecheck
	npm test
	npm run build
	npm run test:e2e
	cd source-scraper && npm run lint && npm test
	cd model-builder && npm run lint && npm test
	cd texture-pipeline && npm run lint && npm test
	cd orchestrator && npm run lint && npm test

# Block 5: Next.js viewer (viewer-ui) dev server.
viewer/dev:
	npm run dev -- --port $(PORT)

viewer/build:
	npm run build
