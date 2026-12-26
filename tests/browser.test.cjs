"use strict";

// Independent acceptance fixtures: no application data, network, React bundle,
// or translator-private selectors/functions are needed. React-like updates use
// the same browser DOM operations (Text.data, replaceChildren, setAttribute).
// Run: CHROME_PATH=/path/to/chrome node --test tests/*.test.cjs
// Negative control: prepend NO_TRANSLATOR=1 to the same command.
// The popup and injected files are real; only the chrome.tabs/scripting transport
// is bridged. This does not test browser installation, activeTab permission UI,
// or the extension's isolated JavaScript world.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { chromium, expect } = require("@playwright/test");

const extensionDir = path.resolve(__dirname, "../extension");
const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, "manifest.json"), "utf8"));
// Freeze inputs for this run so a concurrent developer edit cannot mix versions.
const sources = Object.fromEntries([manifest.action.default_popup, "popup.js", "popup.css", "dictionary.js", "translate.js"].map((file) => [file, fs.readFileSync(path.join(extensionDir, file), "utf8")]));
const noTranslator = process.env.NO_TRANSLATOR === "1";
const popupOrigin = "https://extension-popup.test";
let browser;

before(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
});

after(async () => {
  if (browser) await browser.close();
});

function documentHTML(body, title = "Langfuse") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;
}

async function fixture(t, body, options = {}) {
  const url = options.url || "https://cloud.langfuse.com/project/fixture/traces";
  const html = documentHTML(body, options.title);
  const context = await browser.newContext({ serviceWorkers: "block" });
  context.setDefaultTimeout(2500);
  const unexpectedRequests = [];
  const errors = [];
  const injections = [];
  // Every request is either fulfilled from these synthetic fixtures or aborted.
  await context.route("**/*", async (route) => {
    const requestURL = new URL(route.request().url());
    if (requestURL.origin === popupOrigin) {
      const file = requestURL.pathname.slice(1);
      if ([manifest.action.default_popup, "popup.js", "popup.css"].includes(file)) {
        await route.fulfill({
          contentType: file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html",
          body: sources[file],
        });
        return;
      }
    }
    if (route.request().url() === url && route.request().isNavigationRequest()) {
      await route.fulfill({ contentType: "text/html", body: html });
      return;
    }
    unexpectedRequests.push(route.request().url());
    await route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);

  async function inject(files) {
    for (const file of files) {
      assert.ok(["dictionary.js", "translate.js"].includes(file), `Unexpected injected file: ${file}`);
      if (noTranslator && file === "translate.js") continue;
      await page.addScriptTag({ content: sources[file] });
    }
  }

  const popup = await context.newPage();
  popup.on("pageerror", (error) => errors.push(error.message));
  await popup.exposeFunction("testActiveTab", () => options.noActiveTab ? [] : [{ id: 17, url: page.url() }]);
  await popup.exposeFunction("testExecuteScript", async (request) => {
    assert.equal(request.target.tabId, 17);
    if (options.rejectInjection) throw new Error("Synthetic browser injection denial");
    injections.push(request.files || "function");
    if (request.files) {
      await inject(request.files);
      return [{ result: undefined }];
    }
    // Execute the function supplied by the real popup, not a fake translator.
    const result = await page.evaluate(({ source, args }) => (0, eval)(`(${source})`)(...args), request);
    return [{ result }];
  });
  await popup.addInitScript(() => {
    globalThis.chrome = {
      tabs: { query: () => globalThis.testActiveTab() },
      scripting: {
        executeScript: (request) => globalThis.testExecuteScript({
          target: request.target,
          files: request.files,
          source: request.func?.toString(),
          args: request.args || [],
        }),
      },
    };
  });
  await popup.goto(`${popupOrigin}/${manifest.action.default_popup}`);

  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, [], "The browser must not report unhandled JavaScript errors");
    assert.deepEqual(unexpectedRequests, [], "The extension must not make network requests");
  });

  async function setEnabled(enabled) {
    await popup.locator("#status").evaluate((node) => { node.textContent = ""; });
    await popup.getByRole("button", { name: enabled ? "切换为中文" : "恢复英文", exact: true }).click();
    await expect(popup.getByRole("status")).not.toHaveText("", { timeout: 3000 });
  }
  return { page, popup, injections, inject, setEnabled };
}

test("MV3 popup entry is opt-in and opening it does not translate the page", { timeout: 15000 }, async (t) => {
  t.diagnostic(`translate.js sha256=${createHash("sha256").update(sources["translate.js"]).digest("hex")}; NO_TRANSLATOR=${noTranslator}`);
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.permissions.includes("activeTab"));
  assert.ok(manifest.permissions.includes("scripting"));
  assert.ok(!(manifest.content_scripts || []).some((entry) => entry.js?.includes("translate.js")), "Translation must not auto-inject on navigation");
  const { page, popup, injections, setEnabled } = await fixture(t, '<nav><a id="traces" href="/project/fixture/traces">Traces</a></nav>');
  assert.deepEqual(injections, []);
  assert.equal(await page.locator("#traces").textContent(), "Traces");
  await setEnabled(true);
  await expect(page.locator("#traces")).toHaveText("调用链");
  await expect(popup.getByRole("status")).toHaveText("中文已启用。");
  await page.reload();
  assert.equal(await page.locator("#traces").textContent(), "Traces", "A new document requires an explicit click again");
});

test("loading scripts without explicit activation remains inert", { timeout: 15000 }, async (t) => {
  const { page, inject, setEnabled } = await fixture(t, '<nav><button id="settings">Settings</button></nav>');
  await inject(["dictionary.js", "translate.js"]);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 80)));
  assert.equal(await page.locator("#settings").textContent(), "Settings");
  await setEnabled(true);
  await expect(page.locator("#settings")).toHaveText("设置");
});

test("popup handles a missing active tab and performs no injection", { timeout: 15000 }, async (t) => {
  const { page, popup, injections, setEnabled } = await fixture(t, '<button id="save">Save</button>', { noActiveTab: true });
  await setEnabled(true);
  await expect(popup.getByRole("status")).toHaveText("请先打开 Langfuse 网页。");
  assert.deepEqual(injections, []);
  assert.equal(await page.locator("#save").textContent(), "Save");
});

test("popup reports injection failure without changing the page", { timeout: 15000 }, async (t) => {
  const { page, popup, setEnabled } = await fixture(t, '<button id="save">Save</button>', { rejectInjection: true });
  await setEnabled(true);
  await expect(popup.getByRole("status")).toHaveText("未能翻译。请刷新 Langfuse 页面后重试。");
  assert.equal(await page.locator("#save").textContent(), "Save");
});

test("login headings, labels, nested text, buttons and placeholders translate", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <main><h1>Sign in to your account</h1><form>
      <label for="email">Email</label><input id="email" type="email" placeholder="Email">
      <label for="password">Password (<a href="/auth/reset">forgot password?</a>)</label>
      <input id="password" type="password" placeholder="Password">
      <button type="button">Sign in</button><a href="/auth/signup">Create an account</a>
    </form></main>`, { url: "https://cloud.langfuse.com/auth/sign-in" });
  await setEnabled(true);
  await expect(page.locator("h1")).toHaveText("登录你的账号");
  await expect(page.locator('label[for="email"]')).toHaveText("邮箱");
  await expect(page.locator('label[for="password"]')).toContainText("密码");
  await expect(page.locator('a[href="/auth/reset"]')).toHaveText("忘记密码？");
  await expect(page.locator("#email")).toHaveAttribute("placeholder", "邮箱");
  await expect(page.locator("#password")).toHaveAttribute("placeholder", "密码");
  await expect(page.getByRole("button")).toHaveText("登录");
  await expect(page.locator('a[href="/auth/signup"]')).toHaveText("创建账号");
});

test("self-hosted Langfuse navigation, buttons, table headings and accessibility labels translate", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><a href="/">Langfuse</a><a id="projects" href="/">Projects</a><a id="traces" href="/project/fixture/traces">Traces</a><a id="prompts" href="/project/fixture/prompts">Prompts</a></nav>
    <main><button id="filter">Add filter</button><button id="refresh" title="Refresh" aria-label="Refresh">Refresh</button>
    <input id="search" placeholder="Search traces...">
    <table><thead><tr><th>Name</th><th>Latency</th><th>Cost</th></tr></thead><tbody><tr><td>customer trace</td><td>123ms</td><td>0.01</td></tr></tbody></table></main>`,
  { url: "https://observability.example.test/project/fixture/traces", title: "Traces | Langfuse" });
  await setEnabled(true);
  await expect(page.locator("#projects")).toHaveText("项目");
  await expect(page.locator("#traces")).toHaveText("调用链");
  await expect(page.locator("#prompts")).toHaveText("提示词");
  await expect(page.locator("#filter")).toHaveText("添加筛选条件");
  await expect(page.locator("th")).toHaveText(["名称", "耗时", "费用"]);
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "搜索调用链…");
  await expect(page.locator("#refresh")).toHaveAttribute("title", "刷新");
  await expect(page.locator("#refresh")).toHaveAttribute("aria-label", "刷新");
});

