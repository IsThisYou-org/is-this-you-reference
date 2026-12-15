# Is this you

Reference code for the Is this you project.

## Parts

- [name/](name/README.md) — the 4×8 request id
- [schema/](schema/README.md) — Signed Object JSON Schemas (draft)
- [qr/](qr/README.md) — a static page that draws JSON from the URL fragment as a QR code

Add a new part as its own directory. A part that builds with `make` goes in the top-level `Makefile` (`SUBDIRS`), and `make test` runs it. `schema/` and `qr/` are checked by their own CI jobs.

The licence is MIT. See [LICENSE](LICENSE).
