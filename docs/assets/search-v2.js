/* 秒搜 miao6bot.cc — Live Channel Search, Discovery & @miao6bot Conversion Funnel */
(() => {
  const API_BASE = "https://api.miao6bot.cc";
  const BOT_BASE = "https://t.me/miao6bot";
  const BOT_WEB = BOT_BASE + "?start=web";
  const ALLOWLIST_URL = "/assets/recommend-allowlist.json";
  let allowlist = [];

  const state = {
    q: "",
    type: "all",       // all | channel | group | post
    sort: "rel",       // rel | members
    adult: "1",        // 1 (全部含福利资源，默认) | only (福利资源) | 0 (常规频道)
    category: "",
    mode: "idle",      // idle | search | browse
    page: 1,
    hasMore: false,
    loading: false,
    items: [],
    total: 0,
    chatsTotal: null,
    postsTotal: null,
    seed: 1,
  };

  const PAGE_LANG = String(document.documentElement.lang || "zh-Hans").toLowerCase();
  const I18N = PAGE_LANG.startsWith("en")
    ? { video: "Video", photo: "Photo", message: "Message", views: " views", postFallback: "Open @miao6bot to view this post", stats: (chats, posts) => "Found " + chats + " channels/groups + " + posts + " posts" }
    : PAGE_LANG.startsWith("ja")
      ? { video: "動画", photo: "画像", message: "メッセージ", views: " 回視聴", postFallback: "@miao6bot でこの投稿を開く", stats: (chats, posts) => "チャンネル/グループ " + chats + " 件 + 投稿 " + posts + " 件" }
      : PAGE_LANG.includes("hant")
        ? { video: "影片", photo: "圖片", message: "訊息", views: " 次瀏覽", postFallback: "點擊後透過 @miao6bot 查看這則訊息", stats: (chats, posts) => "共找到 " + chats + " 個頻道/群組 + " + posts + " 條訊息" }
        : { video: "视频", photo: "图片", message: "消息", views: " 次浏览", postFallback: "点击后通过 @miao6bot 查看这条消息", stats: (chats, posts) => "共找到 " + chats + " 个频道/群组 + " + posts + " 条消息" };

  function isPost(item) {
    return Boolean(item && item.kind === "post");
  }

  function mediaBadgeLabel(item) {
    const media = String((item && item.media_type) || "").toLowerCase();
    if (media === "video" || media === "animation" || media === "video_note") return I18N.video;
    if (media === "photo" || media === "image") return I18N.photo;
    return I18N.message;
  }

  function postMetaText(item) {
    const source = String((item && (item.chat_title || item.username)) || "").trim();
    const views = item && item.views;
    const hasViews = views !== null && views !== undefined && views !== "" && Number(views) >= 0;
    if (source && hasViews) return source + " · " + fmtNum(views) + I18N.views;
    if (source) return source;
    if (hasViews) return fmtNum(views) + I18N.views;
    return "";
  }

  function postBotUrl(item) {
    const url = String((item && item.bot_url) || "").trim();
    if (/^https:\/\/t\.me\/miao6bot\?start=p_[A-Za-z0-9_-]+$/.test(url)) return url;
    return BOT_WEB;
  }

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
    return BOT_WEB;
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
    const src = escHtml(item.avatar || "");
    return (
      '<span class="ms-avatar ' + extraClass + '" style="background:' + bg + '" data-initial="' + initial + '">' +
      (src ? '<img src="' + src + '" alt="" width="48" height="48" loading="lazy" decoding="async" onerror="this.remove();this.parentNode.textContent=this.parentNode.dataset.initial;" />' : "") +
      "</span>"
    );
  }

  function renderChannelCard(item) {
    const post = isPost(item);
    const isGroup = item.kind === "group";
    const kindBadge = post
      ? '<span class="ms-badge ms-badge-post">' + escHtml(mediaBadgeLabel(item)) + "</span>"
      : isGroup
        ? '<span class="ms-badge ms-badge-gp">群组</span>'
        : '<span class="ms-badge ms-badge-ch">频道</span>';
    const adultBadge = item.adult
      ? '<span class="ms-badge ms-badge-adult">福利资源</span>'
      : "";
    const catBadge = item.category && item.category !== "成人"
      ? '<span class="ms-badge ms-badge-cat">' + escHtml(item.category === "成人" ? "福利资源" : item.category) + "</span>"
      : "";
    const membersTxt = post
      ? escHtml(postMetaText(item))
      : fmtNum(item.members) + (isGroup ? " 成员" : " 订阅");
    const desc = item.description ? escHtml(item.description) : (post ? I18N.postFallback : "点击查看如何通过 @miao6bot 直达该" + (isGroup ? "群组" : "频道"));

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
    btn.addEventListener("click", () => openChannel(item));
    return btn;
  }

  function renderRankRow(item, idx) {
    const isGroup = item.kind === "group";
    const adultTag = item.adult && item.category !== "成人" ? '<span class="ms-badge ms-badge-adult">福利资源</span>' : "";
    const catTxt = escHtml(item.category === "成人" ? "福利资源" : (item.category || (isGroup ? "群组" : "频道")));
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
    btn.addEventListener("click", () => openChannel(item));
    return btn;
  }

  function channelPageExists(username) {
    const u = String(username || "").toLowerCase();
    if (!u) return false;
    return allowlist.some((item) => String(item.username || "").toLowerCase() === u);
  }

  function openChannel(item) {
    if (isPost(item)) {
      window.open(postBotUrl(item), "_blank", "noopener,noreferrer");
      return;
    }
    const username = String((item && item.username) || "").trim();
    if (item && item.detail) {
      window.location.href = item.detail;
      return;
    }
    if (username && channelPageExists(username)) {
      window.location.href = "/channels/" + username.toLowerCase() + ".html";
      return;
    }
    if (username) {
      window.open(BOT_WEB, "_blank", "noopener,noreferrer");
      return;
    }
    openModal(item);
  }

  function openModal(item) {
    activeModalItem = item;
    if (!modalBackdrop) return;
    const post = isPost(item);
    const isGroup = item.kind === "group";
    const kindBadge = post
      ? '<span class="ms-badge ms-badge-post">' + escHtml(mediaBadgeLabel(item)) + "</span>"
      : isGroup
        ? '<span class="ms-badge ms-badge-gp">群组</span>'
        : '<span class="ms-badge ms-badge-ch">频道</span>';
    const adultBadge = item.adult ? '<span class="ms-badge ms-badge-adult">福利资源</span>' : "";
    const catBadge = item.category ? '<span class="ms-badge ms-badge-cat">' + escHtml(item.category === "成人" ? "福利资源" : item.category) + "</span>" : "";
    const memBadge = post
      ? '<span class="ms-badge ms-badge-cat">' + escHtml(postMetaText(item)) + "</span>"
      : '<span class="ms-badge ms-badge-cat">' + fmtNum(item.members) + (isGroup ? " 成员" : " 订阅") + "</span>";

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
    modalPrimaryCta.href = post ? postBotUrl(item) : BOT_WEB;
    modalSearchSimilar.href = BOT_WEB;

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
  const seaChannels = [{"id": 119, "username": "tnews365", "title": "竹新社", "description": "编译国内外媒体新闻，涵盖国际时事与热点事件。", "kind": "channel", "members": 168022, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/tnews365", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 8126, "username": "ashuang1", "title": "各国新闻大事件", "description": "追踪全球重大事件、国际峰会、地区冲突及科技体育热点。", "kind": "channel", "members": 132000, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/ashuang1", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 42, "username": "zaobaosg", "title": "zaobao.sg 早报", "description": "新加坡《联合早报》相关新闻频道，关注新加坡与国际时事。", "kind": "channel", "members": 46409, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/zaobaosg", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 642, "username": "sinchewtelegram", "title": "星洲日报 Sin Chew Daily", "description": "马来西亚《星洲日报》新闻频道，发布马来西亚与国际即时新闻。", "kind": "channel", "members": 39404, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/sinchewtelegram", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 156, "username": "niuyueshibao_rss", "title": "纽约时报 全文 实时推送", "description": "《纽约时报》新闻的中文 RSS 推送。", "kind": "channel", "members": 34329, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/niuyueshibao_rss", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 183, "username": "bbczhongwen_rss", "title": "BBC中文 全文 实时推送", "description": "BBC 中文新闻的 RSS 推送，关注国际与地区动态。", "kind": "channel", "members": 27258, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/bbczhongwen_rss", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 17377, "username": "cn789", "title": "缅甸新闻 ‖ 亚太新闻 ‖ 东南亚新闻", "description": "每日更新缅甸、亚太及东南亚地区新闻。", "kind": "channel", "members": 20000, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/cn789", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 219, "username": "meiguozhiyin_rss", "title": "美国之音 全文 实时推送", "description": "美国之音相关 RSS 频道，分享国际新闻与全球动态。", "kind": "channel", "members": 13325, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/meiguozhiyin_rss", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 18095, "username": "gj912", "title": "新闻热点速报-东南亚-全球", "description": "整理主流国际媒体与公开渠道的海外新闻和国际热点。", "kind": "channel", "members": 12000, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/gj912", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 460, "username": "lutouzhongwen_rss", "title": "路透中文 全文 实时推送", "description": "路透社新闻的中文 RSS 推送，涵盖国际政经动态。", "kind": "channel", "members": 11612, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/lutouzhongwen_rss", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 44256, "username": "hy_cctv8", "title": "全球头条新闻播报台", "description": "汇总全球新闻网站的头条新闻，涵盖东南亚与其他地区。", "kind": "channel", "members": 5750, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/hy_cctv8", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}, {"id": 373, "username": "allzhnews", "title": "全球主流新闻媒体中文速览", "description": "全球主流新闻媒体的中文速览。", "kind": "channel", "members": 2674, "verified": 0, "adult": 0, "category": "东南亚全球大事件", "avatar": "https://api.miao6bot.cc/api/avatar/allzhnews", "bot_url": "https://t.me/miao6bot?start=web", "bot_search_url": "https://t.me/miao6bot?start=web"}];

  function isExcludedRecommendation(item) {
    const username = String(item.username || "").toLowerCase();
    if (excludedUsers.has(username)) return true;
    if (item && (item.adult === 1 || item.adult === true || item.adult === "1")) return true;
    const category = String(item.category || "");
    if (category === "招聘求职" || category === "招聘求職" || category === "成人" || category === "福利资源" || category === "福利資源" || category === "Web3 与区块链" || category === "Web3 與區塊鏈") return true;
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
      } else if (c.name !== "成人" && c.name !== "福利资源" && c.name !== "福利資源" && c.name !== "Web3 与区块链" && c.name !== "Web3 與區塊鏈" && !excludedRecommendation.test(String(c.name || ""))) {
        out.push(c);
      }
    }
    return out;
  }

  async function loadAllowlist() {
    if (allowlist.length) return allowlist;
    const res = await fetch(ALLOWLIST_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error("allowlist HTTP " + res.status);
    const data = await res.json();
    allowlist = Array.isArray(data) ? data.filter((item) => item && item.username && !item.adult) : [];
    return allowlist;
  }

  function shuffledAllowlist(seed) {
    const list = allowlist.slice();
    let s = seed || 1;
    for (let i = list.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function allowlistCategories() {
    const counts = {};
    allowlist.forEach((item) => {
      const name = item.category || "";
      if (!name) return;
      counts[name] = (counts[name] || 0) + 1;
    });
    return Object.keys(counts).map((name) => ({ name, count: counts[name] }));
  }

  async function loadHome(picksOnly = false) {
    if (picksOnly && picksGrid) {
      renderSkeletons(picksGrid, 12);
    }
    try {
      await loadAllowlist();
      const ranked = allowlist.slice().sort((a, b) => (b.members || 0) - (a.members || 0));
      const data = {
        ok: true,
        picks: shuffledAllowlist(state.seed).slice(0, 12),
        top_channels: ranked.filter((item) => item.kind !== "group").slice(0, 20),
        top_groups: ranked.filter((item) => item.kind === "group").slice(0, 20),
        categories: allowlistCategories(),
        hot_keywords: ["新闻", "影视", "科技", "AI", "软件", "电子书", "教程"],
      };
      try {
        const remote = await apiGet("/api/home?adult=0&seed=" + state.seed);
        if (remote && Array.isArray(remote.hot_keywords)) {
          data.hot_keywords = remote.hot_keywords.filter((kw) => !excludedRecommendation.test(String(kw || "")));
        }
      } catch (err) {
        // Recommendation slots stay on the local allowlist even if keyword chips cannot refresh.
      }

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
            b.className = "ms-cat-chip";
            b.dataset.msCat = c.name;
            b.innerHTML = escHtml(c.name) + " <small>" + fmtNum(c.count) + "</small>";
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
    resultsMeta.textContent = "正在实时检索 14.0 万+ 公开频道与群组…";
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
      state.chatsTotal = data.chats_total;
      state.postsTotal = data.posts_total;
      state.hasMore = Boolean(data.has_more);
      const items = Array.isArray(data.items) ? data.items : [];
      state.items = append ? state.items.concat(items) : items;

      if (!append) resultsGrid.innerHTML = "";

      if (state.items.length === 0) {
        resultsMeta.textContent = "网页库暂未直接命中该词，可前往 @miao6bot 检索全量 4,240 万+ 帖子";
        resultsGrid.innerHTML =
          '<div class="ms-empty" style="grid-column:1/-1">' +
          "<p>没有找到直接匹配的频道，但 @miao6bot 支持检索海量帖子、视频与图片。</p>" +
          '<a class="btn btn-blue" href="' + encodeBotSearch(q) + '" target="_blank" rel="noopener noreferrer">在 @miao6bot 中搜索「' + escHtml(q) + "」</a>" +
          "</div>";
        resultsMoreWrap.hidden = true;
      } else {
        const modeLabel = state.adult === "only" ? "福利资源" : state.adult === "0" ? "常规频道" : "全部（含福利资源）";
        const hasSplit = state.chatsTotal !== null && state.chatsTotal !== undefined && state.postsTotal !== null && state.postsTotal !== undefined;
        const foundText = hasSplit
          ? I18N.stats(state.chatsTotal, state.postsTotal)
          : "共找到 " + state.total + " 个去重结果";
        resultsMeta.textContent = foundText + " · 范围：" + modeLabel + " · 点击任意结果通过 @miao6bot 打开";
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
    resultsTitle.textContent = "分类浏览：" + (category === "成人" ? "福利资源" : category);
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
      await loadAllowlist();
      const all = allowlist.filter((item) => {
        if (state.type !== "all" && item.kind !== state.type) return false;
        if (category === seaCategory) return item.category === seaCategory || item.category === "东南亚全球大事件";
        return !category || item.category === category;
      }).sort((a, b) => (b.members || 0) - (a.members || 0));
      const start = (page - 1) * 20;
      const data = { ok: true, total: all.length, has_more: start + 20 < all.length, items: all.slice(start, start + 20) };
      state.total = data.total || 0;
      state.hasMore = Boolean(data.has_more);
      const items = data.items; 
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
        showToast("什么资源都能搜，输入关键词试试");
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
        a.href = "https://t.me/miao6bot?start=web";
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