test("translation and restore never read or write form values", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="settings">Settings</button></nav><form>
      <label for="email">Email</label><input id="email" type="email" value="fixture@example.test" placeholder="Email">
      <input id="secret" type="password" value="Save" placeholder="Password">
      <input id="search" value="Traces" placeholder="Search...">
      <textarea id="prompt" placeholder="Search...">Settings</textarea>
      <select id="model"><option value="Output" selected>Output</option></select>
      <div id="editable" contenteditable="true"><b>Save</b><span title="Settings">Output</span></div>
    </form>`);
  await page.evaluate(() => {
    globalThis.valueAccess = [];
    globalThis.readNativeValues = [];
    for (const Type of [HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement]) {
      const descriptor = Object.getOwnPropertyDescriptor(Type.prototype, "value");
      globalThis.readNativeValues.push(() => [...document.querySelectorAll(Type === HTMLInputElement ? "input" : Type === HTMLTextAreaElement ? "textarea" : "select")].map((node) => [node.id, descriptor.get.call(node)]));
      Object.defineProperty(Type.prototype, "value", {
        configurable: true,
        get() { globalThis.valueAccess.push(`read:${this.id}`); return descriptor.get.call(this); },
        set(value) { globalThis.valueAccess.push(`write:${this.id}`); descriptor.set.call(this, value); },
      });
    }
  });
  const values = await page.evaluate(() => globalThis.readNativeValues.flatMap((read) => read()));
  const editable = await page.locator("#editable").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#settings")).toHaveText("设置");
  assert.deepEqual(await page.evaluate(() => globalThis.readNativeValues.flatMap((read) => read())), values);
  assert.deepEqual(await page.evaluate(() => globalThis.valueAccess), []);
  assert.equal(await page.locator("#editable").evaluate((node) => node.outerHTML), editable);
  await setEnabled(false);
  assert.deepEqual(await page.evaluate(() => globalThis.readNativeValues.flatMap((read) => read())), values);
  assert.deepEqual(await page.evaluate(() => globalThis.valueAccess), []);
  await expect(page.locator("#settings")).toHaveText("Settings");
});

test("code, JSON, rendered markdown and rich editors remain byte-for-byte unchanged", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="settings">Settings</button></nav>
    <pre id="pre" data-protected><span>Input</span><button title="Copy">Copy</button></pre>
    <code id="code" data-protected>Save</code>
    <div id="json" class="json-view" data-protected><span>Output</span><span>{"Name":"Settings"}</span><span title="Value">Value</span></div>
    <article id="markdown" class="markdown" data-protected><h2>Settings</h2><p>Output</p><a title="Search">Search</a><table><tr><th>Name</th></tr></table></article>
    <div id="prose" class="prose" data-protected><p>Save</p><button>Delete</button></div>
    <div id="monaco" class="monaco-editor" data-protected><span>Input</span></div>
    <div id="codemirror" class="cm-editor" data-protected><span>Output</span></div>`);
  const beforeHTML = await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
  await setEnabled(true);
  await expect(page.locator("#settings")).toHaveText("设置");
  assert.deepEqual(await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), beforeHTML);
  await page.locator("#markdown").evaluate((node) => { node.innerHTML = "<h3>Traces</h3><p>Save</p>"; });
  await page.locator("#json").evaluate((node) => { node.firstElementChild.firstChild.data = "Input"; });
  const updatedHTML = await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  assert.deepEqual(await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), updatedHTML);
  await setEnabled(false);
  assert.deepEqual(await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), updatedHTML);
});

test("user table cells stay unchanged even when names exactly match UI dictionary words", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><a id="traces" href="/project/fixture/traces">Traces</a></nav>
    <table><thead><tr><th>Name</th><th>Input</th><th>Output</th></tr></thead>
      <tbody id="rows"><tr><td><a href="/project/fixture/traces/t1" title="Settings">Settings</a></td><td><span>Save</span></td><td><button aria-label="Output">Output</button></td></tr></tbody>
    </table>`);
  const rows = await page.locator("#rows").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#traces")).toHaveText("调用链");
  await expect(page.locator("th")).toHaveText(["名称", "输入", "输出"]);
  assert.equal(await page.locator("#rows").evaluate((node) => node.outerHTML), rows);
  await page.locator("#rows").evaluate((node) => { node.insertAdjacentHTML("beforeend", '<tr><td><a title="Save">Save</a></td><td>Input</td><td>Output</td></tr>'); });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  assert.equal(await page.locator("#rows tr").last().textContent(), "SaveInputOutput");
  await setEnabled(false);
  assert.equal(await page.locator("#rows tr").last().textContent(), "SaveInputOutput");
});

test("ARIA grid cells protect user names and their attributes", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><a id="traces" href="/project/fixture/traces">Traces</a></nav>
    <div role="grid"><div role="row"><div role="columnheader">Name</div></div>
      <div role="row" id="grid-row"><div role="gridcell"><a href="/project/fixture/traces" title="Traces">Traces</a></div><div role="cell">Delete</div></div>
    </div>`);
  const original = await page.locator("#grid-row").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#traces")).toHaveText("调用链");
  await expect(page.getByRole("columnheader")).toHaveText("名称");
  assert.equal(await page.locator("#grid-row").evaluate((node) => node.outerHTML), original);
});

test("placeholders inside rendered user markdown are protected with their contents", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="save">Save</button></nav>
    <article class="markdown" id="user-content"><p>Output</p><input placeholder="Search..." value="Save"></article>`);
  const original = await page.locator("#user-content").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#save")).toHaveText("保存");
  assert.equal(await page.locator("#user-content").evaluate((node) => node.outerHTML), original);
});

test("new text nodes inside protected code and user data are not read by the translator", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="save">Save</button></nav><pre id="code"></pre>
    <article id="markdown" class="markdown"></article><table><tbody><tr><td id="cell"></td></tr></tbody></table>`);
  await setEnabled(true);
  await expect(page.locator("#save")).toHaveText("保存");
  await page.evaluate(() => {
    globalThis.protectedReads = [];
    const descriptor = Object.getOwnPropertyDescriptor(Node.prototype, "nodeValue");
    for (const id of ["code", "markdown", "cell"]) {
      const text = document.createTextNode("Save");
      Object.defineProperty(text, "nodeValue", {
        configurable: true,
        get() { globalThis.protectedReads.push(id); return descriptor.get.call(this); },
        set(value) { descriptor.set.call(this, value); },
      });
      document.getElementById(id).append(text);
    }
  });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  assert.deepEqual(await page.evaluate(() => globalThis.protectedReads), [], "Excluded user content must be rejected before reading its text");
  assert.deepEqual(await page.locator("#code, #markdown, #cell").allTextContents(), ["Save", "Save", "Save"]);
});

for (const detail of ["traces/trace-123", "prompts/prompt-123", "datasets/dataset-123", "sessions/session-123", "observations/observation-123"]) {
  test(`detail page ${detail}: user headings and breadcrumb names remain English`, { timeout: 15000 }, async (t) => {
    const { page, setEnabled } = await fixture(t, `
      <aside><nav><a id="traces" href="/project/fixture/traces">Traces</a><a href="/project/fixture/settings">Settings</a></nav></aside>
      <main><nav aria-label="Breadcrumb"><a href="/project/fixture/traces">Traces</a><span id="breadcrumb" aria-current="page" title="Settings">Settings</span></nav>
        <h1 id="user-name" title="Settings">Settings</h1><div role="tablist"><button role="tab" id="details">Details</button></div>
        <dl><dt>Name</dt><dd id="user-description">Save</dd></dl>
      </main>`, { url: `https://cloud.langfuse.com/project/fixture/${detail}` });
    const original = await page.locator("#user-name, #breadcrumb, #user-description").evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
    await setEnabled(true);
    await expect(page.locator("#traces")).toHaveText("调用链");
    await expect(page.locator("#details")).toHaveText("详情");
    assert.deepEqual(await page.locator("#user-name, #breadcrumb, #user-description").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), original);
    await setEnabled(false);
    assert.deepEqual(await page.locator("#user-name, #breadcrumb, #user-description").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), original);
  });
}

test("React-style text updates, replacement nodes and later attribute updates translate", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="action">Save</button><div id="slot"></div></nav>
    <input id="search" placeholder="Search..."><button id="icon" title="Refresh" aria-label="Refresh">Refresh</button>`);
  await setEnabled(true);
  await expect(page.locator("#action")).toHaveText("保存");
  await page.evaluate(() => {
    document.querySelector("#action").firstChild.data = "Cancel";
    const inserted = document.createElement("button");
    inserted.id = "inserted";
    inserted.append(document.createTextNode("Create"));
    document.querySelector("#slot").replaceChildren(inserted);
    document.querySelector("#search").setAttribute("placeholder", "Search traces...");
    document.querySelector("#icon").setAttribute("title", "Copy");
    document.querySelector("#icon").setAttribute("aria-label", "Copy");
  });
  await expect(page.locator("#action")).toHaveText("取消");
  await expect(page.locator("#inserted")).toHaveText("创建");
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "搜索调用链…");
  await expect(page.locator("#icon")).toHaveAttribute("title", "复制");
  await expect(page.locator("#icon")).toHaveAttribute("aria-label", "复制");
  await page.locator("#action").evaluate((node) => { node.textContent = "Delete"; });
  await expect(page.locator("#action")).toHaveText("删除");
  await setEnabled(false);
  await expect(page.locator("#action")).toHaveText("Delete");
  await expect(page.locator("#inserted")).toHaveText("Create");
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "Search traces...");
  await expect(page.locator("#icon")).toHaveAttribute("title", "Copy");
});

test("restore preserves application updates and removed attributes before observer delivery", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="unchanged">Save</button><button id="changed">Cancel</button><button id="recognised">Create</button></nav>
    <input id="search" placeholder="Search..."><button id="icon" title="Copy" aria-label="Copy">Copy</button>`);
  await setEnabled(true);
  await expect(page.locator("#unchanged")).toHaveText("保存");
  await page.evaluate(() => {
    document.querySelector("#changed").firstChild.data = "Server changed this label";
    document.querySelector("#recognised").firstChild.data = "Delete";
    document.querySelector("#search").setAttribute("placeholder", "Search new records");
    document.querySelector("#icon").removeAttribute("title");
    document.querySelector("#icon").setAttribute("aria-label", "New application label");
    // Public popup API, called synchronously to cover a real MutationObserver race.
    globalThis.langfuseZhUI.setEnabled(false);
  });
  await expect(page.locator("#unchanged")).toHaveText("Save");
  await expect(page.locator("#changed")).toHaveText("Server changed this label");
  await expect(page.locator("#recognised")).toHaveText("Delete");
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "Search new records");
  assert.equal(await page.locator("#icon").getAttribute("title"), null);
  await expect(page.locator("#icon")).toHaveAttribute("aria-label", "New application label");
  await page.locator("#unchanged").evaluate((node) => { node.firstChild.data = "Cancel"; });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  await expect(page.locator("#unchanged")).toHaveText("Cancel");
});

