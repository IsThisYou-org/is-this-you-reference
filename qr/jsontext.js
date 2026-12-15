"use strict";

/*
 * Read JSON from a URL fragment and turn it into the QR payload.
 *
 * The payload is the fragment text with insignificant whitespace removed.
 * The parsed value is not written back out: key order, escapes, and
 * integer spelling stay as they were written.
 *
 * An unquoted number is allowed only when its token is an integer.
 * A decimal point or an exponent is rejected from the original text,
 * so 9.0 is rejected even though its value is 9.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.qrjson = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var messages = {
    missing: "The fragment is missing.",
    notJson: "The fragment is not valid JSON.",
    tooLong: "The JSON is too long to draw as a QR code.",
    library: "The QR code library did not load.",
    undrawable: "The QR code could not be drawn.",
  };

  function fractionalMessage(token) {
    return "The JSON has an unquoted fractional number: " + token;
  }

  // Decode %HH sequences. A "%" that is not a well-formed escape is kept.
  // encodeURIComponent fragments decode in one pass. A fragment the browser
  // has only partly encoded (a raw "%" left in place) still decodes.
  function decodeFragment(raw) {
    try {
      return decodeURIComponent(raw);
    } catch (e) {
      return raw.replace(/%(?:[0-9A-Fa-f]{2})?/g, function (match) {
        if (match.length === 1) {
          return "%";
        }
        return decodeURIComponent(match);
      });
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

  // text is the percent-decoded fragment. Returns {payload} or {error}.
  function prepare(text) {
    var bad;

    try {
      JSON.parse(text);
    } catch (e) {
      return { error: messages.notJson };
    }
    bad = fractionalNumber(text);
    if (bad !== null) {
      return { error: fractionalMessage(bad) };
    }
    return { payload: stripInsignificantWhitespace(text) };
  }

  return {
    messages: messages,
    fractionalMessage: fractionalMessage,
    decodeFragment: decodeFragment,
    fractionalNumber: fractionalNumber,
    stripInsignificantWhitespace: stripInsignificantWhitespace,
    prepare: prepare,
    base64url: base64url,
    appHref: appHref,
  };
});
