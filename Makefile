# Reference code lives in subdirectories. Add a new one to SUBDIRS.
CC ?= gcc
SUBDIRS = name

.PHONY: all test clean

all test clean:
	@set -e; for d in $(SUBDIRS); do \
		$(MAKE) -C $$d $@ CC="$(CC)"; \
	done
