/**
 * Mermaid fence contract: slot identity, the content refusal rules, and the
 * packaged chunk. Rendering itself needs a browser and is verified by hand.
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const registrations = [];
globalThis.window = {
  __ModuleLoader__: {
    load: (spec) => {
      registrations.push(spec);
    },
  },
};

const react = { createElement: () => null, useState: (value) => [value, () => {}], useEffect: () => {}, useRef: (value) => ({ current: value }), Component: class Component {} };
const reactDom = { createPortal: (node) => node };

await import("../client.js?mermaid-test");
const bundle = registrations[0].factory((name) => {
  if (name === "react") return react;
  if (name === "react-dom") return reactDom;
  throw new Error(`unexpected module ${name}`);
});

test("the mermaid layer is keyed by language and has a stable id", () => {
  const definition = bundle.internals.mermaidFenceDefinition();
  assert.deepEqual(definition, {
    name: "conversation.chat.markdown.fence",
    key: "mermaid",
    id: "dsh-hnflow/fence/mermaid",
  });
});

test("mermaid content strips directives and refuses unsafe or oversized bodies", () => {
  const { sanitizeMermaid } = bundle.internals;
  assert.equal(sanitizeMermaid("flowchart TD\n  A --> B").reason, null);
  assert.equal(sanitizeMermaid("%%{init: {'theme':'dark'}}%%\nflowchart TD\n A-->B").code.startsWith("flowchart"), true);
  assert.equal(sanitizeMermaid("x".repeat(20001)).reason, "图过大");
  assert.equal(sanitizeMermaid("flowchart TD\n A[image] --> B").reason, "不支持外部图片");
  assert.equal(sanitizeMermaid("flowchart TD\n click A callback").reason, "不支持 click 指令");
  assert.equal(sanitizeMermaid("  ").reason, "空图");
});

test("the package ships the lazy chunk and its license", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(manifest.files.includes("client.mermaid.js"));
  assert.ok(manifest.files.includes("vendor/"));
  const chunk = await readFile(new URL("../client.mermaid.js", import.meta.url), "utf8");
  assert.match(chunk.slice(0, 400), /mermaid 11\.12\.2/);
  assert.match(chunk, /chunk: "client\.mermaid\.js"/u);
  assert.equal(chunk.includes("factory: () => globalThis.mermaid"), true);
  const license = await readFile(new URL("../vendor/mermaid.LICENSE", import.meta.url), "utf8");
  assert.match(license, /MIT License/u);
});

test("the fence installs a non-passive wheel listener and clears failed renders", async () => {
  const source = await readFile(new URL("../client.js", import.meta.url), "utf8");
  assert.match(source, /addEventListener\("wheel", onWheel, \{ passive: false \}\)/u);
  assert.match(source, /clearMermaidRender\(renderId\)/u);
  assert.equal(/onWheel,\s*\n\s*onPointerDown/u.test(source), false);
});

test("the chunk registers a mermaid namespace under the package id", async () => {
  const loaded = [];
  globalThis.window = { __ModuleLoader__: { load: (spec) => loaded.push(spec) } };
  const chunk = await readFile(new URL("../client.mermaid.js", import.meta.url), "utf8");
  vm.runInThisContext(chunk, { filename: "client.mermaid.js" });
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, "dsh-hnflow");
  assert.equal(loaded[0].chunk, "client.mermaid.js");
  const api = loaded[0].factory();
  assert.equal(typeof api.initialize, "function");
  assert.equal(typeof api.render, "function");
});
