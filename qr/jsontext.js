"use strict";

/*
 * Read an unpadded base64url fragment and turn it into the QR payload.
 *
 * Padding is not accepted. Unused bits in the last character must be zero.
 * The decoded bytes must be UTF-8. If that text is JSON, insignificant
 * whitespace outside strings is removed and an unquoted number must be an
 * integer in the original text. The parsed value is not written back out.
 * Text that is not JSON is drawn exactly as decoded.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.qrjson = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var messages = {
    missing: "The fragment is missing",
    badEncoding: "The fragment is not valid unpadded base64url",
    notUtf8: "The fragment is not valid UTF-8",
    tooLong: "The fragment is too long to draw as a QR code",
    library: "The QR code library did not load",
    undrawable: "The fragment could not be drawn as a QR code",
  };

  function fractionalMessage(token) {
    return "The fragment has an unquoted fractional number: " + token;
  }

  function base64UrlValue(c) {
    if (c >= "A" && c <= "Z") {
      return c.charCodeAt(0) - 65;
    }
    if (c >= "a" && c <= "z") {
      return c.charCodeAt(0) - 71;
    }
    if (c >= "0" && c <= "9") {
      return c.charCodeAt(0) + 4;
    }
    if (c === "-") {
      return 62;
    }
    if (c === "_") {
      return 63;
    }
    return -1;
  }

  // Bytes, or null when raw is not canonical unpadded base64url.
  function decodeBase64Url(raw) {
    var i;
    var c;
    var pad;
    var standard;
    var binary;
    var bytes;

    if (raw.length === 0 || raw.length % 4 === 1) {
      return null;
    }
    for (i = 0; i < raw.length; i++) {
      c = base64UrlValue(raw.charAt(i));
      if (c < 0) {
        return null;
      }
    }
    // Unused bits in the last character must be zero.
    c = base64UrlValue(raw.charAt(raw.length - 1));
    if (raw.length % 4 === 2 && (c & 0x0f) !== 0) {
      return null;
    }
    if (raw.length % 4 === 3 && (c & 0x03) !== 0) {
      return null;
    }
    pad = (4 - (raw.length % 4)) % 4;
    standard = raw.replace(/-/g, "+").replace(/_/g, "/") + "====".slice(0, pad);
    try {
      binary = atob(standard);
    } catch (e) {
      return null;
    }
    bytes = new Uint8Array(binary.length);
    for (i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function utf8ToString(bytes) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (e) {
      return null;
    }
  }

  function isDigit(c) {
    return c >= "0" && c <= "9";
  }

  // The first unquoted number token that contains "." or an exponent, or null.
  function fractionalNumber(text) {
    var inString = false;
    var escape = false;
    var i;
    var c;
    var start;
    var token;

    for (i = 0; i < text.length; i++) {
      c = text.charAt(i);
      if (inString) {
        if (escape) {
          escape = false;
        } else if (c === "\\") {
          escape = true;
        } else if (c === '"') {
          inString = false;
        }
        continue;
      }
      if (c === '"') {
        inString = true;
        continue;
      }
      if (c !== "-" && !isDigit(c)) {
        continue;
      }
      start = i;
      if (c === "-") {
        i++;
      }
      while (i < text.length && isDigit(text.charAt(i))) {
        i++;
      }
      if (i < text.length && text.charAt(i) === ".") {
        i++;
        while (i < text.length && isDigit(text.charAt(i))) {
          i++;
        }
        if (i < text.length && (text.charAt(i) === "e" || text.charAt(i) === "E")) {
          i++;
          if (i < text.length && (text.charAt(i) === "+" || text.charAt(i) === "-")) {
            i++;
          }
          while (i < text.length && isDigit(text.charAt(i))) {
            i++;
          }
        }
        token = text.slice(start, i);
        return token;
      }
      if (i < text.length && (text.charAt(i) === "e" || text.charAt(i) === "E")) {
        i++;
        if (i < text.length && (text.charAt(i) === "+" || text.charAt(i) === "-")) {
          i++;
        }
        while (i < text.length && isDigit(text.charAt(i))) {
          i++;
        }
        token = text.slice(start, i);
        return token;
      }
      // The for-loop increments i. Step back so the next character is seen.
      i--;
    }
    return null;
  }

  // Drop space, tab, newline, and carriage return outside JSON strings.
  function stripInsignificantWhitespace(text) {
    var out = "";
    var inString = false;
    var escape = false;
    var i;
    var c;

    for (i = 0; i < text.length; i++) {
      c = text.charAt(i);
      if (inString) {
        out += c;
        if (escape) {
          escape = false;
        } else if (c === "\\") {
          escape = true;
        } else if (c === '"') {
          inString = false;
        }
        continue;
      }
      if (c === '"') {
        inString = true;
        out += c;
        continue;
      }
      if (c === " " || c === "\t" || c === "\n" || c === "\r") {
        continue;
      }
      out += c;
    }
    return out;
  }

  // UTF-8 bytes of text, as base64url with no padding.
  function base64url(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    var i;
    for (i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  // The app link for the exact text drawn in the QR code.
  function appHref(text) {
    return "https://auth.isthisyou.org/#" + base64url(text);
  }

  // raw is the fragment after #. Returns {payload} or {error}.
  function prepareFragment(raw) {
    var bytes;
    var text;
    var bad;
    var payload;

    bytes = decodeBase64Url(raw);
    if (bytes === null) {
      return { error: messages.badEncoding };
    }
    text = utf8ToString(bytes);
    if (text === null) {
      return { error: messages.notUtf8 };
    }
    try {
      JSON.parse(text);
    } catch (e) {
      return { payload: text };
    }
    bad = fractionalNumber(text);
    if (bad !== null) {
      return { error: fractionalMessage(bad) };
    }
    payload = stripInsignificantWhitespace(text);
    return { payload: payload };
  }

  return {
    messages: messages,
    fractionalMessage: fractionalMessage,
    decodeBase64Url: decodeBase64Url,
    fractionalNumber: fractionalNumber,
    stripInsignificantWhitespace: stripInsignificantWhitespace,
    prepareFragment: prepareFragment,
    base64url: base64url,
    appHref: appHref,
  };
});
