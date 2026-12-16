// 游戏攻略折扣助手 H5 / PWA 前端：无框架，直接调同源接口（Cookie 会话 + SSE 流式输出）

const $ = (id) => document.getElementById(id);

const views = {
  auth: $("auth-view"),
  list: $("list-view"),
  chat: $("chat-view"),
  discounts: $("discounts-view"),
};

const els = {
  authForm: $("auth-form"),
  authMode: "login",
  tabs: Array.from(document.querySelectorAll(".tab")),
  nameField: $("name-field"),
  authName: $("auth-name"),
  authEmail: $("auth-email"),
  authPassword: $("auth-password"),
  authError: $("auth-error"),
  authSubmit: $("auth-submit"),
  chatList: $("chat-list"),
  listEmpty: $("list-empty"),
  listNewBtn: $("list-new-btn"),
  logoutBtn: $("logout-btn"),
  installBtn: $("install-btn"),
  messages: $("messages"),
  composer: $("composer"),
  input: $("input"),
  sendBtn: $("send-btn"),
  backBtn: $("back-btn"),
  chatNewBtn: $("chat-new-btn"),
  mainNav: $("main-nav"),
  navButtons: Array.from(document.querySelectorAll(".nav-btn")),
  discountList: $("discount-list"),
  discountEmpty: $("discount-empty"),
  discountMeta: $("discount-meta"),
  discountForm: $("discount-search-form"),
  discountKeyword: $("discount-keyword"),
  discountRefreshBtn: $("discount-refresh-btn"),
};

const state = {
  chatId: null,
  chats: [],
  streaming: false,
  installPrompt: null,
  discounts: [],
  discountKeyword: "",
};

// ---------- 视图切换 ----------
function show(name) {
  for (const [key, el] of Object.entries(views)) {
    el.classList.toggle("hidden", key !== name);
  }
  const showNav = name === "list" || name === "discounts";
  els.mainNav.classList.toggle("hidden", !showNav);
  for (const btn of els.navButtons) {
    btn.classList.toggle("active", btn.dataset.nav === name);
  }
}

function showAuth() {
  show("auth");
}

function showList() {
  show("list");
  renderChatList();
}

function showChat() {
  show("chat");
  scrollToBottom();
}

function showDiscounts() {
  show("discounts");
  loadDiscounts({ keyword: state.discountKeyword, force: false });
}

// ---------- 工具 ----------
function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function inlineMd(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function mdToHtml(src) {
  const lines = esc(src).split(/\r?\n/);
  let html = "";
  let inList = false;
  const closeList = () => {
    if (inList) {
      html += "</ul>";
      inList = false;
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const ordered = line.match(/^\s*\d+[.、]\s+(.*)$/);
    if (bullet || ordered) {
      if (!inList) {
        html += "<ul>";
        inList = true;
      }
      html += `<li>${inlineMd((bullet || ordered)[1])}</li>`;
      continue;
    }
    if (line.trim() === "") {
      closeList();
      continue;
    }
    closeList();
    html += `<p>${inlineMd(line)}</p>`;
  }
  closeList();
  return html || "<p></p>";
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    els.messages.scrollTop = els.messages.scrollHeight;
  });
}

function parseSse(block) {
  let event = "message";
  const dataLines = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
  }
  if (!dataLines.length) return null;
  try {
    return { event, data: JSON.parse(dataLines.join("\n")) };
  } catch {
    return null;
  }
}

function formatPrice(cents, currency) {
  if (cents === null || cents === undefined) return "暂无价格";
  const value = (cents / 100).toFixed(2);
  return currency === "CNY" ? `¥${value}` : `${currency || ""} ${value}`.trim();
}

// ---------- 登录 / 注册 ----------
const AUTH_HINTS = {
  PASSWORD_TOO_SHORT: "密码太短，至少 8 位",
  PASSWORD_TOO_LONG: "密码太长",
  INVALID_EMAIL: "邮箱格式不对",
  USER_ALREADY_EXISTS: "这个邮箱已经注册过了",
  INVALID_EMAIL_OR_PASSWORD: "邮箱或密码不对",
};

function setAuthMode(mode) {
  els.authMode = mode;
  for (const tab of els.tabs) tab.classList.toggle("active", tab.dataset.mode === mode);
  els.nameField.hidden = mode !== "register";
  els.authPassword.autocomplete = mode === "register" ? "new-password" : "current-password";
  els.authSubmit.textContent = mode === "register" ? "注册并登录" : "登录";
  els.authError.hidden = true;
}

