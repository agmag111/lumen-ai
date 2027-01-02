        var fullFb = await callModelOnce(fb, buildMessages(searchCtx), function (partial) {
          a.body.innerHTML = renderMarkdown(partial) + '<span class="cursor"></span>';
          scrollToBottom(false);
        }, signal);
        if (!fullFb) fullFb = "(пустой ответ)";
        history.push({ role: "assistant", content: fullFb });
        markSessionDirty();
        finishAssistantMessage(a, fullFb, false);
        if (sources.length) attachSources(a, sources);
        scrollToBottom(false);
      } catch (err2) {
        finishAssistantMessage(a, "FlowerAI не отвечает, и запасной Pollinations тоже: " + (err2 && err2.message ? err2.message : "ошибка") + "\nЗапусти flowerai-server-1.5b.bat рядом с файлом и нажми «Проверить сервер» в настройках.", true);
      }
    } else {
      var msg;
      if (err && err.status) msg = errTextForStatus(err.status, pc.def.name, err.detail);
      else msg = "Не удалось подключиться к API (" + pc.def.name + "). Проверь интернет, адрес API и что для Ollama разрешены запросы с этой страницы (OLLAMA_ORIGINS=*)." + (err && err.message ? "\n" + err.message : "");
      finishAssistantMessage(a, msg, true);
    }
  } finally {
    streaming = false;
    abortCtrl = null;
    updateComposer();
  }
}
