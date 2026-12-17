MONUMENT ?= chua-mot-cot
SCULPT_MAX_BYTES ?= 512000

.PHONY: install lint test clean ref-crops fetch calibrate pack eval vlm-eval sync pipeline sculpts sculpts-sync

install:
	npm install

lint:
	npx tsc --noEmit

test:
	npm test

clean:
	node -e "const fs = require('node:fs'); fs.rmSync('work/$(MONUMENT)', { recursive: true, force: true }); fs.rmSync('out/$(MONUMENT)', { recursive: true, force: true })"

ref-crops:
	npx tsx scripts/crop-refs.ts --monument $(MONUMENT)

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

pipeline: ref-crops fetch calibrate pack eval

sculpts:
	npx tsx src/normalize-sculpt.ts --monument $(MONUMENT)

sculpts-sync:
	@for name in ridgeOrnament.glb dauDao.glb; do \
		file="out/$(MONUMENT)/sculpts/$$name"; \
		if [ ! -f "$$file" ]; then \
			echo "missing $$file; run 'make sculpts' first" >&2; exit 1; \
		fi; \
		size=$$(wc -c < "$$file" | tr -d ' '); \
		if [ "$$size" -gt "$(SCULPT_MAX_BYTES)" ]; then \
			echo "$$file is $$size bytes (> $(SCULPT_MAX_BYTES)); refusing to sync" >&2; exit 1; \
		fi; \
	done
	@test -f out/$(MONUMENT)/sculpt-report.json || { \
		echo "missing out/$(MONUMENT)/sculpt-report.json; run 'make sculpts' first" >&2; exit 1; }
	mkdir -p ../public/models/$(MONUMENT)/heritage
	cp out/$(MONUMENT)/sculpts/ridgeOrnament.glb out/$(MONUMENT)/sculpts/dauDao.glb ../public/models/$(MONUMENT)/heritage/
	@echo "synced ridgeOrnament.glb + dauDao.glb -> ../public/models/$(MONUMENT)/heritage"
