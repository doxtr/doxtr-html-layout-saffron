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
  var IDB_NAME = "doxtr_saffron_kitchen";
  var IDB_STORE = "prefs";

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

  var ALLERGEN_LABEL_MAP = {};
  ALLERGEN_DEFS.forEach(function (d) { ALLERGEN_LABEL_MAP[d.key] = d.label; });

  var MEAL_SLOTS = [
    { key: "breakfast", label: "Breakfast" },
    { key: "lunch", label: "Lunch" },
    { key: "dinner", label: "Dinner" },
    { key: "snack", label: "Snack" }
  ];

  var NUTRIENT_ORDER = [
    { key: "calories", label: "Calories", unit: "kcal" },
    { key: "proteinContent", label: "Protein", unit: "g" },
    { key: "carbohydrateContent", label: "Carbs", unit: "g" },
    { key: "fatContent", label: "Fat", unit: "g" },
    { key: "fiberContent", label: "Fiber", unit: "g" },
    { key: "sodiumContent", label: "Sodium", unit: "mg" }
  ];

  var FOLD_MAP = {
    "ä": "ae",
    "ö": "oe",
    "ü": "ue",
    "ß": "ss",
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
      .replace(/[äöüßøæœłđðþ]/g, function (c) { return FOLD_MAP[c] || c; })
      .normalize("NFKD")
      .replace(/\p{Mn}+/gu, "")
      .trim();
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
    var variants = foodTermVariants(term);
    for (var i = 0; i < variants.length; i += 1) {
      var re = new RegExp("(^|[^a-z0-9])" + escapeRegex(variants[i]) + "($|[^a-z0-9])");
      if (re.test(hay)) return true;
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

    var slotRank = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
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
        return (slotRank[a.slot] || 9) - (slotRank[b.slot] || 9);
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
    (entries || []).forEach(function (raw) {
      var e = sanitizeEntry(raw);
      if (!e || !dateSet[e.date]) return;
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
        rec.course || "",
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
    var badgeEl = document.querySelector("[data-saffron-plan-badge]");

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
        if (rec.course) metaBits.push(rec.course);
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

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initMealPlannerUi);
    } else {
      initMealPlannerUi();
    }
  }

  return {
    LS_EXCLUSIONS_KEY: LS_EXCLUSIONS_KEY,
    LS_MEAL_PLAN_KEY: LS_MEAL_PLAN_KEY,
    ALLERGEN_DEFS: ALLERGEN_DEFS,
    ALLERGEN_LABEL_MAP: ALLERGEN_LABEL_MAP,
    MEAL_SLOTS: MEAL_SLOTS,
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
    formatWeekLabel: formatWeekLabel,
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
    initMealPlannerUi: initMealPlannerUi
  };
});