test("restore after translation returns exact original whitespace and attributes", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, '<nav><button id="save">  Save\n</button><button id="copy" title="Copy" aria-label="Copy">Copy</button><input id="search" placeholder="Search..."></nav>');
  const original = await page.locator("nav").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#save")).toHaveText("保存");
  await setEnabled(false);
  assert.equal(await page.locator("nav").evaluate((node) => node.outerHTML), original);
});

test("repeated activation and sustained DOM churn settle without a mutation loop", { timeout: 30000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, '<nav><button id="live">Save</button><span id="ephemeral"></span></nav><input id="search" placeholder="Search...">');
  await setEnabled(true);
  await expect(page.locator("#live")).toHaveText("保存");
  for (let index = 0; index < 6; index++) await setEnabled(true);
  const result = await page.evaluate(async () => {
    let mutations = 0;
    const probe = new MutationObserver((records) => { mutations += records.length; });
    probe.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    const start = performance.now();
    let updates = 0;
    while (performance.now() - start < 5000) {
      document.querySelector("#live").firstChild.data = updates % 2 ? "Save" : "Cancel";
      document.querySelector("#search").setAttribute("placeholder", updates % 2 ? "Search..." : "Search traces...");
      const child = document.createElement("button");
      child.textContent = "Refresh";
      document.querySelector("#ephemeral").replaceChildren(child);
      updates++;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    document.querySelector("#live").firstChild.data = "Delete";
    await new Promise((resolve) => setTimeout(resolve, 150));
    const settled = mutations;
    await new Promise((resolve) => setTimeout(resolve, 150));
    probe.disconnect();
    return { updates, mutations, afterIdle: mutations - settled, duration: performance.now() - start };
  });
  t.diagnostic(`DOM churn: ${JSON.stringify(result)}`);
  assert.ok(result.updates >= 100, "Timers must continue to run during translation");
  assert.ok(result.duration < 15000, "The browser must remain responsive");
  assert.ok(result.mutations < result.updates * 30 + 100, "Translation must not amplify updates indefinitely");
  assert.equal(result.afterIdle, 0, "Translation must become idle once the application stops updating");
  await expect(page.locator("#live")).toHaveText("删除");
  for (let index = 0; index < 4; index++) {
    await setEnabled(false);
    await expect(page.locator("#live")).toHaveText("Delete");
    await setEnabled(true);
    await expect(page.locator("#live")).toHaveText("删除");
  }
});

for (const unrelated of [
  { url: "https://example.test/dashboard", title: "Customer Portal" },
  { url: "https://cloud.langfuse.com.evil.test/dashboard", title: "Customer Portal" },
  { url: "https://example.test/dashboard?next=https://cloud.langfuse.com", title: "Customer Portal" },
]) {
  test(`non-Langfuse page stays unchanged: ${unrelated.url}`, { timeout: 15000 }, async (t) => {
    const { page, popup, setEnabled } = await fixture(t, '<nav><a href="/traces">Traces</a><button>Settings</button></nav><label>Email</label><input placeholder="Search..."><h1>Overview</h1>', unrelated);
    const original = await page.locator("body").evaluate((node) => node.innerHTML);
    await setEnabled(true);
    assert.equal(await page.locator("body").evaluate((node) => node.innerHTML), original);
    if (!noTranslator) await expect(popup.getByRole("status")).toHaveText("当前页面未识别为 Langfuse。");
    await page.locator("nav").evaluate((node) => { node.insertAdjacentHTML("beforeend", "<button>Save</button>"); });
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
    assert.equal(await page.locator("nav button").last().textContent(), "Save");
    await setEnabled(false);
    assert.equal(await page.locator("input").getAttribute("placeholder"), "Search...");
  });
}

for (const mention of [
  { title: "Langfuse integration guide | Engineering notes", body: "<article>How to connect a tracing SDK.</article>" },
  { title: "Engineering tools directory", body: '<article><a href="https://langfuse.com">Langfuse website</a></article>' },
]) {
  test(`an unrelated article mentioning Langfuse stays unchanged: ${mention.title}`, { timeout: 15000 }, async (t) => {
    const { page, setEnabled } = await fixture(t, `${mention.body}<nav><button>Settings</button><button>Save</button></nav><input placeholder="Search...">`, {
      url: "https://notes.example.test/articles/observability", title: mention.title,
    });
    const original = await page.locator("body").evaluate((node) => node.innerHTML);
    await setEnabled(true);
    assert.equal(await page.locator("body").evaluate((node) => node.innerHTML), original);
  });
}

// --- v4.98.0 P0 regressions: sidebar role="group" caption DOM, route whitelist,
// heading whitelist / detail-route protection. Synthetic fixtures only. ---

