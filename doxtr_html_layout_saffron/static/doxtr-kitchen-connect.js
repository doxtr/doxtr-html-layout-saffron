/*!
 * Doxtr Saffron — Tier 1 (Browser IndexedDB/localStorage) + Tier 2 (Home Pi Bridge).
 * 100% static HTML5 (zero backend required; never loaded in EPUB3).
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.DoxtrKitchenConnect = api;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null), function () {
  "use strict";

  var LS_STATE_KEY = "doxtr.saffron.kitchen.state.v1";
  var LS_PI_KEY = "doxtr.saffron.kitchen.piUrl.v1";
  var LS_EXTRA_IMG_KEY = "doxtr.saffron.kitchen.includeExtraImages.v1";
  var IDB_NAME = "doxtr_saffron_kitchen";
  var IDB_STORE = "prefs";

  function normalizePiUrl(raw) {
    var s = String(raw || "").trim().replace(/\/+$/, "");
    if (!s) return "";
    if (!/^https?:\/\//i.test(s)) {
      s = "http://" + s;
    }
    try {
      var u = new URL(s);
      if (u.protocol !== "http:" && u.protocol !== "https:") return "";
      return u.origin + u.pathname.replace(/\/+$/, "");
    } catch (_err) {
      return "";
    }
  }

  function isHttpsUrl(raw) {
    var n = normalizePiUrl(raw);
    return n.indexOf("https://") === 0;
  }

  function buildPiImportUrl(piUrl, jsonldUrl, opts) {
    var base = normalizePiUrl(piUrl);
    if (!base || !jsonldUrl) return "";
    var url = base + "/import?url=" + encodeURIComponent(String(jsonldUrl));
    if (opts && opts.includeExtraImages === false) {
      url += "&include_extra_images=0";
    }
    return url;
  }

  function emptyState() {
    return { version: 1, recipes: {} };
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== "object") return emptyState();
    var out = emptyState();
    var src = raw.recipes && typeof raw.recipes === "object" ? raw.recipes : {};
    Object.keys(src).forEach(function (rid) {
      var item = src[rid];
      if (!item || typeof item !== "object") return;
      out.recipes[rid] = {
        favorite: Boolean(item.favorite),
        rating: item.rating ? Math.max(1, Math.min(5, parseInt(item.rating, 10) || 0)) : 0,
        preferredYield:
          item.preferredYield !== null && item.preferredYield !== undefined && item.preferredYield !== ""
            ? parseFloat(item.preferredYield) || null
            : null,
        note: typeof item.note === "string" ? item.note : "",
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : ""
      };
    });
    return out;
  }

  function loadLocalState(storage) {
    var st = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!st) return emptyState();
    try {
      var txt = st.getItem(LS_STATE_KEY);
      if (!txt) return emptyState();
      return sanitizeState(JSON.parse(txt));
    } catch (_err) {
      return emptyState();
    }
  }

  function saveLocalState(state, storage) {
    var clean = sanitizeState(state);
    var st = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (st) {
      try {
        st.setItem(LS_STATE_KEY, JSON.stringify(clean));
      } catch (_err) {}
    }
    if (typeof indexedDB !== "undefined") {
      try {
        var req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = function () {
          try {
            var tx = req.result.transaction(IDB_STORE, "readwrite");
            tx.objectStore(IDB_STORE).put(clean, "state");
          } catch (_err) {}
        };
      } catch (_err) {}
    }
    return clean;
  }

  function loadIdbStateAsync() {
    return new Promise(function (resolve) {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      try {
        var req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = function () {
          try {
            var tx = req.result.transaction(IDB_STORE, "readonly");
            var getReq = tx.objectStore(IDB_STORE).get("state");
            getReq.onsuccess = function () {
              resolve(getReq.result ? sanitizeState(getReq.result) : null);
            };
            getReq.onerror = function () { resolve(null); };
          } catch (_err) {
            resolve(null);
          }
        };
        req.onerror = function () { resolve(null); };
      } catch (_err) {
        resolve(null);
      }
    });
  }

  function setRecipePref(state, recipeId, patch) {
    var clean = sanitizeState(state);
    var rid = String(recipeId || "").trim();
    if (!rid) return clean;
    var cur = clean.recipes[rid] || {
      favorite: false,
      rating: 0,
      preferredYield: null,
      note: "",
      updatedAt: ""
    };
    var next = {
      favorite: patch.favorite !== undefined ? Boolean(patch.favorite) : cur.favorite,
      rating: patch.rating !== undefined ? (parseInt(patch.rating, 10) || 0) : cur.rating,
      preferredYield: patch.preferredYield !== undefined ? patch.preferredYield : cur.preferredYield,
      note: patch.note !== undefined ? String(patch.note || "") : cur.note,
      updatedAt: new Date().toISOString()
    };
    if (next.rating < 1 || next.rating > 5) next.rating = 0;
    clean.recipes[rid] = next;
    return clean;
  }

  function exportBackupJson(state) {
    var payload = sanitizeState(state);
    var mp = typeof window !== "undefined" ? window.DoxtrMealPlanner : null;
    if (mp) {
      if (typeof mp.loadExclusions === "function") payload.exclusions = mp.loadExclusions();
      if (typeof mp.loadMealPlan === "function") payload.mealPlan = mp.loadMealPlan();
    }
    return JSON.stringify(payload, null, 2) + "\n";
  }

  function importBackupJson(currentState, rawText) {
    var parsed = JSON.parse(String(rawText || ""));
    var incoming = sanitizeState(parsed);
    var merged = sanitizeState(currentState);
    Object.keys(incoming.recipes).forEach(function (rid) {
      merged.recipes[rid] = incoming.recipes[rid];
    });
    var mp = typeof window !== "undefined" ? window.DoxtrMealPlanner : null;
    if (mp && parsed && typeof parsed === "object") {
      if (parsed.exclusions && typeof mp.saveExclusions === "function") {
        mp.saveExclusions(parsed.exclusions);
      }
      if (parsed.mealPlan && typeof mp.saveMealPlan === "function") {
        mp.saveMealPlan(parsed.mealPlan);
      }
    }
    return merged;
  }

  function countStats(state) {
    var s = sanitizeState(state);
    var favs = 0;
    var rated = 0;
    var yields = 0;
    var notes = 0;
    Object.keys(s.recipes).forEach(function (rid) {
      var r = s.recipes[rid];
      if (r.favorite) favs += 1;
      if (r.rating > 0) rated += 1;
      if (r.preferredYield && r.preferredYield > 0) yields += 1;
      if (r.note && r.note.trim()) notes += 1;
    });
    return { total: Object.keys(s.recipes).length, favorites: favs, rated: rated, yields: yields, notes: notes };
  }

  function resolveAbsoluteJsonLdUrl(href, doc, loc) {
    var publicBase = (doc.body && doc.body.getAttribute("data-saffron-public-base-url")) || "";
    var cleanHref = String(href || "").replace(/^(?:\.\.\/)+/, "");
    if (publicBase && /^https?:\/\//i.test(publicBase) && cleanHref.indexOf("_static/") === 0) {
      return publicBase.replace(/\/+$/, "") + "/" + cleanHref;
    }
    try {
      return new URL(href, loc.href).href;
    } catch (_err) {
      return cleanHref;
    }
  }

  function initKitchenConnect() {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    if (document.body.getAttribute("data-saffron-kitchen-connect") !== "true") return;
    if (document.body.dataset.saffronKcBound === "true") return;
    document.body.dataset.saffronKcBound = "true";

    var state = loadLocalState();
    var piUrl = normalizePiUrl(localStorage.getItem(LS_PI_KEY) || "");
    var includeExtraImages = localStorage.getItem(LS_EXTRA_IMG_KEY) !== "0";

    var dialog = document.getElementById("doxtr-kitchen-connect-modal");
    var piInput = dialog ? dialog.querySelector("[data-saffron-pi-url]") : null;
    var piExtraChk = dialog ? dialog.querySelector("[data-saffron-pi-include-extra]") : null;
    var piSaveBtn = dialog ? dialog.querySelector("[data-saffron-pi-save]") : null;
    var piClearBtn = dialog ? dialog.querySelector("[data-saffron-pi-clear]") : null;
    var piHint = dialog ? dialog.querySelector("[data-saffron-pi-mode-hint]") : null;
    var statsEl = dialog ? dialog.querySelector("[data-saffron-kc-stats]") : null;
    var activeNoteWrap = dialog ? dialog.querySelector("[data-saffron-kc-active-note-wrap]") : null;
    var activeTitleEl = dialog ? dialog.querySelector("[data-saffron-kc-active-title]") : null;
    var noteTextarea = dialog ? dialog.querySelector("[data-saffron-kc-note]") : null;
    var noteSaveBtn = dialog ? dialog.querySelector("[data-saffron-kc-note-save]") : null;
    var exportBtn = dialog ? dialog.querySelector("[data-saffron-kc-export]") : null;
    var importFile = dialog ? dialog.querySelector("[data-saffron-kc-import]") : null;
    var statusEl = dialog ? dialog.querySelector("[data-saffron-kc-status]") : null;
    var closeBtn = dialog ? dialog.querySelector("[data-saffron-kc-close]") : null;

    var primaryCard = document.querySelector("[data-saffron-recipe]");
    var activeRid = primaryCard ? primaryCard.getAttribute("data-recipe-id") : "";
    var activeTitle = primaryCard ? primaryCard.getAttribute("data-recipe-title") : "";

    function setStatus(msg, isErr) {
      if (!statusEl) return;
      statusEl.textContent = msg || "";
      statusEl.classList.toggle("is-error", Boolean(isErr));
    }

    function updateModalSummary() {
      if (piInput) piInput.value = piUrl;
      if (piExtraChk) piExtraChk.checked = includeExtraImages;
      if (piHint) {
        if (!piUrl) {
          piHint.textContent = "Enter your Raspberry Pi / home server URL to enable 1-click imports via top-level /import?url=... navigation.";
        } else if (isHttpsUrl(piUrl)) {
          piHint.textContent = "HTTPS mode active: 1-click imports AND live background status badges enabled against " + piUrl + ".";
        } else {
          piHint.textContent = "LAN HTTP mode active: Send to My Kitchen opens a top-level import link to " + piUrl + " (avoids browser Mixed Content blocks).";
        }
      }
      if (statsEl) {
        var st = countStats(state);
        statsEl.textContent = st.total
          ? st.favorites + " favorite(s) · " + st.rated + " rated · " + st.yields + " custom yield(s) · " + st.notes + " note(s)"
          : "No saved recipes in this browser yet.";
      }
      if (activeNoteWrap && activeRid) {
        activeNoteWrap.hidden = false;
        if (activeTitleEl) activeTitleEl.textContent = activeTitle || activeRid;
        if (noteTextarea) {
          var pref = state.recipes[activeRid];
          noteTextarea.value = pref ? pref.note || "" : "";
        }
      }
    }

    function renderBar(bar, applyYield) {
      var rid = bar.getAttribute("data-saffron-personal-bar");
      var pref = state.recipes[rid] || { favorite: false, rating: 0, preferredYield: null, note: "" };
      var favBtn = bar.querySelector("[data-saffron-fav-btn]");
      if (favBtn) {
        favBtn.setAttribute("aria-pressed", pref.favorite ? "true" : "false");
        favBtn.classList.toggle("is-active", Boolean(pref.favorite));
        favBtn.textContent = pref.favorite ? "♥ Saved" : "♡ Favorite";
      }
      bar.querySelectorAll("[data-saffron-rate-star]").forEach(function (btn) {
        var n = parseInt(btn.getAttribute("data-saffron-rate-star") || "0", 10);
        var filled = n <= pref.rating;
        btn.setAttribute("aria-pressed", filled ? "true" : "false");
        btn.classList.toggle("is-active", filled);
        btn.textContent = filled ? "★" : "☆";
      });
      var yBtn = bar.querySelector("[data-saffron-save-yield]");
      if (yBtn) {
        yBtn.textContent = pref.preferredYield ? "My Yield: " + pref.preferredYield : "Save My Yield";
        yBtn.classList.toggle("is-active", Boolean(pref.preferredYield));
      }
      if (applyYield && pref.preferredYield && pref.preferredYield > 0) {
        var card = bar.closest("[data-saffron-recipe]");
        var sInput = card ? card.querySelector("[data-saffron-servings-input]") : null;
        if (sInput) {
          sInput.value = String(pref.preferredYield);
          sInput.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    }

    function renderAllBars(applyYield) {
      document.querySelectorAll("[data-saffron-personal-bar]").forEach(function (bar) {
        renderBar(bar, applyYield);
      });
    }

    function fetchHttpsPiStatus() {
      if (!piUrl || !isHttpsUrl(piUrl) || typeof fetch !== "function") return;
      document.querySelectorAll("[data-saffron-personal-bar]").forEach(function (bar) {
        var rid = bar.getAttribute("data-saffron-personal-bar");
        var badge = bar.querySelector("[data-saffron-pi-badge]");
        if (!rid || !badge) return;
        fetch(piUrl + "/api/v1/status?source_id=" + encodeURIComponent(rid), { mode: "cors" })
          .then(function (resp) { return resp.ok ? resp.json() : null; })
          .then(function (data) {
            if (!data || !data.saved) return;
            var parts = ["In My Kitchen"];
            if (data.rating) parts.push("★ " + data.rating);
            if (data.preferred_yield) parts.push("Yield: " + data.preferred_yield);
            badge.textContent = parts.join(" · ");
            badge.hidden = false;
          })
          .catch(function () {});
      });
    }

    function openModal(focusUrl) {
      if (!dialog) return;
      updateModalSummary();
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "open");
      }
      if (focusUrl && piInput) piInput.focus();
    }

    function closeModal() {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }

    // Bind personal bars
    document.querySelectorAll("[data-saffron-personal-bar]").forEach(function (bar) {
      var rid = bar.getAttribute("data-saffron-personal-bar");
      var favBtn = bar.querySelector("[data-saffron-fav-btn]");
      if (favBtn) {
        favBtn.addEventListener("click", function () {
          var cur = state.recipes[rid] ? state.recipes[rid].favorite : false;
          state = saveLocalState(setRecipePref(state, rid, { favorite: !cur }));
          renderBar(bar, false);
          updateModalSummary();
        });
      }
      bar.querySelectorAll("[data-saffron-rate-star]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var star = parseInt(btn.getAttribute("data-saffron-rate-star") || "0", 10);
          var curRating = state.recipes[rid] ? state.recipes[rid].rating : 0;
          var nextRating = curRating === star ? 0 : star;
          state = saveLocalState(setRecipePref(state, rid, { rating: nextRating }));
          renderBar(bar, false);
          updateModalSummary();
        });
      });
      var yBtn = bar.querySelector("[data-saffron-save-yield]");
      if (yBtn) {
        yBtn.addEventListener("click", function () {
          var card = bar.closest("[data-saffron-recipe]");
          var sInput = card ? card.querySelector("[data-saffron-servings-input]") : null;
          var val = sInput ? parseFloat(String(sInput.value).replace(",", ".")) : NaN;
          if (!isNaN(val) && val > 0) {
            state = saveLocalState(setRecipePref(state, rid, { preferredYield: val }));
            renderBar(bar, false);
            updateModalSummary();
          }
        });
      }
    });

    // Global click delegation for header pill & Send to My Kitchen buttons
    document.addEventListener("click", function (ev) {
      var target = ev.target;
      if (!target || typeof target.closest !== "function") return;
      if (target.closest("[data-saffron-open-kitchen-connect]")) {
        ev.preventDefault();
        openModal(false);
        return;
      }
      var sendBtn = target.closest("[data-saffron-send-kitchen]");
      if (sendBtn) {
        ev.preventDefault();
        if (!piUrl) {
          setStatus("Set your OpenRecipe Kitchen URL first.", false);
          openModal(true);
          return;
        }
        var href = sendBtn.getAttribute("data-saffron-jsonld-href") || "";
        var absJsonld = resolveAbsoluteJsonLdUrl(href, document, window.location);
        var importUrl = buildPiImportUrl(piUrl, absJsonld, { includeExtraImages: includeExtraImages });
        if (importUrl) {
          window.open(importUrl, "_blank", "noopener");
        }
      }
    });

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (dialog) {
      dialog.addEventListener("click", function (ev) {
        if (ev.target === dialog) closeModal();
      });
    }
    if (piExtraChk) {
      piExtraChk.checked = includeExtraImages;
      piExtraChk.addEventListener("change", function () {
        includeExtraImages = Boolean(piExtraChk.checked);
        try { localStorage.setItem(LS_EXTRA_IMG_KEY, includeExtraImages ? "1" : "0"); } catch (_err) {}
      });
    }
    if (piSaveBtn && piInput) {
      piSaveBtn.addEventListener("click", function () {
        var norm = normalizePiUrl(piInput.value);
        if (piInput.value.trim() && !norm) {
          setStatus("Enter a valid http:// or https:// URL.", true);
          return;
        }
        piUrl = norm;
        localStorage.setItem(LS_PI_KEY, piUrl);
        updateModalSummary();
        setStatus(piUrl ? "Saved Home Kitchen URL." : "Cleared Home Kitchen URL.", false);
        fetchHttpsPiStatus();
      });
    }
    if (piClearBtn) {
      piClearBtn.addEventListener("click", function () {
        piUrl = "";
        localStorage.removeItem(LS_PI_KEY);
        updateModalSummary();
        setStatus("Cleared Home Kitchen URL.", false);
      });
    }
    if (noteSaveBtn && noteTextarea && activeRid) {
      noteSaveBtn.addEventListener("click", function () {
        state = saveLocalState(setRecipePref(state, activeRid, { note: noteTextarea.value }));
        updateModalSummary();
        setStatus("Saved personal note in this browser.", false);
      });
    }
    if (exportBtn) {
      exportBtn.addEventListener("click", function () {
        var blob = new Blob([exportBackupJson(state)], { type: "application/json;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "openrecipe-browser-backup.json";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        setStatus("Exported browser backup.", false);
      });
    }
    if (importFile) {
      importFile.addEventListener("change", function () {
        var file = importFile.files && importFile.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            state = saveLocalState(importBackupJson(state, reader.result));
            renderAllBars(true);
            updateModalSummary();
            setStatus("Imported backup into this browser.", false);
          } catch (_err) {
            setStatus("Invalid backup JSON file.", true);
          }
        };
        reader.readAsText(file, "utf-8");
      });
    }

    // Hydrate from IndexedDB if newer / populated, then apply saved yields
    renderAllBars(true);
    updateModalSummary();
    fetchHttpsPiStatus();
    loadIdbStateAsync().then(function (idbState) {
      if (idbState && countStats(idbState).total > countStats(state).total) {
        state = idbState;
        try { localStorage.setItem(LS_STATE_KEY, JSON.stringify(state)); } catch (_err) {}
        renderAllBars(true);
        updateModalSummary();
      }
    });
  }

  function boot() {
    initKitchenConnect();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  return {
    LS_STATE_KEY: LS_STATE_KEY,
    LS_PI_KEY: LS_PI_KEY,
    LS_EXTRA_IMG_KEY: LS_EXTRA_IMG_KEY,
    normalizePiUrl: normalizePiUrl,
    isHttpsUrl: isHttpsUrl,
    buildPiImportUrl: buildPiImportUrl,
    loadLocalState: loadLocalState,
    saveLocalState: saveLocalState,
    setRecipePref: setRecipePref,
    exportBackupJson: exportBackupJson,
    importBackupJson: importBackupJson,
    countStats: countStats,
    initKitchenConnect: initKitchenConnect,
    boot: boot
  };
});
