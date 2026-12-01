#include "isthisyou_id.h"

#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static void
usage(void)
{
	fprintf(stderr,
	    "usage:\n"
	    "  isthisyou_id gen <server_id> [unix_time]\n"
	    "  isthisyou_id decode <name>\n"
	    "  isthisyou_id verify <name> <server_id> <start>\n"
	    "\n"
	    "server_id is the key's full DNS name with the first 4x8 label removed.\n"
	    "Lowercase, no trailing dot. Example: iss1.example.com\n");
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

/* Decimal unsigned 32-bit value. Rejects junk and values past 2^32-1. */
static int
parse_u32(const char *s, uint32_t *out)
{
	unsigned long v;
	char *end;

	if (s == NULL || s[0] < '0' || s[0] > '9')
		return -1;
	errno = 0;
	v = strtoul(s, &end, 10);
	if (errno != 0 || end == s || *end != '\0')
		return -1;
	if (v > 4294967295ul)
		return -1;
	*out = (uint32_t)v;
	return 0;
}

static int
cmd_gen(int argc, char **argv)
{
	uint32_t unix_time;
	char buf[ISTHISYOU_ID_BUF];

	if (argc != 3 && argc != 4) {
		usage();
		return 1;
	}
	if (bad_server_id(argv[2])) {
		fprintf(stderr, "bad server_id\n");
		return 1;
	}
	if (argc == 3) {
		time_t now;

		now = time(NULL);
		if (now < 0) {
			fprintf(stderr, "time unavailable\n");
			return 1;
		}
		unix_time = (uint32_t)now;
	} else if (parse_u32(argv[3], &unix_time) != 0) {
		fprintf(stderr, "bad unix_time\n");
		return 1;
	}
	generate(argv[2], unix_time, buf);
	printf("%s\n", buf);
	return 0;
}

static int
cmd_decode(int argc, char **argv)
{
	uint32_t t;
	uint32_t sid;

	if (argc != 3) {
		usage();
		return 1;
	}
	if (decode(argv[2], &t, &sid) != 0) {
		fprintf(stderr, "invalid\n");
		return 1;
	}
	printf("time %lu\n", (unsigned long)t);
	printf("sid_hash 0x%08lx\n", (unsigned long)sid);
	return 0;
}

static int
cmd_verify(int argc, char **argv)
{
	uint32_t start;

	if (argc != 5) {
		usage();
		return 1;
	}
	if (parse_u32(argv[4], &start) != 0) {
		fprintf(stderr, "bad start\n");
		return 1;
	}
	if (verify(argv[2], argv[3], start) != 0) {
		fprintf(stderr, "fail\n");
		return 1;
	}
	printf("ok\n");
	return 0;
}

int
main(int argc, char **argv)
{
	if (argc < 2) {
		usage();
		return 1;
	}
	if (strcmp(argv[1], "gen") == 0)
		return cmd_gen(argc, argv);
	if (strcmp(argv[1], "decode") == 0)
		return cmd_decode(argc, argv);
	if (strcmp(argv[1], "verify") == 0)
		return cmd_verify(argc, argv);
	usage();
	return 1;
}
