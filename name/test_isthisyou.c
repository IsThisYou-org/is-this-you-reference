#include "isthisyou_id.h"

#include <stdio.h>
#include <string.h>

static int failed;

#define CHECK(cond) do { \
	if (!(cond)) { \
		fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond); \
		failed++; \
	} \
} while (0)

/* Spec pools. Every generated character must come from the matching one. */
static const char *const spec_pools[4] = {
	"dhlptx048",
	"aeimquy159",
	"bfjnrvz26",
	"cgkosw37",
};

static int
in_pool(int idx, char ch)
{
	const char *pool;
	int n;

	pool = spec_pools[idx];
	for (n = 0; pool[n] != '\0'; n++) {
		if (pool[n] == ch)
			return 1;
	}
	return 0;
}

static void
check_fnv(void)
{
	unsigned char hi[2];

	CHECK(fnv1a32("") == 0x811c9dc5u);
	CHECK(fnv1a32("a") == 0xe40c292cu);
	CHECK(fnv1a32("foobar") == 0xbf9cf968u);
	CHECK(fnv1a32("iss1.example.com") == 0xb26b4656u);
	CHECK(fnv1a32("issuer.example.net") == 0x0f9a9f63u);
	CHECK(fnv1a32("id.example.org") == 0x4d281e4cu);

	/* A trailing dot changes the bytes, so the hash changes too. */
	CHECK(fnv1a32("iss1.example.com") != fnv1a32("iss1.example.com."));

	/* Bytes at and above 128 must be hashed as unsigned char, not sign-extended. */
	hi[0] = 0xff;
	hi[1] = 0;
	CHECK(fnv1a32((const char *)hi) == 0x7a0b824eu);
}

static void
check_pools(void)
{
	static const int lens[4] = { 9, 10, 9, 8 };
	int idx;
	int n;
	int total;

	total = 0;
	for (idx = 0; idx < 4; idx++) {
		n = 0;
		while (spec_pools[idx][n] != '\0') {
			unsigned char c;

			c = (unsigned char)spec_pools[idx][n];
			CHECK((int)(c & 3u) == idx);
			n++;
		}
		CHECK(n == lens[idx]);
		total += n;
	}
	CHECK(total == 36);
}

/* Low two bits must match the time and the server hash, and the pool. */
static void
check_shape(const char *name, const char *server, uint32_t unix_time)
{
	uint32_t mixed;
	uint32_t got_t;
	uint32_t got_sid;
	int i;
	int bit;
	int len;

	len = 0;
	while (name[len] != '\0')
		len++;
	CHECK(len == ISTHISYOU_ID_LEN);
	CHECK(name[ISTHISYOU_ID_LEN] == '\0');

	mixed = fnv1a32(server) ^ unix_time;
	bit = 0;
	for (i = 0; i < ISTHISYOU_ID_LEN; i++) {
		unsigned char c;
		unsigned want;

		if (i == 8 || i == 17 || i == 26) {
			CHECK(name[i] == '-');
			continue;
		}
		c = (unsigned char)name[i];
		want = (((mixed >> bit) & 1u) << 1) | ((unix_time >> bit) & 1u);
		CHECK(((unsigned)c & 3u) == want);
		CHECK(in_pool((int)want, (char)c));
		bit++;
	}
	CHECK(bit == 32);

	CHECK(decode(name, &got_t, &got_sid) == 0);
	CHECK(got_t == unix_time);
	CHECK(got_sid == fnv1a32(server));
	CHECK(verify(name, server, unix_time) == 0);
	CHECK(verify(name, server, unix_time ^ 1u) != 0);
	CHECK(verify(name, "wrong.example", unix_time) != 0);
}

static void
check_known(void)
{
	const char *name = "dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z";
	uint32_t t;
	uint32_t sid;

	CHECK(decode(name, &t, &sid) == 0);
	CHECK(t == 1796054400u);
	CHECK(sid == 0xb26b4656u);
	CHECK(sid == fnv1a32("iss1.example.com"));
	CHECK(verify(name, "iss1.example.com", 1796054400u) == 0);
	CHECK(verify(name, "iss2.example.com", 1796054400u) != 0);
	CHECK(verify(name, "other.example.net", 1796054400u) != 0);
	CHECK(verify(name, "iss1.example.com", 1796054401u) != 0);
	CHECK(verify(name, "iss1.example.com", 0u) != 0);
	CHECK(verify(name, "Iss1.example.com", 1796054400u) != 0);
	CHECK(verify(name, "iss1.Example.com", 1796054400u) != 0);
	CHECK(verify(name, "iss1.example.com.", 1796054400u) != 0);
}

static void
check_round_trip(void)
{
	static const char *servers[] = {
		"iss1.example.com",
		"issuer.example.net",
		"id.example.org",
		"auth.issuer.example.com",
		"my-issuer.example.com",
		"key1.example.org",
		"clock.example.com",
		"svr1.keys.example.com",
	};
	static const uint32_t times[] = {
		0u,
		1u,
		2u,
		0x7fffffffu,
		0x80000000u,
		0xffffffffu,
		1796054400u,
		1700000000u,
	};
	char buf[ISTHISYOU_ID_BUF];
	int s;
	int n;
	int t;

	for (s = 0; s < (int)(sizeof servers / sizeof servers[0]); s++) {
		for (t = 0; t < (int)(sizeof times / sizeof times[0]); t++) {
			generate(servers[s], times[t], buf);
			check_shape(buf, servers[s], times[t]);
		}
		for (n = 0; n < 24; n++) {
			uint32_t unix_time;

			/* Scattered times, so high bits move as well as low bits. */
			unix_time = (uint32_t)(n + 1) * 2654435761u;
			unix_time ^= (uint32_t)s * 0x9e3779b9u;
			generate(servers[s], unix_time, buf);
			check_shape(buf, servers[s], unix_time);
		}
	}

	/* Same inputs must still be free to pick different lookalikes. */
	{
		char again[ISTHISYOU_ID_BUF];

		generate("iss1.example.com", 1796054400u, buf);
		generate("iss1.example.com", 1796054400u, again);
		CHECK(strcmp(buf, again) != 0);
		check_shape(buf, "iss1.example.com", 1796054400u);
		check_shape(again, "iss1.example.com", 1796054400u);
	}
}

