MONUMENT ?= chua-mot-cot

.PHONY: install lint test clean generate build check vlm-diff pipeline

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

pipeline: generate build check
