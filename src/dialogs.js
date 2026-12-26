import { formatBpm, MAX_TEMPO, MIN_TEMPO } from "./tempo.js";

const escape = (s) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (body) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>Set Tempo from Clip</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; min-height: 100vh; display: flex; flex-direction: column; gap: 10px;
         background: #383838; color: #eee; font: 13px/1.45 -apple-system, "Segoe UI", sans-serif; }
  p { margin: 0; overflow-wrap: anywhere; }
  .options { display: flex; gap: 18px; font-size: 15px; }
  label { display: flex; align-items: center; gap: 6px; }
  .buttons { margin-top: auto; display: flex; justify-content: flex-end; gap: 8px; }
  button { min-width: 88px; padding: 6px 12px; border: 0; border-radius: 3px; font: inherit;
           background: #5a5a5a; color: #fff; }
  button.main { background: #ffa500; color: #000; }
</style></head><body>${body}
<script>
  function finish(value) {
    const message = { method: "close_and_send", params: [JSON.stringify(value)] };
    if (window.webkit?.messageHandlers?.live) window.webkit.messageHandlers.live.postMessage(message);
    else window.chrome?.webview?.postMessage(message);
  }
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") finish(null);
    if (e.key === "Enter") { e.preventDefault(); document.querySelector(".main").click(); }
  });
</script></body></html>`;

const open = (ui, html, width, height) =>
  ui.showModalDialog(`data:text/html,${encodeURIComponent(html)}`, width, height);

/** Shows a message with an OK button. */
export async function showMessage(ui, text) {
  await open(
    ui,
    page(`<p>${escape(text)}</p>
<div class="buttons"><button class="main" onclick="finish(null)">OK</button></div>`),
    380,
    190,
  );
}

/** Lets the person confirm an estimate, or take half or double. Null means cancel. */
export async function chooseTempo(ui, clipName, bpm, factor) {
  const options = [0.5, 1, 2]
    .map((f) => ({ f, value: Math.round(bpm * f * 100) / 100 }))
    .filter(({ value }) => value >= MIN_TEMPO && value <= MAX_TEMPO);
  const checked = options.some((o) => o.f === factor) ? factor : 1;
  const radios = options
    .map(
      ({ f, value }) =>
        `<label><input type="radio" name="bpm" value="${value}"${f === checked ? " checked" : ""}>${formatBpm(value)}</label>`,
    )
    .join("");
  const result = await open(
    ui,
    page(`<p>“${escape(clipName)}” isn't warped, so this tempo is an estimate from its audio.</p>
<div class="options">${radios}</div>
<div class="buttons"><button onclick="finish(null)">Cancel</button>
<button class="main" onclick="finish(Number(document.querySelector('input:checked').value))">Set Tempo</button></div>`),
    380,
    190,
  );
  let value = null;
  try {
    value = JSON.parse(result);
  } catch {
    // Closed without an answer.
  }
  return options.some((o) => o.value === value) ? value : null;
}
