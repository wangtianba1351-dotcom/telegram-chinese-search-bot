/* 秒搜 miao6bot.cc — Live Channel Search, Discovery & @miao6bot Conversion Funnel */
(() => {
  const API_BASE = "https://api.miao6bot.cc";
  const BOT_BASE = "https://t.me/miao6bot";
  const BOT_WEB = BOT_BASE + "?start=web";

  const state = {
    q: "",
    type: "all",       // all | channel | group
    sort: "rel",       // rel | members
    adult: "1",        // 1 (全部含成人，默认) | only (仅成人) | 0 (常规频道)
    category: "",
    mode: "idle",      // idle | search | browse
    page: 1,
    hasMore: false,
    loading: false,
    items: [],
    total: 0,
    seed: 1,
  };

  // DOM refs
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];

  const formEl = $("#search-form");
  const inputEl = $("#q");
  const clearBtn = $("#q-clear");
  const chipsWrap = $("#hot-chips");
  const resultsWrap = $("#live-results-wrap");
  const resultsTitle = $("#live-results-title");
  const resultsMeta = $("#live-results-meta");
  const resultsGrid = $("#live-results-grid");
  const resultsMoreWrap = $("#live-more-wrap");
  const loadMoreBtn = $("#live-load-more");
  const resetBtn = $("#live-reset");
  const botFallbackBtn = $("#live-bot-fallback");

  const catChipsWrap = $("#discover-cats");
  const picksGrid = $("#discover-picks");
  const refreshPicksBtn = $("#refresh-picks");
  const topChList = $("#top-channels-list");
  const topGpList = $("#top-groups-list");

  const statPosts = $("#stat-posts");
  const statChats = $("#stat-chats");
  const statAdult = $("#stat-adult");

  // Modal refs
  const modalBackdrop = $("#channel-modal");
  const modalClose = $("#modal-close");
  const modalAvatar = $("#modal-avatar");
  const modalTitle = $("#modal-title");
  const modalBadges = $("#modal-badges");
  const modalDesc = $("#modal-desc");
  const modalStepTitle1 = $("#modal-step-title-1");
  const modalStepTitle2 = $("#modal-step-title-2");
  const modalPrimaryCta = $("#modal-primary-cta");
  const modalCopyBtn = $("#modal-copy-title");
  const modalSearchSimilar = $("#modal-search-similar");

  const toastEl = $("#toast");
  let toastTimer = null;
  let activeModalItem = null;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-on"), 2600);
  }

  function escHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtNum(n) {
    const num = Number(n || 0);
    if (num >= 100000000) return (num / 100000000).toFixed(1).replace(/\.0$/, "") + "亿";
    if (num >= 10000) return (num / 10000).toFixed(1).replace(/\.0$/, "") + "万";
    return num.toLocaleString("zh-CN");
  }

  function encodeBotSearch(kw) {
    const s = String(kw || "").trim();
    if (!s) return BOT_WEB;
    const bytes = new TextEncoder().encode(s);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    const param = "q_" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return param.length <= 64 ? BOT_BASE + "?start=" + param : BOT_WEB;
  }

  function pickInitial(title, username) {
    const str = String(title || username || "M");
    for (const ch of str) {
      if (/[A-Za-z0-9\u4e00-\u9fff]/.test(ch)) return ch.toUpperCase();
    }
    return str.slice(0, 1).toUpperCase() || "M";
  }

  function avatarColor(username) {
    const palettes = [
      ["#0071E3", "#42A5F5"],
      ["#FF3B30", "#FF6B6B"],
      ["#34C759", "#30D158"],
      ["#AF52DE", "#BF5AF2"],
      ["#FF9500", "#FFAD33"],
      ["#5856D6", "#7D7AFF"],
      ["#00C7BE", "#32ADE6"],
      ["#FF2D55", "#FF6482"],
    ];
    let h = 0;
    const s = String(username || "");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const [c1, c2] = palettes[h % palettes.length];
    return "linear-gradient(135deg," + c1 + "," + c2 + ")";
  }

  function renderAvatarHtml(item, extraClass = "") {
    const initial = escHtml(pickInitial(item.title, item.username));
    const bg = avatarColor(item.username);
    const src = escHtml(item.avatar || (API_BASE + "/api/avatar/" + encodeURIComponent(item.username || "")));
    return (
      '<span class="ms-avatar ' + extraClass + '" style="background:' + bg + '" data-initial="' + initial + '">' +
      '<img src="' + src + '" alt="" loading="lazy" decoding="async" onerror="this.remove();this.parentNode.textContent=this.parentNode.dataset.initial;" />' +
      "</span>"
    );
  }

  function renderChannelCard(item) {
    const isGroup = item.kind === "group";
    const kindBadge = isGroup
      ? '<span class="ms-badge ms-badge-gp">群组</span>'
      : '<span class="ms-badge ms-badge-ch">频道</span>';
    const adultBadge = item.adult
      ? '<span class="ms-badge ms-badge-adult">🔞 成人</span>'
      : "";
    const catBadge = item.category && item.category !== "成人"
      ? '<span class="ms-badge ms-badge-cat">' + escHtml(item.category) + "</span>"
      : "";
    const membersTxt = fmtNum(item.members) + (isGroup ? " 成员" : " 订阅");
    const desc = item.description ? escHtml(item.description) : "点击查看如何通过 @miao6bot 直达该" + (isGroup ? "群组" : "频道");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ms-card";
    btn.innerHTML =
      renderAvatarHtml(item) +
      '<div class="ms-card-body">' +
      '  <div class="ms-card-top"><span class="ms-card-title">' + escHtml(item.title) + "</span></div>" +
      '  <div class="ms-badges">' + kindBadge + adultBadge + catBadge + '<span class="ms-members">' + membersTxt + "</span></div>" +
      '  <p class="ms-desc">' + desc + "</p>" +
      "</div>";
    btn.addEventListener("click", () => openModal(item));
    return btn;
  }

  function renderRankRow(item, idx) {
    const isGroup = item.kind === "group";
    const adultTag = item.adult ? '<span class="ms-badge ms-badge-adult">🔞</span>' : "";
    const catTxt = escHtml(item.category || (isGroup ? "群组" : "频道"));
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ms-rank-row";
    btn.innerHTML =
      '<span class="ms-rank-num">' + (idx + 1) + "</span>" +
      renderAvatarHtml(item, "ms-rank-avatar") +
      '<div class="ms-rank-info">' +
      '  <div class="ms-rank-title">' + escHtml(item.title) + "</div>" +
      '  <div class="ms-rank-sub">' + adultTag + "<span>" + catTxt + "</span></div>" +
      "</div>" +
      '<span class="ms-rank-members">' + fmtNum(item.members) + "</span>";
    btn.addEventListener("click", () => openModal(item));
    return btn;
  }

  function openModal(item) {
    activeModalItem = item;
    if (!modalBackdrop) return;
    const isGroup = item.kind === "group";
    const kindBadge = isGroup
      ? '<span class="ms-badge ms-badge-gp">群组</span>'
      : '<span class="ms-badge ms-badge-ch">频道</span>';
    const adultBadge = item.adult ? '<span class="ms-badge ms-badge-adult">🔞 成人</span>' : "";
    const catBadge = item.category ? '<span class="ms-badge ms-badge-cat">' + escHtml(item.category) + "</span>" : "";
    const memBadge = '<span class="ms-badge ms-badge-cat">' + fmtNum(item.members) + (isGroup ? " 成员" : " 订阅") + "</span>";

    modalAvatar.innerHTML = renderAvatarHtml(item, "ms-modal-avatar");
    modalTitle.textContent = item.title || item.username;
    modalBadges.innerHTML = kindBadge + adultBadge + catBadge + memBadge;

    if (item.description) {
      modalDesc.textContent = item.description;
      modalDesc.hidden = false;
    } else {
      modalDesc.hidden = true;
    }

    modalStepTitle1.textContent = item.title || item.username;
    modalStepTitle2.textContent = item.title || item.username;
    modalPrimaryCta.href = item.bot_url || (BOT_BASE + "?start=c_" + item.id);
    modalSearchSimilar.href = item.bot_search_url || encodeBotSearch(item.title || "");

    modalBackdrop.hidden = false;
    document.body.style.overflow = "hidden";
    modalClose && modalClose.focus();
  }

  function closeModal() {
    if (!modalBackdrop || modalBackdrop.hidden) return;
    modalBackdrop.hidden = true;
    document.body.style.overflow = "";
    activeModalItem = null;
  }

  function renderSkeletons(container, count) {
    container.innerHTML = "";
    for (let i = 0; i < count; i++) {
      const d = document.createElement("div");
      d.className = "ms-skeleton";
      container.appendChild(d);
    }
  }

  async function apiGet(path) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(API_BASE + path, { signal: ctrl.signal });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function syncFilterUI() {
    $$("[data-ms-type]").forEach((b) => b.classList.toggle("is-on", b.dataset.msType === state.type));
    $$("[data-ms-adult]").forEach((b) => b.classList.toggle("is-on", b.dataset.msAdult === state.adult));
    $$("[data-ms-sort]").forEach((b) => b.classList.toggle("is-on", b.dataset.msSort === state.sort));
    $$(".ms-cat-chip").forEach((b) => b.classList.toggle("is-on", b.dataset.msCat === state.category && state.mode === "browse"));
    if (clearBtn && inputEl) clearBtn.hidden = !inputEl.value.trim();
  }

  async function loadHome(picksOnly = false) {
    if (picksOnly && picksGrid) {
      renderSkeletons(picksGrid, 6);
    }
    try {
      const data = await apiGet("/api/home?adult=" + encodeURIComponent(state.adult) + "&seed=" + state.seed);
      if (!data || !data.ok) throw new Error("bad home payload");

      if (!picksOnly) {
        // 首页收录规模保持与全站统一口径（HTML 静态值），不再用 /api/home 的 stats 覆盖
        if (chipsWrap && Array.isArray(data.hot_keywords)) {
          chipsWrap.innerHTML = "";
          data.hot_keywords.forEach((kw) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "chip";
            b.textContent = kw;
            b.addEventListener("click", () => {
              if (inputEl) inputEl.value = kw;
              runSearch(kw, 1, false);
            });
            chipsWrap.appendChild(b);
          });
        }
        if (catChipsWrap && Array.isArray(data.categories)) {
          catChipsWrap.innerHTML = "";
          data.categories.forEach((c) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "ms-cat-chip" + (c.name === "成人" ? " is-adult-cat" : "");
            b.dataset.msCat = c.name;
            b.innerHTML = (c.name === "成人" ? "🔞 " : "") + escHtml(c.name) + " <small>" + fmtNum(c.count) + "</small>";
            b.addEventListener("click", () => runBrowse(c.name, 1, false));
            catChipsWrap.appendChild(b);
          });
        }
        if (topChList && Array.isArray(data.top_channels)) {
          topChList.innerHTML = "";
          data.top_channels.forEach((item, idx) => topChList.appendChild(renderRankRow(item, idx)));
        }
        if (topGpList && Array.isArray(data.top_groups)) {
          topGpList.innerHTML = "";
          data.top_groups.forEach((item, idx) => topGpList.appendChild(renderRankRow(item, idx)));
        }
      }

      if (picksGrid && Array.isArray(data.picks)) {
        picksGrid.innerHTML = "";
        data.picks.forEach((item) => picksGrid.appendChild(renderChannelCard(item)));
      }
      syncFilterUI();
    } catch (err) {
      if (picksGrid && !picksGrid.children.length) {
        picksGrid.innerHTML = '<div class="ms-empty"><p>实时频道推荐加载稍慢，可直接打开 @miao6bot 搜索全库。</p><a class="btn btn-blue" href="' + BOT_WEB + '" target="_blank" rel="noopener noreferrer">打开 @miao6bot</a></div>';
      }
    }
  }

  async function runSearch(query, page = 1, append = false) {
    const q = String(query || "").trim();
    if (!q) {
      resetResults();
      return;
    }
    state.mode = "search";
    state.q = q;
    state.category = "";
    state.page = page;
    state.loading = true;
    syncFilterUI();

    resultsWrap.hidden = false;
    resultsTitle.textContent = "「" + q + "」搜索结果";
    resultsMeta.textContent = "正在实时检索 13.5 万+ 公开频道与群组…";
    if (botFallbackBtn) botFallbackBtn.href = encodeBotSearch(q);

    if (!append) {
      renderSkeletons(resultsGrid, 6);
      resultsMoreWrap.hidden = true;
      resultsWrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } else if (loadMoreBtn) {
      loadMoreBtn.disabled = true;
      loadMoreBtn.textContent = "加载中…";
    }

    try {
      const qs = new URLSearchParams({
        q,
        type: state.type,
        sort: state.sort,
        adult: state.adult,
        page: String(page),
        limit: "20",
      });
      const data = await apiGet("/api/search?" + qs.toString());
      state.total = data.total || 0;
      state.hasMore = Boolean(data.has_more);
      const items = Array.isArray(data.items) ? data.items : [];
      state.items = append ? state.items.concat(items) : items;

      if (!append) resultsGrid.innerHTML = "";

      if (state.items.length === 0) {
        resultsMeta.textContent = "网页库暂未直接命中该词，可前往 @miao6bot 检索全量 3,200 万+ 帖子";
        resultsGrid.innerHTML =
          '<div class="ms-empty" style="grid-column:1/-1">' +
          "<p>没有找到直接匹配的频道，但 @miao6bot 支持检索海量帖子、视频与图片。</p>" +
          '<a class="btn btn-blue" href="' + encodeBotSearch(q) + '" target="_blank" rel="noopener noreferrer">在 @miao6bot 中搜索「' + escHtml(q) + "」</a>" +
          "</div>";
        resultsMoreWrap.hidden = true;
      } else {
        const modeLabel = state.adult === "only" ? "仅成人" : state.adult === "0" ? "常规频道" : "全部（含成人）";
        resultsMeta.textContent = "共找到 " + state.total + " 个去重结果 · 范围：" + modeLabel + " · 点击任意频道查看关注与直达方式";
        items.forEach((item) => resultsGrid.appendChild(renderChannelCard(item)));
        resultsMoreWrap.hidden = !state.hasMore;
      }
    } catch (err) {
      if (!append) {
        resultsMeta.textContent = "实时搜索接口暂时繁忙，可直接打开 @miao6bot 搜索";
        resultsGrid.innerHTML =
          '<div class="ms-empty" style="grid-column:1/-1">' +
          "<p>网络波动导致网页检索失败，你可以直接前往官方机器人搜索。</p>" +
          '<a class="btn btn-blue" href="' + encodeBotSearch(q) + '" target="_blank" rel="noopener noreferrer">打开 @miao6bot 搜索「' + escHtml(q) + "」</a>" +
          "</div>";
        resultsMoreWrap.hidden = true;
      }
    } finally {
      state.loading = false;
      if (loadMoreBtn) {
        loadMoreBtn.disabled = false;
        loadMoreBtn.textContent = "加载更多频道";
      }
    }
  }

  async function runBrowse(category, page = 1, append = false) {
    state.mode = "browse";
    state.category = category;
    state.q = "";
    state.page = page;
    state.loading = true;
    if (inputEl) inputEl.value = "";
    syncFilterUI();

    resultsWrap.hidden = false;
    resultsTitle.textContent = (category === "成人" ? "🔞 " : "") + "分类浏览：" + category;
    resultsMeta.textContent = "正在加载该主题下的热门频道与群组…";
    if (botFallbackBtn) botFallbackBtn.href = encodeBotSearch(category);

    if (!append) {
      renderSkeletons(resultsGrid, 6);
      resultsMoreWrap.hidden = true;
      resultsWrap.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (loadMoreBtn) {
      loadMoreBtn.disabled = true;
      loadMoreBtn.textContent = "加载中…";
    }

    try {
      const qs = new URLSearchParams({
        category,
        type: state.type,
        sort: state.sort === "members" ? "members" : "members",
        adult: category === "成人" ? "only" : state.adult,
        page: String(page),
        limit: "20",
      });
      const data = await apiGet("/api/browse?" + qs.toString());
      state.total = data.total || 0;
      state.hasMore = Boolean(data.has_more);
      const items = Array.isArray(data.items) ? data.items : [];
      state.items = append ? state.items.concat(items) : items;

      if (!append) resultsGrid.innerHTML = "";
      if (state.items.length === 0) {
        resultsMeta.textContent = "该筛选条件下暂无结果";
        resultsGrid.innerHTML = '<div class="ms-empty" style="grid-column:1/-1"><p>试试切换类型或直接到 @miao6bot 搜索。</p></div>';
        resultsMoreWrap.hidden = true;
      } else {
        resultsMeta.textContent = "共收录 " + state.total + " 个热门去重频道与群组 · 点击卡片查看 @miao6bot 直达步骤";
        items.forEach((item) => resultsGrid.appendChild(renderChannelCard(item)));
        resultsMoreWrap.hidden = !state.hasMore;
      }
    } catch (err) {
      if (!append) {
        resultsMeta.textContent = "加载失败，请稍后重试或直接打开 @miao6bot";
        resultsMoreWrap.hidden = true;
      }
    } finally {
      state.loading = false;
      if (loadMoreBtn) {
        loadMoreBtn.disabled = false;
        loadMoreBtn.textContent = "加载更多频道";
      }
    }
  }

  function resetResults() {
    state.mode = "idle";
    state.q = "";
    state.category = "";
    state.page = 1;
    state.items = [];
    if (inputEl) inputEl.value = "";
    if (resultsWrap) resultsWrap.hidden = true;
    syncFilterUI();
  }

  // Event bindings
  if (formEl) {
    formEl.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = (inputEl && inputEl.value || "").trim();
      if (!val) {
        showToast("请输入关键词，如：吃瓜、影视、新闻、AI");
        inputEl && inputEl.focus();
        return;
      }
      runSearch(val, 1, false);
    });
  }

  if (inputEl) {
    inputEl.addEventListener("input", () => {
      if (clearBtn) clearBtn.hidden = !inputEl.value.trim();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      resetResults();
      inputEl && inputEl.focus();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", resetResults);
  }

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener("click", () => {
      if (state.loading || !state.hasMore) return;
      if (state.mode === "search") runSearch(state.q, state.page + 1, true);
      else if (state.mode === "browse") runBrowse(state.category, state.page + 1, true);
    });
  }

  $$("[data-ms-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.type = btn.dataset.msType || "all";
      syncFilterUI();
      if (state.mode === "search" && state.q) runSearch(state.q, 1, false);
      else if (state.mode === "browse" && state.category) runBrowse(state.category, 1, false);
    });
  });

  $$("[data-ms-sort]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sort = btn.dataset.msSort || "rel";
      syncFilterUI();
      if (state.mode === "search" && state.q) runSearch(state.q, 1, false);
      else if (state.mode === "browse" && state.category) runBrowse(state.category, 1, false);
    });
  });

  $$("[data-ms-adult]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.adult = btn.dataset.msAdult || "1";
      state.seed += 1;
      syncFilterUI();
      loadHome(false);
      if (state.mode === "search" && state.q) runSearch(state.q, 1, false);
      else if (state.mode === "browse" && state.category) runBrowse(state.category, 1, false);
    });
  });

  if (refreshPicksBtn) {
    refreshPicksBtn.addEventListener("click", () => {
      state.seed = Math.floor(Math.random() * 100000) + 1;
      loadHome(true);
    });
  }

  // 热门分类 (#directory): tab switching + 「直达搜索」 buttons.
  // These handlers lived in the old main bundle and were lost when the homepage moved to search-v2.js.
  const catTabs = $$(".cat-tabs button[data-cat]");
  const dirCards = $$("#directory .dir-card");
  const dirStatus = $("#dir-status");
  const dirEmpty = $("#dir-empty");

  function showDirCat(cat) {
    let shown = 0;
    dirCards.forEach((card) => {
      const on = card.dataset.cat === cat;
      card.hidden = !on;
      if (on) shown += 1;
    });
    let label = "";
    catTabs.forEach((tab) => {
      const on = tab.dataset.cat === cat;
      tab.classList.toggle("is-on", on);
      tab.setAttribute("aria-pressed", String(on));
      if (on) label = tab.textContent.trim();
    });
    if (dirStatus) dirStatus.textContent = label + " · " + shown + " 个入口";
    if (dirEmpty) dirEmpty.classList.toggle("is-on", shown === 0);
  }

  if (catTabs.length && dirCards.length) {
    catTabs.forEach((tab) => {
      tab.addEventListener("click", () => showDirCat(tab.dataset.cat || "official"));
    });
    const initialTab = catTabs.find((t) => t.classList.contains("is-on")) || catTabs[0];
    showDirCat(initialTab.dataset.cat || "official");
  }

  // 「直达搜索」: fill the search box, run the live search, and scroll back up to #search.
  $$("#directory [data-launch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kw = (btn.dataset.launch || btn.textContent || "").trim();
      if (!kw) return;
      if (inputEl) {
        inputEl.value = kw;
        if (clearBtn) clearBtn.hidden = false;
      }
      runSearch(kw, 1, false);
      const searchSection = $("#search") || formEl;
      if (searchSection) searchSection.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  // Empty-state button: open the official bot with the web attribution tag.
  const emptyGoBtn = $("#empty-go");
  if (emptyGoBtn) {
    emptyGoBtn.addEventListener("click", () => {
      window.open(BOT_WEB, "_blank", "noopener,noreferrer");
    });
  }

  // Static fallback chips click
  $$("#hot-chips .chip").forEach((b) => {
    b.addEventListener("click", () => {
      const kw = b.dataset.chip || b.textContent.trim();
      if (inputEl) inputEl.value = kw;
      runSearch(kw, 1, false);
    });
  });

  // Modal events
  if (modalClose) modalClose.addEventListener("click", closeModal);
  if (modalBackdrop) {
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  if (modalCopyBtn) {
    modalCopyBtn.addEventListener("click", async () => {
      if (!activeModalItem) return;
      const text = activeModalItem.title || activeModalItem.username;
      try {
        await navigator.clipboard.writeText(text);
        showToast("已复制「" + text + "」，去 @miao6bot 粘贴发送即可");
      } catch {
        showToast("请长按频道名复制，在 @miao6bot 发送即可");
      }
    });
  }

  // Mobile nav menu + FAQ accordion (preserved from original homepage)
  const menuBtn = $("#menu-btn");
  const navLinks = $("#nav-links");
  if (menuBtn && navLinks) {
    menuBtn.addEventListener("click", () => {
      const open = navLinks.classList.toggle("is-open");
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    navLinks.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => {
        navLinks.classList.remove("is-open");
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  $$(".faq-item button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const expanded = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!expanded));
      const item = btn.closest(".faq-item");
      if (item) item.classList.toggle("is-open", !expanded);
    });
  });

  // Link visible bot mentions rendered dynamically, after UI translation.
  (() => {
    const skip = "a,button,head,script,style,title,textarea,pre,template,option,select,noscript,svg,iframe,[contenteditable]";
    const pending = new Set();
    let scheduled = false;

    function linkText(node) {
      const parent = node.parentElement;
      if (!parent || !document.body || !document.body.contains(parent) || parent.closest(skip)) return;
      const value = node.nodeValue || "";
      if (!/@miao6bot/i.test(value)) return;
      const re = /@miao6bot/gi;
      let match, last = 0, frag = null;
      while ((match = re.exec(value)) !== null) {
        const start = match.index, end = start + match[0].length;
        const before = start ? value[start - 1] : "";
        const after = value[end] || "";
        const after2 = value[end + 1] || "";
        if ((before && /[A-Za-z0-9_@.\/%&#-]/.test(before)) ||
            (after && (/[A-Za-z0-9_@-]/.test(after) || (after === "." && /[A-Za-z0-9_-]/.test(after2))))) continue;
        if (!frag) frag = document.createDocumentFragment();
        frag.appendChild(document.createTextNode(value.slice(last, start)));
        const a = document.createElement("a");
        a.href = "https://t.me/miao6bot";
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = match[0];
        frag.appendChild(a);
        last = end;
      }
      if (frag) {
        frag.appendChild(document.createTextNode(value.slice(last)));
        node.replaceWith(frag);
      }
    }

    function flush() {
      scheduled = false;
      const roots = [...pending];
      pending.clear();
      roots.forEach((root) => {
        if (root.nodeType === 3) { linkText(root); return; }
        if (root.nodeType !== 1 || !root.isConnected) return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach(linkText);
      });
    }

    function queue(root) {
      pending.add(root);
      if (!scheduled) {
        scheduled = true;
        setTimeout(flush, 0);
      }
    }

    new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === "characterData") queue(mutation.target);
        else mutation.addedNodes.forEach(queue);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    if (document.readyState === "complete") queue(document.body);
    else {
      document.addEventListener("DOMContentLoaded", () => queue(document.body));
      window.addEventListener("load", () => queue(document.body));
    }
  })();

  // Support ?q= deep link on homepage
  const urlQ = new URLSearchParams(window.location.search).get("q");
  loadHome(false);
  if (urlQ && urlQ.trim()) {
    if (inputEl) inputEl.value = urlQ.trim();
    runSearch(urlQ.trim(), 1, false);
  }
})();