static void
check_reject(void)
{
	static const char *bad[] = {
		"",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7zz",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z-extra",
		"dnrhrpr7kbqkcpr7eng1pffx7atwre7zxxx",
		"dnrhrpr-7kbqkcpr7-eng1pffx-7atwre7z",
		"dnrhrpr7--bqkcpr7-eng1pffx-7atwre7z",
		"dnrhrpr7_kbqkcpr7-eng1pffx-7atwre7z",
		"DNRHRPR7-kbqkcpr7-eng1pffx-7atwre7z",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7Z",
		"dnrhrpr7-KbqkcPr7-eng1pffx-7atwre7z",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7!",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atw_e7z",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7 ",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atwre.z",
		"-----------------------------------",
		"dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z\n",
	};
	uint32_t t;
	uint32_t sid;
	int i;
	int nbad;

	nbad = (int)(sizeof bad / sizeof bad[0]);
	for (i = 0; i < nbad; i++) {
		CHECK(decode(bad[i], &t, &sid) != 0);
		CHECK(verify(bad[i], "iss1.example.com", 1796054400u) != 0);
	}
	CHECK(decode(NULL, &t, &sid) != 0);
	CHECK(verify(NULL, "iss1.example.com", 1796054400u) != 0);
	CHECK(verify("dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z", NULL, 1796054400u) != 0);
}

/* Draw enough ids that every alphabet character shows up at least once. */
static void
check_coverage(void)
{
	static const char *servers[] = {
		"iss1.example.com",
		"issuer.example.net",
		"id.example.org",
		"key1.example.org",
	};
	const char *alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
	int seen[128];
	char buf[ISTHISYOU_ID_BUF];
	int s;
	int i;
	int n;
	int missing;

	for (i = 0; i < 128; i++)
		seen[i] = 0;
	for (s = 0; s < (int)(sizeof servers / sizeof servers[0]); s++) {
		for (n = 0; n < 64; n++) {
			generate(servers[s], (uint32_t)n * 0x01010101u, buf);
			for (i = 0; buf[i] != '\0'; i++) {
				unsigned char c;

				c = (unsigned char)buf[i];
				if (c < 128)
					seen[c] = 1;
			}
		}
	}
	missing = 0;
	for (i = 0; alphabet[i] != '\0'; i++) {
		unsigned char c;

		c = (unsigned char)alphabet[i];
		if (!seen[c]) {
			fprintf(stderr, "FAIL missing character %c\n", alphabet[i]);
			missing++;
		}
	}
	CHECK(missing == 0);
}

/*
 * testdata/vectors.txt holds request ids made by this tool.
 * The server id in each row is a full issuer hostname.
 */
static void
check_vectors(void)
{
	FILE *fp;
	char line[512];
	int rows;

	fp = fopen("testdata/vectors.txt", "r");
	if (fp == NULL) {
		fprintf(stderr, "FAIL cannot open testdata/vectors.txt\n");
		failed++;
		return;
	}
	rows = 0;
	while (fgets(line, (int)sizeof line, fp) != NULL) {
		char server[256];
		char name[64];
		unsigned long unix_time;
		uint32_t got_t;
		uint32_t got_sid;

		if (line[0] == '#' || line[0] == '\n' || line[0] == '\0')
			continue;
		if (sscanf(line, "%255s %lu %63s", server, &unix_time, name) != 3) {
			fprintf(stderr, "FAIL bad vector line: %s", line);
			failed++;
			continue;
		}
		CHECK(unix_time <= 4294967295ul);
		CHECK(decode(name, &got_t, &got_sid) == 0);
		CHECK(got_t == (uint32_t)unix_time);
		CHECK(got_sid == fnv1a32(server));
		CHECK(strchr(server, '.') != NULL);
		check_shape(name, server, (uint32_t)unix_time);
		rows++;
	}
	fclose(fp);
	CHECK(rows >= 4);
}

/*
 * A deeper key name <id>.svr1.keys.example.com has server id
 * svr1.keys.example.com. gen and verify take that server id.
 */
static void
check_deeper_server_id(void)
{
	const char *server = "svr1.keys.example.com";
	const char *known = "dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z";
	char buf[ISTHISYOU_ID_BUF];

	generate(server, 1700000000u, buf);
	check_shape(buf, server, 1700000000u);
	CHECK(fnv1a32(server) != fnv1a32("iss1.example.com"));
	CHECK(verify(buf, "iss1.example.com", 1700000000u) != 0);
	CHECK(verify(known, server, 1796054400u) != 0);
	CHECK(verify(known, "iss1.example.com", 1796054400u) == 0);
}

int
main(void)
{
	check_fnv();
	check_pools();
	check_known();
	check_round_trip();
	check_deeper_server_id();
	check_reject();
	check_coverage();
	check_vectors();
	if (failed != 0) {
		fprintf(stderr, "%d check(s) failed\n", failed);
		return 1;
	}
	printf("all tests passed\n");
	return 0;
}
