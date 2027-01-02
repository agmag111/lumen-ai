    var wikiRu = res[0], wikiEn = res[1], ddg = res[2], wx = res[3], cur = res[4];
    var first = Promise.resolve(null);
    return first.then(function (enriched) {
      if (enriched) wikiRu[0] = enriched;
      var all = [].concat(wx, cur, wikiRu.slice(0, 2), wikiEn.slice(0, 1), ddg.slice(0, 2));
      var seen = {}, out = [];
      for (var i = 0; i < all.length && out.length < 5; i++) {
        var it = all[i];
        if (!it || !it.text) continue;
        var key = it.url || it.title;
        if (seen[key]) continue;
        seen[key] = 1;
        var copy = { source: it.source, title: it.title, url: it.url, text: String(it.text).slice(0, 600) };
        out.push(copy);
      }
      return out;
    });
  });
}
function buildSearchContext(sources) {
  var lines = ["Данные веб-поиска на " + new Date().toLocaleDateString("ru-RU") + ":"];
  for (var i = 0; i < sources.length; i++) {
    var s = sources[i];
    lines.push("[" + (i + 1) + "] " + s.title + " (" + s.source + ") — " + s.text + (s.url ? " Источник: " + s.url : ""));
  }
  lines.push("Опирайся на эти данные, если они относятся к вопросу, и указывай источники (номер или ссылку). Если данных мало или они не по теме — ответь из своих знаний и отметь, что это без веб-поиска. Не выдумывай факты и ссылки.");
  return lines.join("\n");
}
function attachSources(a, sources) {
  var wrap = document.createElement("div");
  wrap.className = "sources";
  wrap.appendChild(document.createTextNode("Источники: "));
  for (var i = 0; i < sources.length; i++) {
    if (i) wrap.appendChild(document.createTextNode(" · "));
    var s = sources[i];
    if (s.url && /^https?:\/\//i.test(s.url)) {
      var link = document.createElement("a");
      link.href = s.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = s.title || s.url;
      wrap.appendChild(link);
    } else {
      wrap.appendChild(document.createTextNode(s.title || "источник"));
    }
  }
  a.col.appendChild(wrap);
}
