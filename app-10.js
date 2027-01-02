/* ---------- история чатов (серверные файлы или хранилище браузера) ---------- */
var historyMode = "loading"; // "server" | "browser" — определяется при запуске
var currentSessionId = localStorage.getItem("lumen-session-id") || "";
var histSaveTimer = null;

function lbRead() {
  try {
    var list = JSON.parse(localStorage.getItem("lumen-sessions-v2") || "[]");
    return Array.isArray(list) ? list : [];
  } catch (e) { return []; }
}

function lbWrite(list) {
  try { localStorage.setItem("lumen-sessions-v2", JSON.stringify(list)); } catch (e) {}
}

function lbFind(id) {
  var list = lbRead();
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return { list: list, index: i };
  return null;
}

function sanitizeMessages(messages) {
  return (messages || []).slice(-200).map(function (m) {
    return {
      role: m && m.role === "user" ? "user" : "assistant",
      content: String(m && m.content != null ? m.content : "").slice(0, 20000)
    };
  }).filter(function (m) { return m.content.trim(); });
}

function saveBrowserSession(payload) {
  var list = lbRead();
  var existing = lbFind(payload.id);
  var session = {
    id: payload.id,
    title: payload.title,
    createdAt: existing ? existing.list[existing.index].createdAt : new Date().toISOString(),
    updatedAt: payload.updatedAt,
    messages: sanitizeMessages(payload.messages)
  };
  if (!session.messages.length) return;
  if (existing) list[existing.index] = session; else list.push(session);
  list.sort(function (a, b) { return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(); });
  lbWrite(list);
}

function deleteBrowserSession(id) {
  var list = lbRead().filter(function (s) { return s.id !== id; });
  lbWrite(list);
}

function newSessionId() {
  try {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("id-" + Date.now() + "-" + Math.random().toString(16).slice(2));
  } catch (e) { return "id-" + Date.now(); }
}

function historyTitle() {
  var u = null;
  for (var i = 0; i < history.length; i++) if (history[i].role === "user") { u = history[i]; break; }
  var t = u ? String(u.content || "").trim() : "";
  return t ? (t.length > 70 ? t.slice(0, 70) + "…" : t) : "Новый чат";
}

function markSessionDirty() {
  if (!history.length) return;
  clearTimeout(histSaveTimer);
  histSaveTimer = setTimeout(saveSession, 700);
}

async function saveSession() {
  try {
    if (!history.length) return;
    if (!currentSessionId) currentSessionId = newSessionId();
    localStorage.setItem("lumen-session-id", currentSessionId);
    var payload = { id: currentSessionId, title: historyTitle(), messages: history, updatedAt: new Date().toISOString() };
    if (historyMode === "browser") {
      saveBrowserSession(payload);
      return;
    }
    var res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      var data = await res.json();
      if (data && data.id) currentSessionId = data.id;
    }
  } catch (e) { /* история живёт в памяти */ }
}

function sessionMeta(s) {
  var d = new Date(s.updatedAt || s.createdAt || 0);
  var date = (d && !isNaN(d.getTime()))
    ? d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "";
  return { date: date, count: (typeof s.messageCount === "number" ? s.messageCount : (s.messages || []).length) };
}

function renderHistoryItem(s) {
  var m = sessionMeta(s);
  var cur = (s.id === currentSessionId && history.length) ? " cur" : "";
  return '<div class="hist-item' + cur + '" data-id="' + escapeHtml(s.id) + '" role="button" tabindex="0">' +
    '<div style="flex:1;min-width:0"><div class="h-title">' + escapeHtml(s.title || "Без названия") + '</div>' +
    '<div class="h-meta">' + m.count + ' сообщ.' + (m.date ? " · " + m.date : "") + '</div></div>' +
    '<button type="button" class="hist-del" data-del="' + escapeHtml(s.id) + '" title="Удалить чат">✕</button></div>';
}

