"use strict";

/*
 * Draw the URL fragment as a QR code. The fragment is unpadded base64url.
 * The code is also a link to the same drawn text, again as unpadded base64url,
 * in the fragment of https://auth.isthisyou.org/. The page does not request
 * that URL, and it never inserts the fragment as HTML.
 */
(function () {
  var QUIET_MODULES = 4;
  var IFRAME_SRC = "https://qr.isthisyou.org/#";
  var open = document.getElementById("open");
  var canvas = document.getElementById("qr");
  var err = document.getElementById("err");
  var helper = document.getElementById("helper");
  var data = document.getElementById("data");
  var dataErr = document.getElementById("data-err");
  var snippet = document.getElementById("snippet");
  var copy = document.getElementById("copy");

  function hideLink() {
    open.hidden = true;
    open.removeAttribute("href");
  }

  function showLink(payload) {
    open.href = qrjson.appHref(payload);
    open.hidden = false;
  }

  function hideHelper() {
    document.body.classList.remove("helper");
    helper.hidden = true;
  }

  function showError(message) {
    hideHelper();
    hideLink();
    canvas.hidden = true;
    canvas.width = 0;
    canvas.height = 0;
    err.hidden = false;
    err.textContent = message;
  }

  // Comparing the window objects works when the parent is another origin.
  function framed() {
    return window.self !== window.top;
  }

  function iframeMarkup(fragment) {
    return "<iframe\n"
      + "  title=\"QR code\"\n"
      + "  width=\"280\"\n"
      + "  height=\"280\"\n"
      + "  src=\"" + IFRAME_SRC + fragment + "\">\n"
      + "</iframe>";
  }

  function lengthProblem(text) {
    try {
      qrcodegen.QrCode.encodeSegments(
        qrcodegen.QrSegment.makeSegments(text),
        qrcodegen.QrCode.Ecc.MEDIUM,
        1,
        40,
        -1,
        false
      );
      return null;
    } catch (e) {
      if (e instanceof RangeError && String(e.message).indexOf("too long") !== -1) {
        return "The data is too long to draw as a QR code";
      }
      return "The data could not be drawn as a QR code";
    }
  }

  // An error naming the pasted data, or null when the page would draw it.
  function dataProblem(text) {
    var drawn;
    var bad;
    var length;

    try {
      JSON.parse(text);
    } catch (e) {
      return lengthProblem(text);
    }
    bad = qrjson.fractionalNumber(text);
    if (bad !== null) {
      return "The data has an unquoted fractional number: " + bad;
    }
    drawn = qrjson.stripInsignificantWhitespace(text);
    length = lengthProblem(drawn);
    return length;
  }

  function hideSnippet() {
    snippet.hidden = true;
    snippet.textContent = "";
    copy.hidden = true;
  }

  function updateHelper() {
    var text;
    var problem;
    var markup;

    text = data.value;
    if (text === "") {
      dataErr.hidden = true;
      dataErr.textContent = "";
      hideSnippet();
      return;
    }
    problem = dataProblem(text);
    if (problem !== null) {
      dataErr.hidden = false;
      dataErr.textContent = problem;
      hideSnippet();
      return;
    }
    dataErr.hidden = true;
    dataErr.textContent = "";
    markup = iframeMarkup(qrjson.base64url(text));
    snippet.textContent = markup;
    snippet.hidden = false;
    copy.hidden = false;
  }

  function showHelper() {
    hideLink();
    canvas.hidden = true;
    canvas.width = 0;
    canvas.height = 0;
    err.hidden = true;
    err.textContent = "";
    document.body.classList.add("helper");
    helper.hidden = false;
  }

  function rawFragment() {
    var href = String(location.href);
    var hashAt = href.indexOf("#");
    if (hashAt < 0) {
      return null;
    }
    var raw = href.slice(hashAt + 1);
    if (raw === "") {
      return null;
    }
    return raw;
  }

  function draw(payload) {
    var QrCode = qrcodegen.QrCode;
    var qr;
    var quiet = QUIET_MODULES;
    var modules;
    var cssSide;
    var dpr;
    var px;
    var scale;
    var drawn;
    var offset;
    var ctx;
    var x;
    var y;

    try {
      qr = QrCode.encodeSegments(
        qrcodegen.QrSegment.makeSegments(payload),
        QrCode.Ecc.MEDIUM,
        1,
        40,
        -1,
        false
      );
    } catch (e) {
      if (e instanceof RangeError && String(e.message).indexOf("too long") !== -1) {
        showError(qrjson.messages.tooLong);
        return;
      }
      showError(qrjson.messages.undrawable);
      return;
    }

    modules = qr.size + quiet * 2;
    cssSide = Math.min(document.documentElement.clientWidth, document.documentElement.clientHeight);
    if (cssSide < 1) {
      return;
    }
    dpr = window.devicePixelRatio || 1;
    px = Math.max(1, Math.round(cssSide * dpr));
    scale = Math.max(1, Math.floor(px / modules));
    drawn = scale * modules;
    offset = Math.floor((px - drawn) / 2);

    err.hidden = true;
    err.textContent = "";
    canvas.hidden = false;
    canvas.width = px;
    canvas.height = px;
    canvas.style.width = cssSide + "px";
    canvas.style.height = cssSide + "px";

    ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = "#000000";
    for (y = 0; y < qr.size; y++) {
      for (x = 0; x < qr.size; x++) {
        if (qr.getModule(x, y)) {
          ctx.fillRect(offset + (x + quiet) * scale, offset + (y + quiet) * scale, scale, scale);
        }
      }
    }
    showLink(payload);
  }

  function render() {
    var raw;
    var prepared;

    if (typeof qrjson === "undefined" || typeof qrcodegen === "undefined") {
      showError("The QR code library did not load");
      return;
    }
    raw = rawFragment();
    if (raw === null) {
      if (framed()) {
        showError(qrjson.messages.missing);
        return;
      }
      showHelper();
      return;
    }
    hideHelper();
    prepared = qrjson.prepareFragment(raw);
    if (prepared.error) {
      showError(prepared.error);
      return;
    }
    draw(prepared.payload);
  }

  data.addEventListener("input", updateHelper);
  copy.addEventListener("click", function () {
    var markup = snippet.textContent;
    if (!markup) {
      return;
    }
    navigator.clipboard.writeText(markup).catch(function () {
      dataErr.hidden = false;
      dataErr.textContent = "The iframe code could not be copied";
    });
  });
  window.addEventListener("hashchange", render);
  window.addEventListener("resize", render);
  render();
})();