function showAuthError(msg) {
  els.authError.textContent = msg;
  els.authError.hidden = false;
}

els.tabs.forEach((tab) => tab.addEventListener("click", () => setAuthMode(tab.dataset.mode)));

els.authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  els.authError.hidden = true;
  const email = els.authEmail.value.trim();
  const password = els.authPassword.value;
  const name = els.authName.value.trim();
  if (!email) return showAuthError("请填写邮箱");
  if (!password || password.length < 8) return showAuthError("密码至少 8 位");
  if (els.authMode === "register" && !name) return showAuthError("请填写昵称");

  els.authSubmit.disabled = true;
  try {
    const isRegister = els.authMode === "register";
    const url = isRegister ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email";
    const body = isRegister ? { name, email, password } : { email, password };
    const resp = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    let payload = null;
    try {
      payload = await resp.json();
    } catch {}
    if (!resp.ok) {
      const code = payload?.code;
      showAuthError(AUTH_HINTS[code] || payload?.message || "登录没有成功");
      return;
    }
    await loadChats();
    showList();
  } catch (err) {
    showAuthError(err?.message || "网络异常，请确认服务已启动");
  } finally {
    els.authSubmit.disabled = false;
  }
});

els.logoutBtn.addEventListener("click", async () => {
  try {
    await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
  } catch {}
  state.chatId = null;
  state.chats = [];
  state.discounts = [];
  state.discountKeyword = "";
  els.authPassword.value = "";
  showAuth();
});

// ---------- 底部导航 ----------
for (const btn of els.navButtons) {
  btn.addEventListener("click", async () => {
    if (btn.dataset.nav === "list") {
      try {
        await loadChats();
      } catch {}
      showList();
    } else {
      showDiscounts();
    }
  });
}

// ---------- 会话列表 ----------
async function loadChats() {
  const resp = await fetch("/chats");
  if (resp.status === 401) {
    showAuth();
    throw new Error("未登录");
  }
  if (!resp.ok) throw new Error(`加载会话失败（${resp.status}）`);
  const data = await resp.json();
  state.chats = data.chats ?? [];
}

function renderChatList() {
  els.chatList.innerHTML = "";
  const hasChats = state.chats.length > 0;
  els.listEmpty.classList.toggle("hidden", hasChats);
  els.chatList.classList.toggle("hidden", !hasChats);
  for (const chat of state.chats) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chat-item";
    const preview = document.createElement("span");
    preview.className = "preview";
    preview.textContent = chat.preview || "（空对话）";
    const chev = document.createElement("span");
    chev.className = "chev";
    chev.textContent = "›";
    btn.append(preview, chev);
    btn.addEventListener("click", () => openChat(chat.id));
    els.chatList.appendChild(btn);
  }
}

els.listNewBtn.addEventListener("click", () => startNewChat());
els.chatNewBtn.addEventListener("click", () => startNewChat());

async function openChat(chatId) {
  try {
    const resp = await fetch(`/chats/${chatId}/messages`);
    if (resp.status === 401) return showAuth();
    if (!resp.ok) {
      let msg = "打开对话失败";
      try {
        msg = (await resp.json()).error || msg;
      } catch {}
      alert(msg);
      return;
    }
    const data = await resp.json();
    state.chatId = chatId;
    els.messages.innerHTML = "";
    if (!data.messages?.length) {
      renderWelcome();
    } else {
      for (const m of data.messages) renderMessage(m.role, m.text);
    }
    showChat();
  } catch (err) {
    alert(err?.message || "网络异常");
  }
}

function startNewChat() {
  state.chatId = null;
  els.messages.innerHTML = "";
  renderWelcome();
  showChat();
  els.input.focus();
}

// ---------- 消息渲染 ----------
function renderMessage(role, text) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  if (role === "user") bubble.textContent = text;
  else bubble.innerHTML = mdToHtml(text);
  wrap.appendChild(bubble);
  els.messages.appendChild(wrap);
  return bubble;
}

