MONUMENT ?= chua-mot-cot
PUBLIC_MODELS_DIR ?= ../public/models/$(MONUMENT)

.PHONY: install lint test clean generate build check vlm-diff sync pipeline

install:
	npm install

lint:
	npx tsc --noEmit

test:
	npm test

clean:
	node -e "require('node:fs').rmSync('work/$(MONUMENT)', { recursive: true, force: true })"

generate:
	npx tsx src/generate.ts --monument $(MONUMENT)

build:
	npx tsx src/build.ts --monument $(MONUMENT)

check:
	npx tsx src/check.ts --monument $(MONUMENT)

vlm-diff:
	npx tsx src/vlm-diff.ts --monument $(MONUMENT)

sync:
	@test -d out/$(MONUMENT)/parts || (echo "Missing out/$(MONUMENT)/parts; run \"make pipeline\" first" >&2; exit 1)
	mkdir -p $(PUBLIC_MODELS_DIR)
	cp out/$(MONUMENT)/parts/*.glb $(PUBLIC_MODELS_DIR)/
	cp out/$(MONUMENT)/blueprints/assembly.svg $(PUBLIC_MODELS_DIR)/blueprint.svg
	@echo "synced $$(ls $(PUBLIC_MODELS_DIR)/*.glb | wc -l | tr -d ' ') GLBs + blueprint.svg to $(PUBLIC_MODELS_DIR)"

pipeline: generate build check
