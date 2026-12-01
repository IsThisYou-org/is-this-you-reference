/*
 * "Is this you" request id.
 *
 * Thirty-two alphabet characters, printed as four groups of eight
 * with a hyphen between groups.
 *
 * Walk the characters left to right. Skip hyphens. At place i
 * (i = 0..31, leftmost is 0):
 *
 *   ASCII bit 0 = bit i of the unsigned 32-bit Unix time t
 *   ASCII bit 1 = bit i of (FNV-1a-32(server id) XOR t)
 *
 * The low bit of t sits in the leftmost character.
 * The other bits of the character are chosen from a fixed pool.
 *
 * The server id is the key's full DNS name with the first label
 * removed. Lowercase, no trailing dot. Example: iss1.example.com
 * gen and verify take that server id, not the full key name.
 */

#define _DEFAULT_SOURCE

#include "isthisyou_id.h"

#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/types.h>
#include <sys/random.h>

/*
 * Pools, selected by the low two ASCII bits.
 *   00  dhlptx048   (9)
 *   01  aeimquy159  (10)
 *   10  bfjnrvz26   (9)
 *   11  cgkosw37    (8)
 *
 * idx = (sid_bit << 1) | time_bit
 */
static const char *const pools[4] = {
	"dhlptx048",
	"aeimquy159",
	"bfjnrvz26",
	"cgkosw37",
};

uint32_t
fnv1a32(const char *s)
{
	const unsigned char *p;
	uint32_t h;

	/* Offset basis. The empty string hashes to this value. */
	h = 2166136261u;
	p = (const unsigned char *)s;
	while (*p != '\0') {
		h ^= *p;
		/* Unsigned 32-bit wrap is part of FNV-1a. */
		h *= 16777619u;
		p++;
	}
	return h;
}

/* One byte from the kernel CSPRNG. Retry if a signal interrupts us. */
static unsigned char
random_byte(void)
{
	unsigned char b;
	ssize_t n;

	for (;;) {
		n = getrandom(&b, 1, 0);
		if (n == 1)
			return b;
		if (n < 0 && errno == EINTR)
			continue;
		fprintf(stderr, "getrandom failed\n");
		fflush(stderr);
		abort();
	}
}

/*
 * Uniform index in 0 .. len-1.
 * A raw modulo would favour small indexes when 256 is not a multiple
 * of len. Draw again for the leftover values at the top of the byte.
 */
static int
random_index(int len)
{
	unsigned limit;
	unsigned char b;

	limit = 256u - (256u % (unsigned)len);
	for (;;) {
		b = random_byte();
		if ((unsigned)b < limit)
			return (int)((unsigned)b % (unsigned)len);
	}
}

static char
pick_from_pool(int idx)
{
	const char *pool;
	int len;

	pool = pools[idx];
	len = 0;
	while (pool[len] != '\0')
		len++;
	return pool[random_index(len)];
}

void
generate(const char *server_id, uint32_t unix_time, char *out_buf)
{
	uint32_t mixed;
	int i;
	int pos;

	mixed = fnv1a32(server_id) ^ unix_time;
	pos = 0;
	for (i = 0; i < 32; i++) {
		unsigned time_bit;
		unsigned sid_bit;
		int idx;

		if (i > 0 && (i % 8) == 0)
			out_buf[pos++] = '-';
		time_bit = (unix_time >> i) & 1u;
		sid_bit = (mixed >> i) & 1u;
		idx = (int)((sid_bit << 1) | time_bit);
		out_buf[pos++] = pick_from_pool(idx);
	}
	out_buf[pos] = '\0';
}

static int
is_alphabet(unsigned char c)
{
	if (c >= '0' && c <= '9')
		return 1;
	if (c >= 'a' && c <= 'z')
		return 1;
	return 0;
}

int
decode(const char *name, uint32_t *time_out, uint32_t *sid_hash_out)
{
	uint32_t t;
	uint32_t mixed;
	int i;
	int n;
	int bit;

	if (name == NULL)
		return -1;

	n = 0;
	while (name[n] != '\0')
		n++;
	if (n != ISTHISYOU_ID_LEN)
		return -1;
	if (name[8] != '-' || name[17] != '-' || name[26] != '-')
		return -1;

	t = 0;
	mixed = 0;
	bit = 0;
	for (i = 0; i < ISTHISYOU_ID_LEN; i++) {
		unsigned char c;
		unsigned bits;

		if (i == 8 || i == 17 || i == 26)
			continue;
		c = (unsigned char)name[i];
		if (!is_alphabet(c))
			return -1;
		bits = (unsigned)c & 3u;
		t |= (uint32_t)(bits & 1u) << bit;
		mixed |= (uint32_t)((bits >> 1) & 1u) << bit;
		bit++;
	}

	*time_out = t;
	*sid_hash_out = mixed ^ t;
	return 0;
}

/* Uppercase or a trailing dot is not a hostname we will accept. */
static int
bad_server_id(const char *s)
{
	int n;

	if (s == NULL)
		return 1;
	n = 0;
	while (s[n] != '\0') {
		unsigned char c;

		c = (unsigned char)s[n];
		if (c >= 'A' && c <= 'Z')
			return 1;
		n++;
	}
	if (n > 0 && s[n - 1] == '.')
		return 1;
	return 0;
}

int
verify(const char *name, const char *server_id, uint32_t expected_start)
{
	uint32_t t;
	uint32_t sid;

	if (bad_server_id(server_id))
		return -1;
	if (decode(name, &t, &sid) != 0)
		return -1;
	if (t != expected_start)
		return -1;
	if (sid != fnv1a32(server_id))
		return -1;
	return 0;
}
