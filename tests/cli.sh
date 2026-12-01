#!/bin/sh
# Exercise the isthisyou_id tool. POSIX sh, so Alpine ash can run it.
set -eu

cd "$(dirname "$0")/.."

bin=./isthisyou_id
known=6tlr2hx9-yzisotte-q8asb8b4-qkzu63al

out=$("$bin" decode "$known")
printf '%s\n' "$out" | grep -q 'time 1796054400'
printf '%s\n' "$out" | grep -q 'sid_hash 0x5d558799'

"$bin" verify "$known" iss1 1796054400 >/dev/null

if "$bin" verify "$known" iss1 1796054401 >/dev/null 2>&1; then
	echo "verify accepted the wrong time" >&2
	exit 1
fi

if "$bin" verify "$known" iss1.example.com 1796054400 >/dev/null 2>&1; then
	echo "verify accepted the wrong server id" >&2
	exit 1
fi

if "$bin" decode nope >/dev/null 2>&1; then
	echo "decode accepted a bad name" >&2
	exit 1
fi

if "$bin" gen >/dev/null 2>&1; then
	echo "gen ran without a server id" >&2
	exit 1
fi

if "$bin" gen iss1.example.com not-a-time >/dev/null 2>&1; then
	echo "gen accepted a bad time" >&2
	exit 1
fi

gen=$("$bin" gen iss1.example.com 1796054400)
printf '%s\n' "$gen" | grep -Eq '^[0-9a-z]{8}-[0-9a-z]{8}-[0-9a-z]{8}-[0-9a-z]{8}$'
"$bin" verify "$gen" iss1.example.com 1796054400 >/dev/null

if "$bin" verify "$gen" iss1.example.com 1796054399 >/dev/null 2>&1; then
	echo "generated id matched the wrong time" >&2
	exit 1
fi

# Shape only. The clock value itself is checked in the C tests via an explicit time.
now=$("$bin" gen clock.example.com)
printf '%s\n' "$now" | grep -Eq '^[0-9a-z]{8}-[0-9a-z]{8}-[0-9a-z]{8}-[0-9a-z]{8}$'

echo "cli ok"
