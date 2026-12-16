"use strict";

/*
 * Unit checks for the fragment text, then a browser check that the page
 * draws a QR code and shows errors. CI sets QR_TEST_MODULES to a directory
 * that contains playwright and jsqr. CHROME_PATH selects a browser binary.
 */
const assert = require("assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const qrjson = require("./jsontext.js");

const root = __dirname;
let failed = 0;

function step(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (err) {
    failed += 1;
    console.error("FAIL", name);
    console.error(err);
  }
}

async function asyncStep(name, fn) {
  try {
    await fn();
    console.log("PASS", name);
  } catch (err) {
    failed += 1;
    console.error("FAIL", name);
    console.error(err);
  }
}

function b64(text) {
  return Buffer.from(text, "utf8").toString("base64url");
}

function payload(text) {
  const prepared = qrjson.prepareFragment(b64(text));
  assert.strictEqual(prepared.error, undefined, prepared.error);
  return prepared.payload;
}

function rejectedFragment(raw) {
  const prepared = qrjson.prepareFragment(raw);
  assert.ok(prepared.error, "expected an error for " + raw);
  assert.strictEqual(prepared.payload, undefined);
  return prepared.error;
}

function rejected(text) {
  return rejectedFragment(b64(text));
}

step("invalid base64url is rejected", function () {
  assert.strictEqual(rejectedFragment(""), qrjson.messages.badEncoding);
  assert.strictEqual(rejectedFragment("QQ=="), qrjson.messages.badEncoding);
  assert.strictEqual(rejectedFragment("A"), qrjson.messages.badEncoding);
  assert.strictEqual(rejectedFragment("!!!!"), qrjson.messages.badEncoding);
  assert.strictEqual(rejectedFragment("++++"), qrjson.messages.badEncoding);
  assert.strictEqual(rejectedFragment("////"), qrjson.messages.badEncoding);
  assert.strictEqual(rejectedFragment("%7B%22name%22%3A%22Ada%22%7D"), qrjson.messages.badEncoding);
  assert.strictEqual(rejectedFragment("AB"), qrjson.messages.badEncoding);
});

step("decoded bytes that are not UTF-8 are rejected", function () {
  assert.strictEqual(
    rejectedFragment(Buffer.from([0xff]).toString("base64url")),
    qrjson.messages.notUtf8
  );
});

step("a payment URL is drawn exactly", function () {
  const url = "https://pay.example/invoice/1";
  assert.strictEqual(payload(url), url);
  assert.strictEqual(payload("not json"), "not json");
  assert.strictEqual(payload("hello world"), "hello world");
  assert.strictEqual(payload("{"), "{");
});

step("rejects 9.0, 9.00, and 1e2 from the original text", function () {
  assert.strictEqual(rejected("9.0"), qrjson.fractionalMessage("9.0"));
  assert.strictEqual(rejected("9.00"), qrjson.fractionalMessage("9.00"));
  assert.strictEqual(rejected("1e2"), qrjson.fractionalMessage("1e2"));
  assert.strictEqual(rejected("9.99"), qrjson.fractionalMessage("9.99"));
  assert.strictEqual(rejected("1E+2"), qrjson.fractionalMessage("1E+2"));
  assert.strictEqual(rejected("-1.5"), qrjson.fractionalMessage("-1.5"));
  assert.strictEqual(
    rejected('{"a":[1, 9.0]}'),
    qrjson.fractionalMessage("9.0")
  );
  assert.strictEqual(
    rejected("[0, 1e2]"),
    qrjson.fractionalMessage("1e2")
  );
  assert.strictEqual(
    rejected('{\n  "a": 9.00\n}'),
    qrjson.fractionalMessage("9.00")
  );
});

step("accepts quoted 9.99 and integer 9", function () {
  assert.strictEqual(payload('"9.99"'), '"9.99"');
  assert.strictEqual(payload("9"), "9");
  assert.strictEqual(payload('{"price":"9.99","qty":9}'), '{"price":"9.99","qty":9}');
  assert.strictEqual(payload('"1e2"'), '"1e2"');
  assert.strictEqual(payload("-9"), "-9");
  assert.strictEqual(payload("-0"), "-0");
});

step("does not rewrite a large integer", function () {
  const big = "9007199254740993";
  assert.notStrictEqual(JSON.stringify(JSON.parse(big)), big);
  assert.strictEqual(payload(big), big);
});

step("pretty-printed JSON becomes compact", function () {
  assert.strictEqual(payload('{\n\t"a": 9\r\n}'), '{"a":9}');
  assert.strictEqual(payload('{\n  "a": 9\n}'), '{"a":9}');
});

step("spaces inside a string are kept", function () {
  assert.strictEqual(payload('{"msg":"hello world"}'), '{"msg":"hello world"}');
  assert.strictEqual(
    payload('{\n  "msg": "hello world"\n}'),
    '{"msg":"hello world"}'
  );
  assert.strictEqual(
    payload('{"a":"say \\" hi \\""}'),
    '{"a":"say \\" hi \\""}'
  );
});

step("non-object JSON values stay as written", function () {
  assert.strictEqual(payload("[1, 2, 3]"), "[1,2,3]");
  assert.strictEqual(payload('[1, "two", true, null]'), '[1,"two",true,null]');
  assert.strictEqual(payload('"hello"'), '"hello"');
  assert.strictEqual(payload("null"), "null");
  assert.strictEqual(payload("true"), "true");
  assert.strictEqual(payload("false"), "false");
  assert.strictEqual(payload("[]"), "[]");
  assert.strictEqual(payload("{}"), "{}");
});

step("key order and escapes are not rewritten", function () {
  const text = '{"z":1,"a":"\\u0041"}';
  assert.notStrictEqual(JSON.stringify(JSON.parse(text)), text);
  assert.strictEqual(payload(text), text);
  assert.strictEqual(payload('{"z": 1, "a": "\\u0041"}'), text);
});

function expectedHref(text) {
  return "https://auth.isthisyou.org/#" + Buffer.from(text, "utf8").toString("base64url");
}

step("app link is unpadded base64url of the QR text", function () {
  ["9", '"9.99"', '{"city":"Malmö"}', '"¾"', '"¿"', '"¾¿"'].forEach(function (text) {
    const drawn = payload(text);
    const href = qrjson.appHref(drawn);
    const frag = href.slice("https://auth.isthisyou.org/#".length);
    assert.strictEqual(href, expectedHref(drawn));
    assert.strictEqual(frag.includes("="), false, frag);
    assert.strictEqual(frag.includes("+"), false, frag);
    assert.strictEqual(frag.includes("/"), false, frag);
    assert.strictEqual(Buffer.from(frag, "base64url").toString("utf8"), drawn);
  });
  assert.strictEqual(Buffer.from('"¾"', "utf8").toString("base64").includes("+"), true);
  assert.strictEqual(Buffer.from('"¿"', "utf8").toString("base64").includes("/"), true);
});

step("page source does not send or execute the fragment", function () {
  const src = ["index.html", "qr.js", "jsontext.js", "qr.css"]
    .map(function (name) {
      return fs.readFileSync(path.join(root, name), "utf8");
    })
    .join("\n");
  ["fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "postMessage",
    "innerHTML", "outerHTML", "eval(", "new Function", "document.write",
    "ancestorOrigins", "JSON.stringify", "decodeURIComponent"].forEach(function (banned) {
    assert.strictEqual(src.includes(banned), false, banned);
  });
});

function loadTool(name) {
  if (process.env.QR_TEST_MODULES) {
    return require(path.join(process.env.QR_TEST_MODULES, name));
  }
  return require(name);
}

function contentType(file) {
  const ext = path.extname(file);
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  return "application/octet-stream";
}

function startServer() {
  return new Promise(function (resolve) {
    const server = http.createServer(function (req, res) {
      const url = new URL(req.url, "http://127.0.0.1");
      let rel = decodeURIComponent(url.pathname);
      if (rel === "/") rel = "/index.html";
      const file = path.normalize(path.join(root, rel));
      if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403);
        res.end();
        return;
      }
      fs.readFile(file, function (err, body) {
        if (err) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { "content-type": contentType(file) });
        res.end(body);
      });
    });
    server.listen(0, "127.0.0.1", function () {
      resolve(server);
    });
  });
}

