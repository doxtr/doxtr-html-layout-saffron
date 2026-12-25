/*!
 * Doxtr Saffron — Dietary Exclusions (Allergens & Disliked Foods)
 * and Tier 1 Browser-Persisted Weekly Meal Planner with Nutrition Totals.
 * 100% static HTML5 (zero backend required; never loaded in EPUB3).
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.DoxtrMealPlanner = api;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null), function () {
  "use strict";

  var LS_EXCLUSIONS_KEY = "doxtr.saffron.dietaryExclusions.v1";
  var LS_MEAL_PLAN_KEY = "doxtr.saffron.mealPlan.v1";
  var LS_BOARD_PREFS_KEY = "doxtr.saffron.boardPrefs.v1";
  var IDB_NAME = "doxtr_saffron_kitchen";
  var IDB_STORE = "prefs";

  function getI18nBundle() {
    return typeof window !== "undefined" && window.__DOXTR_SAFFRON_I18N__
      ? window.__DOXTR_SAFFRON_I18N__
      : null;
  }

  function getActiveLocale() {
    var b = getI18nBundle();
    return (b && b.lang) || (typeof document !== "undefined" && document.body && document.body.getAttribute("data-saffron-lang")) || "en";
  }

  var ALLERGEN_DEFS = [
    { key: "nuts", label: "Tree Nuts" },
    { key: "peanuts", label: "Peanuts" },
    { key: "dairy", label: "Dairy" },
    { key: "gluten", label: "Gluten / Wheat" },
    { key: "eggs", label: "Eggs" },
    { key: "soy", label: "Soy" },
    { key: "sesame", label: "Sesame" },
    { key: "fish", label: "Fish" },
    { key: "shellfish", label: "Shellfish" },
    { key: "mustard", label: "Mustard" },
    { key: "celery", label: "Celery" }
  ];
  var _i18nInit = getI18nBundle();
  if (_i18nInit && _i18nInit.messages && _i18nInit.messages.allergens) {
    ALLERGEN_DEFS.forEach(function (d) {
      if (_i18nInit.messages.allergens[d.key]) d.label = _i18nInit.messages.allergens[d.key];
    });
  }

  var ALLERGEN_LABEL_MAP = {};
  ALLERGEN_DEFS.forEach(function (d) { ALLERGEN_LABEL_MAP[d.key] = d.label; });

  var MEAL_SLOTS = [
    { key: "breakfast", label: "Breakfast" },
    { key: "lunch", label: "Lunch" },
    { key: "dinner", label: "Dinner" },
    { key: "snack", label: "Snack" }
  ];
  if (_i18nInit && _i18nInit.messages && _i18nInit.messages.meal_slots) {
    MEAL_SLOTS.forEach(function (s) {
      if (_i18nInit.messages.meal_slots[s.key]) s.label = _i18nInit.messages.meal_slots[s.key];
    });
  }

  var MEAL_SLOT_RANK = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
  function getMealSlotRank(slot) {
    var key = String(slot || "").toLowerCase().trim();
    return Object.prototype.hasOwnProperty.call(MEAL_SLOT_RANK, key) ? MEAL_SLOT_RANK[key] : 9;
  }

  var NUTRIENT_ORDER = [
    { key: "calories", label: "Calories", unit: "kcal" },
    { key: "proteinContent", label: "Protein", unit: "g" },
    { key: "carbohydrateContent", label: "Carbs", unit: "g" },
    { key: "fatContent", label: "Fat", unit: "g" },
    { key: "fiberContent", label: "Fiber", unit: "g" },
    { key: "sodiumContent", label: "Sodium", unit: "mg" }
  ];
  if (_i18nInit && _i18nInit.messages && _i18nInit.messages.nutrients) {
    NUTRIENT_ORDER.forEach(function (n) {
      if (_i18nInit.messages.nutrients[n.key]) n.label = _i18nInit.messages.nutrients[n.key];
    });
  }

  var FOLD_MAP = {
    "ä": "ae",
    "ö": "oe",
    "ü": "ue",
    "ß": "ss",
    "ħ": "h",
    "ı": "i",
    "ø": "o",
    "æ": "ae",
    "œ": "oe",
    "ł": "l",
    "đ": "d",
    "ð": "d",
    "þ": "th"
  };

  function foldText(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[äöüßħıøæœłđðþ]/g, function (c) { return FOLD_MAP[c] || c; })
      .normalize("NFKD")
      .replace(/\p{Mn}+/gu, "")
      .replace(/[-–—'’‘"`´/\\|_·•,;:.!?()[\]{}]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function expandFoodSynonyms(foldedTerm) {
    var out = [foldedTerm];
    var b = getI18nBundle();
    var thes = b && b.thesaurus ? b.thesaurus : null;
    if (!thes) return out;
    var stems = [foldedTerm];
    if (foldedTerm.length > 3 && foldedTerm.indexOf(" ") === -1) {
      if (foldedTerm.slice(-3) === "ies" && foldedTerm.length > 4) stems.push(foldedTerm.slice(0, -3) + "y");
      if (foldedTerm.slice(-2) === "es" && foldedTerm.length > 4) stems.push(foldedTerm.slice(0, -2));
      if (foldedTerm.slice(-2) === "en" && foldedTerm.length > 5) stems.push(foldedTerm.slice(0, -2));
      if (foldedTerm.slice(-1) === "s" && foldedTerm.slice(-2) !== "ss") stems.push(foldedTerm.slice(0, -1));
      if (foldedTerm.slice(-1) === "e" && foldedTerm.length > 4) stems.push(foldedTerm.slice(0, -1));
    }
    Object.keys(thes).forEach(function (cid) {
      var words = thes[cid];
      if (!Array.isArray(words)) return;
      if (stems.some(function (st) { return words.indexOf(st) !== -1; })) {
        words.forEach(function (w) {
          var fw = foldText(w);
          if (fw && out.indexOf(fw) === -1) out.push(fw);
        });
      }
    });
    return out;
  }

  function escapeRegex(str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function foodTermVariants(foldedTerm) {
    var t = String(foldedTerm || "").trim();
    if (!t) return [];
    var out = [t];
    if (t.indexOf(" ") === -1) {
      if (t.length > 4 && t.slice(-3) === "ies") {
        out.push(t.slice(0, -3) + "y");
      }
      if (t.length > 4 && t.slice(-2) === "es") {
        out.push(t.slice(0, -2));
      }
      if (t.length > 3 && t.slice(-1) === "s" && t.slice(-2) !== "ss") {
        out.push(t.slice(0, -1));
      } else {
        out.push(t + "s");
        out.push(t + "es");
      }
    } else {
      var idx = t.lastIndexOf(" ");
      var head = t.slice(0, idx);
      var tail = t.slice(idx + 1);
      foodTermVariants(tail).forEach(function (v) {
        var cand = head + " " + v;
        if (out.indexOf(cand) === -1) out.push(cand);
      });
    }
    return out;
  }

  function matchesExcludedFood(haystack, rawTerm) {
    var term = foldText(rawTerm);
    if (!term) return false;
    var hay = foldText(haystack);
    if (!hay) return false;
    var variants = [];
    expandFoodSynonyms(term).forEach(function (syn) {
      foodTermVariants(syn).forEach(function (v) {
        if (v && variants.indexOf(v) === -1) variants.push(v);
      });
    });
    for (var i = 0; i < variants.length; i += 1) {
      var v = variants[i];
      var re = new RegExp("(^|[^a-z0-9])" + escapeRegex(v) + "($|[^a-z0-9])");
      if (re.test(hay)) return true;
      if (v.length >= 5 && v.indexOf(" ") === -1 && new RegExp("(^|[^a-z0-9])" + escapeRegex(v)).test(hay)) return true;
    }
    return false;
  }

  function normalizeExclusions(raw) {
    var src = raw && typeof raw === "object" ? raw : {};
    var aList = Array.isArray(src.allergens)
      ? src.allergens
      : String(src.allergens || "").split(",");
    var cleanA = [];
    aList.forEach(function (item) {
      var k = foldText(item);
      if (k && ALLERGEN_LABEL_MAP[k] && cleanA.indexOf(k) === -1) {
        cleanA.push(k);
      }
    });
    var fList = Array.isArray(src.foods)
      ? src.foods
      : String(src.foods || "").split(",");
    var seenF = {};
    var cleanF = [];
    fList.forEach(function (item) {
      var disp = String(item || "").trim();
      var norm = foldText(disp);
      if (norm && !seenF[norm]) {
        seenF[norm] = true;
        cleanF.push(disp);
      }
    });
    return { allergens: cleanA, foods: cleanF };
  }

  function isRecipeExcluded(rec, exclusions) {
    var ex = normalizeExclusions(exclusions);
    if (!ex.allergens.length && !ex.foods.length) return false;
    if (!rec) return false;

    if (ex.allergens.length) {
      var have = (Array.isArray(rec.allergens) ? rec.allergens : []).map(foldText);
      for (var i = 0; i < ex.allergens.length; i += 1) {
        if (have.indexOf(ex.allergens[i]) !== -1) return true;
      }
    }

    if (ex.foods.length) {
      var ingList = [];
      if (Array.isArray(rec.ingredients)) {
        rec.ingredients.forEach(function (it) {
          if (typeof it === "string") ingList.push(it);
          else if (it && typeof it === "object") {
            ingList.push([it.name || "", it.note || ""].join(" ").trim());
          }
        });
      }
      if (Array.isArray(rec.ingredient_names)) {
        ingList = ingList.concat(rec.ingredient_names);
      }
      var hayParts = [rec.title || ""].concat(rec.tags || []).concat(ingList);
      var hay = hayParts.filter(Boolean).join(" | ");
      for (var j = 0; j < ex.foods.length; j += 1) {
        if (matchesExcludedFood(hay, ex.foods[j])) return true;
      }
    }

    return false;
  }

  function putIdbValue(key, val) {
    if (typeof indexedDB === "undefined") return;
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
          tx.objectStore(IDB_STORE).put(val, key);
        } catch (_err) {}
      };
    } catch (_err) {}
  }

  function loadExclusions(storage) {
    var st = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!st) return { allergens: [], foods: [] };
    try {
      var raw = st.getItem(LS_EXCLUSIONS_KEY);
      if (!raw) return { allergens: [], foods: [] };
      return normalizeExclusions(JSON.parse(raw));
    } catch (_err) {
      return { allergens: [], foods: [] };
    }
  }

  function saveExclusions(raw, storage, opts) {
    var clean = normalizeExclusions(raw);
    var st = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (st) {
      try {
        st.setItem(LS_EXCLUSIONS_KEY, JSON.stringify(clean));
      } catch (_err) {}
    }
    putIdbValue("exclusions", clean);
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && !(opts && opts.silent)) {
      try {
        window.dispatchEvent(new CustomEvent("doxtr:exclusions-changed", { detail: clean }));
      } catch (_err) {}
    }
    return clean;
  }

  // -------------------------------------------------------------------------
  // Date helpers (UTC-safe YYYY-MM-DD arithmetic)
  // -------------------------------------------------------------------------
  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function toIsoDate(d) {
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

  function parseIsoDate(iso) {
    var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) {
      var now = new Date();
      return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    }
    return new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  }

  function todayIso() {
    var now = new Date();
    return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate());
  }

  function shiftIsoDate(iso, days) {
    var d = parseIsoDate(iso);
    d.setUTCDate(d.getUTCDate() + (parseInt(days, 10) || 0));
    return toIsoDate(d);
  }

  function getWeekStartIso(dateOrIso) {
    var d = dateOrIso ? parseIsoDate(dateOrIso) : parseIsoDate(todayIso());
    var dow = d.getUTCDay(); // 0=Sun..6=Sat
    var diff = dow === 0 ? -6 : 1 - dow;
    d.setUTCDate(d.getUTCDate() + diff);
    return toIsoDate(d);
  }

  function getWeekDates(weekStartIso) {
    var start = getWeekStartIso(weekStartIso);
    var out = [];
    for (var i = 0; i < 7; i += 1) {
      out.push(shiftIsoDate(start, i));
    }
    return out;
  }

  function formatShortDate(iso) {
    var d = parseIsoDate(iso);
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return days[d.getUTCDay()] + ", " + months[d.getUTCMonth()] + " " + d.getUTCDate();
  }

  function formatLongDate(iso) {
    var d = parseIsoDate(iso);
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    return days[d.getUTCDay()] + ", " + months[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + d.getUTCFullYear();
  }

  function parseBoolFlag(raw) {
    if (raw === null || raw === undefined || raw === "") return null;
    var s = String(raw).trim().toLowerCase();
    if (s === "1" || s === "true" || s === "yes" || s === "on") return true;
    if (s === "0" || s === "false" || s === "no" || s === "off") return false;
    return null;
  }

  function parseBoardParams(searchStr, todayIsoStr) {
    var today = /^\d{4}-\d{2}-\d{2}$/.test(String(todayIsoStr || "")) ? String(todayIsoStr).slice(0, 10) : todayIso();
    var raw = String(searchStr || "").replace(/^\?/, "");
    var params = {};
    if (raw) {
      raw.split("&").forEach(function (pair) {
        if (!pair) return;
        var eq = pair.indexOf("=");
        var k = decodeURIComponent((eq === -1 ? pair : pair.slice(0, eq)).replace(/\+/g, " "));
        var v = eq === -1 ? "" : decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, " "));
        params[k] = v;
      });
    }
    var viewRaw = String(params.view || "").trim().toLowerCase();
    var mode = (viewRaw === "today" || viewRaw === "day") ? "today" : "week";
    var dateParam = /^\d{4}-\d{2}-\d{2}$/.test(String(params.date || "").trim()) ? String(params.date).trim() : today;
    var weekParam = /^\d{4}-\d{2}-\d{2}$/.test(String(params.week || "").trim())
      ? getWeekStartIso(String(params.week).trim())
      : getWeekStartIso(mode === "today" ? dateParam : today);
    var dispFlag = parseBoolFlag(params.display);
    if (dispFlag === null) dispFlag = parseBoolFlag(params.kiosk);
    var hideEmptyFlag = parseBoolFlag(params.hide_empty);
    var themeRaw = String(params.theme || "").trim().toLowerCase();
    var theme = (themeRaw === "dark" || themeRaw === "light") ? themeRaw : "";
    var title = String(params.title || "").trim().slice(0, 80);
    return {
      mode: mode,
      date: dateParam,
      week: weekParam,
      display: Boolean(dispFlag),
      hideEmpty: hideEmptyFlag === null ? null : hideEmptyFlag,
      showNutrition: parseBoolFlag(params.nutrition),
      showAllergens: parseBoolFlag(params.allergens),
      showPhotos: parseBoolFlag(params.photos),
      title: title,
      theme: theme
    };
  }

  function buildBoardUrl(basePath, state, todayIsoStr) {
    var today = /^\d{4}-\d{2}-\d{2}$/.test(String(todayIsoStr || "")) ? String(todayIsoStr).slice(0, 10) : todayIso();
    var thisWeek = getWeekStartIso(today);
    var st = state || {};
    var parts = [];
    function push(k, v) {
      parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
    }
    if (st.mode === "today") {
      push("view", "today");
      if (st.date && st.date !== today) push("date", st.date);
    } else if (st.week && getWeekStartIso(st.week) !== thisWeek) {
      push("week", getWeekStartIso(st.week));
    }
    if (st.display) push("display", "1");
    if (st.hideEmpty) push("hide_empty", "1");
    if (st.showNutrition === false) push("nutrition", "0");
    if (st.showAllergens === false) push("allergens", "0");
    if (st.showPhotos === false) push("photos", "0");
    if (st.title) push("title", st.title);
    if (st.theme === "dark" || st.theme === "light") push("theme", st.theme);
    var path = String(basePath || "");
    return parts.length ? path + "?" + parts.join("&") : path;
  }

  function computeBoardViewModel(plan, recipesById, state, todayIsoStr) {
    var today = /^\d{4}-\d{2}-\d{2}$/.test(String(todayIsoStr || "")) ? String(todayIsoStr).slice(0, 10) : todayIso();
    var thisWeek = getWeekStartIso(today);
    var st = state || {};
    var mode = st.mode === "today" ? "today" : "week";
    var activeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(st.date || "")) ? String(st.date) : today;
    var activeWeek = mode === "today"
      ? getWeekStartIso(activeDate)
      : (/^\d{4}-\d{2}-\d{2}$/.test(String(st.week || "")) ? getWeekStartIso(String(st.week)) : thisWeek);

    var relativeKind = "custom";
    if (mode === "today") {
      if (activeDate === today) relativeKind = "today";
    } else if (activeWeek === thisWeek) {
      relativeKind = "this";
    } else if (activeWeek === shiftIsoDate(thisWeek, 7)) {
      relativeKind = "next";
    } else if (activeWeek === shiftIsoDate(thisWeek, -7)) {
      relativeKind = "prev";
    }

    var safePlan = sanitizeMealPlan(plan);
    var stats = computeWeekNutrition(safePlan.entries, recipesById, activeWeek);
    var todayDay = stats.days[activeDate] || {
      date: activeDate,
      entries: [],
      totals: emptyTotals(),
      hasNutrition: false
    };

    var allDays = stats.dates.map(function (d) { return stats.days[d]; });
    var visibleDays = mode === "today"
      ? [todayDay]
      : (st.hideEmpty ? allDays.filter(function (day) { return day.entries.length > 0; }) : allDays);

    var totalVisibleMeals = 0;
    var allergenSeen = {};
    var presentAllergens = [];
    visibleDays.forEach(function (day) {
      totalVisibleMeals += day.entries.length;
      day.entries.forEach(function (entry) {
        var rec = entry.recipe;
        var list = (rec && Array.isArray(rec.allergens)) ? rec.allergens : [];
        list.forEach(function (rawA) {
          var key = foldText(rawA);
          if (key && !allergenSeen[key]) {
            allergenSeen[key] = true;
            presentAllergens.push({ key: key, label: ALLERGEN_LABEL_MAP[key] || String(rawA) });
          }
        });
      });
    });
    presentAllergens.sort(function (a, b) { return a.label.localeCompare(b.label); });

    var periodLabel = mode === "today"
      ? formatLongDate(activeDate) + (activeDate === today ? " · Today" : "")
      : formatWeekLabel(activeWeek);

    return {
      mode: mode,
      todayIso: today,
      thisWeek: thisWeek,
      activeDate: activeDate,
      activeWeek: activeWeek,
      relativeKind: relativeKind,
      periodLabel: periodLabel,
      dailyKcalTarget: safePlan.dailyKcalTarget,
      stats: stats,
      todayDay: todayDay,
      visibleDays: visibleDays,
      totalVisibleMeals: totalVisibleMeals,
      presentAllergens: presentAllergens
    };
  }

  function formatWeekLabel(weekStartIso) {
    var dates = getWeekDates(weekStartIso);
    var a = parseIsoDate(dates[0]);
    var b = parseIsoDate(dates[6]);
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    if (a.getUTCFullYear() !== b.getUTCFullYear()) {
      return months[a.getUTCMonth()] + " " + a.getUTCDate() + ", " + a.getUTCFullYear() + " – " +
        months[b.getUTCMonth()] + " " + b.getUTCDate() + ", " + b.getUTCFullYear();
    }
    return months[a.getUTCMonth()] + " " + a.getUTCDate() + " – " +
      months[b.getUTCMonth()] + " " + b.getUTCDate() + ", " + b.getUTCFullYear();
  }

  // -------------------------------------------------------------------------
  // Meal plan state
  // -------------------------------------------------------------------------
  function emptyMealPlan() {
    return { version: 1, dailyKcalTarget: 2000, entries: [] };
  }

  function sanitizeEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    var rid = String(raw.recipeId || raw.recipe_id || "").trim();
    var date = String(raw.date || raw.plan_date || "").trim();
    if (!rid || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    var slot = String(raw.slot || raw.meal_slot || "dinner").toLowerCase().trim();
    if (["breakfast", "lunch", "dinner", "snack"].indexOf(slot) === -1) slot = "dinner";
    var serv = parseFloat(String(raw.servings !== undefined ? raw.servings : 1).replace(",", "."));
    if (!Number.isFinite(serv) || serv <= 0) serv = 1;
    return {
      id: String(raw.id || ("mp_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7))),
      date: date,
      slot: slot,
      recipeId: rid,
      servings: Math.round(serv * 100) / 100,
      note: typeof raw.note === "string" ? raw.note.trim() : ""
    };
  }

  function sanitizeMealPlan(raw) {
    if (!raw || typeof raw !== "object") return emptyMealPlan();
    var target = parseInt(raw.dailyKcalTarget, 10);
    if (!Number.isFinite(target) || target < 500 || target > 10000) target = 2000;
    var entries = [];
    if (Array.isArray(raw.entries)) {
      raw.entries.forEach(function (item) {
        var clean = sanitizeEntry(item);
        if (clean) entries.push(clean);
      });
    }
    return { version: 1, dailyKcalTarget: target, entries: entries };
  }

  function loadMealPlan(storage) {
    var st = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!st) return emptyMealPlan();
    try {
      var raw = st.getItem(LS_MEAL_PLAN_KEY);
      if (!raw) return emptyMealPlan();
      return sanitizeMealPlan(JSON.parse(raw));
    } catch (_err) {
      return emptyMealPlan();
    }
  }

  function saveMealPlan(plan, storage, opts) {
    var clean = sanitizeMealPlan(plan);
    var st = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (st) {
      try {
        st.setItem(LS_MEAL_PLAN_KEY, JSON.stringify(clean));
      } catch (_err) {}
    }
    putIdbValue("mealPlan", clean);
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && !(opts && opts.silent)) {
      try {
        window.dispatchEvent(new CustomEvent("doxtr:meal-plan-changed", { detail: clean }));
      } catch (_err) {}
    }
    return clean;
  }

  function addMealEntry(plan, entry) {
    var next = sanitizeMealPlan(plan);
    var clean = sanitizeEntry(entry);
    if (clean) next.entries.push(clean);
    return next;
  }

  function updateMealEntry(plan, entryId, patch) {
    var next = sanitizeMealPlan(plan);
    next.entries = next.entries.map(function (item) {
      if (item.id !== entryId) return item;
      return sanitizeEntry(Object.assign({}, item, patch || {}, { id: item.id })) || item;
    });
    return next;
  }

  function removeMealEntry(plan, entryId) {
    var next = sanitizeMealPlan(plan);
    next.entries = next.entries.filter(function (item) { return item.id !== entryId; });
    return next;
  }

  function copyWeekEntries(plan, fromWeekStartIso, toWeekStartIso) {
    var next = sanitizeMealPlan(plan);
    var srcStart = getWeekStartIso(fromWeekStartIso);
    var dstStart = getWeekStartIso(toWeekStartIso);
    var srcDates = getWeekDates(srcStart);
    var dateToIdx = {};
    srcDates.forEach(function (d, i) { dateToIdx[d] = i; });
    var additions = [];
    next.entries.forEach(function (item) {
      var idx = dateToIdx[item.date];
      if (idx === undefined) return;
      additions.push(sanitizeEntry({
        date: shiftIsoDate(dstStart, idx),
        slot: item.slot,
        recipeId: item.recipeId,
        servings: item.servings,
        note: item.note
      }));
    });
    next.entries = next.entries.concat(additions.filter(Boolean));
    return { plan: next, copiedCount: additions.length };
  }

  function clearWeekEntries(plan, weekStartIso) {
    var next = sanitizeMealPlan(plan);
    var weekSet = {};
    getWeekDates(weekStartIso).forEach(function (d) { weekSet[d] = true; });
    next.entries = next.entries.filter(function (item) { return !weekSet[item.date]; });
    return next;
  }

  function emptyTotals() {
    var out = {};
    NUTRIENT_ORDER.forEach(function (n) { out[n.key] = 0; });
    return out;
  }

  function extractPerServingMap(rec) {
    if (!rec || typeof rec !== "object") return {};
    var summary = rec.nutrition_summary;
    if (summary && typeof summary === "object" && summary.per_serving && typeof summary.per_serving === "object") {
      return summary.per_serving;
    }
    var prof = rec.nutrition_profile;
    if (prof && typeof prof === "object" && Array.isArray(prof.nutrients_per_serving)) {
      var out = {};
      prof.nutrients_per_serving.forEach(function (it) {
        if (it && it.key && Number.isFinite(Number(it.value))) {
          out[it.key] = Number(it.value);
        }
      });
      return out;
    }
    return {};
  }

  function computeWeekNutrition(entries, recipesById, weekStartIso) {
    var dates = getWeekDates(weekStartIso);
    var weekTotals = emptyTotals();
    var days = {};
    dates.forEach(function (d) {
      days[d] = { date: d, entries: [], totals: emptyTotals(), hasNutrition: false };
    });

    var totalMeals = 0;
    var mealsWithNutrition = 0;
    var mealsMissingNutrition = 0;

    (entries || []).forEach(function (raw) {
      var entry = sanitizeEntry(raw);
      if (!entry || !days[entry.date]) return;
      totalMeals += 1;
      var rec = recipesById ? recipesById[entry.recipeId] : null;
      var perServ = extractPerServingMap(rec);
      var entryTotals = emptyTotals();
      var hasNutr = Object.keys(perServ).length > 0 && Number.isFinite(Number(perServ.calories || Object.values(perServ)[0]));
      if (hasNutr) {
        mealsWithNutrition += 1;
        days[entry.date].hasNutrition = true;
        NUTRIENT_ORDER.forEach(function (n) {
          var v = Number(perServ[n.key]);
          if (Number.isFinite(v) && v > 0) {
            var contrib = v * entry.servings;
            entryTotals[n.key] = contrib;
            days[entry.date].totals[n.key] += contrib;
            weekTotals[n.key] += contrib;
          }
        });
      } else {
        mealsMissingNutrition += 1;
      }
      days[entry.date].entries.push({
        id: entry.id,
        date: entry.date,
        slot: entry.slot,
        recipeId: entry.recipeId,
        servings: entry.servings,
        note: entry.note,
        recipe: rec,
        hasNutrition: hasNutr,
        nutrients: entryTotals
      });
    });

    var plannedDaysCount = 0;
    var maxDayCalories = 0;
    dates.forEach(function (d) {
      days[d].entries.sort(function (a, b) {
        return getMealSlotRank(a.slot) - getMealSlotRank(b.slot);
      });
      if (days[d].entries.length > 0) plannedDaysCount += 1;
      if (days[d].totals.calories > maxDayCalories) maxDayCalories = days[d].totals.calories;
    });

    var dailyAvg7 = emptyTotals();
    var dailyAvgPlanned = emptyTotals();
    NUTRIENT_ORDER.forEach(function (n) {
      dailyAvg7[n.key] = weekTotals[n.key] / 7;
      dailyAvgPlanned[n.key] = plannedDaysCount > 0 ? weekTotals[n.key] / plannedDaysCount : 0;
    });

    var pKcal = weekTotals.proteinContent * 4;
    var cKcal = weekTotals.carbohydrateContent * 4;
    var fKcal = weekTotals.fatContent * 9;
    var macroSum = pKcal + cKcal + fKcal;
    var macroPct = macroSum > 0
      ? {
          protein: Math.round((pKcal / macroSum) * 100),
          carbs: Math.round((cKcal / macroSum) * 100),
          fat: Math.max(0, 100 - Math.round((pKcal / macroSum) * 100) - Math.round((cKcal / macroSum) * 100))
        }
      : { protein: 0, carbs: 0, fat: 0 };

    return {
      weekStartIso: getWeekStartIso(weekStartIso),
      dates: dates,
      weekTotals: weekTotals,
      dailyAvg7: dailyAvg7,
      dailyAvgPlanned: dailyAvgPlanned,
      plannedDaysCount: plannedDaysCount,
      totalMeals: totalMeals,
      mealsWithNutrition: mealsWithNutrition,
      mealsMissingNutrition: mealsMissingNutrition,
      maxDayCalories: maxDayCalories,
      macroPct: macroPct,
      days: days
    };
  }

  function formatMetric(value, unit) {
    if (!Number.isFinite(value)) return "0 " + unit;
    if (unit === "kcal" || unit === "mg" || Math.abs(value) >= 100) {
      return Math.round(value) + " " + unit;
    }
    var r = Math.round(value * 10) / 10;
    return (Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r.toFixed(1)) + " " + unit;
  }

  function buildWeekShoppingText(entries, recipesById, weekStartIso) {
    var dates = getWeekDates(weekStartIso);
    var dateSet = {};
    dates.forEach(function (d) { dateSet[d] = true; });
    var lines = ["Meal Plan Shopping List (" + formatWeekLabel(weekStartIso) + ")", ""];
    var grouped = [];
    var weekEntries = [];
    (entries || []).forEach(function (raw) {
      var e = sanitizeEntry(raw);
      if (!e || !dateSet[e.date]) return;
      weekEntries.push(e);
    });
    weekEntries.sort(function (a, b) {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return getMealSlotRank(a.slot) - getMealSlotRank(b.slot);
    });
    weekEntries.forEach(function (e) {
      var rec = recipesById ? recipesById[e.recipeId] : null;
      if (!rec) return;
      var baseServ = Number(rec.base_servings || 1) || 1;
      var ratio = e.servings / baseServ;
      var ratioLabel = Math.abs(ratio - 1) < 0.01 ? "1×" : (Math.round(ratio * 100) / 100) + "×";
      grouped.push(formatShortDate(e.date) + " · " + e.slot + ": " + rec.title + " (" + e.servings + " " + (rec.yield_unit || "servings") + ", " + ratioLabel + " recipe)");
      (rec.ingredients || []).forEach(function (ing) {
        var amt = ing.amount_raw ? ing.amount_raw + " " : "";
        grouped.push("  - [ ] " + amt + (ing.name || ""));
      });
      grouped.push("");
    });
    if (!grouped.length) return lines.join("\n") + "No meals planned for this week.\n";
    return lines.concat(grouped).join("\n");
  }

  function getRecipesIndexMap() {
    var idx = (typeof window !== "undefined" && window.__DOXTR_RECIPES_INDEX__) || null;
    var map = {};
    var list = idx && Array.isArray(idx.recipes) ? idx.recipes : [];
    list.forEach(function (r) {
      if (r && r.id) map[r.id] = r;
    });
    return { map: map, list: list };
  }

  function plainFoldText(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[ßøæœłđðþ]/g, function (c) { return FOLD_MAP[c] || c; })
      .normalize("NFKD")
      .replace(/\p{Mn}+/gu, "")
      .trim();
  }

  function filterPlanRecipes(list, query, options) {
    var opts = options || {};
    var ex = normalizeExclusions(opts.exclusions || {});
    var showExcluded = Boolean(opts.showExcluded);
    var preselectId = opts.preselectId || "";
    var limit = Number.isFinite(Number(opts.limit)) && Number(opts.limit) > 0 ? Number(opts.limit) : 25;
    var q = foldText(query);
    var qPlain = plainFoldText(query);
    var tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    var plainTokens = qPlain ? qPlain.split(/\s+/).filter(Boolean) : [];
    var hiddenByExclusions = 0;
    var matches = [];

    (Array.isArray(list) ? list : []).forEach(function (rec) {
      if (!rec || !rec.id) return;
      var excluded = isRecipeExcluded(rec, ex);
      if (excluded && !showExcluded && rec.id !== preselectId) {
        hiddenByExclusions += 1;
        return;
      }
      var metaRaw = [
        (Array.isArray(rec.courses) && rec.courses.length ? rec.courses.join(" ") : (rec.course || "")),
        rec.cuisine || "",
        Array.isArray(rec.diets) ? rec.diets.join(" ") : "",
        Array.isArray(rec.tags) ? rec.tags.join(" ") : ""
      ].join(" ");
      var ingNames = Array.isArray(rec.ingredient_names)
        ? rec.ingredient_names
        : (Array.isArray(rec.ingredients)
          ? rec.ingredients.map(function (it) { return typeof it === "string" ? it : (it && it.name) || ""; })
          : []);
      var ingRaw = ingNames.join(" ");

      var titleFold = foldText(rec.title);
      var titlePlain = plainFoldText(rec.title);
      var metaFold = foldText(metaRaw);
      var metaPlain = plainFoldText(metaRaw);
      var ingFold = foldText(ingRaw);
      var ingPlain = plainFoldText(ingRaw);

      var score = 0;
      if (tokens.length > 0) {
        var allHay = titleFold + " " + metaFold + " " + ingFold;
        var allHayPlain = titlePlain + " " + metaPlain + " " + ingPlain;
        for (var i = 0; i < tokens.length; i += 1) {
          var t1 = tokens[i];
          var t2 = plainTokens[i] || t1;
          if (allHay.indexOf(t1) === -1 && allHayPlain.indexOf(t2) === -1 && allHay.indexOf(t2) === -1) return;
        }
        var allInTitle = tokens.every(function (tok, i) {
          var pTok = plainTokens[i] || tok;
          return titleFold.indexOf(tok) !== -1 || titlePlain.indexOf(pTok) !== -1 || titleFold.indexOf(pTok) !== -1;
        });
        var allInMeta = tokens.every(function (tok, i) {
          var pTok = plainTokens[i] || tok;
          return metaFold.indexOf(tok) !== -1 || metaPlain.indexOf(pTok) !== -1 || metaFold.indexOf(pTok) !== -1;
        });
        if (titleFold === q || titlePlain === qPlain) score = 0;
        else if (titleFold.indexOf(q) === 0 || titlePlain.indexOf(qPlain) === 0) score = 1;
        else if (titleFold.indexOf(q) !== -1 || titlePlain.indexOf(qPlain) !== -1) score = 2;
        else if (allInTitle) score = 3;
        else if (allInMeta) score = 4;
        else score = 5;
      }

      var pServ = extractPerServingMap(rec);
      var kcal = Number.isFinite(Number(pServ.calories)) && Number(pServ.calories) > 0
        ? Math.round(Number(pServ.calories))
        : 0;
      matches.push({ recipe: rec, excluded: excluded, calories: kcal, score: score });
    });

    matches.sort(function (a, b) {
      if (a.score !== b.score) return a.score - b.score;
      return String(a.recipe.title || "").localeCompare(String(b.recipe.title || ""));
    });

    var totalMatches = matches.length;
    var items = matches.slice(0, limit).map(function (m) {
      return { recipe: m.recipe, excluded: m.excluded, calories: m.calories };
    });
    return { items: items, totalMatches: totalMatches, hiddenByExclusions: hiddenByExclusions };
  }

  function initMealPlannerUi() {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    if (document.body.dataset.saffronPlanBound === "true") return;
    document.body.dataset.saffronPlanBound = "true";

    var dialog = document.getElementById("doxtr-meal-plan-modal");
    var cardEl = dialog ? dialog.querySelector(".saffron-plan-card") : null;
    var plan = loadMealPlan();
    var activeWeek = getWeekStartIso(todayIso());
    var showExcluded = false;
    var activeOptIdx = -1;
    var currentComboItems = [];
    var currentComboTotal = 0;
    var preselectStickyId = "";

    var weekLabelEl = dialog ? dialog.querySelector("[data-saffron-plan-week-label]") : null;
    var targetInput = dialog ? dialog.querySelector("[data-saffron-plan-kcal-target]") : null;
    var summaryGrid = dialog ? dialog.querySelector("[data-saffron-plan-summary]") : null;
    var macroBarEl = dialog ? dialog.querySelector("[data-saffron-plan-macro-bar]") : null;
    var dayBarsEl = dialog ? dialog.querySelector("[data-saffron-plan-day-bars]") : null;
    var coverageEl = dialog ? dialog.querySelector("[data-saffron-plan-coverage]") : null;
    var daysWrap = dialog ? dialog.querySelector("[data-saffron-plan-days]") : null;
    var comboboxWrap = dialog ? dialog.querySelector("[data-saffron-plan-combobox]") : null;
    var recipeSel = dialog ? dialog.querySelector("[data-saffron-plan-recipe-select]") : null;
    var recipeInput = dialog ? dialog.querySelector("[data-saffron-plan-recipe-search]") : null;
    var recipeClearBtn = dialog ? dialog.querySelector("[data-saffron-plan-recipe-clear]") : null;
    var recipeListEl = dialog ? dialog.querySelector("[data-saffron-plan-recipe-list]") : null;
    var showExclChk = dialog ? dialog.querySelector("[data-saffron-plan-show-excluded]") : null;
    var exclHintEl = dialog ? dialog.querySelector("[data-saffron-plan-excl-hint]") : null;
    var daySel = dialog ? dialog.querySelector("[data-saffron-plan-day-select]") : null;
    var slotSel = dialog ? dialog.querySelector("[data-saffron-plan-slot-select]") : null;
    var servInput = dialog ? dialog.querySelector("[data-saffron-plan-servings]") : null;
    var noteInput = dialog ? dialog.querySelector("[data-saffron-plan-note]") : null;
    var addForm = dialog ? dialog.querySelector("[data-saffron-plan-add-form]") : null;
    var statusEl = dialog ? dialog.querySelector("[data-saffron-plan-status]") : null;
    var modalBoardLink = dialog ? dialog.querySelector("[data-saffron-plan-board-link]") : null;
    var modalBoardBaseHref = modalBoardLink ? (modalBoardLink.getAttribute("href") || "").split("?")[0] : "";
    var badgeEl = document.querySelector("[data-saffron-plan-badge]");

    function syncModalBoardLink() {
      if (!modalBoardLink || !modalBoardBaseHref) return;
      modalBoardLink.setAttribute("href", buildBoardUrl(modalBoardBaseHref, { mode: "week", week: activeWeek }));
    }

    function setStatus(msg) {
      if (statusEl) statusEl.textContent = msg || "";
    }

    function updateBadge() {
      var info = getRecipesIndexMap();
      var stats = computeWeekNutrition(plan.entries, info.map, getWeekStartIso(todayIso()));
      if (badgeEl) {
        badgeEl.textContent = String(stats.totalMeals);
        badgeEl.hidden = stats.totalMeals === 0;
      }
    }

    function syncClearBtn() {
      if (!recipeClearBtn) return;
      var hasText = Boolean((recipeInput && recipeInput.value) || (recipeSel && recipeSel.value));
      recipeClearBtn.hidden = !hasText;
    }

    function closeRecipeList() {
      if (recipeListEl) recipeListEl.hidden = true;
      if (recipeInput) {
        recipeInput.setAttribute("aria-expanded", "false");
        recipeInput.removeAttribute("aria-activedescendant");
      }
      activeOptIdx = -1;
    }

    function setActiveOption(idx) {
      if (!recipeListEl) return;
      var opts = recipeListEl.querySelectorAll('[role="option"]');
      if (!opts.length) {
        activeOptIdx = -1;
        if (recipeInput) recipeInput.removeAttribute("aria-activedescendant");
        return;
      }
      var next = idx;
      if (next < 0) next = opts.length - 1;
      if (next >= opts.length) next = 0;
      activeOptIdx = next;
      opts.forEach(function (el, i) {
        var on = i === next;
        el.classList.toggle("is-active", on);
        el.setAttribute("aria-selected", String(on));
        if (on) {
          if (recipeInput) recipeInput.setAttribute("aria-activedescendant", el.id);
          if (typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
        }
      });
    }

    function selectRecipe(rec) {
      if (!rec) return;
      if (recipeSel) recipeSel.value = rec.id;
      if (recipeInput) recipeInput.value = rec.title || rec.id;
      preselectStickyId = rec.id;
      syncClearBtn();
      closeRecipeList();
      setStatus("");
    }

    function renderRecipeList() {
      var info = getRecipesIndexMap();
      var ex = loadExclusions();
      var selectedId = recipeSel ? recipeSel.value : "";
      var q = recipeInput ? recipeInput.value : "";
      if (selectedId && info.map[selectedId] && foldText(q) === foldText(info.map[selectedId].title)) {
        q = "";
      }
      var res = filterPlanRecipes(info.list, q, {
        exclusions: ex,
        showExcluded: showExcluded,
        preselectId: preselectStickyId || selectedId,
        limit: 25
      });
      currentComboItems = res.items;
      currentComboTotal = res.totalMatches;

      if (exclHintEl) {
        exclHintEl.textContent = res.hiddenByExclusions > 0
          ? res.hiddenByExclusions + " recipe(s) hidden by your dietary exclusions."
          : "";
      }

      if (!recipeListEl) return;
      recipeListEl.innerHTML = "";
      activeOptIdx = -1;
      if (recipeInput) recipeInput.removeAttribute("aria-activedescendant");

      if (!res.items.length) {
        var empty = document.createElement("div");
        empty.className = "saffron-plan-combo-empty";
        empty.textContent = "No matching recipes found.";
        recipeListEl.appendChild(empty);
        return;
      }

      res.items.forEach(function (entry, idx) {
        var rec = entry.recipe;
        var opt = document.createElement("button");
        opt.type = "button";
        opt.id = "saffron-plan-opt-" + idx;
        opt.className = "saffron-plan-combo-opt";
        opt.setAttribute("role", "option");
        opt.setAttribute("aria-selected", String(rec.id === selectedId));
        opt.setAttribute("data-recipe-id", rec.id);

        var titleRow = document.createElement("span");
        titleRow.className = "saffron-plan-combo-title";
        titleRow.textContent = rec.title || rec.id;
        if (entry.excluded) {
          var exclSpan = document.createElement("span");
          exclSpan.className = "saffron-plan-combo-excl";
          exclSpan.textContent = "excluded";
          titleRow.appendChild(document.createTextNode(" "));
          titleRow.appendChild(exclSpan);
        }

        var metaBits = [];
        var recCourses = Array.isArray(rec.courses) && rec.courses.length ? rec.courses.filter(Boolean) : (rec.course ? [rec.course] : []);
        if (recCourses.length) metaBits.push(recCourses.join(" · "));
        if (rec.cuisine) metaBits.push(rec.cuisine);
        if (entry.calories > 0) metaBits.push(entry.calories + " kcal/srv");
        else if (rec.servings_raw) metaBits.push(rec.servings_raw);

        opt.appendChild(titleRow);
        if (metaBits.length) {
          var meta = document.createElement("span");
          meta.className = "saffron-plan-combo-meta";
          meta.textContent = metaBits.join(" · ");
          opt.appendChild(meta);
        }
        opt.addEventListener("click", function (ev) {
          ev.preventDefault();
          selectRecipe(rec);
          if (daySel) daySel.focus();
        });
        recipeListEl.appendChild(opt);
      });

      if (res.totalMatches > res.items.length) {
        var more = document.createElement("div");
        more.className = "saffron-plan-combo-more";
        more.textContent = "Showing " + res.items.length + " of " + res.totalMatches + " matching recipes — type more to narrow";
        recipeListEl.appendChild(more);
      }
    }

    function openRecipeList() {
      renderRecipeList();
      if (recipeListEl) recipeListEl.hidden = false;
      if (recipeInput) recipeInput.setAttribute("aria-expanded", "true");
    }

    function refreshRecipePicker(preselectId) {
      var info = getRecipesIndexMap();
      if (preselectId) {
        var found = info.map[preselectId];
        if (found) {
          preselectStickyId = found.id;
          if (recipeSel) recipeSel.value = found.id;
          if (recipeInput) recipeInput.value = found.title || found.id;
        } else {
          preselectStickyId = "";
          if (recipeSel) recipeSel.value = "";
        }
      } else if (recipeSel && recipeSel.value) {
        var cur = info.map[recipeSel.value];
        if (!cur || (!showExcluded && cur.id !== preselectStickyId && isRecipeExcluded(cur, loadExclusions()))) {
          recipeSel.value = "";
          if (recipeInput) recipeInput.value = "";
          preselectStickyId = "";
        }
      }
      syncClearBtn();
      renderRecipeList();
    }

    function populateDaySelect() {
      if (!daySel) return;
      var dates = getWeekDates(activeWeek);
      var today = todayIso();
      var prev = daySel.value;
      daySel.innerHTML = "";
      dates.forEach(function (d) {
        var opt = document.createElement("option");
        opt.value = d;
        opt.textContent = formatShortDate(d) + (d === today ? " (Today)" : "");
        daySel.appendChild(opt);
      });
      if (dates.indexOf(prev) !== -1) daySel.value = prev;
      else if (dates.indexOf(today) !== -1) daySel.value = today;
      else daySel.value = dates[0];
    }

    function render() {
      updateBadge();
      syncModalBoardLink();
      if (!dialog) return;
      var info = getRecipesIndexMap();
      var stats = computeWeekNutrition(plan.entries, info.map, activeWeek);
      if (weekLabelEl) weekLabelEl.textContent = formatWeekLabel(activeWeek);
      if (targetInput && document.activeElement !== targetInput) {
        targetInput.value = String(plan.dailyKcalTarget);
      }

      if (summaryGrid) {
        summaryGrid.innerHTML = "";
        NUTRIENT_ORDER.forEach(function (n) {
          var card = document.createElement("div");
          card.className = "saffron-plan-metric";
          var lbl = document.createElement("div");
          lbl.className = "saffron-plan-metric-label";
          lbl.textContent = n.label;
          var val = document.createElement("div");
          val.className = "saffron-plan-metric-val";
          val.textContent = formatMetric(stats.weekTotals[n.key], n.unit);
          var sub = document.createElement("div");
          sub.className = "saffron-plan-metric-sub";
          if (stats.plannedDaysCount > 0 && stats.plannedDaysCount < 7) {
            sub.textContent = formatMetric(stats.dailyAvgPlanned[n.key], n.unit) + "/planned day · " +
              formatMetric(stats.dailyAvg7[n.key], n.unit) + "/7d avg";
          } else {
            sub.textContent = formatMetric(stats.dailyAvg7[n.key], n.unit) + " / day avg";
          }
          card.appendChild(lbl);
          card.appendChild(val);
          card.appendChild(sub);
          summaryGrid.appendChild(card);
        });
      }

      if (macroBarEl) {
        macroBarEl.innerHTML = "";
        if (stats.macroPct.protein + stats.macroPct.carbs + stats.macroPct.fat > 0) {
          var segs = [
            { cls: "is-protein", pct: stats.macroPct.protein, label: "Protein " + stats.macroPct.protein + "%" },
            { cls: "is-carbs", pct: stats.macroPct.carbs, label: "Carbs " + stats.macroPct.carbs + "%" },
            { cls: "is-fat", pct: stats.macroPct.fat, label: "Fat " + stats.macroPct.fat + "%" }
          ];
          var track = document.createElement("div");
          track.className = "saffron-plan-macro-track";
          var legend = document.createElement("div");
          legend.className = "saffron-plan-macro-legend";
          segs.forEach(function (s) {
            if (s.pct > 0) {
              var bar = document.createElement("span");
              bar.className = "saffron-plan-macro-seg " + s.cls;
              bar.style.width = s.pct + "%";
              bar.title = s.label;
              track.appendChild(bar);
            }
            var item = document.createElement("span");
            item.className = "saffron-plan-macro-item " + s.cls;
            item.textContent = s.label;
            legend.appendChild(item);
          });
          macroBarEl.appendChild(track);
          macroBarEl.appendChild(legend);
        }
      }

      if (dayBarsEl) {
        dayBarsEl.innerHTML = "";
        var cap = Math.max(plan.dailyKcalTarget || 2000, stats.maxDayCalories || 0, 1);
        stats.dates.forEach(function (d) {
          var day = stats.days[d];
          var kcal = Math.round(day.totals.calories || 0);
          var row = document.createElement("div");
          row.className = "saffron-plan-day-bar";
          var label = document.createElement("span");
          label.className = "saffron-plan-day-bar-label";
          label.textContent = formatShortDate(d).split(",")[0];
          var track = document.createElement("div");
          track.className = "saffron-plan-day-bar-track";
          var fill = document.createElement("div");
          fill.className = "saffron-plan-day-bar-fill" + (kcal > plan.dailyKcalTarget ? " is-over" : "");
          fill.style.width = Math.min(100, Math.round((kcal / cap) * 100)) + "%";
          track.appendChild(fill);
          var num = document.createElement("span");
          num.className = "saffron-plan-day-bar-kcal";
          num.textContent = kcal + " kcal";
          row.appendChild(label);
          row.appendChild(track);
          row.appendChild(num);
          dayBarsEl.appendChild(row);
        });
      }

      if (coverageEl) {
        if (!stats.totalMeals) {
          coverageEl.textContent = "Add recipes below to see weekly and daily calorie and nutrient totals.";
          coverageEl.hidden = false;
        } else if (stats.mealsMissingNutrition > 0) {
          coverageEl.textContent = "Nutrition calculated from " + stats.mealsWithNutrition + " of " + stats.totalMeals + " planned meals (" + stats.mealsMissingNutrition + " missing nutrition data).";
          coverageEl.hidden = false;
        } else {
          coverageEl.textContent = stats.totalMeals + " meal(s) planned across " + stats.plannedDaysCount + " day(s) — full nutrition coverage.";
          coverageEl.hidden = false;
        }
      }

      if (daysWrap) {
        daysWrap.innerHTML = "";
        var rootAttr = (document.body && document.body.getAttribute("data-saffron-root")) || "";
        var rootPrefix = rootAttr && rootAttr !== "." ? rootAttr.replace(/\/?$/, "/") : "";
        stats.dates.forEach(function (d) {
          var day = stats.days[d];
          var card = document.createElement("div");
          card.className = "saffron-plan-day-card" + (d === todayIso() ? " is-today" : "");
          var head = document.createElement("div");
          head.className = "saffron-plan-day-head";
          var title = document.createElement("strong");
          title.textContent = formatShortDate(d);
          var dayMeta = document.createElement("span");
          dayMeta.className = "saffron-plan-day-kcal";
          dayMeta.textContent = day.entries.length
            ? Math.round(day.totals.calories) + " kcal · P " + Math.round(day.totals.proteinContent) + "g · C " + Math.round(day.totals.carbohydrateContent) + "g · F " + Math.round(day.totals.fatContent) + "g"
            : "—";
          head.appendChild(title);
          head.appendChild(dayMeta);
          card.appendChild(head);

          if (!day.entries.length) {
            var empty = document.createElement("p");
            empty.className = "saffron-plan-empty-day";
            empty.textContent = "No meals planned.";
            card.appendChild(empty);
          } else {
            var list = document.createElement("ul");
            list.className = "saffron-plan-entry-list";
            day.entries.forEach(function (entry) {
              var li = document.createElement("li");
              li.className = "saffron-plan-entry";
              li.setAttribute("data-saffron-plan-entry-id", entry.id);

              var slotBadge = document.createElement("span");
              slotBadge.className = "saffron-plan-slot-badge";
              slotBadge.textContent = entry.slot;

              var linkWrap = document.createElement("div");
              linkWrap.className = "saffron-plan-entry-info";
              if (entry.recipe && entry.recipe.url) {
                var a = document.createElement("a");
                a.href = rootPrefix + entry.recipe.url;
                a.textContent = entry.recipe.title;
                linkWrap.appendChild(a);
              } else {
                var sp = document.createElement("span");
                sp.textContent = entry.recipe ? entry.recipe.title : entry.recipeId;
                linkWrap.appendChild(sp);
              }
              if (entry.note) {
                var nt = document.createElement("span");
                nt.className = "saffron-plan-entry-note";
                nt.textContent = entry.note;
                linkWrap.appendChild(nt);
              }

              var controls = document.createElement("div");
              controls.className = "saffron-plan-entry-controls";
              var sIn = document.createElement("input");
              sIn.type = "text";
              sIn.inputMode = "decimal";
              sIn.className = "saffron-plan-serv-input";
              sIn.value = String(entry.servings);
              sIn.setAttribute("aria-label", "Servings for " + (entry.recipe ? entry.recipe.title : entry.recipeId));
              sIn.addEventListener("change", function () {
                var val = parseFloat(String(sIn.value).replace(",", "."));
                if (Number.isFinite(val) && val > 0) {
                  plan = saveMealPlan(updateMealEntry(plan, entry.id, { servings: val }));
                  render();
                } else {
                  sIn.value = String(entry.servings);
                }
              });

              var sLbl = document.createElement("span");
              sLbl.className = "saffron-plan-entry-unit";
              sLbl.textContent = "srv";

              var kBadge = document.createElement("span");
              kBadge.className = "saffron-plan-entry-kcal";
              kBadge.textContent = entry.hasNutrition ? Math.round(entry.nutrients.calories) + " kcal" : "n/a";

              var rmBtn = document.createElement("button");
              rmBtn.type = "button";
              rmBtn.className = "saffron-dock-btn saffron-plan-rm-btn";
              rmBtn.textContent = "×";
              rmBtn.setAttribute("aria-label", "Remove meal entry");
              rmBtn.addEventListener("click", function () {
                plan = saveMealPlan(removeMealEntry(plan, entry.id));
                setStatus("Removed meal from plan.");
                render();
              });

              controls.appendChild(sIn);
              controls.appendChild(sLbl);
              controls.appendChild(kBadge);
              controls.appendChild(rmBtn);

              li.appendChild(slotBadge);
              li.appendChild(linkWrap);
              li.appendChild(controls);
              list.appendChild(li);
            });
            card.appendChild(list);
          }
          daysWrap.appendChild(card);
        });
      }
    }

    function focusNoScroll(el) {
      if (!el || typeof el.focus !== "function") return;
      try {
        el.focus({ preventScroll: true });
      } catch (_err) {
        el.focus();
      }
    }

    function openModal(preselectRecipeId) {
      if (!dialog) return;
      populateDaySelect();
      if (preselectRecipeId) {
        refreshRecipePicker(preselectRecipeId);
      } else {
        preselectStickyId = "";
        refreshRecipePicker("");
      }
      closeRecipeList();
      render();
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "open");
      }
      if (cardEl) cardEl.scrollTop = 0;
      var isCoarsePointer = Boolean(
        typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches
      );
      if (preselectRecipeId && daySel) {
        focusNoScroll(daySel);
      } else if (recipeInput && !isCoarsePointer) {
        focusNoScroll(recipeInput);
        openRecipeList();
      } else {
        focusNoScroll(dialog.querySelector("[data-saffron-plan-close]"));
      }
    }

    function closeModal() {
      closeRecipeList();
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
    }

    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || typeof t.closest !== "function") return;
      if (t.closest("[data-saffron-open-meal-plan]")) {
        ev.preventDefault();
        openModal("");
        return;
      }
      var addCardBtn = t.closest("[data-saffron-plan-add-card], [data-saffron-plan-add]");
      if (addCardBtn) {
        ev.preventDefault();
        ev.stopPropagation();
        var rid = addCardBtn.getAttribute("data-saffron-plan-add-card") || addCardBtn.getAttribute("data-saffron-plan-add") || "";
        openModal(rid);
      }
    });

    if (dialog) {
      var closeBtn = dialog.querySelector("[data-saffron-plan-close]");
      if (closeBtn) closeBtn.addEventListener("click", closeModal);
      dialog.addEventListener("click", function (ev) {
        if (ev.target === dialog) closeModal();
      });

      var prevBtn = dialog.querySelector("[data-saffron-plan-prev-week]");
      var todayBtn = dialog.querySelector("[data-saffron-plan-today-week]");
      var nextBtn = dialog.querySelector("[data-saffron-plan-next-week]");
      var copyWeekBtn = dialog.querySelector("[data-saffron-plan-copy-next]");
      var copyListBtn = dialog.querySelector("[data-saffron-plan-copy-list]");
      var printBtn = dialog.querySelector("[data-saffron-plan-print]");
      var clearBtn = dialog.querySelector("[data-saffron-plan-clear-week]");

      if (prevBtn) prevBtn.addEventListener("click", function () { activeWeek = shiftIsoDate(activeWeek, -7); populateDaySelect(); render(); });
      if (todayBtn) todayBtn.addEventListener("click", function () { activeWeek = getWeekStartIso(todayIso()); populateDaySelect(); render(); });
      if (nextBtn) nextBtn.addEventListener("click", function () { activeWeek = shiftIsoDate(activeWeek, 7); populateDaySelect(); render(); });
      if (copyWeekBtn) {
        copyWeekBtn.addEventListener("click", function () {
          var nextW = shiftIsoDate(activeWeek, 7);
          var res = copyWeekEntries(plan, activeWeek, nextW);
          plan = saveMealPlan(res.plan);
          activeWeek = nextW;
          populateDaySelect();
          render();
          setStatus("Copied " + res.copiedCount + " meal(s) to " + formatWeekLabel(nextW) + ".");
        });
      }
      if (clearBtn) {
        clearBtn.addEventListener("click", function () {
          plan = saveMealPlan(clearWeekEntries(plan, activeWeek));
          render();
          setStatus("Cleared meals for " + formatWeekLabel(activeWeek) + ".");
        });
      }
      if (copyListBtn) {
        copyListBtn.addEventListener("click", function () {
          var info = getRecipesIndexMap();
          var text = buildWeekShoppingText(plan.entries, info.map, activeWeek);
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(text).then(function () {
              setStatus("Copied weekly shopping list to clipboard.");
            }).catch(function () { setStatus("Unable to access clipboard."); });
          } else {
            setStatus("Clipboard API unavailable in this browser.");
          }
        });
      }
      if (printBtn) {
        printBtn.addEventListener("click", function () {
          window.print();
        });
      }
      if (targetInput) {
        targetInput.addEventListener("change", function () {
          var val = parseInt(targetInput.value, 10);
          if (Number.isFinite(val) && val >= 500 && val <= 10000) {
            plan = saveMealPlan(Object.assign({}, plan, { dailyKcalTarget: val }));
            render();
          }
        });
      }
      if (showExclChk) {
        showExclChk.addEventListener("change", function () {
          showExcluded = Boolean(showExclChk.checked);
          refreshRecipePicker("");
          if (recipeListEl && !recipeListEl.hidden) renderRecipeList();
        });
      }
      if (recipeInput) {
        recipeInput.addEventListener("focus", function () {
          openRecipeList();
        });
        recipeInput.addEventListener("input", function () {
          var info = getRecipesIndexMap();
          var curId = recipeSel ? recipeSel.value : "";
          if (curId && (!info.map[curId] || foldText(recipeInput.value) !== foldText(info.map[curId].title))) {
            recipeSel.value = "";
            preselectStickyId = "";
          }
          syncClearBtn();
          openRecipeList();
        });
        recipeInput.addEventListener("keydown", function (ev) {
          var isOpen = recipeListEl && !recipeListEl.hidden;
          if (ev.key === "ArrowDown") {
            ev.preventDefault();
            if (!isOpen) openRecipeList();
            setActiveOption(activeOptIdx + 1);
          } else if (ev.key === "ArrowUp") {
            ev.preventDefault();
            if (!isOpen) openRecipeList();
            setActiveOption(activeOptIdx - 1);
          } else if (ev.key === "Enter") {
            if (isOpen && activeOptIdx >= 0 && currentComboItems[activeOptIdx]) {
              ev.preventDefault();
              selectRecipe(currentComboItems[activeOptIdx].recipe);
            } else if (isOpen && currentComboItems.length === 1 && currentComboTotal === 1 && recipeInput.value.trim()) {
              ev.preventDefault();
              selectRecipe(currentComboItems[0].recipe);
            }
          } else if (ev.key === "Escape") {
            if (isOpen) {
              ev.preventDefault();
              ev.stopPropagation();
              closeRecipeList();
            }
          } else if (ev.key === "Tab") {
            closeRecipeList();
          }
        });
      }
      if (recipeClearBtn) {
        recipeClearBtn.addEventListener("click", function () {
          if (recipeSel) recipeSel.value = "";
          if (recipeInput) recipeInput.value = "";
          preselectStickyId = "";
          syncClearBtn();
          openRecipeList();
          if (recipeInput) recipeInput.focus();
        });
      }
      document.addEventListener("click", function (ev) {
        if (!comboboxWrap || !recipeListEl || recipeListEl.hidden) return;
        if (ev.target && comboboxWrap.contains(ev.target)) return;
        closeRecipeList();
      });
      if (addForm) {
        addForm.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var rid = recipeSel ? recipeSel.value : "";
          var info = getRecipesIndexMap();
          if (!rid && recipeInput && recipeInput.value.trim()) {
            var qFold = foldText(recipeInput.value);
            var exact = info.list.find(function (r) { return foldText(r.title) === qFold; });
            if (exact) {
              rid = exact.id;
              selectRecipe(exact);
            } else {
              var res = filterPlanRecipes(info.list, recipeInput.value, {
                exclusions: loadExclusions(),
                showExcluded: showExcluded,
                limit: 2
              });
              if (res.totalMatches === 1 && res.items[0]) {
                rid = res.items[0].recipe.id;
                selectRecipe(res.items[0].recipe);
              }
            }
          }
          if (!rid) {
            setStatus("Search and select a recipe first.");
            if (recipeInput) {
              recipeInput.focus();
              openRecipeList();
            }
            return;
          }
          var date = daySel ? daySel.value : activeWeek;
          var slot = slotSel ? slotSel.value : "dinner";
          var serv = servInput ? parseFloat(String(servInput.value).replace(",", ".")) : 1;
          var note = noteInput ? noteInput.value.trim() : "";
          if (!Number.isFinite(serv) || serv <= 0) serv = 1;
          plan = saveMealPlan(addMealEntry(plan, { date: date, slot: slot, recipeId: rid, servings: serv, note: note }));
          if (noteInput) noteInput.value = "";
          closeRecipeList();
          setStatus("Added meal to " + formatShortDate(date) + " (" + slot + ").");
          render();
        });
      }
    }

    window.addEventListener("doxtr:exclusions-changed", function () {
      refreshRecipePicker("");
    });
    window.addEventListener("doxtr:meal-plan-changed", function (ev) {
      if (ev && ev.detail) {
        plan = sanitizeMealPlan(ev.detail);
        updateBadge();
      }
    });

    updateBadge();
  }

  function loadBoardPrefs() {
    var defaults = { hideEmpty: false, showNutrition: true, showAllergens: true, showPhotos: true };
    if (typeof localStorage === "undefined") return defaults;
    try {
      var raw = localStorage.getItem(LS_BOARD_PREFS_KEY);
      if (!raw) return defaults;
      var parsed = JSON.parse(raw);
      return {
        hideEmpty: Boolean(parsed.hideEmpty),
        showNutrition: parsed.showNutrition !== false,
        showAllergens: parsed.showAllergens !== false,
        showPhotos: parsed.showPhotos !== false
      };
    } catch (_err) {
      return defaults;
    }
  }

  function saveBoardPrefs(prefs) {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(LS_BOARD_PREFS_KEY, JSON.stringify({
        hideEmpty: Boolean(prefs.hideEmpty),
        showNutrition: prefs.showNutrition !== false,
        showAllergens: prefs.showAllergens !== false,
        showPhotos: prefs.showPhotos !== false
      }));
    } catch (_err) {}
  }

  function initMealPlanBoardUi() {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    var board = document.querySelector("[data-saffron-plan-board]");
    if (!board || board.dataset.saffronBoardBound === "true") return;
    board.dataset.saffronBoardBound = "true";

    var savedPrefs = loadBoardPrefs();
    var lastToday = todayIso();
    var parsed = parseBoardParams(window.location.search, lastToday);
    var state = {
      mode: parsed.mode,
      date: parsed.date,
      week: parsed.week,
      display: parsed.display,
      hideEmpty: parsed.hideEmpty !== null ? parsed.hideEmpty : savedPrefs.hideEmpty,
      showNutrition: parsed.showNutrition !== null ? parsed.showNutrition : savedPrefs.showNutrition,
      showAllergens: parsed.showAllergens !== null ? parsed.showAllergens : savedPrefs.showAllergens,
      showPhotos: parsed.showPhotos !== null ? parsed.showPhotos : savedPrefs.showPhotos,
      title: parsed.title,
      theme: parsed.theme
    };
    var relativeLock = (state.mode === "today" && state.date === lastToday)
      ? "today"
      : ((state.mode === "week" && state.week === getWeekStartIso(lastToday)) ? "this" : "custom");

    if (state.theme === "dark" || state.theme === "light") {
      document.documentElement.setAttribute("data-theme", state.theme);
      document.documentElement.dataset.colorScheme = state.theme;
      document.querySelectorAll("img[data-doxtr-dark-src]").forEach(function (img) {
        var tgt = state.theme === "dark" ? img.getAttribute("data-doxtr-dark-src") : img.getAttribute("data-doxtr-light-src");
        if (tgt && img.getAttribute("src") !== tgt) img.setAttribute("src", tgt);
      });
    }

    var headingEl = board.querySelector("[data-saffron-board-heading]");
    var periodEl = board.querySelector("[data-saffron-board-period]");
    var rangeEl = board.querySelector("[data-saffron-board-range]");
    var mastTitleEl = board.querySelector("[data-saffron-board-masthead-title]");
    var mastSubEl = board.querySelector("[data-saffron-board-masthead-sub]");
    var clockEl = board.querySelector("[data-saffron-board-clock]");
    var nutrWrap = board.querySelector("[data-saffron-board-nutrition]");
    var nutrCardsEl = board.querySelector("[data-saffron-board-nutr-cards]");
    var nutrMacrosEl = board.querySelector("[data-saffron-board-nutr-macros]");
    var nutrNoteEl = board.querySelector("[data-saffron-board-nutr-note]");
    var contentEl = board.querySelector("[data-saffron-board-content]");
    var allergenFooter = board.querySelector("[data-saffron-board-allergen-footer]");
    var displayToggleBtn = board.querySelector("[data-saffron-board-display-toggle]");
    var displayExitBtn = board.querySelector("[data-saffron-board-display-exit]");
    var fullscreenBtn = board.querySelector("[data-saffron-board-fullscreen]");
    var printBtn = board.querySelector("[data-saffron-board-print]");

    var plan = loadMealPlan();

    function rootPrefix() {
      var rootAttr = (document.body && document.body.getAttribute("data-saffron-root")) || "";
      return rootAttr && rootAttr !== "." ? rootAttr.replace(/\/?$/, "/") : "";
    }

    function syncUrl() {
      if (!window.history || typeof window.history.replaceState !== "function") return;
      try {
        var nextUrl = buildBoardUrl(window.location.pathname, state, todayIso());
        window.history.replaceState(null, "", nextUrl);
      } catch (_err) {}
    }

    function updateClock() {
      if (!clockEl) return;
      var now = new Date();
      try {
        var timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        var dateStr = now.toLocaleDateString(getActiveLocale(), { weekday: "short", month: "short", day: "numeric" });
        clockEl.textContent = dateStr + " · " + timeStr;
      } catch (_err) {
        clockEl.textContent = pad2(now.getHours()) + ":" + pad2(now.getMinutes());
      }
    }

    function applyDisplayMode() {
      if (state.display) {
        document.documentElement.setAttribute("data-saffron-display-mode", "true");
      } else {
        document.documentElement.removeAttribute("data-saffron-display-mode");
      }
      if (displayToggleBtn) {
        displayToggleBtn.setAttribute("aria-pressed", String(Boolean(state.display)));
      }
    }

    function syncOptionControls() {
      board.querySelectorAll("[data-saffron-board-opt]").forEach(function (chk) {
        var key = chk.getAttribute("data-saffron-board-opt");
        if (key && Object.prototype.hasOwnProperty.call(state, key)) {
          chk.checked = Boolean(state[key]);
        }
      });
    }

    function makeEl(tag, cls, text) {
      var el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text !== undefined && text !== null) el.textContent = String(text);
      return el;
    }

    function renderEntryChips(entry, showAllergens) {
      var rec = entry.recipe || {};
      var row = makeEl("div", "saffron-board-chips");
      var diets = Array.isArray(rec.diets) ? rec.diets : [];
      diets.forEach(function (d) {
        row.appendChild(makeEl("span", "saffron-board-chip is-diet", d));
      });
      if (showAllergens && Array.isArray(rec.allergens) && rec.allergens.length) {
        rec.allergens.forEach(function (a) {
          var key = foldText(a);
          row.appendChild(makeEl("span", "saffron-board-chip is-allergen", ALLERGEN_LABEL_MAP[key] || a));
        });
      }
      return row.childNodes.length ? row : null;
    }

    function renderNutritionStrip(vm) {
      if (!nutrWrap) return;
      if (!state.showNutrition || vm.totalVisibleMeals === 0) {
        nutrWrap.hidden = true;
        return;
      }
      nutrWrap.hidden = false;
      var totals = vm.mode === "today" ? vm.todayDay.totals : vm.stats.weekTotals;
      var pKcal = (totals.proteinContent || 0) * 4;
      var cKcal = (totals.carbohydrateContent || 0) * 4;
      var fKcal = (totals.fatContent || 0) * 9;
      var mSum = pKcal + cKcal + fKcal;
      var macroPct = mSum > 0
        ? {
            protein: Math.round((pKcal / mSum) * 100),
            carbs: Math.round((cKcal / mSum) * 100),
            fat: Math.max(0, 100 - Math.round((pKcal / mSum) * 100) - Math.round((cKcal / mSum) * 100))
          }
        : { protein: 0, carbs: 0, fat: 0 };

      if (nutrCardsEl) {
        nutrCardsEl.innerHTML = "";
        NUTRIENT_ORDER.slice(0, 4).forEach(function (n) {
          var card = makeEl("div", "saffron-plan-metric");
          card.appendChild(makeEl("div", "saffron-plan-metric-label", vm.mode === "today" ? ("Day " + n.label) : ("Week " + n.label)));
          card.appendChild(makeEl("div", "saffron-plan-metric-val", formatMetric(totals[n.key] || 0, n.unit)));
          if (vm.mode === "week") {
            var sub = vm.stats.plannedDaysCount > 0 && vm.stats.plannedDaysCount < 7
              ? formatMetric(vm.stats.dailyAvgPlanned[n.key], n.unit) + "/planned day"
              : formatMetric(vm.stats.dailyAvg7[n.key], n.unit) + "/day avg";
            card.appendChild(makeEl("div", "saffron-plan-metric-sub", sub));
          }
          nutrCardsEl.appendChild(card);
        });
      }
      if (nutrMacrosEl) {
        nutrMacrosEl.innerHTML = "";
        if (mSum > 0) {
          var track = makeEl("div", "saffron-plan-macro-track");
          var legend = makeEl("div", "saffron-plan-macro-legend");
          [
            { cls: "is-protein", pct: macroPct.protein, lbl: "Protein " + macroPct.protein + "%" },
            { cls: "is-carbs", pct: macroPct.carbs, lbl: "Carbs " + macroPct.carbs + "%" },
            { cls: "is-fat", pct: macroPct.fat, lbl: "Fat " + macroPct.fat + "%" }
          ].forEach(function (s) {
            if (s.pct > 0) {
              var seg = makeEl("span", "saffron-plan-macro-seg " + s.cls);
              seg.style.width = s.pct + "%";
              track.appendChild(seg);
            }
            legend.appendChild(makeEl("span", "saffron-plan-macro-item " + s.cls, s.lbl));
          });
          nutrMacrosEl.appendChild(track);
          nutrMacrosEl.appendChild(legend);
        }
      }
      if (nutrNoteEl) {
        nutrNoteEl.textContent = vm.mode === "today"
          ? (vm.todayDay.entries.length + " dish(es) scheduled · Target " + vm.dailyKcalTarget + " kcal/day")
          : (vm.stats.totalMeals + " meal(s) across " + vm.stats.plannedDaysCount + " day(s) · Target " + vm.dailyKcalTarget + " kcal/day");
      }
    }

    function renderBoard() {
      var info = getRecipesIndexMap();
      var vm = computeBoardViewModel(plan, info.map, state, todayIso());
      var prefix = rootPrefix();

      applyDisplayMode();
      syncOptionControls();
      board.classList.toggle("is-today-mode", vm.mode === "today");
      board.classList.toggle("is-hide-photos", !state.showPhotos);
      board.classList.toggle("is-hide-allergens", !state.showAllergens);
      board.classList.toggle("is-hide-nutrition", !state.showNutrition);

      var baseTitle = state.title || (vm.mode === "today" ? "Today's Menu" : "Weekly Meal Plan");
      if (headingEl) headingEl.textContent = baseTitle;
      if (periodEl) periodEl.textContent = vm.periodLabel;
      if (rangeEl) rangeEl.textContent = vm.mode === "today" ? formatShortDate(vm.activeDate) : formatWeekLabel(vm.activeWeek);
      if (mastTitleEl) mastTitleEl.textContent = state.title || (vm.mode === "today" ? "Today's Menu" : "Menu of the Week");
      if (mastSubEl) mastSubEl.textContent = vm.periodLabel;
      updateClock();

      board.querySelectorAll(".saffron-board-tab[data-saffron-board-jump]").forEach(function (btn) {
        var key = btn.getAttribute("data-saffron-board-jump");
        var active = key === vm.relativeKind;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });

      renderNutritionStrip(vm);

      if (contentEl) {
        contentEl.innerHTML = "";
        if (vm.totalVisibleMeals === 0) {
          var empty = makeEl("div", "saffron-board-empty");
          empty.appendChild(makeEl("h2", "saffron-board-empty-title",
            vm.mode === "today" ? "No meals scheduled for this day" : "No meals scheduled for this week"));
          empty.appendChild(makeEl("p", "saffron-board-empty-sub",
            "Add recipes in the Meal Planner to populate this overview and cantina menu board."));
          var openBtn = makeEl("button", "saffron-remix-primary-btn", "Open Meal Planner");
          openBtn.type = "button";
          openBtn.setAttribute("data-saffron-open-meal-plan", "");
          empty.appendChild(openBtn);
          contentEl.appendChild(empty);
        } else if (vm.mode === "today") {
          var tGrid = makeEl("div", "saffron-board-today-grid");
          vm.todayDay.entries.forEach(function (entry) {
            var rec = entry.recipe || {};
            var card = makeEl("article", "saffron-board-dish-card");
            if (state.showPhotos && rec.image_url) {
              var media = makeEl("div", "saffron-board-dish-media");
              var img = document.createElement("img");
              img.src = prefix + rec.image_url;
              img.alt = rec.image_alt || rec.title || entry.recipeId;
              img.loading = "lazy";
              media.appendChild(img);
              card.appendChild(media);
            }
            var body = makeEl("div", "saffron-board-dish-body");
            var top = makeEl("div", "saffron-board-dish-top");
            top.appendChild(makeEl("span", "saffron-plan-slot-badge saffron-board-slot", entry.slot));
            if (state.showNutrition && entry.hasNutrition) {
              top.appendChild(makeEl("span", "saffron-board-kcal", Math.round(entry.nutrients.calories) + " kcal"));
            }
            body.appendChild(top);

            var title = makeEl("h2", "saffron-board-dish-title");
            if (rec.url) {
              var a = document.createElement("a");
              a.href = prefix + rec.url;
              a.textContent = rec.title || entry.recipeId;
              title.appendChild(a);
            } else {
              title.textContent = rec.title || entry.recipeId;
            }
            body.appendChild(title);

            var desc = rec.subtitle || rec.summary || "";
            if (desc) body.appendChild(makeEl("p", "saffron-board-dish-desc", desc));
            if (entry.note) body.appendChild(makeEl("p", "saffron-board-dish-note", entry.note));

            var chips = renderEntryChips(entry, state.showAllergens);
            if (chips) body.appendChild(chips);

            var foot = makeEl("div", "saffron-board-dish-foot");
            foot.appendChild(makeEl("span", "saffron-board-servings", entry.servings + " " + (entry.servings === 1 ? "serving" : "servings")));
            if (state.showNutrition && entry.hasNutrition) {
              foot.appendChild(makeEl("span", "saffron-board-macros",
                "P " + Math.round(entry.nutrients.proteinContent) + "g · C " +
                Math.round(entry.nutrients.carbohydrateContent) + "g · F " +
                Math.round(entry.nutrients.fatContent) + "g"
              ));
            }
            body.appendChild(foot);
            card.appendChild(body);
            tGrid.appendChild(card);
          });
          contentEl.appendChild(tGrid);
        } else {
          var wGrid = makeEl("div", "saffron-board-week-grid");
          vm.visibleDays.forEach(function (day) {
            var isToday = day.date === vm.todayIso;
            var col = makeEl("section", "saffron-board-day" + (isToday ? " is-today" : "") + (!day.entries.length ? " is-empty" : ""));
            var head = makeEl("header", "saffron-board-day-head");
            var headLeft = makeEl("div", "saffron-board-day-head-left");
            var dayBtn = makeEl("button", "saffron-board-day-link", formatShortDate(day.date));
            dayBtn.type = "button";
            dayBtn.title = "Focus on " + formatLongDate(day.date);
            dayBtn.addEventListener("click", function () {
              state.mode = "today";
              state.date = day.date;
              state.week = getWeekStartIso(day.date);
              relativeLock = day.date === todayIso() ? "today" : "custom";
              syncUrl();
              renderBoard();
            });
            headLeft.appendChild(dayBtn);
            if (isToday) headLeft.appendChild(makeEl("span", "saffron-board-today-pill", "Today"));
            head.appendChild(headLeft);
            if (state.showNutrition && day.entries.length && day.hasNutrition) {
              head.appendChild(makeEl("span", "saffron-board-day-kcal", Math.round(day.totals.calories) + " kcal"));
            }
            col.appendChild(head);

            if (!day.entries.length) {
              col.appendChild(makeEl("p", "saffron-board-day-empty", "No meals planned."));
            } else {
              var list = makeEl("ul", "saffron-board-meal-list");
              day.entries.forEach(function (entry) {
                var rec = entry.recipe || {};
                var li = makeEl("li", "saffron-board-meal-item");
                if (state.showPhotos && rec.image_url) {
                  var img = document.createElement("img");
                  img.className = "saffron-board-meal-thumb";
                  img.src = prefix + rec.image_url;
                  img.alt = "";
                  img.loading = "lazy";
                  li.appendChild(img);
                }
                var body = makeEl("div", "saffron-board-meal-body");
                var meta = makeEl("div", "saffron-board-meal-meta");
                meta.appendChild(makeEl("span", "saffron-plan-slot-badge saffron-board-slot", entry.slot));
                var rightMeta = makeEl("span", "saffron-board-meal-nums",
                  entry.servings + " srv" + (state.showNutrition && entry.hasNutrition ? " · " + Math.round(entry.nutrients.calories) + " kcal" : "")
                );
                meta.appendChild(rightMeta);
                body.appendChild(meta);

                var nameWrap = makeEl("div", "saffron-board-meal-title");
                if (rec.url) {
                  var link = document.createElement("a");
                  link.href = prefix + rec.url;
                  link.textContent = rec.title || entry.recipeId;
                  nameWrap.appendChild(link);
                } else {
                  nameWrap.textContent = rec.title || entry.recipeId;
                }
                body.appendChild(nameWrap);

                if (entry.note) body.appendChild(makeEl("p", "saffron-board-meal-note", entry.note));
                var chips = renderEntryChips(entry, state.showAllergens);
                if (chips) body.appendChild(chips);
                li.appendChild(body);
                list.appendChild(li);
              });
              col.appendChild(list);
            }
            wGrid.appendChild(col);
          });
          contentEl.appendChild(wGrid);
        }
      }

      if (allergenFooter) {
        if (state.showAllergens && vm.presentAllergens.length) {
          allergenFooter.innerHTML = "";
          allergenFooter.hidden = false;
          allergenFooter.appendChild(makeEl("strong", "saffron-board-allergen-label", "Allergens on this menu:"));
          vm.presentAllergens.forEach(function (a) {
            allergenFooter.appendChild(makeEl("span", "saffron-board-chip is-allergen", a.label));
          });
        } else {
          allergenFooter.hidden = true;
        }
      }
    }

    function jumpTo(kind) {
      var today = todayIso();
      var thisWk = getWeekStartIso(today);
      if (kind === "today") {
        state.mode = "today";
        state.date = today;
        state.week = thisWk;
        relativeLock = "today";
      } else if (kind === "this") {
        state.mode = "week";
        state.week = thisWk;
        relativeLock = "this";
      } else if (kind === "next") {
        state.mode = "week";
        state.week = shiftIsoDate(thisWk, 7);
        relativeLock = "custom";
      } else if (kind === "prev") {
        state.mode = "week";
        state.week = shiftIsoDate(thisWk, -7);
        relativeLock = "custom";
      }
      syncUrl();
      renderBoard();
    }

    function stepPeriod(dir) {
      var d = dir < 0 ? -1 : 1;
      if (state.mode === "today") {
        state.date = shiftIsoDate(state.date, d);
        state.week = getWeekStartIso(state.date);
        relativeLock = state.date === todayIso() ? "today" : "custom";
      } else {
        state.week = shiftIsoDate(state.week, d * 7);
        relativeLock = state.week === getWeekStartIso(todayIso()) ? "this" : "custom";
      }
      syncUrl();
      renderBoard();
    }

    board.querySelectorAll("[data-saffron-board-jump]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        jumpTo(btn.getAttribute("data-saffron-board-jump"));
      });
    });
    board.querySelectorAll("[data-saffron-board-step]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        stepPeriod(parseInt(btn.getAttribute("data-saffron-board-step"), 10) || 1);
      });
    });
    board.querySelectorAll("[data-saffron-board-opt]").forEach(function (chk) {
      chk.addEventListener("change", function () {
        var key = chk.getAttribute("data-saffron-board-opt");
        if (!key) return;
        state[key] = Boolean(chk.checked);
        saveBoardPrefs(state);
        syncUrl();
        renderBoard();
      });
    });

    if (displayToggleBtn) {
      displayToggleBtn.addEventListener("click", function () {
        state.display = !state.display;
        syncUrl();
        renderBoard();
      });
    }
    if (displayExitBtn) {
      displayExitBtn.addEventListener("click", function () {
        state.display = false;
        if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
          document.exitFullscreen().catch(function () {});
        }
        syncUrl();
        renderBoard();
      });
    }
    if (fullscreenBtn) {
      fullscreenBtn.addEventListener("click", function () {
        if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
          document.exitFullscreen().catch(function () {});
        } else if (document.documentElement && typeof document.documentElement.requestFullscreen === "function") {
          document.documentElement.requestFullscreen().catch(function () {});
        }
      });
    }
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        window.print();
      });
    }

    document.addEventListener("keydown", function (ev) {
      var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (document.querySelector("dialog[open]")) return;
      if (ev.key === "Escape" && state.display) {
        state.display = false;
        syncUrl();
        renderBoard();
      } else if (ev.key === "ArrowLeft") {
        stepPeriod(-1);
      } else if (ev.key === "ArrowRight") {
        stepPeriod(1);
      } else if (ev.key === "t" || ev.key === "T") {
        jumpTo("today");
      } else if (ev.key === "w" || ev.key === "W") {
        jumpTo("this");
      } else if (ev.key === "f" || ev.key === "F") {
        state.display = !state.display;
        syncUrl();
        renderBoard();
      }
    });

    window.addEventListener("doxtr:meal-plan-changed", function (ev) {
      plan = (ev && ev.detail) ? sanitizeMealPlan(ev.detail) : loadMealPlan();
      renderBoard();
    });
    window.addEventListener("storage", function (ev) {
      if (!ev || ev.key === LS_MEAL_PLAN_KEY || ev.key === null) {
        plan = loadMealPlan();
        renderBoard();
      }
    });

    window.setInterval(function () {
      updateClock();
      var nowToday = todayIso();
      if (nowToday !== lastToday) {
        lastToday = nowToday;
        if (relativeLock === "today") {
          state.date = nowToday;
          state.week = getWeekStartIso(nowToday);
        } else if (relativeLock === "this") {
          state.week = getWeekStartIso(nowToday);
        }
        renderBoard();
      }
    }, 15000);

    renderBoard();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        initMealPlannerUi();
        initMealPlanBoardUi();
      });
    } else {
      initMealPlannerUi();
      initMealPlanBoardUi();
    }
  }

  return {
    LS_EXCLUSIONS_KEY: LS_EXCLUSIONS_KEY,
    LS_MEAL_PLAN_KEY: LS_MEAL_PLAN_KEY,
    LS_BOARD_PREFS_KEY: LS_BOARD_PREFS_KEY,
    ALLERGEN_DEFS: ALLERGEN_DEFS,
    ALLERGEN_LABEL_MAP: ALLERGEN_LABEL_MAP,
    MEAL_SLOTS: MEAL_SLOTS,
    getMealSlotRank: getMealSlotRank,
    NUTRIENT_ORDER: NUTRIENT_ORDER,
    foldText: foldText,
    matchesExcludedFood: matchesExcludedFood,
    normalizeExclusions: normalizeExclusions,
    isRecipeExcluded: isRecipeExcluded,
    loadExclusions: loadExclusions,
    saveExclusions: saveExclusions,
    getWeekStartIso: getWeekStartIso,
    getWeekDates: getWeekDates,
    shiftIsoDate: shiftIsoDate,
    formatShortDate: formatShortDate,
    formatLongDate: formatLongDate,
    formatWeekLabel: formatWeekLabel,
    parseBoardParams: parseBoardParams,
    buildBoardUrl: buildBoardUrl,
    computeBoardViewModel: computeBoardViewModel,
    loadMealPlan: loadMealPlan,
    saveMealPlan: saveMealPlan,
    addMealEntry: addMealEntry,
    updateMealEntry: updateMealEntry,
    removeMealEntry: removeMealEntry,
    copyWeekEntries: copyWeekEntries,
    clearWeekEntries: clearWeekEntries,
    computeWeekNutrition: computeWeekNutrition,
    buildWeekShoppingText: buildWeekShoppingText,
    filterPlanRecipes: filterPlanRecipes,
    initMealPlannerUi: initMealPlannerUi,
    initMealPlanBoardUi: initMealPlanBoardUi
  };
});