async function refreshHistoryList() {
  el.histList.innerHTML = '<div class="hist-empty">Загрузка…</div>';
  if (historyMode === "browser") {
    var list = lbRead();
    if (!list.length) {
      el.histList.innerHTML = '<div class="hist-empty">Сохранённых чатов пока нет.<br>Начните разговор — он сохранится в браузере сам.</div>';
      return;
    }
    el.histList.innerHTML = list.map(renderHistoryItem).join("");
    return;
  }
  try {
    var res = await fetch("/api/sessions");
    if (!res.ok) throw new Error("HTTP " + res.status);
    var list = await res.json();
    if (!Array.isArray(list) || !list.length) {
      el.histList.innerHTML = '<div class="hist-empty">Сохранённых чатов пока нет.<br>Начните разговор — он сохранится сам.</div>';
      return;
    }
    el.histList.innerHTML = list.map(renderHistoryItem).join("");
  } catch (e) {
    el.histList.innerHTML = '<div class="hist-empty">Сервер истории недоступен.<br>Запустите сайт через «Запустить сайт.bat».</div>';
  }
}

function openHistoryPanel() {
  el.histPanel.classList.add("open");
  el.histPanel.setAttribute("aria-hidden", "false");
  refreshHistoryList();
}

function closeHistoryPanel() {
  el.histPanel.classList.remove("open");
  el.histPanel.setAttribute("aria-hidden", "true");
}

function setChatContent(messages) {
  if (streaming && abortCtrl) abortCtrl.abort();
  streaming = false;
  abortCtrl = null;
  updateComposer();
  history = (messages || []).slice();
  el.messages.innerHTML = "";
  el.welcome = null;
  restoreWelcome();
  if (!history.length) { refreshKeyNotice(); return; }
  clearWelcome();
  for (var i = 0; i < history.length; i++) {
    var msg = history[i];
    if (!msg) continue;
    if (msg.role === "user") {
      var rowU = document.createElement("div");
      rowU.className = "msg user";
      var bU = document.createElement("div");
      bU.className = "bubble";
      bU.textContent = msg.content;
      rowU.appendChild(bU);
      el.messages.appendChild(rowU);
    } else {
      var a = addAssistantMessage();
      a.meta.textContent = "✦ Lumen";
      a.body.innerHTML = renderMarkdown(msg.content || "");
      if (a.body.querySelector && !a.body.querySelector(".md") && !a.body.textContent.trim()) a.body.innerHTML = "";
    }
  }
  scrollToBottom(true);
  refreshKeyNotice();
}

async function loadSessionById(id) {
  try {
    if (historyMode === "browser") {
      var found = lbFind(id);
      if (!found) throw new Error("not found");
      var s = found.list[found.index];
      currentSessionId = s.id;
      localStorage.setItem("lumen-session-id", s.id);
      setChatContent(s.messages || []);
      closeHistoryPanel();
      toast("Чат загружен");
      return;
    }
    var res = await fetch("/api/sessions/" + encodeURIComponent(id));
    if (!res.ok) throw new Error("HTTP " + res.status);
    var s = await res.json();
    currentSessionId = s.id || id;
    localStorage.setItem("lumen-session-id", currentSessionId);
    setChatContent(s.messages || []);
    closeHistoryPanel();
    toast("Чат загружен");
  } catch (e) { toast("Не удалось загрузить чат"); }
}

async function deleteSessionById(id) {
  try {
    if (historyMode === "browser") {
      deleteBrowserSession(id);
      if (id === currentSessionId) {
        currentSessionId = "";
        localStorage.removeItem("lumen-session-id");
        history = [];
      }
      toast("Чат удалён");
      refreshHistoryList();
      return;
    }
    var res = await fetch("/api/sessions/" + encodeURIComponent(id), { method: "DELETE" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    if (id === currentSessionId) {
      currentSessionId = "";
      localStorage.removeItem("lumen-session-id");
      history = [];
    }
    toast("Чат удалён");
    refreshHistoryList();
  } catch (e) { toast("Не удалось удалить чат"); }
}
