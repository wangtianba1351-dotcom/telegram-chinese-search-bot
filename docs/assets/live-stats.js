(function () {
  "use strict";
  var ENDPOINT = "https://api.miao6bot.cc/api/stats";
  var MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  var DATE = /(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*\d{4})/;
  var LABEL = new RegExp("(本页更新于|本頁更新於|数据更新于|数据更新於|最后更新|最後更新|最終更新|[Ll]ast updated|更新日期|更新于|更新於)(\\s*[:：]?\\s*)" + DATE.source, "g");
  var busy = false;
  var lastFetch = 0;

  function comma(n) { return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function pad(n) { return n < 10 ? "0" + n : String(n); }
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
  var POLL_MS = 45000;
  var WINDOW_SEC = 45;
  var counters = [
    { id: "stat-posts", field: "posts_total", rateField: "posts_per_sec", loaded: false },
    { id: "stat-chats", field: "chats", rateField: "chats_per_sec", loaded: false },
    { id: "stat-adult", field: "adult_chats", rateField: "adult_chats_per_sec", loaded: false }
  ];
  var snapshotVersion = null;
  var lastTick = 0;

  function now() {
    return window.performance && window.performance.now ? window.performance.now() : Date.now();
  }
  function visible() { return document.visibilityState === "visible"; }
  function valid(n) { return typeof n === "number" && isFinite(n) && n >= 0; }

  function fit(c) {
    var el = document.getElementById(c.id);
    if (!el || !c.loaded || !el.parentElement) return;
    var parent = el.parentElement;
    el.style.removeProperty("font-size");
    var ps = window.getComputedStyle(parent);
    var available = parent.clientWidth - (parseFloat(ps.paddingLeft) || 0) - (parseFloat(ps.paddingRight) || 0);
    if (available <= 0) return;
    // Measure a stable sample so changing digits never changes the font size.
    var text = el.textContent;
    var sample = text.replace(/\d/g, "8");
    var probe = el.cloneNode(false);
    probe.removeAttribute("id");
    probe.removeAttribute("title");
    probe.setAttribute("aria-hidden", "true");
    probe.textContent = sample;
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    probe.style.display = "inline-block";
    probe.style.width = "auto";
    probe.style.maxWidth = "none";
    probe.style.pointerEvents = "none";
    parent.appendChild(probe);
    var width = Math.max(probe.getBoundingClientRect().width, textWidth(el));
    parent.removeChild(probe);
    if (width > available - 2) {
      var size = parseFloat(window.getComputedStyle(el).fontSize);
      var next = Math.max(10, Math.floor(size * (available - 2) / width * 10) / 10);
      el.style.setProperty("font-size", next + "px", "important");
    }
    c.fittedLength = text.length;
  }
  function textWidth(el) {
    var range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().width;
  }
  function render(c) {
    var el = document.getElementById(c.id);
    if (!el || !c.loaded) return;
    var value = comma(Math.max(0, Math.floor(c.display + 1e-7)));
    if (el.textContent !== value) el.textContent = value;
    if (el.title !== comma(c.base)) el.title = comma(c.base);
    if (c.fittedLength !== value.length) fit(c);
  }
  function targetAt(c, t) {
    var elapsed = Math.max(0, (t - c.received) / 1000);
    return c.base + c.rate * Math.min(WINDOW_SEC, c.age + elapsed);
  }
  function tick() {
    var t = now();
    var dt = lastTick ? Math.max(0, (t - lastTick) / 1000) : 1;
    lastTick = t;
    if (!visible()) return;
    counters.forEach(function (c) {
      if (!c.loaded) return;
      var target = targetAt(c, t);
      var cap = c.base + c.rate * WINDOW_SEC;
      var step = Math.min(dt, WINDOW_SEC);
      var next = c.display + c.rate * step;
      if (c.display > cap) {
        // The server recorded an actual decrease: reconcile gradually.
        next = c.display + (Math.min(target, cap) - c.display) * 0.35;
        if (Math.abs(next - target) < 1) next = target;
      } else if (next < target) {
        next += (target - next) * 0.3;
      } else if (next > target) {
        // Ahead of the server: slow down, or converge gradually if far ahead.
        var tolerance = Math.max(3, c.rate * 8);
        var ahead = c.display - target;
        if ((c.correctDown && ahead > Math.max(2, c.rate * 5)) || ahead > tolerance) {
          next = c.display + (target - c.display) * 0.25;
        } else {
          var factor = Math.max(0.25, 1 - Math.max(0, ahead) / tolerance);
          next = Math.max(target, c.display + c.rate * step * factor);
        }
      }
      if (c.correctDown && next <= target + 1) c.correctDown = false;
      c.display = Math.max(0, Math.min(next, Math.max(cap, c.display > cap ? next : cap)));
      render(c);
    });
  }
  function accept(data) {
    var t = now();
    var posts = data.posts_total != null ? data.posts_total : data.total_posts;
    var version = data.updated_at_utc || data.updated_at || null;
    var same = version !== null && version === snapshotVersion;
    var age = valid(data.age_sec) ? Math.min(WINDOW_SEC, data.age_sec) : 0;
    counters.forEach(function (c) {
      var n = Math.floor(c.field === "posts_total" ? posts : data[c.field]);
      var rate = valid(data[c.rateField]) ? data[c.rateField] : 0;
      if (!c.loaded) {
        var el = document.getElementById(c.id);
        if (!el) return;
        c.loaded = true;
        c.display = n;
        c.base = n;
        c.received = t;
        c.age = 0;
        el.style.fontVariantNumeric = "tabular-nums";
        el.style.whiteSpace = "nowrap";
        el.style.maxWidth = "100%";
        el.style.opacity = "";
      } else if (!same) {
        c.correctDown = n < c.base;
        c.base = n;
        c.received = t;
        // Reconcile toward an estimate that accounts for the server cache age.
        c.age = age;
      }
      c.rate = rate;
      render(c);
    });
    snapshotVersion = version;
    if (!lastTick) lastTick = t;
  }
  async function refresh() {
    updateDate();
    if (!visible()) return;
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
        cache: "no-store",
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        if (!res.ok) throw new Error("stats HTTP " + res.status);
        return res.json();
      });
      var data = await Promise.race([request, timeout]);
      if (!data || data.ok !== true) throw new Error("invalid stats");
      var posts = data.posts_total != null ? data.posts_total : data.total_posts;
      var values = [posts, data.chats, data.adult_chats];
      if (!values.every(valid)) throw new Error("invalid stats values");
      accept(data);
    } catch (err) {
      // Keep the static HTML numbers, or the last successfully loaded values.
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }
  function refit() {
    counters.forEach(fit);
  }
  function init() {
    updateDate();
    refresh();
    setInterval(function () {
      if (visible()) tick();
      else lastTick = now();
    }, 1000);
    setInterval(function () {
      updateDate();
      if (visible()) refresh();
    }, POLL_MS);
    document.addEventListener("visibilitychange", function () {
      if (!visible()) return;
      updateDate();
      lastTick = now() - 1000;
      tick();
      if (!lastFetch || Date.now() - lastFetch >= POLL_MS) refresh();
    });
    window.addEventListener("resize", refit);
    if (window.ResizeObserver) {
      var observer = new window.ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
          counters.forEach(function (c) {
            var el = document.getElementById(c.id);
            if (el && el.parentElement === entry.target && c.loaded) {
              var width = entry.contentRect.width;
              if (c.parentWidth !== width) {
                c.parentWidth = width;
                fit(c);
              }
            }
          });
        });
      });
      counters.forEach(function (c) {
        var el = document.getElementById(c.id);
        if (el && el.parentElement) observer.observe(el.parentElement);
      });
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
