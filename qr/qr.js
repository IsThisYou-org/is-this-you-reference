"use strict";

/*
 * Draw the URL fragment as a QR code. The fragment is unpadded base64url.
 * The code is also a link to the same drawn text, again as unpadded base64url,
 * in the fragment of https://auth.isthisyou.org/. The page does not request
 * that URL, and it never inserts the fragment as HTML.
 */
(function () {
  var QUIET_MODULES = 4;
  var open = document.getElementById("open");
  var canvas = document.getElementById("qr");
  var err = document.getElementById("err");

  function hideLink() {
    open.hidden = true;
    open.removeAttribute("href");
  }

  function showLink(payload) {
    open.href = qrjson.appHref(payload);
    open.hidden = false;
  }

  function showError(message) {
    hideLink();
    canvas.hidden = true;
    canvas.width = 0;
    canvas.height = 0;
    err.hidden = false;
    err.textContent = message;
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
      showError(qrjson.messages.missing);
      return;
    }
    prepared = qrjson.prepareFragment(raw);
    if (prepared.error) {
      showError(prepared.error);
      return;
    }
    draw(prepared.payload);
  }

  window.addEventListener("hashchange", render);
  window.addEventListener("resize", render);
  render();
})();
