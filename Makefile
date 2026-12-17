SHELL := /bin/bash
MONUMENT ?= chua-mot-cot
PORT ?= 3000

.PHONY: install data/collect model/build model/sync texture/eval texture/build texture/sync sculpts/build sculpts/sync verify/all viewer/dev viewer/build

install:
	npm ci
	cd source-scraper && npm ci
	cd model-builder && npm ci
	cd texture-pipeline && npm ci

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

# Block 5: Next.js viewer (viewer-ui) dev server.
viewer/dev:
	npm run dev -- --port $(PORT)

viewer/build:
	npm run build
