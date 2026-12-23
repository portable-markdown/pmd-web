// Firefox, in the shape of Bun.WebView, which has no Firefox of its own:
//
//   await using view = new FirefoxView({ width: 1440, height: 1000 });
//   await view.navigate('http://localhost:3000/');
//   await view.evaluate('document.title');
//
// It has what the checks use of Bun.WebView and what comes with it for
// little: `navigate`, `reload`, `evaluate`, `click` at a point, `resize`,
// `screenshot` as PNG, `close`, and the `url`, `title` and `loading`
// properties. A click by selector, `type`, `press` and `scroll` are not here.
//
// Firefox runs without a window, with a profile of its own that is deleted
// afterwards, and is driven with WebDriver BiDi: commands as JSON over a
// WebSocket, each with a number, answered with the same number.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The keys that are held during a click, as WebDriver names them. */
const held = {
  Shift: "\uE008",
  Control: "\uE009",
  Ctrl: "\uE009",
  Alt: "\uE00A",
  Option: "\uE00A",
  Meta: "\uE03D",
  Cmd: "\uE03D",
  Command: "\uE03D",
};
const buttons = { left: 0, middle: 1, right: 2 };

/** Where Firefox is: `$FIREFOX`, the usual place on a Mac, or the path. */
async function program() {
  const usual = "/Applications/Firefox.app/Contents/MacOS/firefox";
  const found =
    process.env.FIREFOX ??
    ((await Bun.file(usual).exists()) ? usual : Bun.which("firefox"));
  if (!found)
    throw new Error("Firefox was not found. Set FIREFOX to where it is.");
  return found;
}

/** A port of this machine that nothing listens on. */
function free() {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => new Response(),
  });
  const { port } = server;
  server.stop(true);
  return port;
}

/** Connects, trying again while Firefox is still starting. */
async function connect(url) {
  for (let turn = 0; turn < 40; turn++) {
    if (turn) await Bun.sleep(250);
    const socket = await new Promise((resolve) => {
      const candidate = new WebSocket(url);
      candidate.onopen = () => resolve(candidate);
      candidate.onerror = () => resolve(null);
    });
    if (socket) return socket;
  }
  throw new Error(`Firefox does not answer at ${url}`);
}

export class FirefoxView {
  #width;
  #height;
  #started;
  #firefox;
  #socket;
  #context;
  #gone;
  #last = 0;
  #waiting = new Map();

  /** The address of the page, once a navigation is complete. */
  url = "";
  /** The title of the page, once a navigation is complete. */
  title = "";
  /** Whether a navigation is going on. */
  loading = false;

  /**
   * Returns at once, as `new Bun.WebView()` does. Firefox starts in the
   * background, and the first call that is awaited waits for it.
   * @param {{ width?: number, height?: number, url?: string }} [options]
   */
  constructor({ width = 800, height = 600, url } = {}) {
    this.#width = width;
    this.#height = height;
    this.#started = this.#start();
    // A failure to start is told by the first call, and not as a rejection nobody handles.
    this.#started.catch(() => {});
    if (url) this.navigate(url).catch(() => {});
  }