async function readError(page) {
  return page.locator("#err").innerText();
}

async function expectNoLink(page) {
  const link = page.locator("#open");
  assert.strictEqual(await link.isHidden(), true);
  assert.strictEqual(await link.getAttribute("href"), null);
}

async function expectLink(page, text) {
  const link = page.locator("#open");
  const href = await link.getAttribute("href");
  const frag = href.slice("https://auth.isthisyou.org/#".length);
  assert.strictEqual(await link.isHidden(), false);
  assert.strictEqual(href, expectedHref(text));
  assert.strictEqual(await link.getAttribute("target"), "_top");
  assert.strictEqual(await link.getAttribute("aria-label"), "Open in the Is this you app");
  assert.strictEqual(frag.includes("="), false, frag);
  assert.strictEqual(frag.includes("+"), false, frag);
  assert.strictEqual(frag.includes("/"), false, frag);
  assert.strictEqual(Buffer.from(frag, "base64url").toString("utf8"), text);
}

async function expectError(page, message) {
  assert.strictEqual(await readError(page), message);
  assert.strictEqual(await page.locator("#err").isHidden(), false);
  assert.strictEqual(await page.locator("#qr").isHidden(), true);
  await expectNoLink(page);
}

async function readQr(page, jsQR) {
  const image = await page.evaluate(function () {
    const canvas = document.getElementById("qr");
    if (!canvas || canvas.hidden || canvas.width < 1) return null;
    const ctx = canvas.getContext("2d");
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { width: img.width, height: img.height, data: Array.from(img.data) };
  });
  assert.ok(image, "canvas has no QR");
  const code = jsQR(Uint8ClampedArray.from(image.data), image.width, image.height);
  assert.ok(code, "QR could not be read back, canvas " + image.width + "x" + image.height);
  let black = 0;
  let white = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i] === 0 && image.data[i + 1] === 0 && image.data[i + 2] === 0) black += 1;
    if (image.data[i] === 255 && image.data[i + 1] === 255 && image.data[i + 2] === 255) white += 1;
  }
  assert.ok(black > 0, "no black modules");
  assert.ok(white > 0, "no white background");
  assert.deepStrictEqual(image.data.slice(0, 4), [255, 255, 255, 255]);
  return code.data;
}

