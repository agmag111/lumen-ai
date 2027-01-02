/* ---------- request ---------- */
var LOCAL_SYSTEM = "Ты — умный русскоязычный ассистент. Отвечай кратко, по делу и понятно: 2–6 предложений или список, если вопрос просит перечислить. Не выдумывай факты: если не уверен — честно скажи. Если в сообщении есть «Данные веб-поиска» — опирайся на них и называй источник [1], [2]. Оформляй ответ в Markdown: списки, **жирный**, `код`.";
function isLocalProvider(id) { return id === "flowerai" || id === "ollama"; }
function effectiveSystem() {
  var sys = (state.system || "").trim();
  if (isLocalProvider(state.provider) && (sys === DEFAULT_SYSTEM || !sys)) return LOCAL_SYSTEM;
  return sys;
}
function buildMessages(searchCtx) {
  var msgs = [];
  var sys = effectiveSystem();
  if (sys) msgs.push({ role: "system", content: sys });
  if (searchCtx) msgs.push({ role: "system", content: searchCtx });
  var limit = isLocalProvider(state.provider) ? 8 : 20;
  var start = Math.max(0, history.length - limit);
  for (var i = start; i < history.length; i++) msgs.push(history[i]);
  return msgs;
}
function errTextForStatus(status, provName, detail) {
  if (status === 401 || status === 403) return "Ключ не подошёл (" + status + "). Проверь API-ключ для " + provName + " в настройках." + (detail ? "\n" + detail : "");
  if (status === 404) return "Модель не найдена (404). Проверь название модели в настройках." + (detail ? "\n" + detail : "");
  if (status === 429) return "Лимит бесплатного тарифа исчерпан (429) — подожди немного или выбери другую модель." + (detail ? "\n" + detail : "");
  return "Ошибка " + status + (detail ? ": " + detail : "");
}
function parseErrDetail(raw) {
  if (!raw) return "";
  try { var j = JSON.parse(raw); return (j.error && (j.error.message || j.error)) || j.message || ""; } catch (e) { return raw.slice(0, 300); }
}

async function callModelOnce(pc, messages, onDelta, signal) {
  var headers = { "Content-Type": "application/json" };
  if (pc.cfg.key.trim()) headers["Authorization"] = "Bearer " + pc.cfg.key.trim();
  if (pc.id === "openrouter") { headers["HTTP-Referer"] = location.href; headers["X-Title"] = "Lumen mini AI"; }
  var body = { model: pc.cfg.model.trim(), messages: messages, temperature: state.temp, stream: true };
  if (isLocalProvider(pc.id)) {
    // Рекомендованный сэмплинг Qwen2.5-Instruct: связнее текст, меньше повторов и «петель»
    body.top_p = 0.8;
    body.top_k = 20;
    body.repeat_penalty = 1.05;
  }
  var res = await fetch(pc.base + "/chat/completions", { method: "POST", headers: headers, body: JSON.stringify(body), signal: signal });
  if (!res.ok) {
    var raw = await res.text();
    throw { status: res.status, detail: parseErrDetail(raw) };
  }
  if (!res.body || !res.body.getReader) {
    var j = await res.json();
    var full = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
    if (full) onDelta(full);
    return full;
  }
  var reader = res.body.getReader();
  var dec = new TextDecoder("utf-8");
  var buf = "";
  var acc = "";
  while (true) {
    var r = await reader.read();
    if (r.done) break;
    buf += dec.decode(r.value, { stream: true });
    var idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      var line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line || line.charAt(0) === ":") continue;
      if (line.indexOf("data:") !== 0) continue;
      var data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      var obj = null;
      try { obj = JSON.parse(data); } catch (e) { continue; }
      if (obj && obj.error) throw { status: 500, detail: obj.error.message || String(obj.error) };
      var delta = obj && obj.choices && obj.choices[0] && obj.choices[0].delta && obj.choices[0].delta.content;
      if (delta) { acc += delta; onDelta(acc); }
    }
  }
  return acc;
}

