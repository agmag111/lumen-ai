/* ---------- settings ---------- */
function openDrawer() {
  syncSettingsFields();
  el.drawer.classList.add("open");
  el.drawer.setAttribute("aria-hidden", "false");
  el.backdrop.classList.add("show");
  el.btnSettings.setAttribute("aria-expanded", "true");
  el.apiKey.focus();
}
function closeDrawer() {
  el.drawer.classList.remove("open");
  el.drawer.setAttribute("aria-hidden", "true");
  el.backdrop.classList.remove("show");
  el.btnSettings.setAttribute("aria-expanded", "false");
  refreshKeyNotice();
}
function syncSettingsFields() {
  var pc = provCfg();
  el.keyField.style.display = (pc.def.needsKey || pc.def.showKey) ? "" : "none";
  el.apiKey.value = pc.cfg.key;
  el.apiKey.placeholder = pc.def.keyHint;
  if (pc.def.keyUrl) {
    el.keyLink.style.display = "";
    el.keyLink.href = pc.def.keyUrl;
    el.keyLink.textContent = pc.def.keyLinkText || ("Получить бесплатный ключ (" + pc.def.name + ") →");
  } else {
    el.keyLink.style.display = "none";
  }
  el.keyMsg.textContent = pc.def.keyMsg;
  el.model.value = pc.cfg.model;
  el.model.placeholder = pc.def.models[0] || "";
  el.baseUrl.value = pc.cfg.base || pc.def.base;
  el.baseUrl.placeholder = pc.def.base || "https://example.com/v1";
  el.temp.value = String(state.temp);
  el.tempVal.textContent = state.temp.toFixed(2).replace(/0+$/, "").replace(/\.$/, "") || "0";
  el.system.value = state.system;
  if (el.webSearch) el.webSearch.checked = state.search;
  fillDatalist(pc.def.models);
  var freeHint = $("freeModelsHint");
  if (freeHint) freeHint.style.display = state.provider === "openrouter" ? "" : "none";
  var btns = el.provSeg.querySelectorAll("button");
  for (var i = 0; i < btns.length; i++) btns[i].setAttribute("aria-pressed", btns[i].dataset.provider === state.provider ? "true" : "false");
  if (state.provider === "openrouter") {
    var b = el.provSeg.querySelector('[data-provider="openrouter"]');
    b.textContent = "OpenRouter";
  }
  syncProvHint();
  refreshKeyNotice();
}
function syncProvHint() {
  var hint = $("provHint");
  var checkBtn = $("btnCheckFlower");
  if (checkBtn) checkBtn.style.display = state.provider === "flowerai" ? "" : "none";
  if (!hint) return;
  if (state.provider === "flowerai") {
    hint.textContent = "Сервер: http://127.0.0.1:8080. Запусти flowerai-server-1.5b.bat рядом с этим файлом (окно с логом не закрывай) и нажми «Проверить сервер».";
  } else if (state.provider === "pollinations") {
    hint.textContent = "Открытый бесплатный API без ключа и регистрации (модель openai-fast).";
  } else if (state.provider === "custom") {
    hint.textContent = "Впиши ниже адрес любого OpenAI-совместимого API (…/v1) — ключ не обязателен.";
  } else if (state.provider === "ollama") {
    hint.textContent = "Локальная Ollama: http://localhost:11434/v1 (сначала запусти ollama serve).";
  } else {
    hint.textContent = "";
  }
}
async function checkFlowerAI(done) {
  try {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 1800);
    var r = await fetch((state.p.flowerai.base || PROVIDERS.flowerai.base).replace(/\/+$/, "") + "/models", { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) { if (done) done(false, ""); return false; }
    var j = await r.json();
    var name = "";
    if (j && j.data && j.data[0] && j.data[0].id) name = String(j.data[0].id).split(/[\\/]/).pop();
    if (done) done(true, name);
    return true;
  } catch (e) {
    if (done) done(false, "");
    return false;
  }
}
function fillDatalist(list) {
  el.modelList.innerHTML = "";
  for (var i = 0; i < list.length; i++) {
    var o = document.createElement("option");
    o.value = list[i];
    el.modelList.appendChild(o);
  }
}
function refreshKeyNotice() {
  var prov = $("noticeProv"), notice = $("keyNotice");
  if (!prov || !notice) return;
  var pc = provCfg();
  var missing = pc.def.needsKey && !pc.cfg.key.trim();
  prov.textContent = pc.def.name;
  notice.classList.toggle("show", missing);
}
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(function () { el.toast.classList.remove("show"); }, 2400);
}

async function loadFreeModels() {
  var pc = provCfg();
  el.modelMsg.textContent = "Загружаю список бесплатных моделей…";
  try {
    var r = await fetch("https://openrouter.ai/api/v1/models");
    if (!r.ok) throw new Error("HTTP " + r.status);
    var j = await r.json();
    var free = (j.data || []).map(function (m) { return m.id; }).filter(function (id) { return typeof id === "string" && id.slice(-5) === ":free"; });
    if (!free.length) { el.modelMsg.textContent = "Бесплатные модели (:free) не найдены — впиши имя вручную."; return; }
    fillDatalist(free.slice(0, 60));
    el.modelMsg.textContent = "Найдено бесплатных моделей: " + free.length + " — они добавлены в подсказки поля «Модель».";
    if (free.indexOf(el.model.value) < 0) el.model.value = free[0];
    state.p.openrouter.model = el.model.value;
    saveState();
  } catch (e) {
    el.modelMsg.textContent = "Не удалось получить список: " + (e && e.message ? e.message : e);
  }
}
