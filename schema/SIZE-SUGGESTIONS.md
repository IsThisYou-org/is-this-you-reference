# Possible size savings (suggestions only; the agreed formats are unchanged)

1. `start` repeats the time already encoded in the 4x8 `pubkey`. Verifiers must check the two match.
2. `alg` is fixed to `ES384`, so it adds about 14 bytes and tells the reader nothing. It can simply be omitted (the schema allows that).
3. `sig` is now agreed as ES384 standard base64: 128 characters (no padding at this length), against 86 for ES256 as unpadded base64url. Suggestion only; the agreed format is unchanged.
4. The 4x8 ids are 35 characters each (3 hyphens). `pubkey` carries the same 32-bit time as `start`.
5. An attestation embeds the whole certificate. Its `issuer`, `api`, `pubkey`, `domain` and `until` are all repeated, and the attestation's own `issuer` equals the cert's `payload.domain`.
6. `payload.qry` echoes the challenge payload the site already holds.
7. `expiry` is a 10-digit Unix time in seconds. A lifetime relative to `start` would be shorter, and for pre-registration certs `expiry` equals `until`.
8. Age types are long strings (`age_18-20`). `permit: ["*"]` is a list for one character.
9. `color` and `label` are display text signed into every cert.
10. In info requests, LDAP attribute names are long (`telephoneNumber`), and `terms` is a full URL.
11. Objects go into a URL fragment as base64url of JSON, which adds about a third. `sig` is base64 text inside JSON that is then base64 encoded again, so it is encoded twice.
12. `payload.api` could be omitted when it equals the issuer's default host.
