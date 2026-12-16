MONUMENT ?= chua-mot-cot

.PHONY: install test lint clean crawl clean-text extract-sample extract validate report pipeline

install:
	npm install

test:
	npm test

lint:
	npx tsc --noEmit

clean:
	rm -rf work/$(MONUMENT)

crawl:
	npx tsx src/crawl.ts --monument $(MONUMENT)

clean-text:
	npx tsx src/clean.ts --monument $(MONUMENT)

extract-sample:
	npx tsx src/extract.ts --monument $(MONUMENT) --sample 3

extract:
	npx tsx src/extract.ts --monument $(MONUMENT)

validate:
	npx tsx src/validate.ts --monument $(MONUMENT)

report:
	npx tsx src/report.ts --monument $(MONUMENT)

pipeline: crawl clean-text extract validate
