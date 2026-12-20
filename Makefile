PYTHON ?= /usr/bin/python3
.PHONY: test app verify release

test:
	cd WPSAddon && node --test tests/*.test.cjs
	$(PYTHON) -IBS WPSAddon/tests/setup_test.py

app:
	$(PYTHON) -B tools/build.py

verify: app
	$(PYTHON) -B tools/verify.py

release: app
	$(PYTHON) -B tools/package.py

.PHONY: standalone standalone-test standalone-office-test standalone-release
standalone:
	$(PYTHON) -B tools/standalone.py build

standalone-test: standalone
	$(PYTHON) -B tools/standalone.py test

standalone-office-test: standalone
	$(PYTHON) -B tools/standalone.py test --office

standalone-release: standalone-test
	$(PYTHON) -B tools/standalone.py package