async function callModelWithRetry(pc, messages, onDelta, signal) {
  var lastErr = null;
  for (var attempt = 0; attempt < 2; attempt++) {
    try {
      return await callModelOnce(pc, messages, onDelta, signal);
    } catch (e) {
      lastErr = e;
      if (e && e.name === "AbortError") throw e;
      var retryable = !e || !e.status || e.status === 429 || (e.status >= 500 && e.status < 600);
      if (!retryable || attempt >= 1) throw e;
      await new Promise(function (r) { setTimeout(r, 700); });
      if (signal && signal.aborted) throw { name: "AbortError" };
    }
  }
  throw lastErr;
}

async function sendMessage(text) {
  if (streaming) return;
  text = (text || "").trim();
  if (!text) return;
  var pc = provCfg();
  if (pc.def.needsKey && !pc.cfg.key.trim()) {
    openDrawer();
    toast("Сначала вставь API-ключ в настройках");
    return;
  }
  if (!pc.base) { openDrawer(); toast("Укажи адрес API (…/v1) в настройках"); return; }
  if (!pc.cfg.model.trim()) { openDrawer(); toast("Укажи модель в настройках"); return; }

  clearWelcome();
  addUserMessage(text);
  history.push({ role: "user", content: text });
  markSessionDirty();
  el.input.value = "";
  autoGrow();

  var a = addAssistantMessage();
  abortCtrl = new AbortController();
  var signal = abortCtrl.signal;
  streaming = true;
  updateComposer();

  var sources = [];
  var local = isLocalProvider(pc.id);
  try {
    if (state.search) {
      a.body.innerHTML = '<span class="searching">Ищу информацию</span>';
      scrollToBottom(false);
      try { sources = await webSearch(text, signal); } catch (e) { sources = []; }
      if (!streaming) return;
      a.body.innerHTML = '<span class="cursor"></span>';
      if (sources.length) {
        a.meta.textContent = pc.def.name + " · " + (pc.cfg.model || "") + " · источников: " + sources.length;
      }
    }
    // Локальной модели контекст 4096 и медленный prefill: оставляем 3 источника по ~320 символов
    if (local && sources.length) {
      sources = sources.slice(0, 3).map(function (s) {
        return { source: s.source, title: s.title, url: s.url, text: String(s.text).slice(0, 320) };
      });
    }
    var searchCtx = sources.length ? buildSearchContext(sources) : "";
    var full = await callModelWithRetry(pc, buildMessages(searchCtx), function (partial) {
      a.body.innerHTML = renderMarkdown(partial) + '<span class="cursor"></span>';
      scrollToBottom(false);
    }, signal);
    if (!full) full = "(пустой ответ)";
    history.push({ role: "assistant", content: full });
    markSessionDirty();
    finishAssistantMessage(a, full, false);
    if (sources.length) attachSources(a, sources);
    scrollToBottom(false);
  } catch (err) {
    if (err && err.name === "AbortError") {
      // остановлено пользователем
      var partial = "";
      // берём уже отрисованный текст из bubble (без курсора)
      var clone = a.body.cloneNode(true);
      var curs = clone.querySelector(".cursor");
      if (curs) curs.parentNode.removeChild(curs);
      partial = clone.textContent || "";
      if (partial.trim()) {
        history.push({ role: "assistant", content: partial });
        markSessionDirty();
        finishAssistantMessage(a, partial, false);
      } else {
        finishAssistantMessage(a, "(остановлено)", false);
      }
    } else if (!err.status && pc.id === "flowerai") {
      // Локальный сервер FlowerAI не отвечает — подстраховка открытым Pollinations
      a.meta.textContent = "FlowerAI не отвечает → отвечает Pollinations (openai-fast)";
      a.body.innerHTML = '<span class="cursor"></span>';
      var fb = { id: "pollinations", def: PROVIDERS.pollinations, cfg: { key: "", model: "openai-fast", base: "" }, base: PROVIDERS.pollinations.base };
      try {