test("v4.98 sidebar role=group captions translate only through their own aria-labelledby heading", { timeout: 30000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="Main">
      <div role="group" aria-labelledby=":r0:" id="sidebar-group">
        <div id=":r0:"><span id="caption-colon">Observability</span></div>
        <ul><li><a id="sidebar-traces" href="/project/fixture/traces">Traces</a></li></ul>
      </div>
      <div role="group" aria-labelledby="«r1»" id="second-group">
        <div id="«r1»"><span id="caption-guillemet">Evaluation</span></div>
      </div>
      <div role="group" aria-labelledby="heading:plain" id="plain-id-group">
        <div id="heading:plain"><span id="caption-plain">Settings</span></div>
      </div>
    </nav>
    <main>
      <p><span id="user-body-caption">Observability</span></p>
      <div><div><span id="user-nested-caption">Evaluation</span></div></div>
      <div role="group" id="mismatched-group" aria-labelledby=":r0:">
        <div id="wrong-heading"><span id="mismatched-caption">Evaluation</span></div>
      </div>
      <div role="group" id="no-labelledby-group">
        <div id="unreferenced-heading"><span id="unreferenced-caption">Observability</span></div>
      </div>
      <div role="group" id="empty-labelledby-group" aria-labelledby="">
        <div id="empty-ref-heading"><span id="empty-ref-caption">Settings</span></div>
      </div>
      <div role="group" id="multi-idref-group" aria-labelledby="multi-heading multi-extra">
        <div id="multi-heading"><span id="multi-idref-caption">Observability</span></div>
      </div>
      <div role="group" id="wrong-parent-group" aria-labelledby="nested-heading">
        <div><div id="nested-heading"><span id="wrong-parent-caption">Evaluation</span></div></div>
      </div>
      <span id="user-attrs" title="Settings" aria-label="Settings">Settings</span>
      <div role="group" id="user-attrs-group" aria-labelledby="missing-heading">
        <div id="attr-heading"><span id="attr-caption" title="Settings" aria-label="Settings">Settings</span></div>
      </div>
      <button id="real-button" title="Settings">Refresh</button>
    </main>`);
  await setEnabled(true);
  await expect(page.locator("#caption-colon")).toHaveText("可观测性");
  await expect(page.locator("#caption-guillemet")).toHaveText("评估");
  await expect(page.locator("#caption-plain")).toHaveText("设置");
  await expect(page.locator("#sidebar-traces")).toHaveText("调用链");
  // A real UI control (and its UI title) still translates.
  await expect(page.locator("#real-button")).toHaveText("刷新");
  await expect(page.locator("#real-button")).toHaveAttribute("title", "设置");
  // User body text, mismatched / unlabelled / multi-idref / wrong-parent groups and user attributes stay English.
  for (const [id, text] of [
    ["user-body-caption", "Observability"], ["user-nested-caption", "Evaluation"],
    ["mismatched-caption", "Evaluation"], ["unreferenced-caption", "Observability"],
    ["empty-ref-caption", "Settings"], ["multi-idref-caption", "Observability"],
    ["wrong-parent-caption", "Evaluation"], ["user-attrs", "Settings"], ["attr-caption", "Settings"],
  ]) await expect(page.locator("#" + id)).toHaveText(text);
  for (const id of ["user-attrs", "attr-caption"]) {
    await expect(page.locator("#" + id)).toHaveAttribute("title", "Settings");
    await expect(page.locator("#" + id)).toHaveAttribute("aria-label", "Settings");
  }
  // React can mount the sidebar after activation: a later-inserted group still translates.
  await page.locator("nav").evaluate((nav) => nav.insertAdjacentHTML("beforeend", '<div role="group" aria-labelledby="dyn:1"><div id="dyn:1"><span id="dynamic-caption">Evaluation</span></div></div>'));
  await expect(page.locator("#dynamic-caption")).toHaveText("评估");
  await setEnabled(false);
  await expect(page.locator("#caption-colon")).toHaveText("Observability");
  await expect(page.locator("#caption-guillemet")).toHaveText("Evaluation");
  await expect(page.locator("#caption-plain")).toHaveText("Settings");
  await expect(page.locator("#dynamic-caption")).toHaveText("Evaluation");
  await expect(page.locator("#real-button")).toHaveText("Refresh");
  await expect(page.locator("#real-button")).toHaveAttribute("title", "Settings");
});

test("v4.98 static route links translate while entity detail, unknown and retired paths stay English", { timeout: 30000 }, async (t) => {
  // Label text is an existing dictionary word, chosen only so the href whitelist is observable.
  const allowedLinks = [
    ["home", "/project/fixture", "Home", "首页"],
    ["dashboards", "/project/fixture/dashboards", "Dashboards", "仪表盘"],
    ["dashboards-new", "/project/fixture/dashboards/new", "Dashboards", "仪表盘"],
    ["traces", "/project/fixture/traces", "Traces", "调用链"],
    ["sessions", "/project/fixture/sessions", "Sessions", "会话"],
    ["users", "/project/fixture/users", "Users", "用户"],
    ["topics", "/project/fixture/topics", "Overview", "概览"],
    ["alerts", "/project/fixture/alerts", "Alerts", "告警"],
    ["alerts-new", "/project/fixture/alerts/new", "Alerts", "告警"],
    ["skills", "/project/fixture/skills", "Evaluation", "评估"],
    ["skills-new", "/project/fixture/skills/new", "Save", "保存"],
    ["prompts", "/project/fixture/prompts", "Prompts", "提示词"],
    ["prompts-new", "/project/fixture/prompts/new", "Prompts", "提示词"],
    ["playground", "/project/fixture/playground", "Playground", "试验场"],
    ["scores", "/project/fixture/scores", "Scores", "评分"],
    ["scores-analytics", "/project/fixture/scores/analytics", "Scores", "评分"],
    ["evaluators", "/project/fixture/evals", "Evaluators", "评估器"],
    ["evaluators-new", "/project/fixture/evals/new", "Evaluators", "评估器"],
    ["evaluators-legacy", "/project/fixture/evals/legacy", "Evaluators", "评估器"],
    ["evaluators-legacy-new", "/project/fixture/evals/legacy/new", "Evaluators", "评估器"],
    ["eval-configs", "/project/fixture/evals/configs", "Evaluation", "评估"],
    ["eval-templates-new", "/project/fixture/evals/templates/new", "Evaluation", "评估"],
    ["eval-v2", "/project/fixture/evals/v2", "Evaluators", "评估器"],
    ["eval-v2-rules", "/project/fixture/evals/v2/rules", "Evaluation", "评估"],
    ["eval-rules", "/project/fixture/evals/rules", "Evaluation", "评估"],
    ["eval-default-model", "/project/fixture/evals/default-model", "Evaluation", "评估"],
    ["eval-remap", "/project/fixture/evals/remap", "Evaluation", "评估"],
    ["annotation-queues", "/project/fixture/annotation-queues", "Annotation Queues", "人工标注队列"],
    ["datasets", "/project/fixture/datasets", "Datasets", "数据集"],
    ["experiments", "/project/fixture/experiments", "Experiments", "实验"],
    ["experiments-results", "/project/fixture/experiments/results", "Experiments", "实验"],
    ["automations", "/project/fixture/automations", "Settings", "设置"],
    ["widgets", "/project/fixture/widgets", "Overview", "概览"],
    ["project-setup", "/project/fixture/setup", "Settings", "设置"],
    ["observations-new", "/project/fixture/observations/new", "Observations", "观测记录"],
    ["settings", "/project/fixture/settings", "Settings", "设置"],
    ["settings-api-keys", "/project/fixture/settings/api-keys", "API Keys", "API 密钥"],
    ["settings-developer-tools", "/project/fixture/settings/developer-tools", "Models", "模型"],
    ["settings-llm-connections", "/project/fixture/settings/llm-connections", "LLM Connections", "模型连接"],
    ["settings-models", "/project/fixture/settings/models", "Models", "模型"],
    ["settings-protected-labels", "/project/fixture/settings/protected-prompt-labels", "Prompts", "提示词"],
    ["settings-scores", "/project/fixture/settings/scores", "Scores", "评分"],
    ["settings-members", "/project/fixture/settings/members", "Members", "成员"],
    ["settings-groups", "/project/fixture/settings/groups", "Members", "成员"],
    ["settings-integrations", "/project/fixture/settings/integrations", "Integrations", "集成"],
    ["settings-integration-posthog", "/project/fixture/settings/integrations/posthog", "Integrations", "集成"],
    ["settings-integration-web-callouts", "/project/fixture/settings/integrations/web-callouts", "Settings", "设置"],
    ["settings-exports", "/project/fixture/settings/exports", "Export", "导出"],
    ["settings-batch-actions", "/project/fixture/settings/batch-actions", "Actions", "操作"],
    ["settings-audit-logs", "/project/fixture/settings/audit-logs", "Settings", "设置"],
    ["settings-halo-automations", "/project/fixture/settings/halo-automations", "Settings", "设置"],
    ["settings-notifications", "/project/fixture/settings/notifications", "Settings", "设置"],
    ["settings-billing", "/project/fixture/settings/billing", "Billing", "账单"],
    ["settings-organization", "/project/fixture/settings/organization", "Organization", "组织"],
    ["settings-v4-migration", "/project/fixture/settings/v4-migration", "Settings", "设置"],
    ["organization", "/organization/fixture", "Projects", "项目"],
    ["organization-setup", "/organization/fixture/setup", "Settings", "设置"],
    ["organization-settings", "/organization/fixture/settings", "Settings", "设置"],
    ["organization-settings-feature-previews", "/organization/fixture/settings/feature-previews", "Settings", "设置"],
    ["organization-settings-api-keys", "/organization/fixture/settings/api-keys", "API Keys", "API 密钥"],
    ["organization-settings-llm-connections", "/organization/fixture/settings/llm-connections", "LLM Connections", "模型连接"],
    ["organization-settings-models", "/organization/fixture/settings/models", "Models", "模型"],
    ["organization-settings-members", "/organization/fixture/settings/members", "Members", "成员"],
    ["organization-settings-groups", "/organization/fixture/settings/groups", "Settings", "设置"],
    ["organization-settings-audit-logs", "/organization/fixture/settings/audit-logs", "Settings", "设置"],
    ["organization-settings-usage", "/organization/fixture/settings/usage", "Usage", "用量"],
    ["organization-settings-billing", "/organization/fixture/settings/billing", "Billing", "账单"],
    ["organization-settings-sso", "/organization/fixture/settings/sso", "Settings", "设置"],
    ["organization-settings-projects", "/organization/fixture/settings/projects", "Projects", "项目"],
    ["organization-settings-v4-migration", "/organization/fixture/settings/v4-migration", "Settings", "设置"],
    ["gateway", "/organization/fixture/ai-gateway", "Overview", "概览"],
    ["gateway-models", "/organization/fixture/ai-gateway/models", "Models", "模型"],
    ["gateway-budgets", "/organization/fixture/ai-gateway/budgets", "Usage", "用量"],
    ["gateway-guardrails", "/organization/fixture/ai-gateway/guardrails", "Evaluation", "评估"],
    ["gateway-api-keys", "/organization/fixture/ai-gateway/api-keys", "API Keys", "API 密钥"],
    ["v4-migration", "/v4-migration", "Overview", "概览"],
    ["account-settings", "/account/settings", "Settings", "设置"],
    ["background-migrations", "/background-migrations", "Settings", "设置"],
    ["setup", "/setup", "Settings", "设置"],
    ["sign-in", "/auth/sign-in", "Sign in", "登录"],
  ];
  // Entity links point at user data even when their visible text is a UI word.
  const blockedLinks = [
    ["entity-traces", "/project/fixture/traces/trace-1"],
    ["entity-datasets", "/project/fixture/datasets/ds-1"],
    ["entity-sessions", "/project/fixture/sessions/s-1"],
    ["entity-observations", "/project/fixture/observations/o-1"],
    ["entity-experiments", "/project/fixture/experiments/e-1"],
    ["entity-prompts-folder", "/project/fixture/prompts/folder/1"],
    ["entity-prompts-metrics", "/project/fixture/prompts/metrics"],
    ["entity-prompts-detail", "/project/fixture/prompts/prompt-detail"],
    ["entity-skills", "/project/fixture/skills/save"],
    ["entity-evals", "/project/fixture/evals/save"],
    ["entity-evals-legacy", "/project/fixture/evals/legacy/save"],
    ["entity-evals-v2", "/project/fixture/evals/v2/save"],
    ["entity-evals-configs", "/project/fixture/evals/configs/save"],
    ["entity-evals-templates", "/project/fixture/evals/templates/save"],
    ["entity-annotation-queues", "/project/fixture/annotation-queues/save"],
    ["entity-dashboards", "/project/fixture/dashboards/save"],
    ["entity-alerts", "/project/fixture/alerts/save"],
    ["entity-alerts-edit", "/project/fixture/alerts/save/edit"],
    ["entity-users", "/project/fixture/users/save"],
    ["entity-widgets", "/project/fixture/widgets/save"],
    ["entity-settings-model", "/project/fixture/settings/models/save"],
    ["entity-org-settings-model", "/organization/fixture/settings/models/save"],
    ["unknown-project-page", "/project/fixture/unknown"],
    ["retired-project-metrics", "/project/fixture/metrics"],
    ["retired-settings-slug", "/project/fixture/settings/general"],
    ["unknown-settings-slug", "/project/fixture/settings/unknown"],
    ["unknown-integration", "/project/fixture/settings/integrations/other"],
    ["unknown-org-settings-slug", "/organization/fixture/settings/unknown"],
    ["unknown-gateway-page", "/organization/fixture/ai-gateway/models/save"],
    ["unknown-auth-depth", "/auth/sign-in/extra"],
  ];
  const allowedHTML = allowedLinks.map(([id, href, label]) => '<a id="' + id + '" href="' + href + '">' + label + '</a>').join("");
  const blockedHTML = blockedLinks.map(([id, href]) => '<a id="' + id + '" href="' + href + '" title="Settings" aria-label="Settings">Save</a>').join("");
  const { page, setEnabled } = await fixture(t,
    '<nav id="allowed-links">' + allowedHTML + '</nav>' +
    '<nav id="allowed-attrs"><a id="allowed-with-attrs" href="/project/fixture/topics" title="Settings" aria-label="Settings">Overview</a></nav>' +
    '<nav id="blocked-links">' + blockedHTML + '</nav>');
  await setEnabled(true);
  await expect(page.locator("#allowed-with-attrs")).toHaveText("概览");
  await expect(page.locator("#allowed-with-attrs")).toHaveAttribute("title", "设置");
  await expect(page.locator("#allowed-with-attrs")).toHaveAttribute("aria-label", "设置");
  for (const [id, , , expected] of allowedLinks) await expect(page.locator("#" + id)).toHaveText(expected);
  for (const [id] of blockedLinks) {
    await expect(page.locator("#" + id)).toHaveText("Save");
    await expect(page.locator("#" + id)).toHaveAttribute("title", "Settings");
    await expect(page.locator("#" + id)).toHaveAttribute("aria-label", "Settings");
  }
  await setEnabled(false);
  for (const [id, , label] of allowedLinks) await expect(page.locator("#" + id)).toHaveText(label);
  await expect(page.locator("#allowed-with-attrs")).toHaveText("Overview");
  await expect(page.locator("#allowed-with-attrs")).toHaveAttribute("title", "Settings");
});

const v498DetailPages = [
  "/project/fixture/skills/save",
  "/project/fixture/evals/save",
  "/project/fixture/evals/legacy/save",
  "/project/fixture/evals/v2/save",
  "/project/fixture/evals/configs/save",
  "/project/fixture/evals/templates/save",
  "/project/fixture/settings/models/save",
  "/organization/fixture/settings/models/save",
  "/project/fixture/annotation-queues/save",
  "/project/fixture/dashboards/save",
  "/project/fixture/alerts/save",
  "/project/fixture/alerts/save/edit",
  "/project/fixture/users/save",
  "/project/fixture/widgets/save",
  "/project/fixture/traces/trace-123",
  "/project/fixture/prompts/prompt-123",
  "/project/fixture/datasets/dataset-123",
  "/project/fixture/sessions/session-123",
  "/project/fixture/observations/observation-123",
  "/project/fixture/experiments/experiment-123",
];
for (const detail of v498DetailPages) {
  test(`v4.98 detail route ${detail} keeps user headings, entity links and attributes English`, { timeout: 30000 }, async (t) => {
    const { page, setEnabled } = await fixture(t, `
      <aside><nav><a id="nav-traces" href="/project/fixture/traces">Traces</a><a id="nav-prompts" href="/project/fixture/prompts">Prompts</a></nav></aside>
      <main>
        <nav aria-label="Breadcrumb"><a id="breadcrumb-list" href="/project/fixture/traces">Traces</a><span id="breadcrumb-user" aria-current="page" title="Settings" aria-label="Settings">Settings</span></nav>
        <h1 id="entity-title" title="Settings" aria-label="Settings">Settings</h1>
        <h2 id="entity-heading" title="Save" aria-label="Save">Save</h2>
        <h3 id="entity-section" title="Evaluation" aria-label="Evaluation">Evaluation</h3>
        <a id="entity-link" href="/project/fixture/skills/save" title="Settings" aria-label="Settings">Settings</a>
        <a id="related-entity-link" href="/project/fixture/settings/models/other" title="Save">Save</a>
        <dl><dt>Name</dt><dd id="user-value">Save</dd></dl>
        <div role="tablist"><button role="tab" id="details-tab">Details</button><button role="tab" id="settings-tab" aria-label="Settings">Settings</button></div>
        <button id="save-button" title="Save" aria-label="Save">Save</button>
        <input id="search" placeholder="Search...">
      </main>`, { url: `https://cloud.langfuse.com${detail}` });
    const protectedNodes = "#entity-title, #entity-heading, #entity-section, #breadcrumb-user, #entity-link, #related-entity-link, #user-value";
    const snapshot = () => page.locator(protectedNodes).evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
    const before = await snapshot();
    await setEnabled(true);
    await expect(page.locator("#nav-traces")).toHaveText("调用链");
    await expect(page.locator("#nav-prompts")).toHaveText("提示词");
    await expect(page.locator("#details-tab")).toHaveText("详情");
    await expect(page.locator("#settings-tab")).toHaveText("设置");
    await expect(page.locator("#settings-tab")).toHaveAttribute("aria-label", "设置");
    await expect(page.locator("#save-button")).toHaveText("保存");
    await expect(page.locator("#save-button")).toHaveAttribute("title", "保存");
    await expect(page.locator("#save-button")).toHaveAttribute("aria-label", "保存");
    await expect(page.locator("#search")).toHaveAttribute("placeholder", "搜索…");
    assert.deepEqual(await snapshot(), before, "User-named headings, breadcrumb text, entity links and their attributes must stay English");
    await setEnabled(false);
    await expect(page.locator("#save-button")).toHaveText("Save");
    await expect(page.locator("#save-button")).toHaveAttribute("title", "Save");
    assert.deepEqual(await snapshot(), before);
  });
}