function renderWelcome() {
  const box = document.createElement("div");
  box.className = "welcome";
  box.innerHTML = "<h3>今天想查什么？</h3><p>游戏攻略问答，或者查 Steam 当前折扣</p>";
  const chips = document.createElement("div");
  chips.className = "chips";
  for (const q of ["艾尔登法环新手怎么开局？", "黑神话：悟空怎么加点？", "GTA5 现在打折吗？", "最近 Steam 有什么折扣？"]) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = q;
    chip.addEventListener("click", () => {
      box.remove();
      sendMessage(q);
    });
    chips.appendChild(chip);
  }
  box.appendChild(chips);
  els.messages.appendChild(box);
}

function appendPendingAssistant() {
  const wrap = document.createElement("div");
  wrap.className = "msg assistant";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = '<span class="typing">正在思考</span>';
  wrap.appendChild(bubble);
  els.messages.appendChild(wrap);
  scrollToBottom();
  return bubble;
}

function fillAssistant(bubble, text) {
  bubble.innerHTML = mdToHtml(text);
  scrollToBottom();
}

function failAssistant(bubble, message) {
  bubble.classList.add("error-bubble");
  bubble.textContent = message;
  scrollToBottom();
}

function insertDivider(text) {
  const div = document.createElement("div");
  div.className = "divider";
  div.textContent = text;
  els.messages.appendChild(div);
  scrollToBottom();
}

// ---------- 发送消息（SSE 流式） ----------
function setComposerBusy(busy) {
  els.sendBtn.disabled = busy;
  els.sendBtn.textContent = busy ? "…" : "发送";
}

async function sendMessage(rawText) {
  if (state.streaming) return;
  const text = (rawText ?? els.input.value).trim();
  if (!text) return;

  state.streaming = true;
  setComposerBusy(true);
  els.input.value = "";
  autoGrow();

  const welcome = els.messages.querySelector(".welcome");
  if (welcome) welcome.remove();

  renderMessage("user", text);
  const bubble = appendPendingAssistant();
  let answer = "";

  try {
    const url = state.chatId ? `/chats/${state.chatId}/messages` : "/messages";
    const resp = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });

    if (!resp.ok) {
      let msg = `请求失败（${resp.status}）`;
      try {
        const j = await resp.json();
        if (j?.error) msg = j.error;
      } catch {}
      failAssistant(bubble, msg);
      return;
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let failed = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let sep;
      while ((sep = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, sep);
        buf = buf.slice(sep + 2);
        const evt = parseSse(block);
        if (!evt) continue;
        const d = evt.data || {};
        if (evt.event === "chat" && d.chatId) {
          state.chatId = d.chatId;
        } else if (evt.event === "token" && d.text) {
          answer += d.text;
          fillAssistant(bubble, answer);
        } else if (evt.event === "summarize") {
          insertDivider("较早的对话已压缩为摘要");
        } else if (evt.event === "done") {
          if (typeof d.text === "string" && d.text) answer = d.text;
          fillAssistant(bubble, answer);
        } else if (evt.event === "error") {
          failed = true;
          failAssistant(bubble, d.message || "本轮失败，请重试");
        }
      }
      scrollToBottom();
    }

    if (!failed && !answer) failAssistant(bubble, "没有收到回复，请重试");
  } catch (err) {
    failAssistant(bubble, err?.message || "网络异常，请检查连接");
  } finally {
    state.streaming = false;
    setComposerBusy(false);
    if (state.chatId) {
      // 刷新列表缓存，下次返回能看到新会话
      fetch("/chats").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.chats) state.chats = d.chats; }).catch(() => {});
    }
  }
}

els.composer.addEventListener("submit", (e) => {
  e.preventDefault();
  sendMessage();
});

els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    sendMessage();
  }
});

function autoGrow() {
  els.input.style.height = "auto";
  els.input.style.height = Math.min(els.input.scrollHeight, 120) + "px";
}
els.input.addEventListener("input", autoGrow);

els.backBtn.addEventListener("click", async () => {
  try {
    await loadChats();
  } catch {}
  showList();
});

