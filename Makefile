# Portable to glibc and musl. CC=clang works the same way.
CC ?= gcc
CFLAGS = -Wall -Wextra -Werror -O2

.PHONY: all test clean

all: isthisyou_id

isthisyou_id: isthisyou_id.o main.o
	$(CC) $(CFLAGS) -o $@ isthisyou_id.o main.o

test_isthisyou: isthisyou_id.o test_isthisyou.o
	$(CC) $(CFLAGS) -o $@ isthisyou_id.o test_isthisyou.o

isthisyou_id.o main.o test_isthisyou.o: isthisyou_id.h

test: test_isthisyou isthisyou_id
	./test_isthisyou
	sh tests/cli.sh

clean:
	rm -f isthisyou_id.o main.o test_isthisyou.o isthisyou_id test_isthisyou
