(function () {
  "use strict";
  var ENDPOINT = "https://api.miao6bot.cc/api/stats";
  var MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  var DATE = /(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*\d{4})/;
  var LABEL = new RegExp("(本页更新于|本頁更新於|数据更新于|数据更新於|最后更新|最後更新|最終更新|[Ll]ast updated|更新日期|更新于|更新於)(\\s*[:：]?\\s*)" + DATE.source, "g");
  var busy = false;
  var lastFetch = 0;

  function lang() {
    var l = (document.documentElement.getAttribute("lang") || "").toLowerCase();
    var p = location.pathname;
    if (l.indexOf("zh-hant") === 0 || l === "zh-tw" || l === "zh-hk" || p.indexOf("/zh-hant/") === 0) return "zh-hant";
    if (l.indexOf("en") === 0 || p.indexOf("/en/") === 0) return "en";
    if (l.indexOf("ja") === 0 || p.indexOf("/ja/") === 0) return "ja";
    return "zh";
  }
  function comma(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function pad(n) { return n < 10 ? "0" + n : String(n); }
  function formatStat(n, kind) {
    var l = lang();
    if (l === "en") {
      if (kind === "posts") return (Math.floor(n / 100000) / 10).toFixed(1).replace(/\.0$/, "") + "M+";
      return comma(Math.floor(n / 1000)) + "K+";
    }
    var unit = l === "zh-hant" ? "萬" : "万";
    if (kind === "posts") return comma(Math.floor(n / 10000)) + unit + "+";
    return comma(Math.floor(n / 10000)) + "." + (Math.floor(n / 1000) % 10) + unit + "+";
  }
  function updateDate() {
    var d = new Date(Date.now() + 8 * 60 * 60 * 1000);
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, day = d.getUTCDate();
    document.querySelectorAll("footer").forEach(function (footer) {
      var walker = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT);
      var node;
      while ((node = walker.nextNode())) {
        var old = node.nodeValue;
        var next = old.replace(LABEL, function (all, label, sep, date) {
          var value;
          if (/^\d{4}-/.test(date)) value = y + "-" + pad(m) + "-" + pad(day);
          else if (/^[A-Z]/.test(date)) value = MONTHS[m - 1] + " " + day + ", " + y;
          else if (date.indexOf(" ") === -1) value = y + "年" + m + "月" + day + "日";
          else value = y + " 年 " + m + " 月 " + day + " 日";
          return label + sep + value;
        });
        if (next !== old) node.nodeValue = next;
      }
    });
  }
  function setStat(id, n, kind) {
    var el = document.getElementById(id);
    if (!el) return;
    var value = formatStat(n, kind);
    el.title = comma(n);
    if (el.textContent === value) return;
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !window.requestAnimationFrame) {
      el.textContent = value;
      return;
    }
    el.style.transition = "opacity 180ms ease";
    el.style.opacity = "0.55";
    clearTimeout(el._liveStatsTimer);
    el._liveStatsTimer = setTimeout(function () {
      el.textContent = value;
      el.style.opacity = "";
      setTimeout(function () { el.style.transition = ""; }, 200);
    }, 180);
  }
  async function refresh() {
    updateDate();
    if (lastFetch && Date.now() - lastFetch < 300000) return;

    if (busy || !document.getElementById("stat-posts") || !window.fetch) return;
    busy = true;
    lastFetch = Date.now();
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer;
    try {
      var timeout = new Promise(function (_, reject) {
        timer = setTimeout(function () {
          if (ctrl) ctrl.abort();
          reject(new Error("stats timeout"));
        }, 5000);
      });
      var request = fetch(ENDPOINT, {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        if (!res.ok) throw new Error("stats HTTP " + res.status);
        return res.json();
      });
      var data = await Promise.race([request, timeout]);
      if (!data || data.ok !== true) throw new Error("invalid stats");
      var posts = data.posts_total != null ? data.posts_total : data.total_posts;
      var values = [posts, data.chats, data.adult_chats];
      if (!values.every(function (n) { return typeof n === "number" && isFinite(n) && n >= 0; })) {
        throw new Error("invalid stats values");
      }
      setStat("stat-posts", posts, "posts");
      setStat("stat-chats", data.chats, "chats");
      setStat("stat-adult", data.adult_chats, "adult");
    } catch (err) {
      // Keep the static HTML numbers, or the last successfully loaded values.
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }
  function init() {
    refresh();
    setInterval(function () {
      updateDate();
      if (!document.hidden) refresh();
    }, 60000);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) refresh();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
