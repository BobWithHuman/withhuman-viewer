// Talks to the installed app's web view over the DevTools protocol, for the MSIX install test
// (.github/workflows/msix.yml): the web view listens when WebView2's AdditionalBrowserArguments
// policy gives it a debugging port. Node 22 or later (its own WebSocket).
//
//   node cdp.mjs <port> wait <seconds>          until the app's page is up
//   node cdp.mjs <port> eval '<expression>'     prints the value (awaited, as JSON)
//   node cdp.mjs <port> shot <file.png>         the page as it is drawn
const [port, action, arg] = process.argv.slice(2);
const base = `http://127.0.0.1:${port}`;

async function page() {
  const targets = await (await fetch(`${base}/json/list`)).json();
  const found = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
  if (!found) throw new Error("no page yet");
  return found;
}

async function session(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = () => fail(new Error("could not open the page's socket"));
  });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
      waiting.get(m.id)(m);
      waiting.delete(m.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((ok) => {
      id += 1;
      waiting.set(id, ok);
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { send, close: () => ws.close() };
}

if (action === "wait") {
  const until = Date.now() + Number(arg || 120) * 1000;
  for (;;) {
    try {
      const t = await page();
      console.log(`page: ${t.url}`);
      break;
    } catch (e) {
      if (Date.now() > until) {
        console.error(`no page on ${base}: ${e.message}`);
        process.exit(1);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
} else if (action === "eval") {
  const s = await session(await page());
  const r = await s.send("Runtime.evaluate", { expression: arg, awaitPromise: true, returnByValue: true });
  s.close();
  if (r.result?.exceptionDetails) {
    console.error(JSON.stringify(r.result.exceptionDetails));
    process.exit(1);
  }
  console.log(JSON.stringify(r.result?.result?.value ?? null));
} else if (action === "shot") {
  const s = await session(await page());
  const r = await s.send("Page.captureScreenshot", { format: "png" });
  s.close();
  const { writeFileSync } = await import("node:fs");
  writeFileSync(arg, Buffer.from(r.result.data, "base64"));
  console.log(`saved ${arg}`);
} else {
  console.error("usage: node cdp.mjs <port> wait|eval|shot <arg>");
  process.exit(2);
}
