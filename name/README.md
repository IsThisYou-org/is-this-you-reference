# Is this you

Reference code for a 4×8 request id.

The id carries two things:

- a Unix time
- a hash of the server id

## Server id

The server id is the key's full DNS name with the first label removed.

The first label is the 4×8 id.
The labels after it are the server id.

The server id MUST be lowercase, with no trailing dot.

`gen` and `verify` take that server id.
The caller removes the first label before the call.

Example. The key name is:

```
dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z.iss1.example.com
```

The server id is `iss1.example.com`.

The org can split the full name between `pubkey` and `issuer`.
Join the two with a dot. Then drop the first label.
Both rows below give the same server id.

| pubkey | issuer | server id |
| --- | --- | --- |
| `<id>.iss1` | `example.com` | `iss1.example.com` |
| `<id>` | `iss1.example.com` | `iss1.example.com` |

A deeper key name has the same shape.

`<id>.svr1.keys.example.com`

The server id is `svr1.keys.example.com`.

`gen` and `verify` reject uppercase letters and a trailing dot.

## Shape

35 characters. Four blocks of 8. A hyphen between blocks.

```
dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z
```

Each block uses `0-9` and `a-z` only.

## Bits

Ignore the hyphens. Read the 32 characters from the left.
Call that place `i`. `i` runs from 0 to 31.

The lowest two bits of the character code hold the data.
The other bits only choose which lookalike to print.

| Bit | Holds |
| --- | --- |
| 0 | Bit `i` of the Unix time `t` |
| 1 | Bit `i` of `FNV-1a-32(server id) XOR t` |

Bit 0 of `t` sits in the leftmost character.

`t` is an unsigned 32-bit Unix time.

`FNV-1a-32` hashes the hostname bytes.
Offset basis `2166136261`. Prime `16777619`.
Each byte is an unsigned char.

## Pools

The two data bits pick a pool.
One character is taken from that pool, with equal chance for each.

| Bits | Pool | Count |
| --- | --- | --- |
| `00` | `dhlptx048` | 9 |
| `01` | `aeimquy159` | 10 |
| `10` | `bfjnrvz26` | 9 |
| `11` | `cgkosw37` | 8 |

The draw uses `getrandom()`. Values that would bias a short pool are discarded and drawn again.

## Tool

From this directory, or from the repo root:

```
make
make test
```

```
isthisyou_id gen <server_id> [unix_time]
isthisyou_id decode <name>
isthisyou_id verify <name> <server_id> <start>
```

`gen` uses the current time when `unix_time` is left out.

Exit `0` means ok. Exit `1` means not ok.

```
isthisyou_id decode dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z
```

That prints time `1796054400` and hash `0xb26b4656`.
The hash is `FNV-1a-32` of `iss1.example.com`.

## Library

See `isthisyou_id.h`.

- `fnv1a32(server_id)`
- `generate(server_id, unix_time, out_buf)`
- `decode(name, &time, &sid_hash)` returns `0` on a valid id
- `verify(name, server_id, expected_start)` returns `0` only on a full match. `server_id` is the key name with the first label already removed.

`out_buf` needs 36 bytes. That is 35 characters and a trailing NUL.
