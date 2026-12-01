#ifndef ISTHISYOU_ID_H
#define ISTHISYOU_ID_H

#include <stdint.h>

/*
 * The server id is the key's full DNS name with the first label
 * removed. That first label is the 4x8 id. The rest is the server id.
 *
 * It MUST be lowercase, with no trailing dot.
 * Example: iss1.example.com
 *
 * The org may split the full key name between pubkey and issuer.
 * Join them with a dot, then drop the first label. Both splits
 * below leave the server id iss1.example.com:
 *   pubkey "<id>.iss1" and issuer "example.com"
 *   pubkey "<id>"      and issuer "iss1.example.com"
 *
 * A deeper key name works the same way. The name
 * "<id>.svr1.keys.example.com" has server id svr1.keys.example.com.
 *
 * gen and verify take that server id. The caller removes the first
 * label before the call.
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
 * server_id is the key's full DNS name with the first 4x8 label
 * already removed. Lowercase, no trailing dot.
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
 * server_id is the key's full DNS name with the first 4x8 label
 * already removed.
 * Return -1 otherwise, including when server_id has an uppercase
 * letter or a trailing dot.
 */
int verify(const char *name, const char *server_id, uint32_t expected_start);

#endif
