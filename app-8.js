/* ---------- composer ---------- */
function autoGrow() {
  el.input.style.height = "auto";
  el.input.style.height = Math.min(el.input.scrollHeight, 180) + "px";
}
function updateComposer() {
  el.send.classList.toggle("stop", streaming);
  el.send.textContent = streaming ? "■" : "↑";
  el.send.setAttribute("aria-label", streaming ? "Остановить ответ" : "Отправить");
  el.send.disabled = false;
  el.input.disabled = false;
}
function onSubmit(e) {
  e.preventDefault();
  if (streaming) { if (abortCtrl) abortCtrl.abort(); return; }
  sendMessage(el.input.value);
}
