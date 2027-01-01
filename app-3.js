/* ---------- chat rendering ---------- */
var history = [];   // { role, content }
var streaming = false;
var abortCtrl = null;

function nearBottom() {
  return el.chat.scrollHeight - el.chat.scrollTop - el.chat.clientHeight < 120;
}
function scrollToBottom(force) {
  if (force || nearBottom()) el.chat.scrollTop = el.chat.scrollHeight;
}
function clearWelcome() {
  if (el.welcome && el.welcome.parentNode) el.welcome.parentNode.removeChild(el.welcome);
}
function restoreWelcome() {
  if (!el.welcome) {
    el.welcome = document.createElement("section");
    el.welcome.className = "welcome";
    el.welcome.id = "welcome";
    el.welcome.innerHTML = el.welcomeHtml;
  }
  el.messages.appendChild(el.welcome);
  el.welcome.style.display = "";
  refreshKeyNotice();
}
function addUserMessage(text) {
  clearWelcome();
  var row = document.createElement("div");
  row.className = "msg user";
  var b = document.createElement("div");
  b.className = "bubble";
  b.textContent = text;
  row.appendChild(b);
  el.messages.appendChild(row);
  scrollToBottom(true);
}
function addAssistantMessage() {
  clearWelcome();
  var row = document.createElement("div");
  row.className = "msg ai";
  var av = document.createElement("div");
  av.className = "avatar";
  av.setAttribute("aria-hidden", "true");
  av.textContent = "✦";
  var col = document.createElement("div");
  col.className = "ai-col";
  var meta = document.createElement("div");
  meta.className = "ai-meta";
  meta.textContent = provCfg().def.name + " · " + (provCfg().cfg.model || "");
  var body = document.createElement("div");
  body.className = "md";
  body.innerHTML = '<span class="cursor"></span>';
  col.appendChild(meta);
  col.appendChild(body);
  row.appendChild(av);
  row.appendChild(col);
  el.messages.appendChild(row);
  scrollToBottom(true);
  return { row: row, col: col, body: body, meta: meta };
}
function finishAssistantMessage(a, finalText, isError) {
  if (isError) a.body.classList.add("error");
  a.body.innerHTML = isError ? escapeHtml(finalText).replace(/\n/g, "<br>") : (renderMarkdown(finalText) || '<span class="cursor"></span>');
  if (!isError && finalText) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy";
    btn.textContent = "Копировать";
    btn.addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(finalText).then(function () { toast("Скопировано"); }, function () { toast("Не удалось скопировать"); });
      } else { toast("Буфер обмена недоступен"); }
    });
    a.col.appendChild(btn);
  }
}