const v498FixedSubpages = [
  { path: "/project/fixture/evals/new", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/legacy", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/legacy/new", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/configs", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/configs/new", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/templates", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/templates/new", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/v2", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/v2/new", heading: "Evaluators", expected: "评估器" },
  { path: "/project/fixture/evals/v2/rules", heading: "Evaluation", expected: "评估" },
  { path: "/project/fixture/evals/rules", heading: "Evaluation", expected: "评估" },
  { path: "/project/fixture/evals/default-model", heading: "Evaluation", expected: "评估" },
  { path: "/project/fixture/evals/remap", heading: "Evaluation", expected: "评估" },
  { path: "/project/fixture/experiments/results", heading: "Experiments", expected: "实验" },
  { path: "/project/fixture/dashboards/new", heading: "Dashboards", expected: "仪表盘" },
  { path: "/project/fixture/alerts/new", heading: "Alerts", expected: "告警" },
  { path: "/project/fixture/skills/new", heading: "Evaluation", expected: "评估" },
  { path: "/project/fixture/observations/new", heading: "Observations", expected: "观测记录" },
  { path: "/project/fixture/prompts/new", heading: "Prompts", expected: "提示词" },
  { path: "/project/fixture/scores/analytics", heading: "Scores", expected: "评分" },
];
for (const subpage of v498FixedSubpages) {
  test(`v4.98 fixed sub-page ${subpage.path} still translates its static heading`, { timeout: 30000 }, async (t) => {
    const { page, setEnabled } = await fixture(t, `<main><h1 id="page-heading">${subpage.heading}</h1><button id="save">Save</button></main>`, { url: `https://cloud.langfuse.com${subpage.path}` });
    await setEnabled(true);
    await expect(page.locator("#page-heading")).toHaveText(subpage.expected);
    await expect(page.locator("#save")).toHaveText("保存");
  });
}

for (const top of [
  { path: "/v4-migration", heading: "Settings", expected: "设置" },
  { path: "/account/settings", heading: "Email", expected: "邮箱" },
  { path: "/background-migrations", heading: "Settings", expected: "设置" },
]) {
  test(`v4.98 top-level ${top.path} is recognized and translates known UI`, { timeout: 30000 }, async (t) => {
    const { page, popup, setEnabled } = await fixture(t, `<nav><a id="settings-link" href="/account/settings">Settings</a><a id="migration-link" href="/v4-migration">Overview</a></nav><main><h1 id="page-heading">${top.heading}</h1><button id="save">Save</button><input id="search" placeholder="Search..."></main>`,
      { url: `https://cloud.langfuse.com${top.path}`, title: "Langfuse" });
    await setEnabled(true);
    await expect(popup.getByRole("status")).toHaveText("中文已启用。");
    await expect(page.locator("#page-heading")).toHaveText(top.expected);
    await expect(page.locator("#save")).toHaveText("保存");
    await expect(page.locator("#search")).toHaveAttribute("placeholder", "搜索…");
    await expect(page.locator("#settings-link")).toHaveText("设置");
    await expect(page.locator("#migration-link")).toHaveText("概览");
  });
}