async function expectQr(page, jsQR, text) {
  assert.strictEqual(await page.locator("#qr").isHidden(), false);
  assert.strictEqual(await page.locator("#err").isHidden(), true);
  assert.strictEqual(await readQr(page, jsQR), text);
  await expectLink(page, text);
}

async function browserChecks() {
  let chromium;
  let jsQR;
  try {
    ({ chromium } = loadTool("playwright"));
    jsQR = loadTool("jsqr");
  } catch (err) {
    throw new Error("Install playwright and jsqr, or set QR_TEST_MODULES. " + err.message);
  }

  const requests = [];
  let dialogs = 0;
  const server = await startServer();
  const origin = "http://127.0.0.1:" + server.address().port;
  const launch = {
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  };
  if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
  const browser = await chromium.launch(launch);
  const context = await browser.newContext({
    viewport: { width: 420, height: 420 },
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("request", function (req) {
    requests.push(req.url());
  });
  page.on("dialog", function (dialog) {
    dialogs += 1;
    return dialog.dismiss();
  });

  async function openRaw(fragment) {
    await page.goto(origin + "/#" + fragment, { waitUntil: "load" });
  }

  async function openText(text) {
    await openRaw(b64(text));
  }

  try {
    async function expectHelper(target) {
      assert.strictEqual(await target.locator("#helper").isHidden(), false);
      assert.strictEqual(await target.locator("#err").isHidden(), true);
      assert.strictEqual(await target.locator("#qr").isHidden(), true);
      assert.strictEqual(await target.locator("#open").isHidden(), true);
      const size = await target.locator("#qr").evaluate(function (canvas) {
        return canvas.width;
      });
      assert.strictEqual(size, 0);
    }

    function iframeSrcFragment(markup) {
      const match = markup.match(/src="https:\/\/qr\.isthisyou\.org\/#([^"]*)"/);
      assert.ok(match, markup);
      return match[1];
    }

    await asyncStep("a top-level page with no fragment shows the helper", async function () {
      await page.goto(origin + "/", { waitUntil: "load" });
      const top = await page.evaluate(function () {
        return window.self === window.top;
      });
      assert.strictEqual(top, true);
      await expectHelper(page);
      await page.goto(origin + "/#", { waitUntil: "load" });
      await expectHelper(page);
    });

    await asyncStep("a framed page with no fragment shows the missing error", async function () {
      const parent = await context.newPage();
      await parent.setContent(
        '<iframe id="child" src="' + origin + '/" width="320" height="320"></iframe>',
        { waitUntil: "load" }
      );
      const parentOrigin = await parent.evaluate(function () {
        return location.origin;
      });
      assert.notStrictEqual(parentOrigin, new URL(origin).origin);
      const child = parent.frames().find(function (frame) {
        return frame.url().indexOf(origin) === 0;
      });
      assert.ok(child, "child frame missing");
      const state = await child.evaluate(function () {
        return {
          framed: window.self !== window.top,
          err: document.getElementById("err").textContent,
          errHidden: document.getElementById("err").hidden,
          helperHidden: document.getElementById("helper").hidden,
          qrHidden: document.getElementById("qr").hidden,
          qrWidth: document.getElementById("qr").width,
        };
      });
      assert.strictEqual(state.framed, true);
      assert.strictEqual(state.err, qrjson.messages.missing);
      assert.strictEqual(state.errHidden, false);
      assert.strictEqual(state.helperHidden, true);
      assert.strictEqual(state.qrHidden, true);
      assert.strictEqual(state.qrWidth, 0);
      await parent.close();
    });

    await asyncStep("the helper builds an unpadded base64url iframe and can copy it", async function () {
      const pasted = '{"name":"Ada"}';
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.locator("#data").fill(pasted);
      const markup = await page.locator("#snippet").innerText();
      assert.strictEqual(iframeSrcFragment(markup), b64(pasted));
      assert.ok(markup.indexOf('title="QR code"') !== -1, markup);
      assert.ok(markup.indexOf('width="280"') !== -1, markup);
      assert.ok(markup.indexOf('height="280"') !== -1, markup);
      assert.strictEqual(b64(pasted).indexOf("="), -1);
      await expectHelper(page);
      await page.locator("#copy").click();
      const copied = await page.evaluate(function () {
        return navigator.clipboard.readText();
      });
      assert.strictEqual(copied, markup);
    });

    await asyncStep("the helper rejects an unquoted fractional number", async function () {
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.locator("#data").fill('{"name":"Ada"}');
      assert.strictEqual(await page.locator("#snippet").isHidden(), false);
      await page.locator("#data").fill("9.0");
      assert.strictEqual(
        await page.locator("#data-err").innerText(),
        "The data has an unquoted fractional number: 9.0"
      );
      assert.strictEqual(await page.locator("#snippet").isHidden(), true);
      assert.strictEqual(await page.locator("#copy").isHidden(), true);
      await expectHelper(page);
    });

    await asyncStep("the helper does not insert pasted text as HTML", async function () {
      const pasted = '<img src=x onerror=alert(1)>';
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.locator("#data").fill(pasted);
      const markup = await page.locator("#snippet").innerText();
      assert.strictEqual(iframeSrcFragment(markup), b64(pasted));
      assert.strictEqual(markup.indexOf("<img"), -1);
      assert.strictEqual(dialogs, 0);
      await expectHelper(page);
    });

    await asyncStep("invalid base64url shows an error", async function () {
      await openRaw("QQ==");
      await expectError(page, qrjson.messages.badEncoding);
      await openRaw("!!!!");
      await expectError(page, qrjson.messages.badEncoding);
      await openRaw("%7B%22name%22%3A%22Ada%22%7D");
      await expectError(page, qrjson.messages.badEncoding);
    });

    await asyncStep("a payment URL is drawn", async function () {
      const url = "https://pay.example/invoice/1";
      await openText(url);
      await expectQr(page, jsQR, url);
    });

    await asyncStep("fragment text is not run as HTML", async function () {
      await openText("<script>alert(1)</script>");
      await expectQr(page, jsQR, "<script>alert(1)</script>");
      await openText('"<img src=x onerror=alert(1)>"');
      await expectQr(page, jsQR, '"<img src=x onerror=alert(1)>"');
      assert.strictEqual(dialogs, 0);
    });

    await asyncStep("integer 9 is drawn", async function () {
      await openText("9");
      await expectQr(page, jsQR, "9");
    });

    await asyncStep("quoted 9.99 is drawn", async function () {
      await openText('"9.99"');
      await expectQr(page, jsQR, '"9.99"');
    });

    await asyncStep("9.0 is rejected and the error includes 9.0", async function () {
      await openText("9.0");
      await expectError(page, qrjson.fractionalMessage("9.0"));
    });

    await asyncStep("9.00 is rejected and the error includes 9.00", async function () {
      await openText("9.00");
      await expectError(page, qrjson.fractionalMessage("9.00"));
    });

    await asyncStep("1e2 is rejected and the error includes 1e2", async function () {
      await openText("1e2");
      await expectError(page, qrjson.fractionalMessage("1e2"));
    });

    await asyncStep("a nested 9.0 is rejected", async function () {
      await openText('{"items":[9, 9.0]}');
      await expectError(page, qrjson.fractionalMessage("9.0"));
    });

    await asyncStep("an object fragment draws a QR", async function () {
      await openText('{"name":"Ada"}');
      await expectQr(page, jsQR, '{"name":"Ada"}');
    });

    await asyncStep("an array fragment draws a QR", async function () {
      await openText('[1, "two", true]');
      await expectQr(page, jsQR, '[1,"two",true]');
    });

    await asyncStep("a string fragment draws a QR", async function () {
      await openText('"hello"');
      await expectQr(page, jsQR, '"hello"');
    });

    await asyncStep("non-ASCII text is base64url in the link", async function () {
      await openText('"¾¿"');
      await expectQr(page, jsQR, '"¾¿"');
      await openText('{"city":"Malmö"}');
      await expectQr(page, jsQR, '{"city":"Malmö"}');
    });

    await asyncStep("pretty-printed JSON is compact in the QR", async function () {
      const pretty = '{\n\t"a": 9\r\n}';
      await openText(pretty);
      await expectQr(page, jsQR, '{"a":9}');
      const href = await page.locator("#open").getAttribute("href");
      assert.strictEqual(href, expectedHref('{"a":9}'));
      assert.notStrictEqual(href.slice("https://auth.isthisyou.org/#".length), b64(pretty));
    });

    await asyncStep("spaces inside a string stay in the QR", async function () {
      await openText('{"msg":"hello world"}');
      await expectQr(page, jsQR, '{"msg":"hello world"}');
    });

    await asyncStep("pretty JSON keeps spaces that are inside strings", async function () {
      await openText('{\n  "msg": "hello world",\n  "n": 9\n}');
      await expectQr(page, jsQR, '{"msg":"hello world","n":9}');
    });

    await asyncStep("escapes and key order are unchanged in the QR", async function () {
      const text = '{"z":1,"a":"\\u0041"}';
      await openText(text);
      await expectQr(page, jsQR, text);
    });

    await asyncStep("a percent sign inside a string is kept", async function () {
      await openText('{"a":"100%"}');
      await expectQr(page, jsQR, '{"a":"100%"}');
    });

    await asyncStep("bytes that are not UTF-8 show an error", async function () {
      await openRaw(Buffer.from([0xff]).toString("base64url"));
      await expectError(page, qrjson.messages.notUtf8);
    });

    await asyncStep("a large integer is not rewritten", async function () {
      await openText("9007199254740993");
      await expectQr(page, jsQR, "9007199254740993");
    });

    await asyncStep("changing the fragment redraws", async function () {
      await openText("9");
      await expectQr(page, jsQR, "9");
      await page.evaluate(function (fragment) {
        location.hash = fragment;
      }, b64('"9.99"'));
      await expectQr(page, jsQR, '"9.99"');
      await page.evaluate(function (fragment) {
        location.hash = fragment;
      }, b64("9.0"));
      await expectError(page, qrjson.fractionalMessage("9.0"));
      await page.evaluate(function (fragment) {
        location.hash = fragment;
      }, b64('{"n":9}'));
      await expectQr(page, jsQR, '{"n":9}');
    });

    await asyncStep("the QR fills the shorter side and stays square", async function () {
      await page.setViewportSize({ width: 480, height: 300 });
      await openText("9");
      await page.waitForFunction(function () {
        const box = document.getElementById("qr").getBoundingClientRect();
        return Math.abs(box.width - 300) < 2 && Math.abs(box.height - 300) < 2;
      });
      const box = await page.locator("#qr").boundingBox();
      assert.ok(Math.abs(box.width - box.height) < 1.5, JSON.stringify(box));
      assert.ok(Math.abs(box.width - 300) < 2, JSON.stringify(box));
      await expectQr(page, jsQR, "9");
    });

    await asyncStep("JSON that does not fit shows an error", async function () {
      await openText('"' + "a".repeat(4000) + '"');
      await expectError(page, qrjson.messages.tooLong);
    });

    await asyncStep("the fragment is not sent on any request", async function () {
      assert.ok(requests.length > 0);
      requests.forEach(function (url) {
        assert.ok(url.startsWith(origin), url);
        assert.strictEqual(url.includes("?"), false, url);
        assert.strictEqual(url.includes("9.99"), false, url);
        assert.strictEqual(url.includes("hello%20world"), false, url);
        assert.strictEqual(url.includes("auth.isthisyou.org"), false, url);
      });
    });
  } finally {
    await browser.close();
    await new Promise(function (resolve) {
      server.close(resolve);
    });
  }
}

browserChecks().then(function () {
  if (failed) {
    console.error(failed + " failed");
    process.exit(1);
  }
  console.log("all passed");
}).catch(function (err) {
  console.error("FAIL browser");
  console.error(err);
  process.exit(1);
});
