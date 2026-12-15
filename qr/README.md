# QR page

A static page that draws a QR code from JSON in the URL fragment. A site embeds it in an iframe. The browser draws the code. The fragment is not sent to a server.

The host name used below is `qr.isthisyou.org`.

## Embed

Serve the page at `https://qr.isthisyou.org/`. Put the JSON after `#`. Percent-encode it with `encodeURIComponent`, so quotes, spaces, and `%` survive.

The JSON may be any value: an object, an array, a string, a number, `true`, `false`, or `null`. The page does not check it against a Signed Object or any other schema.

```html
<iframe
  title="QR code"
  width="280"
  height="280"
  src="https://qr.isthisyou.org/#%7B%22name%22%3A%22Ada%22%7D">
</iframe>
```

That fragment is the JSON `{"name":"Ada"}`.

The iframe needs width and height. The QR code is square and fills the shorter side. It has a quiet zone of four modules, drawn as black modules on white. Changing the fragment draws the code again, and updates the link around it. Resizing the iframe draws it again.

If the iframe is sandboxed, allow scripts (`allow-scripts`) and a tap that leaves the iframe (`allow-top-navigation-by-user-activation`). The page needs JavaScript.

## What the page does

1. It reads the fragment, the part of the URL after `#`.
2. It percent-decodes that text. A `%` that is not a `%HH` escape is kept.
3. It checks that the text is JSON. Any JSON value is accepted.
4. It rejects an unquoted number that is not an integer. The check uses the number's original text, so `9.0` is rejected even though its value is 9. A decimal point or an exponent is rejected anywhere in the JSON, including inside nested arrays and objects, and when the whole value is that number. `9.0`, `9.00`, `9.99`, and `1e2` are rejected. The quoted string `"9.99"` is allowed. An integer written without a decimal point or an exponent, such as `9`, is allowed.
5. It removes spaces, tabs, newlines, and carriage returns that sit outside JSON strings. Spaces inside strings stay. Nothing else changes: key order, integer spelling, escapes, and the other characters stay as they were.
6. It draws that text as the QR payload, at error correction level M.
7. It wraps that QR code in a link, `https://auth.isthisyou.org/#` followed by the same text. The text is the UTF-8 bytes, written with base64url (`-` and `_`, no padding). The link has `target="_top"` and the accessible name "Open in the Is this you app". A tap opens the top-level page, so a phone can hand the same data to the app without scanning its own screen.

The page does not request the link, and it does not send the fragment anywhere. It does not treat the fragment as HTML or as script. When the page shows an error, there is no link.

## Errors

| Fragment | Text on the page |
| --- | --- |
| Missing, or only `#` | The fragment is missing. |
| Not JSON | The fragment is not valid JSON. |
| Unquoted number `9.0` | The JSON has an unquoted fractional number: 9.0 |
| JSON that does not fit in a QR code | The JSON is too long to draw as a QR code. |

The fractional error names the first such number, as it was written. `9.00` stays `9.00`, and `1e2` stays `1e2`.

## Deploy

Copy these files to the document root of `qr.isthisyou.org`:

- `index.html`
- `qr.css`
- `qr.js`
- `jsontext.js`
- `vendor/qrcodegen.js`

There is no build step. Serve the files over HTTPS as static files. Do not send `X-Frame-Options: DENY`, and do not send a `Content-Security-Policy` `frame-ancestors` value that blocks the sites which embed the page.

## Library

QR drawing uses Project Nayuki's QR Code generator.

| | |
| --- | --- |
| Name | QR Code generator library (JavaScript) |
| Version | 1.8.0 |
| Licence | MIT |
| File | `vendor/qrcodegen.js` |

The file is the ES5 build `qrcodegen-v1.8.0-es5.js` from the [v1.8.0 release](https://github.com/nayuki/QR-Code-generator/releases/tag/v1.8.0). The MIT notice is at the top of that file.

## Checks

From the repo root, with Playwright and jsQR available to Node:

```
QR_TEST_MODULES=/path/to/node_modules node qr/test.cjs
```

CI installs those two for the test run. The page itself does not load them. The test opens this page in a browser, reads the QR back from the canvas, checks the link, and checks the error text.
