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