  async #start() {
    const profile = await mkdtemp(join(tmpdir(), "pmd-firefox-"));
    const port = free();
    this.#firefox = Bun.spawn(
      [
        await program(),
        "--headless",
        "--no-remote",
        "--profile",
        profile,
        "--remote-debugging-port",
        String(port),
        "about:blank",
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    this.#gone = this.#firefox.exited.then(() =>
      rm(profile, { recursive: true, force: true }),
    );
    if (this.#closed) return this.#firefox.kill();

    this.#socket = await connect(`ws://127.0.0.1:${port}/session`);
    this.#socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      const wait = this.#waiting.get(message.id);
      this.#waiting.delete(message.id);
      if (message.type === "error")
        wait?.reject(new Error(`${message.error}: ${message.message}`));
      else wait?.resolve(message.result);
    };
    await this.#command("session.new", { capabilities: {} });
    const { contexts } = await this.#command("browsingContext.getTree");
    this.#context = contexts[0].context;
    await this.#command("browsingContext.setViewport", {
      context: this.#context,
      viewport: { width: this.#width, height: this.#height },
    });
  }

  #closed = false;

  /** Sends a command to Firefox and gives its result. */
  #command(method, params = {}) {
    if (this.#closed) throw new Error("FirefoxView closed");
    return new Promise((resolve, reject) => {
      this.#waiting.set(++this.#last, { resolve, reject });
      this.#socket.send(JSON.stringify({ id: this.#last, method, params }));
    });
  }

  /** Sends a command about the page, once Firefox has started. */
  async #send(method, params = {}) {
    await this.#started;
    return this.#command(method, { context: this.#context, ...params });
  }

  async #arrived() {
    this.loading = false;
    [this.url, this.title] = await this.evaluate(
      "[location.href, document.title]",
    );
  }

  /** Loads a page. Resolves when its `load` event has fired. */
  async navigate(url) {
    this.loading = true;
    try {
      await this.#send("browsingContext.navigate", { url, wait: "complete" });
    } finally {
      this.loading = false;
    }
    await this.#arrived();
  }

  /** Loads the page again. */
  async reload() {
    await this.#send("browsingContext.reload", { wait: "complete" });
    await this.#arrived();
  }

  /**
   * Runs an expression in the page and gives its value, which comes back
   * through JSON as with Bun.WebView. A promise is awaited.
   */
  async evaluate(script) {
    await this.#started;
    const answer = await this.#command("script.evaluate", {
      expression: `(async () => JSON.stringify(await (${script})))()`,
      target: { context: this.#context },
      awaitPromise: true,
      resultOwnership: "none",
    });
    if (answer.type === "exception")
      throw new Error(answer.exceptionDetails.text);
    return answer.result.type === "string"
      ? JSON.parse(answer.result.value)
      : undefined;
  }

  /**
   * A click of the browser's own mouse at a point of the viewport.
   * @param {number} x
   * @param {number} y
   * @param {{ button?: 'left' | 'right' | 'middle', modifiers?: string[], clickCount?: 1 | 2 | 3 }} [options]
   */
  async click(x, y, { button = "left", modifiers = [], clickCount = 1 } = {}) {
    if (typeof x !== "number" || typeof y !== "number") {
      throw new Error("FirefoxView clicks at a point, and not by selector");
    }
    const keys = (type) => ({
      type: "key",
      id: "keys",
      actions: modifiers.map((name) => ({ type, value: held[name] })),
    });
    const press = [
      { type: "pointerDown", button: buttons[button] },
      { type: "pointerUp", button: buttons[button] },
    ];
    const mouse = {
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", x: Math.round(x), y: Math.round(y) },
        ...Array(clickCount).fill(press).flat(),
      ],
    };
    if (modifiers.length)
      await this.#send("input.performActions", { actions: [keys("keyDown")] });
    await this.#send("input.performActions", { actions: [mouse] });
    if (modifiers.length)
      await this.#send("input.performActions", { actions: [keys("keyUp")] });
  }

  /** Changes the size of the viewport. */
  async resize(width, height) {
    await this.#send("browsingContext.setViewport", {
      viewport: { width, height },
    });
  }

  /**
   * The viewport as a PNG image.
   * @param {{ encoding?: 'blob' | 'buffer' | 'base64' }} [options]
   */
  async screenshot({ encoding = "blob" } = {}) {
    const { data } = await this.#send("browsingContext.captureScreenshot");
    if (encoding === "base64") return data;
    const bytes = Buffer.from(data, "base64");
    return encoding === "buffer"
      ? bytes
      : new Blob([bytes], { type: "image/png" });
  }

  /** Stops Firefox. Calls that wait for an answer are rejected. */
  close() {
    if (this.#closed) return;
    this.#closed = true;
    for (const { reject } of this.#waiting.values())
      reject(new Error("FirefoxView closed"));
    this.#waiting.clear();
    this.#socket?.close();
    this.#firefox?.kill();
  }

  [Symbol.dispose]() {
    this.close();
  }

  /** Closes, and waits until Firefox is gone and its profile is deleted. */
  async [Symbol.asyncDispose]() {
    this.close();
    await this.#started.catch(() => {});
    await this.#gone;
  }
}