test("v4-migration path on an unrelated site stays unrecognized and unchanged", { timeout: 30000 }, async (t) => {
  const { page, popup, setEnabled } = await fixture(t, '<nav><a href="/project/fixture/traces">Traces</a></nav><main><h1>Migration status</h1><button id="save">Save</button><input id="search" placeholder="Search..."></main>',
    { url: "https://notes.example.test/v4-migration", title: "Migration notes" });
  const original = await page.locator("body").evaluate((node) => node.innerHTML);
  await setEnabled(true);
  await expect(popup.getByRole("status")).toHaveText("当前页面未识别为 Langfuse。");
  assert.equal(await page.locator("body").evaluate((node) => node.innerHTML), original);
});

// --- Merged-dictionary acceptance (4.98 dictionary merged; 295 audited heading
// additions are in extension/translate.js headings Set). Synthetic fixtures only. ---

test("merged dictionary: v4.98 sidebar groups and new navigation labels translate; user copy stays English", { timeout: 30000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="Main">
      <div role="group" aria-labelledby="grp-observability" id="group-observability">
        <div id="grp-observability"><span id="group-observability-label">Observability</span></div>
        <ul><li><a id="nav-traces" href="/project/fixture/traces">Traces</a></li></ul>
      </div>
      <div role="group" aria-labelledby="grp-ctx" id="group-context">
        <div id="grp-ctx"><span id="group-context-label">Context management</span></div>
        <ul>
          <li><a id="nav-skills" href="/project/fixture/skills">Skills</a></li>
          <li><a id="nav-prompts" href="/project/fixture/prompts">Prompts</a></li>
        </ul>
      </div>
      <div role="group" aria-labelledby="grp-eval" id="group-evaluation">
        <div id="grp-eval"><span id="group-evaluation-label">Evaluation</span></div>
        <ul>
          <li><a id="nav-topics" href="/project/fixture/topics">Topics</a></li>
          <li><a id="nav-human-annotation" href="/project/fixture/annotation-queues">Human annotation</a></li>
          <li><a id="nav-upgrade-plan" href="/project/fixture/settings/billing">Upgrade plan</a></li>
        </ul>
      </div>
      <div role="group" aria-labelledby="grp-gateway" id="group-gateway">
        <div id="grp-gateway"><span id="group-gateway-label">AI Gateway</span></div>
        <ul>
          <li><a id="nav-gateway-root" href="/organization/fixture/ai-gateway">AI Gateway</a></li>
          <li><a id="nav-gateway-models" href="/organization/fixture/ai-gateway/models">Connections &amp; Models</a></li>
          <li><a id="nav-gateway-keys" href="/organization/fixture/ai-gateway/api-keys">Gateway keys</a></li>
          <li><a id="nav-gateway-budgets" href="/organization/fixture/ai-gateway/budgets">Budgets</a></li>
          <li><a id="nav-gateway-guardrails" href="/organization/fixture/ai-gateway/guardrails">Guardrails</a></li>
        </ul>
      </div>
      <div role="group" aria-labelledby="grp-infra" id="group-infrastructure">
        <div id="grp-infra"><span id="group-infrastructure-label">Infrastructure</span></div>
        <ul><li><a id="nav-settings" href="/project/fixture/settings">Settings</a></li></ul>
      </div>
    </nav>
    <main>
      <p><span id="user-context-management">Context management</span></p>
      <p><span id="user-infrastructure">Infrastructure</span></p>
      <p><span id="user-ai-gateway">AI Gateway</span></p>
      <p><span id="user-topics">Topics</span></p>
      <p><span id="user-skills">Skills</span></p>
      <p><span id="user-human-annotation">Human annotation</span></p>
      <p><span id="user-upgrade-plan">Upgrade plan</span></p>
    </main>`);
  await setEnabled(true);
  await expect(page.locator("#group-observability-label")).toHaveText("可观测性");
  await expect(page.locator("#group-context-label")).toHaveText("上下文管理");
  await expect(page.locator("#group-evaluation-label")).toHaveText("评估");
  await expect(page.locator("#group-gateway-label")).toHaveText("AI 网关");
  await expect(page.locator("#group-infrastructure-label")).toHaveText("基础设施");
  // New top-level / settings navigation labels (routes whitelist + merged dictionary).
  await expect(page.locator("#nav-traces")).toHaveText("调用链");
  await expect(page.locator("#nav-topics")).toHaveText("主题");
  await expect(page.locator("#nav-skills")).toHaveText("技能");
  await expect(page.locator("#nav-prompts")).toHaveText("提示词");
  await expect(page.locator("#nav-human-annotation")).toHaveText("人工标注");
  await expect(page.locator("#nav-upgrade-plan")).toHaveText("升级套餐");
  await expect(page.locator("#nav-gateway-root")).toHaveText("AI 网关");
  await expect(page.locator("#nav-gateway-models")).toHaveText("连接与模型");
  await expect(page.locator("#nav-gateway-keys")).toHaveText("网关密钥");
  await expect(page.locator("#nav-gateway-budgets")).toHaveText("预算");
  await expect(page.locator("#nav-gateway-guardrails")).toHaveText("护栏");
  await expect(page.locator("#nav-settings")).toHaveText("设置");
  // User body text that happens to equal a dictionary word stays English.
  for (const [id, text] of [
    ["user-context-management", "Context management"], ["user-infrastructure", "Infrastructure"],
    ["user-ai-gateway", "AI Gateway"], ["user-topics", "Topics"], ["user-skills", "Skills"],
    ["user-human-annotation", "Human annotation"], ["user-upgrade-plan", "Upgrade plan"],
  ]) await expect(page.locator("#" + id)).toHaveText(text);
  await setEnabled(false);
  await expect(page.locator("#group-context-label")).toHaveText("Context management");
  await expect(page.locator("#group-infrastructure-label")).toHaveText("Infrastructure");
  await expect(page.locator("#nav-topics")).toHaveText("Topics");
  await expect(page.locator("#nav-upgrade-plan")).toHaveText("Upgrade plan");
});

test("merged dictionary: API Keys page translates labels, headers, dialogs and aria labels while user values and cells stay English", { timeout: 30000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <main>
      <div class="flex items-start justify-between gap-4">
        <h3 id="api-keys-heading">Project API Keys</h3>
        <button type="button" id="create-new-api-keys">Create new API keys</button>
      </div>
      <div id="api-keys-table">
        <div class="flex items-center gap-2">
          <button type="button" id="search-button" aria-label="Search"></button>
          <input id="api-key-search" type="search" placeholder="Search by name" value="Pricing">
          <button type="button" id="clear-search-button" aria-label="Clear search"></button>
        </div>
        <table>
          <thead>
            <tr>
              <th id="th-name"><div><span title="Name">Name</span></div></th>
              <th id="th-permissions"><div><span>Permissions</span></div></th>
              <th id="th-created-by"><div><span>Created By</span></div></th>
              <th id="th-public-key"><div><span>Public Key</span></div></th>
              <th id="th-secret-key"><div><span>Secret Key</span></div></th>
              <th id="th-expiration"><div><span>Expiration</span></div></th>
              <th id="th-created"><div><span>Created</span></div></th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr id="api-key-row">
              <td id="cell-name"><span title="Pricing">Pricing</span><button type="button" id="edit-name-action" aria-label="Edit name"></button></td>
              <td id="cell-permissions"><button type="button" id="permission-pill">Admin</button></td>
              <td id="cell-created-by"><span>Review &amp; Run</span></td>
              <td id="cell-public-key">pk-lf-1234</td>
              <td id="cell-secret-key">sk-lf-…abcd</td>
              <td id="cell-expiration"><span>No expiration</span></td>
              <td id="cell-created">2026-12-26</td>
              <td><button type="button" id="row-actions-button" aria-label="Open actions menu"></button></td>
            </tr>
          </tbody>
        </table>
        <div role="menu" aria-label="Row actions">
          <div role="menuitem" id="edit-name-menu-item">Edit name</div>
          <div role="menuitem" id="delete-key-menu-item">Delete API key</div>
        </div>
      </div>
      <div role="dialog" aria-labelledby="create-key-title" id="create-key-dialog">
        <h2 id="create-key-title">Create API key</h2>
        <label for="api-key-name-input" id="api-key-name-label">Name</label>
        <input id="api-key-name-input" value="Pricing" placeholder="e.g. Production server">
        <button type="button" id="dialog-cancel">Cancel</button>
        <button type="button" id="dialog-create">Create API key</button>
      </div>
      <div role="dialog" aria-labelledby="edit-key-name-title" id="edit-key-name-dialog">
        <h2 id="edit-key-name-title">Edit API key name</h2>
        <label for="edit-api-key-name-input" id="edit-api-key-name-label">Name</label>
        <input id="edit-api-key-name-input" value="Review &amp; Run">
        <button type="button" id="edit-name-save">Save</button>
        <button type="button" id="edit-name-cancel">Cancel</button>
      </div>
      <div role="dialog" aria-labelledby="delete-key-title" id="delete-key-dialog">
        <h2 id="delete-key-title">Delete API key</h2>
        <p>Are you sure you want to delete this API key? This action cannot be undone.</p>
        <button type="button" id="delete-cancel">Cancel</button>
        <button type="button" id="delete-confirm">Permanently delete</button>
      </div>
    </main>`, { url: "https://cloud.langfuse.com/project/fixture/settings/api-keys" });
  await setEnabled(true);
  // Page title (Header -> h3) and the CreateApiKeyButton.
  await expect(page.locator("#api-keys-heading")).toHaveText("项目 API 密钥");
  await expect(page.locator("#create-new-api-keys")).toHaveText("创建 API 密钥");
  // SearchInput: search/clear aria labels and the placeholder translate; typed/input value is never touched.
  await expect(page.locator("#search-button")).toHaveAttribute("aria-label", "搜索");
  await expect(page.locator("#clear-search-button")).toHaveAttribute("aria-label", "清除搜索");
  await expect(page.locator("#api-key-search")).toHaveAttribute("placeholder", "按名称搜索");
  await expect(page.locator("#api-key-search")).toHaveValue("Pricing");
  // Table column headers are <th> controls.
  await expect(page.locator("#th-name")).toHaveText("名称");
  await expect(page.locator("#th-permissions")).toHaveText("权限");
  await expect(page.locator("#th-created-by")).toHaveText("创建者");
  await expect(page.locator("#th-public-key")).toHaveText("公钥");
  await expect(page.locator("#th-secret-key")).toHaveText("私钥");
  await expect(page.locator("#th-expiration")).toHaveText("过期时间");
  await expect(page.locator("#th-created")).toHaveText("创建时间");
  // Row actions: IconButton aria labels and menu items translate.
  await expect(page.locator("#edit-name-action")).toHaveAttribute("aria-label", "编辑名称");
  await expect(page.locator("#row-actions-button")).toHaveAttribute("aria-label", "打开操作菜单");
  await expect(page.locator("#edit-name-menu-item")).toHaveText("编辑名称");
  await expect(page.locator("#delete-key-menu-item")).toHaveText("删除 API 密钥");
  // User table cells (td) stay English even when the text equals new dictionary words.
  await expect(page.locator("#cell-name")).toContainText("Pricing");
  await expect(page.locator("#cell-name > span")).toHaveText("Pricing");
  await expect(page.locator("#cell-name > span")).toHaveAttribute("title", "Pricing");
  await expect(page.locator("#cell-created-by")).toHaveText("Review & Run");
  // A text-bearing button inside td (role name data) stays protected; only icon-only row action buttons translate.
  await expect(page.locator("#cell-permissions")).toHaveText("Admin");
  await expect(page.locator("#permission-pill")).toHaveText("Admin");
  await expect(page.locator("#cell-expiration")).toHaveText("No expiration");
  await expect(page.locator("#cell-public-key")).toHaveText("pk-lf-1234");
  // Dialog titles are Radix Dialog.Title -> h2 (headings whitelist + merged dictionary).
  await expect(page.locator("#create-key-title")).toHaveText("创建 API 密钥");
  await expect(page.locator("#edit-key-name-title")).toHaveText("编辑 API 密钥名称");
  await expect(page.locator("#delete-key-title")).toHaveText("删除 API 密钥");
  // Dialog labels, buttons and placeholders translate; input values stay byte-for-byte.
  await expect(page.locator("#api-key-name-label")).toHaveText("名称");
  await expect(page.locator("#api-key-name-input")).toHaveAttribute("placeholder", "例如 Production server");
  await expect(page.locator("#api-key-name-input")).toHaveValue("Pricing");
  await expect(page.locator("#dialog-create")).toHaveText("创建 API 密钥");
  await expect(page.locator("#dialog-cancel")).toHaveText("取消");
  await expect(page.locator("#edit-api-key-name-label")).toHaveText("名称");
  await expect(page.locator("#edit-api-key-name-input")).toHaveValue("Review & Run");
  await expect(page.locator("#edit-name-save")).toHaveText("保存");
  await expect(page.locator("#edit-name-cancel")).toHaveText("取消");
  await expect(page.locator("#delete-cancel")).toHaveText("取消");
  await expect(page.locator("#delete-confirm")).toHaveText("永久删除");
  await setEnabled(false);
  await expect(page.locator("#api-keys-heading")).toHaveText("Project API Keys");
  await expect(page.locator("#api-key-search")).toHaveAttribute("placeholder", "Search by name");
  await expect(page.locator("#create-key-title")).toHaveText("Create API key");
  await expect(page.locator("#api-key-name-input")).toHaveValue("Pricing");
  await expect(page.locator("#edit-name-action")).toHaveAttribute("aria-label", "Edit name");
  await expect(page.locator("#row-actions-button")).toHaveAttribute("aria-label", "Open actions menu");
});