// ---------- Steam 折扣 ----------
function renderDiscounts(payload) {
  const items = payload.items ?? [];
  state.discounts = items;
  const timeText = new Date(payload.updatedAt || Date.now()).toLocaleTimeString("zh-CN", {
    hour12: false, hour: "2-digit", minute: "2-digit",
  });
  els.discountMeta.textContent = payload.mode === "search"
    ? `“${payload.keyword || state.discountKeyword}” 的 Steam 国区结果 · 更新于 ${timeText} · 数据来源：Steam 商店`
    : `Steam 国区当前热销折扣 · 更新于 ${timeText} · 数据来源：Steam 商店`;
  els.discountList.innerHTML = "";
  if (!items.length) {
    els.discountEmpty.textContent = payload.mode === "search" ? "没有搜到相关游戏，试试官方全名（带标点/副标题）或英文名" : "当前没有折扣数据，稍后再试";
    els.discountEmpty.classList.remove("hidden");
    return;
  }
  els.discountEmpty.classList.add("hidden");
  for (const item of items) {
    const card = document.createElement("a");
    card.className = "discount-card";
    card.href = item.url;
    card.target = "_blank";
    card.rel = "noopener noreferrer";

    const imgWrap = document.createElement("div");
    imgWrap.className = "discount-img";
    if (item.image) {
      const img = document.createElement("img");
      img.src = item.image;
      img.alt = item.name;
      img.loading = "lazy";
      img.onerror = () => { img.remove(); };
      imgWrap.appendChild(img);
    }
    const badge = document.createElement("span");
    badge.className = item.discountPercent > 0 ? "discount-badge" : "discount-badge none";
    badge.textContent = item.discountPercent > 0 ? `-${item.discountPercent}%` : (item.finalPrice === null ? "暂无价格" : "无折扣");
    imgWrap.appendChild(badge);

    const info = document.createElement("div");
    info.className = "discount-info";
    const name = document.createElement("div");
    name.className = "discount-name";
    name.textContent = item.name;
    const prices = document.createElement("div");
    prices.className = "discount-prices";
    if (item.discountPercent > 0 && item.originalPrice !== null) {
      const original = document.createElement("span");
      original.className = "price-original";
      original.textContent = formatPrice(item.originalPrice, item.currency);
      prices.appendChild(original);
    }
    const finalPrice = document.createElement("span");
    finalPrice.className = "price-final";
    finalPrice.textContent = formatPrice(item.finalPrice, item.currency);
    prices.appendChild(finalPrice);
    const hint = document.createElement("div");
    hint.className = "discount-hint";
    hint.textContent = "点击查看 Steam 商店 ›";
    info.append(name, prices, hint);
    card.append(imgWrap, info);
    els.discountList.appendChild(card);
  }
}

async function loadDiscounts({ keyword, force }) {
  const term = (keyword ?? "").trim();
  state.discountKeyword = term;
  els.discountEmpty.classList.add("hidden");
  els.discountList.innerHTML = "";
  els.discountMeta.textContent = "正在加载 Steam 实时折扣…";
  try {
    const params = new URLSearchParams();
    if (term) params.set("keyword", term);
    if (force) params.set("refresh", "1");
    const query = params.toString();
    const resp = await fetch(`/api/discounts${query ? `?${query}` : ""}`);
    if (resp.status === 401) return showAuth();
    let payload = null;
    try { payload = await resp.json(); } catch {}
    if (!resp.ok) throw new Error(payload?.error || `加载折扣失败（${resp.status}）`);
    renderDiscounts(payload);
  } catch (err) {
    els.discountMeta.textContent = "";
    els.discountEmpty.textContent = err?.message || "加载折扣失败，请稍后重试";
    els.discountEmpty.classList.remove("hidden");
  }
}

els.discountForm.addEventListener("submit", (e) => {
  e.preventDefault();
  loadDiscounts({ keyword: els.discountKeyword.value.trim(), force: false });
});

els.discountRefreshBtn.addEventListener("click", () => {
  loadDiscounts({ keyword: state.discountKeyword, force: true });
});

// ---------- PWA：安装提示 + Service Worker ----------
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.installPrompt = e;
  els.installBtn.hidden = false;
});

els.installBtn.addEventListener("click", async () => {
  if (!state.installPrompt) return;
  state.installPrompt.prompt();
  await state.installPrompt.userChoice.catch(() => {});
  state.installPrompt = null;
  els.installBtn.hidden = true;
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

// ---------- 启动 ----------
async function boot() {
  setAuthMode("login");
  try {
    const resp = await fetch("/chats");
    if (resp.ok) {
      const data = await resp.json();
      state.chats = data.chats ?? [];
      showList();
    } else {
      showAuth();
    }
  } catch {
    showAuth();
    showAuthError("连不上服务，请确认服务端已启动");
  }
}

boot();