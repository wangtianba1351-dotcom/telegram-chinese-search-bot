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

  // Filters apply only to proactive recommendations and category browsing.
  // Searches entered by the user remain unrestricted.
  const excludedRecommendation = new RegExp("招聘|求[职職]|招工|[揽攬]工|兼[职職]|高薪|直招|急招|招人|找工作|[出]国打工|出國打工|海外[务務]工|[猎獵][头頭]|[担擔]保|公群|[专專]群|[汇匯]旺|huione|供需|押金|付[费費]|收[费費]|代充|代[开開]|跑分|查[档檔]|灰[产產]|黑[产產]|偏[门門]|暴利|卡商|承[兑兌]|[换換][汇匯]|洗[钱錢]|刷[单單]|博彩|菠菜|[杀殺][猪豬][盘盤]|[赌賭][场場坊]|[娱娛][乐樂]城|百家[乐樂]|[投]注|[盘盤][口]|[卖賣][号號]|[卖賣]卡|(?:[账帐賬帳][号戶户]|[賬账帐帳]户).{0,5}(?:出售|批[发發])|出售.{0,5}(?:[账帐賬帳][号戶户])|数据号|數據號|社工[库庫]|人肉搜索|接[码碼]|套[现現]|四件套|[银銀]行卡.{0,4}(?:出售|收[购購]|出租|出借)|暗黑|工兵|[认認][证證]老[师師]|老[师師]榜|上榜(?:[联聯]系|[认認][证證]|投稿)|包[养養]|援交|[楼樓][凤鳳]|上[门門]服[务務]|博[马馬][娱娛][乐樂]|[开開][云雲][体體]育|天博代理|港美股接[盘盤]|港美股[变變][现現]|[会會][员員]合租|合租.{0,8}(?:Netflix|Spotify)|解[锁鎖][码碼]|求人|転職|保証取引|賭博|(?:usdt|usdc).{0,8}(?:购买|購買|出金|收[购購])|用\\s*usdt|(?:^|[^a-z])(?:escrow|zhaopin|qiuzhi|danbao|jobs?|hiring|recruitment|casino|gambling|paid)(?=$|[^a-z])", "i");
  const benignRecommendation = new RegExp("禁止黑产、币圈和赌博类广告|台湾经济日报旗下的付费子栏目|付费内容不建议购买|美国付费发行量最大的财经报纸", "gi");
  const excludedUsers = new Set(["aitoolsdaily_cn", "appdscn", "changjiangfuping", "changjianggongbing", "cmw6677", "cmw6678", "czmgby", "foundation_of_hangzhou", "gzwuk", "hangzhouribao9", "hnczyh", "hz_news_paper", "hzjjh_new", "hzjjh_verified1", "lanzhou_0931", "lwdhezu", "nanjingfp", "nft899", "nn_xcdd", "szdbbang", "szxglyh", "taiwaneseinvietnam", "txybh", "whointheworldami", "whointheworldareu", "wuhanzhandi", "xpanelsell", "xsovo88", "xue302", "zx_vps_chat"]);
  const seaCategory = "东南亚全球大事件";
  const seaAliases = new Set(["招聘求职", "招聘求職", "jobs", "Jobs", "求人", seaCategory]);
  const seaChannels = [{"id": 119, "username": "tnews365", "title": "竹新社", "description": "编译国内外媒体新闻，涵盖国际时事与热点事件。", "kind": "channel", "members": 168022, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/tnews365", "bot_url": "https://t.me/miao6bot?start=c_119", "bot_search_url": "https://t.me/miao6bot"}, {"id": 8126, "username": "ashuang1", "title": "各国新闻大事件", "description": "追踪全球重大事件、国际峰会、地区冲突及科技体育热点。", "kind": "channel", "members": 132000, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/ashuang1", "bot_url": "https://t.me/miao6bot?start=c_8126", "bot_search_url": "https://t.me/miao6bot"}, {"id": 7899, "username": "dnyxwdasj", "title": "东南亚地区新闻-大事件", "description": "分享泰国、越南、印尼、新加坡、柬埔寨、缅甸及马来西亚的地区新闻。", "kind": "channel", "members": 70370, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/dnyxwdasj", "bot_url": "https://t.me/miao6bot?start=c_7899", "bot_search_url": "https://t.me/miao6bot"}, {"id": 42, "username": "zaobaosg", "title": "zaobao.sg 早报", "description": "新加坡《联合早报》相关新闻频道，关注新加坡与国际时事。", "kind": "channel", "members": 46409, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/zaobaosg", "bot_url": "https://t.me/miao6bot?start=c_42", "bot_search_url": "https://t.me/miao6bot"}, {"id": 642, "username": "sinchewtelegram", "title": "星洲日报 Sin Chew Daily", "description": "马来西亚《星洲日报》新闻频道，发布马来西亚与国际即时新闻。", "kind": "channel", "members": 39404, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/sinchewtelegram", "bot_url": "https://t.me/miao6bot?start=c_642", "bot_search_url": "https://t.me/miao6bot"}, {"id": 156, "username": "niuyueshibao_rss", "title": "纽约时报 全文 实时推送", "description": "《纽约时报》新闻的中文 RSS 推送。", "kind": "channel", "members": 34329, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/niuyueshibao_rss", "bot_url": "https://t.me/miao6bot?start=c_156", "bot_search_url": "https://t.me/miao6bot"}, {"id": 183, "username": "bbczhongwen_rss", "title": "BBC中文 全文 实时推送", "description": "BBC 中文新闻的 RSS 推送，关注国际与地区动态。", "kind": "channel", "members": 27258, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/bbczhongwen_rss", "bot_url": "https://t.me/miao6bot?start=c_183", "bot_search_url": "https://t.me/miao6bot"}, {"id": 17377, "username": "cn789", "title": "缅甸新闻 ‖ 亚太新闻 ‖ 东南亚新闻", "description": "每日更新缅甸、亚太及东南亚地区新闻。", "kind": "channel", "members": 20000, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/cn789", "bot_url": "https://t.me/miao6bot?start=c_17377", "bot_search_url": "https://t.me/miao6bot"}, {"id": 219, "username": "meiguozhiyin_rss", "title": "美国之音 全文 实时推送", "description": "美国之音相关 RSS 频道，分享国际新闻与全球动态。", "kind": "channel", "members": 13325, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/meiguozhiyin_rss", "bot_url": "https://t.me/miao6bot?start=c_219", "bot_search_url": "https://t.me/miao6bot"}, {"id": 18095, "username": "gj912", "title": "新闻热点速报-东南亚-全球", "description": "整理主流国际媒体与公开渠道的海外新闻和国际热点。", "kind": "channel", "members": 12000, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/gj912", "bot_url": "https://t.me/miao6bot?start=c_18095", "bot_search_url": "https://t.me/miao6bot"}, {"id": 460, "username": "lutouzhongwen_rss", "title": "路透中文 全文 实时推送", "description": "路透社新闻的中文 RSS 推送，涵盖国际政经动态。", "kind": "channel", "members": 11612, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/lutouzhongwen_rss", "bot_url": "https://t.me/miao6bot?start=c_460", "bot_search_url": "https://t.me/miao6bot"}, {"id": 44256, "username": "hy_cctv8", "title": "全球头条新闻播报台", "description": "汇总全球新闻网站的头条新闻，涵盖东南亚与其他地区。", "kind": "channel", "members": 5750, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/hy_cctv8", "bot_url": "https://t.me/miao6bot?start=c_44256", "bot_search_url": "https://t.me/miao6bot"}, {"id": 373, "username": "allzhnews", "title": "全球主流新闻媒体中文速览", "description": "全球主流新闻媒体的中文速览。", "kind": "channel", "members": 2674, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/allzhnews", "bot_url": "https://t.me/miao6bot?start=c_373", "bot_search_url": "https://t.me/miao6bot"}];

  function isExcludedRecommendation(item) {
    const username = String(item.username || "").toLowerCase();
    if (excludedUsers.has(username)) return true;
    const category = String(item.category || "");
    if (category === "招聘求职" || category === "招聘求職") return true;
    const text = [item.title || "", item.description || "", username].join(" ").normalize("NFKC");
    return excludedRecommendation.test(text.replace(benignRecommendation, " "));
  }

  function cleanRecommendationCategories(categories) {
    const out = [];
    let added = false;
    for (const c of categories) {
      if (seaAliases.has(c.name)) {
        if (!added && state.adult !== "only") {
          out.push({ name: seaCategory, count: c.name === seaCategory ? c.count : seaChannels.length });
          added = true;
        }
      } else if (!excludedRecommendation.test(String(c.name || ""))) {
        out.push(c);
      }
    }
    return out;
  }

  async function loadHome(picksOnly = false) {
    if (picksOnly && picksGrid) {
      renderSkeletons(picksGrid, 6);
    }
    try {
      const data = await apiGet("/api/home?adult=" + encodeURIComponent(state.adult) + "&seed=" + state.seed);
      if (!data || !data.ok) throw new Error("bad home payload");
      for (const key of ["picks", "top_channels", "top_groups"]) {
        if (Array.isArray(data[key])) data[key] = data[key].filter((item) => !isExcludedRecommendation(item));
      }
      if (Array.isArray(data.categories)) data.categories = cleanRecommendationCategories(data.categories);
      if (Array.isArray(data.hot_keywords)) data.hot_keywords = data.hot_keywords.filter((kw) => !excludedRecommendation.test(String(kw || "")));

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
            b.addEventListener("click", () => {
              if (c.name === "成人") requireAgeConfirmation(b, () => runBrowse(c.name, 1, false));
              else runBrowse(c.name, 1, false);
            });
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
    if (seaAliases.has(category)) category = seaCategory;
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
      let data;
      if (category === seaCategory) {
        try {
          data = await apiGet("/api/browse?" + qs.toString());
        } catch (err) {
          data = null;
        }
        if (!data || !data.ok) {
          const all = state.adult === "only" ? [] : seaChannels.filter((item) => state.type === "all" || item.kind === state.type);
          const start = (page - 1) * 20;
          data = { ok: true, total: all.length, has_more: start + 20 < all.length, items: all.slice(start, start + 20) };
        }
      } else {
        data = await apiGet("/api/browse?" + qs.toString());
      }
      state.total = data.total || 0;
      state.hasMore = Boolean(data.has_more);
      const rawItems = Array.isArray(data.items) ? data.items : [];
      const items = rawItems.filter((item) => !isExcludedRecommendation(item));
      state.items = append ? state.items.concat(items) : items;

      if (!append) resultsGrid.innerHTML = "";
      if (state.items.length === 0 && !state.hasMore) {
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

  // 18+ confirmation for the adult-only filter (remembered for this browser session).
  const AGE_KEY = "miaosou_age_18_confirmed";
  let ageConfirmedMemory = false;
  let activeAgeGate = null;

  const ageGateLocales = {
    "zh-Hans": {
      home: "/",
      title: "年满 18 岁访问确认与免责声明",
      body: "「仅成人」分类包含面向成年人的公开频道与索引信息。本站仅提供公开信息索引工具，不托管或制作第三方内容。请确认您已年满 18 周岁，并遵守所在地法律法规；未满 18 周岁请立即离开。",
      link: "查看完整免责条款",
      confirm: "我已年满 18 岁，继续访问",
      decline: "未满 18 岁，返回首页"
    },
    "zh-Hant": {
      home: "/zh-hant/",
      title: "年滿 18 歲存取確認與免責聲明",
      body: "「僅成人」分類包含面向成年人的公開頻道與索引資訊。本站僅提供公開資訊索引工具，不託管或製作第三方內容。請確認您已年滿 18 歲，並遵守所在地法律法規；未滿 18 歲請立即離開。",
      link: "查看完整免責條款",
      confirm: "我已年滿 18 歲，繼續存取",
      decline: "未滿 18 歲，返回首頁"
    },
    en: {
      home: "/en/",
      title: "18+ Age Confirmation and Disclaimer",
      body: "The “Adult only” category contains public channels and indexed information intended for adults. This site only provides an index of public information and does not host or produce third-party content. Please confirm that you are at least 18 years old and comply with the laws of your location. If you are under 18, please leave immediately.",
      link: "Read the full disclaimer",
      confirm: "I am 18 or older, continue",
      decline: "I am under 18, return to homepage"
    },
    ja: {
      home: "/ja/",
      title: "18歳以上の年齢確認と免責事項",
      body: "「成人のみ」カテゴリには、成人向けの公開チャンネルとインデックス情報が含まれています。本サイトは公開情報の検索ツールを提供するのみで、第三者のコンテンツをホストまたは制作していません。18歳以上であることを確認し、お住まいの地域の法令を遵守してください。18歳未満の方は、直ちにこのページを離れてください。",
      link: "免責事項の全文を見る",
      confirm: "18歳以上です。続ける",
      decline: "18歳未満です。ホームに戻る"
    }
  };

  function ageGateLocale() {
    const lang = (document.documentElement.lang || "").toLowerCase();
    const path = window.location.pathname.toLowerCase();
    if (lang === "zh-hant" || lang === "zh-tw" || lang === "zh-hk" || lang.startsWith("zh-hant-")) return "zh-Hant";
    if (lang === "en" || lang.startsWith("en-")) return "en";
    if (lang === "ja" || lang.startsWith("ja-")) return "ja";
    if (/^\/zh-hant(?:\/|$)/.test(path)) return "zh-Hant";
    if (/^\/en(?:\/|$)/.test(path)) return "en";
    if (/^\/ja(?:\/|$)/.test(path)) return "ja";
    return "zh-Hans";
  }

  function isAgeConfirmed() {
    if (ageConfirmedMemory) return true;
    try {
      return window.sessionStorage.getItem(AGE_KEY) === "1";
    } catch {
      return false;
    }
  }

  function requireAgeConfirmation(trigger, proceed) {
    if (isAgeConfirmed()) {
      proceed();
      return;
    }
    if (activeAgeGate) return;
    const locale = ageGateLocale();
    const t = ageGateLocales[locale];

    if (!document.getElementById("ms-age-gate-style")) {
      const style = document.createElement("style");
      style.id = "ms-age-gate-style";
      style.textContent = 
        "#ms-age-gate{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.42);-webkit-backdrop-filter:blur(16px) saturate(140%);backdrop-filter:blur(16px) saturate(140%);animation:msAgeFade .2s ease-out;box-sizing:border-box;}" +
        "#ms-age-gate *{box-sizing:border-box;}" +
        "#ms-age-gate .ms-age-dialog{width:100%;max-width:440px;max-height:calc(100vh - 40px);max-height:calc(100dvh - 32px);overflow-y:auto;padding:34px 30px 26px;border:1px solid rgba(255,255,255,.7);border-radius:26px;background:rgba(255,255,255,.98);color:#1d1d1f;text-align:center;box-shadow:0 30px 90px rgba(0,0,0,.24);font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','PingFang SC','PingFang TC','Hiragino Sans','Noto Sans',sans-serif;outline:none;animation:msAgeRise .26s cubic-bezier(.2,.8,.2,1);}" +
        "#ms-age-gate .ms-age-badge{display:flex;align-items:center;justify-content:center;width:52px;height:52px;margin:0 auto 18px;border-radius:50%;background:#f5f5f7;color:#1d1d1f;font-size:17px;font-weight:650;letter-spacing:-.03em;}" +
        "#ms-age-gate .ms-age-title{margin:0 0 14px;padding:0;color:#1d1d1f;font-size:22px;line-height:1.35;font-weight:650;letter-spacing:-.02em;}" +
        "#ms-age-gate .ms-age-body{margin:0 0 14px;padding:0;color:#515154;font-size:15px;line-height:1.7;text-align:left;}" +
        "#ms-age-gate .ms-age-link{display:inline-block;margin:0 0 24px;color:#0066cc;font-size:14px;line-height:1.5;text-decoration:none;}" +
        "#ms-age-gate .ms-age-link:hover{text-decoration:underline;}" +
        "#ms-age-gate .ms-age-actions{display:flex;flex-direction:column;gap:10px;}" +
        "#ms-age-gate .ms-age-actions button{display:block;width:100%;min-height:46px;margin:0;padding:11px 16px;border:0;border-radius:999px;font-family:inherit;font-size:15px;line-height:1.4;font-weight:500;cursor:pointer;transition:background .15s ease,transform .15s ease;}" +
        "#ms-age-gate .ms-age-confirm{background:#0071e3;color:#fff;}" +
        "#ms-age-gate .ms-age-confirm:hover{background:#0077ed;}" +
        "#ms-age-gate .ms-age-decline{background:#f5f5f7;color:#1d1d1f;}" +
        "#ms-age-gate .ms-age-decline:hover{background:#e8e8ed;}" +
        "#ms-age-gate button:active{transform:scale(.985);}" +
        "#ms-age-gate a:focus-visible,#ms-age-gate button:focus-visible{outline:3px solid rgba(0,113,227,.4);outline-offset:3px;}" +
        "@keyframes msAgeFade{from{opacity:0}to{opacity:1}}" +
        "@keyframes msAgeRise{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}" +
        "@media(max-width:480px){#ms-age-gate{padding:16px}#ms-age-gate .ms-age-dialog{padding:28px 22px 22px;border-radius:22px}#ms-age-gate .ms-age-title{font-size:20px}}" +
        "@media(prefers-reduced-motion:reduce){#ms-age-gate,#ms-age-gate .ms-age-dialog{animation:none}#ms-age-gate button{transition:none}}";
      document.head.appendChild(style);
    }

    const overlay = document.createElement("div");
    overlay.id = "ms-age-gate";
    overlay.setAttribute("translate", "no");
    overlay.lang = locale;
    overlay.innerHTML =
      '<div class="ms-age-dialog" role="dialog" aria-modal="true" aria-labelledby="ms-age-gate-title" aria-describedby="ms-age-gate-body" tabindex="-1">' +
      '<div class="ms-age-badge" aria-hidden="true">18+</div>' +
      '<h2 class="ms-age-title" id="ms-age-gate-title"></h2>' +
      '<p class="ms-age-body" id="ms-age-gate-body"></p>' +
      '<a class="ms-age-link" href="/disclaimer.html" target="_blank" rel="noopener noreferrer"></a>' +
      '<div class="ms-age-actions">' +
      '<button type="button" class="ms-age-confirm"></button>' +
      '<button type="button" class="ms-age-decline"></button>' +
      '</div></div>';

    const dialog = overlay.querySelector(".ms-age-dialog");
    const link = overlay.querySelector(".ms-age-link");
    const confirmBtn = overlay.querySelector(".ms-age-confirm");
    const declineBtn = overlay.querySelector(".ms-age-decline");
    overlay.querySelector(".ms-age-title").textContent = t.title;
    overlay.querySelector(".ms-age-body").textContent = t.body;
    link.textContent = t.link;
    confirmBtn.textContent = t.confirm;
    declineBtn.textContent = t.decline;

    const previousOverflow = document.body.style.overflow;
    const previousFocus = trigger || document.activeElement;
    const hiddenBackground = [];
    [...document.body.children].forEach((el) => {
      if (el instanceof HTMLElement && !el.inert && !["SCRIPT", "STYLE"].includes(el.tagName)) {
        hiddenBackground.push(el);
        el.inert = true;
      }
    });

    function close(restoreFocus = true) {
      if (activeAgeGate !== overlay) return;
      activeAgeGate = null;
      overlay.remove();
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      hiddenBackground.forEach((el) => { el.inert = false; });
      if (restoreFocus && previousFocus && typeof previousFocus.focus === "function") {
        previousFocus.focus({ preventScroll: true });
      }
    }

    function onKeyDown(e) {
      if (e.key === "Escape" || e.key === "Esc") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      } else if (e.key === "Tab") {
        const focusable = [link, confirmBtn, declineBtn];
        const index = focusable.indexOf(document.activeElement);
        if (e.shiftKey && index <= 0) {
          e.preventDefault();
          focusable[focusable.length - 1].focus();
        } else if (!e.shiftKey && (index === -1 || index === focusable.length - 1)) {
          e.preventDefault();
          focusable[0].focus();
        }
      }
    }

    let backdropPressed = false;
    overlay.addEventListener("pointerdown", (e) => { backdropPressed = e.target === overlay; });
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay && backdropPressed) close();
      backdropPressed = false;
    });

    confirmBtn.addEventListener("click", () => {
      ageConfirmedMemory = true;
      try {
        window.sessionStorage.setItem(AGE_KEY, "1");
      } catch {
        // Keep the in-memory confirmation if browser storage is unavailable.
      }
      close();
      proceed();
    });

    declineBtn.addEventListener("click", () => {
      ageConfirmedMemory = false;
      try {
        window.sessionStorage.removeItem(AGE_KEY);
      } catch {
        // The redirect still resets the page if browser storage is unavailable.
      }
      state.adult = "1";
      syncFilterUI();
      close(false);
      window.location.href = t.home;
    });

    activeAgeGate = overlay;
    document.body.appendChild(overlay);
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown, true);
    dialog.focus({ preventScroll: true });
  }

  $$("[data-ms-adult]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const activate = () => {
        state.adult = btn.dataset.msAdult || "1";
        state.seed += 1;
        syncFilterUI();
        loadHome(false);
        if (state.mode === "search" && state.q) runSearch(state.q, 1, false);
        else if (state.mode === "browse" && state.category) runBrowse(state.category, 1, false);
      };
      if (btn.dataset.msAdult === "only" && !isAgeConfirmed()) {
        e.preventDefault();
        requireAgeConfirmation(btn, activate);
      } else {
        activate();
      }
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
