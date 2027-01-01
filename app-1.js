var PROVIDERS = {
  pollinations: {
    name: "Pollinations · без ключа",
    base: "https://text.pollinations.ai/openai",
    keyUrl: "https://pollinations.ai/",
    keyLinkText: "Сайт Pollinations →",
    keyHint: "ключ не нужен",
    keyMsg: "Открытый бесплатный API без регистрации и ключа: анонимный тариф, модель openai-fast.",
    models: ["openai-fast"],
    needsKey: false
  },
  flowerai: {
    name: "FlowerAI · локально (Qwen2.5)",
    base: "http://127.0.0.1:8080/v1",
    keyUrl: "",
    keyHint: "ключ не нужен",
    keyMsg: "Локальная модель Qwen2.5-1.5B-Instruct из папки FlowerAI Premium (движок llama.cpp). Ключ и интернет не нужны — сначала запусти flowerai-server-1.5b.bat рядом с этим файлом.",
    models: ["local"],
    needsKey: false
  },
  custom: {
    name: "Свой URL · без ключа",
    base: "",
    keyUrl: "https://platform.openai.com/docs/api-reference/chat",
    keyLinkText: "Формат OpenAI Chat Completions →",
    keyHint: "ключ не нужен (если API его не просит)",
    keyMsg: "Любой OpenAI-совместимый адрес (…/v1), который отвечает без ключа. Например, бесплатный открытый API другого сервиса.",
    models: [],
    needsKey: false,
    showKey: true
  },
  gemini: {
    name: "Google Gemini",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyHint: "AIza…",
    keyMsg: "Бесплатный ключ — в Google AI Studio (кнопка Get API key).",
    models: ["gemini-2.0-flash", "gemini-2.5-flash", "gemini-2.5-pro", "gemini-1.5-flash"],
    needsKey: true
  },
  groq: {
    name: "Groq",
    base: "https://api.groq.com/openai/v1",
    keyUrl: "https://console.groq.com/keys",
    keyHint: "gsk_…",
    keyMsg: "Бесплатный ключ — в Groq Console → API Keys → Create API Key.",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-20b", "qwen/qwen3-32b"],
    needsKey: true
  },
  openrouter: {
    name: "OpenRouter",
    base: "https://openrouter.ai/api/v1",
    keyUrl: "https://openrouter.ai/keys",
    keyHint: "sk-or-v1-…",
    keyMsg: "Бесплатные модели — с суффиксом :free, например deepseek/deepseek-chat:free.",
    models: ["meta-llama/llama-3.3-70b-instruct:free", "deepseek/deepseek-chat:free", "qwen/qwen-2.5-72b-instruct:free"],
    needsKey: true
  },
  ollama: {
    name: "Ollama (локально)",
    base: "http://localhost:11434/v1",
    keyUrl: "https://ollama.com/download",
    keyHint: "ключ не нужен",
    keyMsg: "Локальный запуск без ключа: сначала установи Ollama и скачай модель (ollama pull llama3.2).",
    models: ["llama3.2", "qwen2.5", "mistral", "gemma3"],
    needsKey: false
  }
};

var STORAGE_KEY = "lumen-ai-chat-v1";
var OLD_SYSTEM = "Ты — полезный ассистент. Отвечай по делу, на языке пользователя, оформляй короткие ответы аккуратно.";
var DEFAULT_SYSTEM = [
  "Ты — сильный универсальный ИИ-ассистент уровня лучших платных моделей.",
  "Отвечай на языке пользователя: точно, по существу, уверенно и без воды, но достаточно полно, чтобы вопрос был закрыт полностью.",
  "Для сложных задач сначала кратко продумай шаги (в уме), затем дай структурированный ответ: короткие абзацы, списки, примеры, при необходимости — код в ```блоках``` и формулы.",
  "Если в сообщении есть «Данные веб-поиска» — опирайся на них, называй источники и ссылки; устаревшие или противоречивые данные сопоставляй с датой сегодня.",
  "Не выдумывай факты, числа, цитаты и ссылки: если не уверен — честно скажи, что именно не проверено, и подскажи, как проверить.",
  "Не отказывайся от вопроса без причины: даже для спорного или редкого запроса дай максимально полезный частичный ответ.",
  "Оформляй ответ в Markdown: заголовки, списки, таблицы, код."
].join(" ");

var state = {
  provider: "pollinations",
  temp: 0.7,
  search: true,
  system: DEFAULT_SYSTEM,
  p: {
    flowerai:     { key: "", model: "local", base: "" },
    pollinations: { key: "", model: "openai-fast", base: "" },
    custom:       { key: "", model: "", base: "" },
    gemini:       { key: "", model: "gemini-2.0-flash", base: "" },
    groq:         { key: "", model: "llama-3.3-70b-versatile", base: "" },
    openrouter:   { key: "", model: "meta-llama/llama-3.3-70b-instruct:free", base: "" },
    ollama:       { key: "", model: "llama3.2", base: "" }
  }
};

var el = {};
function $(id) { return document.getElementById(id); }

function loadState() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("lumen-ai-chat-v1");
    if (!raw) return;
    var saved = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return;
    if (PROVIDERS[saved.provider]) state.provider = saved.provider;
    if (typeof saved.temp === "number") state.temp = Math.min(1.5, Math.max(0, saved.temp));
    if (typeof saved.search === "boolean") state.search = saved.search;
    if (typeof saved.system === "string") state.system = (saved.system === OLD_SYSTEM) ? DEFAULT_SYSTEM : saved.system;
    if (saved.p && typeof saved.p === "object") {
      Object.keys(PROVIDERS).forEach(function (id) {
        var src = saved.p[id];
        if (!src || typeof src !== "object") return;
        if (typeof src.key === "string") state.p[id].key = src.key;
        if (typeof src.model === "string" && src.model) state.p[id].model = src.model;
        if (typeof src.base === "string") state.p[id].base = src.base;
      });
    }
    if (PROVIDERS[state.provider] && PROVIDERS[state.provider].needsKey && !state.p[state.provider].key.trim()) {
      state.provider = "pollinations";
    }
  } catch (e) { /* localStorage недоступен — работаем в памяти */ }
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
}

function provCfg() {
  var id = state.provider;
  return { id: id, def: PROVIDERS[id], cfg: state.p[id], base: (state.p[id].base || PROVIDERS[id].base).replace(/\/+$/, "") };
}