test("merged dictionary: Model Definitions settings page translates static headings, table headers and dialogs while model cells and inputs stay English", { timeout: 30000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <main>
      <div class="flex items-start justify-between gap-4">
        <h3 id="model-definitions-heading">Model definitions</h3>
        <p id="model-definitions-description">Model definitions store the prices Langfuse uses to calculate the cost of generations. The match pattern decides which definition applies.</p>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" id="models-search-button" aria-label="Search"></button>
        <input id="models-search-input" type="search" placeholder="Search models" value="Pricing">
        <button type="button" id="models-clear-search" aria-label="Clear search"></button>
      </div>
      <div role="toolbar">
        <button type="button" id="test-model-match-button">Test Model Match</button>
        <button type="button" id="add-model-definition-button">Add Model Definition</button>
      </div>
      <table>
        <thead>
          <tr>
            <th id="th-model-name"><div><span>Model name</span></div></th>
            <th id="th-maintainer"><div><span>Maintainer</span></div></th>
            <th id="th-match-pattern"><div><span>Match Pattern</span></div></th>
            <th id="th-last-used"><div><span>Last used</span></div></th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr id="model-row">
            <td id="cell-model-name"><span title="Pricing">Pricing</span></td>
            <td id="cell-maintainer"><span>Review &amp; Run</span></td>
            <td id="cell-match-pattern"><span>Create Model</span></td>
            <td id="cell-last-used"><span>Pricing</span></td>
            <td><button type="button" id="model-actions-button" aria-label="Open actions menu"></button></td>
          </tr>
        </tbody>
      </table>
      <div role="menu" aria-label="Row actions">
        <div role="menuitem" id="edit-model-action">Edit model</div>
        <div role="menuitem" id="delete-model-action">Delete model</div>
      </div>
      <div role="dialog" aria-labelledby="create-model-title" id="create-model-dialog">
        <h2 id="create-model-title">Create Model</h2>
        <label for="model-name-input" id="label-model-name">Model Name</label>
        <input id="model-name-input" value="Review &amp; Run">
        <label for="model-match-input" id="label-match-pattern">Match pattern</label>
        <input id="model-match-input" value="^pricing$">
        <label for="model-prices-input" id="label-prices">Prices</label>
        <div><span id="usage-type-column">Usage type</span><span id="price-per-unit-column">Price per unit</span></div>
        <input id="model-price-input" placeholder="Price per unit" value="0.42">
        <button type="button" id="add-tier-button">Add Custom Pricing Tier</button>
        <button type="button" id="submit-model-button">Submit</button>
        <button type="button" id="cancel-model-button">Cancel</button>
      </div>
      <div role="dialog" aria-labelledby="test-match-title" id="test-match-dialog">
        <h2 id="test-match-title">Test Model Match</h2>
        <div role="group" aria-label="Usage details"><button type="button" id="add-usage-type-button">Add Usage Type</button></div>
        <button type="button" id="close-test-match">Close</button>
      </div>
      <div role="dialog" aria-labelledby="delete-model-title" id="delete-model-dialog">
        <h2 id="delete-model-title">Delete model?</h2>
        <button type="button" id="delete-model-cancel">Cancel</button>
      </div>
    </main>`, { url: "https://cloud.langfuse.com/project/fixture/settings/models" });
  const descriptionBefore = await page.locator("#model-definitions-description").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  // ModelsSettings: <Header title="Model definitions" /> (h3) and TableCard search/toolbar controls.
  await expect(page.locator("#model-definitions-heading")).toHaveText("模型定义");
  assert.equal(await page.locator("#model-definitions-description").evaluate((node) => node.outerHTML), descriptionBefore, "Free-form copy is never scanned");
  await expect(page.locator("#models-search-button")).toHaveAttribute("aria-label", "搜索");
  await expect(page.locator("#models-clear-search")).toHaveAttribute("aria-label", "清除搜索");
  await expect(page.locator("#models-search-input")).toHaveAttribute("placeholder", "搜索模型");
  await expect(page.locator("#models-search-input")).toHaveValue("Pricing");
  await expect(page.locator("#test-model-match-button")).toHaveText("测试模型匹配");
  await expect(page.locator("#add-model-definition-button")).toHaveText("添加模型定义");
  // ModelDefinitionsTable column headers and row actions.
  await expect(page.locator("#th-model-name")).toHaveText("模型名称");
  await expect(page.locator("#th-maintainer")).toHaveText("维护方");
  await expect(page.locator("#th-match-pattern")).toHaveText("匹配模式");
  await expect(page.locator("#th-last-used")).toHaveText("最近使用");
  await expect(page.locator("#model-actions-button")).toHaveAttribute("aria-label", "打开操作菜单");
  await expect(page.locator("#edit-model-action")).toHaveText("编辑模型");
  await expect(page.locator("#delete-model-action")).toHaveText("删除模型");
  // User/model table cells (td) stay English even when they equal new dictionary words.
  await expect(page.locator("#cell-model-name > span")).toHaveText("Pricing");
  await expect(page.locator("#cell-model-name > span")).toHaveAttribute("title", "Pricing");
  await expect(page.locator("#cell-maintainer")).toHaveText("Review & Run");
  await expect(page.locator("#cell-match-pattern")).toHaveText("Create Model");
  await expect(page.locator("#cell-last-used")).toHaveText("Pricing");
  // UpsertModelFormDialog: Radix Dialog.Title h2 plus form labels and price placeholder.
  await expect(page.locator("#create-model-title")).toHaveText("创建模型");
  await expect(page.locator("#label-model-name")).toHaveText("模型名称");
  await expect(page.locator("#model-name-input")).toHaveValue("Review & Run");
  await expect(page.locator("#label-prices")).toHaveText("价格");
  await expect(page.locator("#model-price-input")).toHaveAttribute("placeholder", "每单位价格");
  await expect(page.locator("#model-price-input")).toHaveValue("0.42");
  await expect(page.locator("#add-tier-button")).toHaveText("添加自定义定价层级");
  await expect(page.locator("#submit-model-button")).toHaveText("提交");
  await expect(page.locator("#cancel-model-button")).toHaveText("取消");
  // TestModelMatchDialog and DeleteModel confirmation titles.
  await expect(page.locator("#test-match-title")).toHaveText("测试模型匹配");
  await expect(page.locator("#add-usage-type-button")).toHaveText("添加用量类型");
  await expect(page.locator("#close-test-match")).toHaveText("关闭");
  await expect(page.locator("#delete-model-title")).toHaveText("删除模型？");
  await expect(page.locator("#delete-model-cancel")).toHaveText("取消");
  await setEnabled(false);
  await expect(page.locator("#model-definitions-heading")).toHaveText("Model definitions");
  await expect(page.locator("#create-model-title")).toHaveText("Create Model");
  await expect(page.locator("#label-prices")).toHaveText("Prices");
  await expect(page.locator("#model-actions-button")).toHaveAttribute("aria-label", "Open actions menu");
});

test("merged dictionary: table date-range presets, My Views, Row height and Search controls translate; user text stays English", { timeout: 30000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <main>
      <div id="date-presets">
        <button type="button" id="past-hour" aria-pressed="true">Past 1 hour</button>
        <button type="button" id="past-week">Past 7 days</button>
        <button type="button" id="past-year">Past 1 year</button>
      </div>
      <button type="button" id="my-views-button" title="My Views"><span id="my-views-label">My Views</span></button>
      <button type="button" id="row-height-button" title="Row height" aria-label="Row height"><svg aria-hidden="true"></svg></button>
      <button type="button" id="row-height-aria-button" aria-label="Row height"></button>
      <div class="relative">
        <button type="button" id="table-search-button" aria-label="Search"></button>
        <input id="table-search" type="search" placeholder="Search..." value="Past 1 hour">
      </div>
      <p><span id="user-past-range">Past 1 hour</span></p>
      <p><span id="user-saved-view-name">My Views</span></p>
    </main>`);
  await setEnabled(true);
  // DateRangeInput presets are real <button> elements.
  await expect(page.locator("#past-hour")).toHaveText("过去 1 小时");
  await expect(page.locator("#past-week")).toHaveText("过去 7 天");
  await expect(page.locator("#past-year")).toHaveText("过去 1 年");
  // TableViewPresetsButton (button title + inner span label).
  await expect(page.locator("#my-views-button")).toHaveAttribute("title", "我的视图");
  await expect(page.locator("#my-views-label")).toHaveText("我的视图");
  // Row height controls travel through title / aria-label on buttons.
  await expect(page.locator("#row-height-button")).toHaveAttribute("title", "行高");
  await expect(page.locator("#row-height-button")).toHaveAttribute("aria-label", "行高");
  await expect(page.locator("#row-height-aria-button")).toHaveAttribute("aria-label", "行高");
  // SearchInput icon button aria-label and the placeholder; the typed value is not touched.
  await expect(page.locator("#table-search-button")).toHaveAttribute("aria-label", "搜索");
  await expect(page.locator("#table-search")).toHaveAttribute("placeholder", "搜索…");
  await expect(page.locator("#table-search")).toHaveValue("Past 1 hour");
  // User copy equal to the same words stays English.
  await expect(page.locator("#user-past-range")).toHaveText("Past 1 hour");
  await expect(page.locator("#user-saved-view-name")).toHaveText("My Views");
  await setEnabled(false);
  await expect(page.locator("#past-hour")).toHaveText("Past 1 hour");
  await expect(page.locator("#past-year")).toHaveText("Past 1 year");
  await expect(page.locator("#my-views-button")).toHaveAttribute("title", "My Views");
  await expect(page.locator("#row-height-button")).toHaveAttribute("title", "Row height");
  await expect(page.locator("#table-search")).toHaveAttribute("placeholder", "Search...");
});

