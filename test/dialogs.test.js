// Runs the dialogs' own script with a stand-in page, as Live's Mac web view would.
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { chooseTempo, showMessage } from "../src/dialogs.js";

/** Presses the button whose label is given, and returns what the page sends to Live. */
function press(html, label) {
  const sent = [];
  const value = html.match(/value="([\d.]+)" checked/)?.[1];
  const window = { webkit: { messageHandlers: { live: { postMessage: (m) => sent.push(m) } } } };
  const page = vm.createContext({
    window,
    addEventListener() {},
    document: { querySelector: () => ({ value }) },
  });
  vm.runInContext(html.match(/<script>([\s\S]*)<\/script>/)[1], page);
  const [, onclick] = html.match(new RegExp(`onclick="([^"]*)">${label}</button>`));
  vm.runInContext(onclick, page);
  assert.equal(sent[0].method, "close_and_send");
  assert.equal(sent[0].params.length, 1);
  return sent[0].params[0];
}
const ui = (label) => ({
  showModalDialog: async (url) => press(decodeURIComponent(url.slice("data:text/html,".length)), label),
});

test("Set Tempo sends the chosen BPM, Cancel sends nothing", async () => {
  assert.equal(await chooseTempo(ui("Set Tempo"), "Loop", 123.873, 1), 123.87);
  assert.equal(await chooseTempo(ui("Set Tempo"), "Loop", 123.873, 0.5), 61.94);
  assert.equal(await chooseTempo(ui("Cancel"), "Loop", 123.873, 1), null);
});

test("messages close with OK", async () => {
  await showMessage(ui("OK"), "Hello");
});
