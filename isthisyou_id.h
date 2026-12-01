#ifndef ISTHISYOU_ID_H
#define ISTHISYOU_ID_H

#include <stdint.h>

/*
 * server_id MUST be the server's full DNS hostname, lowercase,
 * with no trailing dot. Example: iss1.example.com
 *
 * A short label such as "key1" can be used by two orgs at once.
 * The full hostname keeps those servers apart.
 *
 * verify returns -1 when server_id has an uppercase letter or a
 * trailing dot. The gen command does the same.
 */

/* Printed form is 35 characters. Callers pass a 36-byte buffer. */
#define ISTHISYOU_ID_LEN 35
#define ISTHISYOU_ID_BUF 36

/*
 * FNV-1a, 32-bit, over the bytes of a C string.
 * Each byte is hashed as an unsigned char.
 * Offset basis 2166136261. Prime 16777619.
 */
uint32_t fnv1a32(const char *s);

/*
 * Build a request id for server_id at unix_time.
 * server_id MUST be the full DNS hostname, lowercase, no trailing dot.
 * out_buf must hold ISTHISYOU_ID_BUF bytes. The result is NUL-terminated.
 * Aborts if the CSPRNG cannot supply a byte.
 */
void generate(const char *server_id, uint32_t unix_time, char *out_buf);

/*
 * Check the printed form. On success write the Unix time and the
 * recovered FNV-1a-32(server id), and return 0. Return -1 if the
 * string is not a request id. Outputs are left alone on failure.
 */
int decode(const char *name, uint32_t *time_out, uint32_t *sid_hash_out);

/*
 * Return 0 only when name is a valid request id, its time is
 * expected_start, and its recovered hash equals fnv1a32(server_id).
 * Return -1 otherwise, including when server_id has an uppercase
 * letter or a trailing dot.
 */
int verify(const char *name, const char *server_id, uint32_t expected_start);

#endif
