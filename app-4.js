/* ---------- веб-поиск без ключей (Wikipedia, DuckDuckGo, Open-Meteo, курсы) ---------- */
function stripHtml(s) {
  return String(s || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").trim();
}
function withTimeout(promise, ms) {
  return new Promise(function (resolve, reject) {
    var t = setTimeout(function () { reject(new Error("timeout")); }, ms);
    Promise.resolve(promise).then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
  });
}
function fetchJson(url, ms, signal) {
  return withTimeout(fetch(url, { signal: signal }).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }), ms || 2500);
}
function wikiLookup(lang, query, limit, signal) {
  return fetchJson("https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srsearch=" +
    encodeURIComponent(query) + "&format=json&origin=*&srlimit=" + limit, 2500, signal).then(function (j) {
    var hits = (j.query && j.query.search) || [];
    return hits.slice(0, limit).map(function (h) {
      return {
        source: "Википедия (" + lang.toUpperCase() + ")",
        title: h.title,
        text: stripHtml(h.snippet),
        url: "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(String(h.title).replace(/ /g, "_")),
        lang: lang
      };
    });
  });
}
function enrichWiki(item, signal) {
  return fetchJson("https://" + item.lang + ".wikipedia.org/api/rest_v1/page/summary/" +
    encodeURIComponent(item.title.replace(/ /g, "_")), 2500, signal).then(function (j) {
    if (j && j.extract) item.text = j.extract;
    if (j && j.content_urls && j.content_urls.desktop && j.content_urls.desktop.page) item.url = j.content_urls.desktop.page;
    return item;
  }).catch(function () { return item; });
}
function ddgLookup(query, signal) {
  return fetchJson("https://api.duckduckgo.com/?q=" + encodeURIComponent(query) + "&format=json&no_html=1&skip_disambig=1", 2500, signal)
    .then(function (j) {
      var out = [];
      if (j.AbstractText) out.push({ source: "DuckDuckGo", title: j.Heading || "DuckDuckGo", text: stripHtml(j.AbstractText), url: j.AbstractURL || "" });
      if (j.Answer) out.push({ source: "DuckDuckGo", title: "Ответ DuckDuckGo", text: stripHtml(j.Answer), url: "https://duckduckgo.com/?q=" + encodeURIComponent(query) });
      var rt = j.RelatedTopics || [];
      for (var i = 0; i < rt.length && out.length < 3; i++) {
        if (rt[i] && rt[i].Text) out.push({ source: "DuckDuckGo", title: "DuckDuckGo", text: stripHtml(rt[i].Text), url: rt[i].FirstURL || "" });
      }
      return out.slice(0, 3);
    });
}
var WMO = { 0: "ясно", 1: "преимущественно ясно", 2: "переменная облачность", 3: "пасмурно", 45: "туман", 48: "изморозь", 51: "морось", 53: "морось", 55: "сильная морось", 61: "небольшой дождь", 63: "дождь", 65: "сильный дождь", 71: "небольшой снег", 73: "снег", 75: "сильный снег", 80: "ливень", 81: "ливень", 82: "сильный ливень", 95: "гроза", 96: "гроза с градом", 99: "сильная гроза с градом" };
function wmoText(code) { return WMO[code] || ("код " + code); }
function weatherLookup(query, signal) {
  if (!/погод|weather|температур|градус/i.test(query)) return Promise.resolve([]);
  var city = query
    .replace(/какая|какой|какое|сейчас|сегодня|завтра|послезавтра|погода|погоду|погоде|weather|температура|температуру|градусов|градуса|скажи|покажи|будет|[?.,!()]/gi, " ")
    .replace(/\b(на|в|во|по|и)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  if (!city) return Promise.resolve([]);
  return fetchJson("https://geocoding-api.open-meteo.com/v1/search?count=1&language=ru&name=" + encodeURIComponent(city), 2500, signal)
    .then(function (g) {
      var place = g.results && g.results[0];
      if (!place) return [];
      return fetchJson("https://api.open-meteo.com/v1/forecast?latitude=" + place.latitude + "&longitude=" + place.longitude +
        "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=2", 2500, signal)
        .then(function (f) {
          if (!f.current) return [];
          var txt = "Сейчас " + Math.round(f.current.temperature_2m) + "°C (ощущается " + Math.round(f.current.apparent_temperature) + "°C), " +
            wmoText(f.current.weather_code) + ", ветер " + Math.round(f.current.wind_speed_10m) + " км/ч.";
          if (f.daily && f.daily.temperature_2m_max) {
            txt += " Сегодня: от " + Math.round(f.daily.temperature_2m_min[0]) + " до " + Math.round(f.daily.temperature_2m_max[0]) + "°C, " + wmoText(f.daily.weather_code[0]) + ".";
            if (f.daily.temperature_2m_max.length > 1) txt += " Завтра: от " + Math.round(f.daily.temperature_2m_min[1]) + " до " + Math.round(f.daily.temperature_2m_max[1]) + "°C, " + wmoText(f.daily.weather_code[1]) + ".";
          }
          return [{ source: "Open-Meteo", title: "Погода: " + place.name + (place.country_code ? ", " + place.country_code : ""), text: txt, url: "https://open-meteo.com/" }];
        });
    });
}
function currencyLookup(query, signal) {
  if (!/курс|exchange|валют|доллар|евро|юан|тенге|фунт|лир|биткоин|bitcoin|btc|ethereum|эфир|solana|toncoin/i.test(query)) return Promise.resolve([]);
  var jobs = [];
  var crypto = [];
  if (/биткоин|bitcoin|btc/i.test(query)) crypto.push("bitcoin");
  if (/эфир|ethereum|\beth\b/i.test(query)) crypto.push("ethereum");
  if (/solana|солана/i.test(query)) crypto.push("solana");
  if (/toncoin|\bton\b/i.test(query)) crypto.push("the-open-network");
  if (crypto.length) {
    jobs.push(fetchJson("https://api.coingecko.com/api/v3/simple/price?ids=" + crypto.join(",") + "&vs_currencies=usd,rub", 2500, signal)
      .then(function (cj) {
        var parts = [];
        crypto.forEach(function (id) {
          if (!cj[id]) return;
          parts.push(id + ": " + (cj[id].usd != null ? "$" + cj[id].usd : "") + (cj[id].rub != null ? " / " + cj[id].rub + " ₽" : ""));
        });
        return parts.length ? [{ source: "CoinGecko", title: "Курс криптовалют", text: parts.join("; "), url: "https://www.coingecko.com/" }] : [];
      }).catch(function () { return []; }));
  }
  if (/курс|exchange|валют|доллар|евро|юан|тенге|фунт|лир|рубл/i.test(query)) {
    jobs.push(fetchJson("https://open.er-api.com/v6/latest/USD", 2500, signal)
      .then(function (er) {
        var r = er && er.rates;
        if (!r) return [];
        var txt = "1 USD = " + (r.RUB ? r.RUB.toFixed(2) + " RUB" : "?") +
          "; 1 EUR = " + (r.RUB && r.EUR ? (r.RUB / r.EUR).toFixed(2) + " RUB" : "?") +
          "; 1 CNY = " + (r.RUB && r.CNY ? (r.RUB / r.CNY).toFixed(2) + " RUB" : "?") +
          "; 1 KZT = " + (r.RUB && r.KZT ? (r.RUB / r.KZT).toFixed(4) + " RUB" : "?") +
          (er.time_last_update_utc ? " (обновлено " + er.time_last_update_utc + ")" : "") + ".";
        return [{ source: "ExchangeRate-API", title: "Курсы валют", text: txt, url: "https://open.er-api.com/" }];
      }).catch(function () { return []; }));
  }
  return Promise.all(jobs).then(function (arrs) { return [].concat.apply([], arrs); });
}
function webSearch(query, signal) {
  if (!query || query.length < 2) return Promise.resolve([]);
  return Promise.all([
    wikiLookup("ru", query, 3, signal).catch(function () { return []; }),
    wikiLookup("en", query, 2, signal).catch(function () { return []; }),
    ddgLookup(query, signal).catch(function () { return []; }),
    weatherLookup(query, signal).catch(function () { return []; }),
    currencyLookup(query, signal).catch(function () { return []; })
  ]).then(function (res) {