test("merged dictionary semantics: Next/Previous, First/Last/System and pagination labels translate correctly", { timeout: 30000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <main>
      <button type="button" id="next">Next</button>
      <button type="button" id="previous">Previous</button>
      <button type="button" id="first">First</button>
      <label id="last">Last</label>
      <label id="system">System</label>
      <button type="button" id="next-page-button"><span class="sr-only" id="next-page-sr">Go to next page</span></button>
      <button type="button" id="next-page-aria-button" aria-label="Go to next page"></button>
      <button type="button" id="previous-page-button"><span class="sr-only" id="previous-page-sr">Go to previous page</span></button>
      <button type="button" id="first-page-button"><span class="sr-only" id="first-page-sr">Go to first page</span></button>
      <button type="button" id="last-page-button"><span class="sr-only" id="last-page-sr">Go to last page</span></button>
    </main>`);
  await setEnabled(true);
  await expect(page.locator("#next")).toHaveText("下一步");
  await expect(page.locator("#previous")).toHaveText("上一步");
  await expect(page.locator("#first")).toHaveText("第一个");
  await expect(page.locator("#last")).toHaveText("最后一个");
  await expect(page.locator("#system")).toHaveText("系统");
  // DataTablePagination renders sr-only text inside its page buttons, and keeps aria-labels in Chinese.
  await expect(page.locator("#next-page-sr")).toHaveText("转到下一页");
  await expect(page.locator("#next-page-aria-button")).toHaveAttribute("aria-label", "转到下一页");
  await expect(page.locator("#previous-page-sr")).toHaveText("转到上一页");
  await expect(page.locator("#first-page-sr")).toHaveText("转到首页");
  await expect(page.locator("#last-page-sr")).toHaveText("转到末页");
  await setEnabled(false);
  await expect(page.locator("#next")).toHaveText("Next");
  await expect(page.locator("#previous")).toHaveText("Previous");
  await expect(page.locator("#first")).toHaveText("First");
  await expect(page.locator("#last")).toHaveText("Last");
  await expect(page.locator("#system")).toHaveText("System");
  await expect(page.locator("#next-page-aria-button")).toHaveAttribute("aria-label", "Go to next page");
});

const v498MergedDetailRoutes = [
  "/project/fixture/evals/foo",
  "/project/fixture/skills/foo",
  "/project/fixture/settings/models/foo",
];
for (const detail of v498MergedDetailRoutes) {
  test(`merged dictionary: detail route ${detail} keeps whitelisted user heading text (Review & Run / Create Model / Pricing / Model configuration / Model definitions) and entity links English`, { timeout: 30000 }, async (t) => {
    const { page, setEnabled } = await fixture(t, `
      <main>
        <h1 id="user-h1" title="Review &amp; Run" aria-label="Review &amp; Run">Review &amp; Run</h1>
        <h2 id="user-h2" title="Create Model" aria-label="Create Model">Create Model</h2>
        <h3 id="user-h3" title="Pricing">Pricing</h3>
        <h3 id="static-model-configuration">Model configuration</h3>
        <h3 id="static-model-definitions">Model definitions</h3>
        <a id="entity-link" href="/project/fixture/settings/models/bar" title="Pricing" aria-label="Pricing">Pricing</a>
        <button type="button" id="save-button" title="Save">Save</button>
      </main>`, { url: `https://cloud.langfuse.com${detail}` });
    const protectedNodes = "#user-h1, #user-h2, #user-h3, #static-model-configuration, #static-model-definitions, #entity-link";
    const snapshot = () => page.locator(protectedNodes).evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
    const before = await snapshot();
    await setEnabled(true);
    await expect(page.locator("#save-button")).toHaveText("保存");
    await expect(page.locator("#save-button")).toHaveAttribute("title", "保存");
    assert.deepEqual(await snapshot(), before, "detail routes must keep h1-h3 user heading text and entity links/attributes English even when the words are dictionary entries");
    await expect(page.locator("#user-h1")).toHaveText("Review & Run");
    await expect(page.locator("#user-h2")).toHaveText("Create Model");
    await expect(page.locator("#user-h3")).toHaveText("Pricing");
    await expect(page.locator("#static-model-configuration")).toHaveText("Model configuration");
    await expect(page.locator("#static-model-definitions")).toHaveText("Model definitions");
    await setEnabled(false);
    await expect(page.locator("#save-button")).toHaveText("Save");
    assert.deepEqual(await snapshot(), before);
  });
}
