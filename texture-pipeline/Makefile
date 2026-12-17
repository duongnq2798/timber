MONUMENT ?= chua-mot-cot

.PHONY: install lint test clean fetch calibrate pack eval vlm-eval sync pipeline

install:
	npm install

lint:
	npx tsc --noEmit

test:
	npm test

clean:
	node -e "const fs = require('node:fs'); fs.rmSync('work/$(MONUMENT)', { recursive: true, force: true }); fs.rmSync('out/$(MONUMENT)', { recursive: true, force: true })"

fetch:
	npx tsx src/fetch-cc0.ts --monument $(MONUMENT)

calibrate:
	npx tsx src/calibrate.ts --monument $(MONUMENT)

pack:
	npx tsx src/pack.ts --monument $(MONUMENT)

eval:
	npx tsx src/eval.ts --monument $(MONUMENT)

vlm-eval:
	npx tsx src/vlm-eval.ts --monument $(MONUMENT)

sync:
	npx tsx src/sync.ts --monument $(MONUMENT)

pipeline: fetch calibrate pack eval
