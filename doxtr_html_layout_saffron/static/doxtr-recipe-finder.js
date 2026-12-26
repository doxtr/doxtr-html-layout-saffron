(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.DoxtrRecipeFinder = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const FOLD_MAP = {
    ä: "ae",
    ö: "oe",
    ü: "ue",
    ß: "ss",
    ħ: "h",
    ı: "i",
    ø: "o",
    æ: "ae",
    œ: "oe",
    ł: "l",
    đ: "d",
    ð: "d",
    þ: "th",
  };

  function foldText(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[äöüßħıøæœłđðþ]/g, (c) => FOLD_MAP[c] || c)
      .normalize("NFKD")
      .replace(/\p{Mn}+/gu, "")
      .replace(/[-–—'’‘"`´/\\|_·•,;:.!?()[\]{}]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function i18nData() {
    if (typeof window !== "undefined" && window.__DOXTR_SAFFRON_I18N__) {
      return window.__DOXTR_SAFFRON_I18N__;
    }
    return null;
  }

  function i18nMsg(dotted, fallback, vars) {
    const data = i18nData();
    let cur = data && data.messages ? data.messages : null;
    const parts = String(dotted || "").split(".");
    for (let i = 0; i < parts.length; i += 1) {
      if (cur && typeof cur === "object" && Object.prototype.hasOwnProperty.call(cur, parts[i])) {
        cur = cur[parts[i]];
      } else {
        cur = null;
        break;
      }
    }
    let out = typeof cur === "string" ? cur : fallback;
    if (vars) {
      Object.keys(vars).forEach((k) => {
        out = out.replace(new RegExp("\\{" + k + "\\}", "g"), String(vars[k]));
      });
    }
    return out;
  }

  function expandQueryTerm(term) {
    const folded = foldText(term);
    if (!folded) return [];
    const out = new Set([folded]);
    const data = i18nData();
    const thes = data && data.thesaurus ? data.thesaurus : null;
    if (!thes) return Array.from(out);
    const stems = [folded];
    if (folded.length > 3 && folded.indexOf(" ") === -1) {
      if (folded.endsWith("ies") && folded.length > 4) stems.push(folded.slice(0, -3) + "y");
      if (folded.endsWith("es") && folded.length > 4) stems.push(folded.slice(0, -2));
      if (folded.endsWith("en") && folded.length > 5) stems.push(folded.slice(0, -2));
      if (folded.endsWith("s") && !folded.endsWith("ss")) stems.push(folded.slice(0, -1));
      if (folded.endsWith("e") && folded.length > 4) stems.push(folded.slice(0, -1));
    }
    Object.keys(thes).forEach((cid) => {
      const words = thes[cid];
      if (!Array.isArray(words)) return;
      if (stems.some((st) => words.indexOf(st) !== -1)) {
        words.forEach((w) => {
          const fw = foldText(w);
          if (fw) out.add(fw);
        });
      }
    });
    return Array.from(out);
  }

  function getPlannerApi() {
    if (typeof window !== "undefined" && window.DoxtrMealPlanner) return window.DoxtrMealPlanner;
    return null;
  }

  const COMPOUND_SUFFIX_WORDS = new Set([
    "brot", "brote", "broetchen", "mehl", "salz", "zucker", "butter",
    "milch", "sahne", "kaese", "kase", "nuss", "nuesse", "nusse",
    "suppe", "salat", "torte", "kuchen", "sauce", "sosse", "nudeln",
    "reis", "fisch", "fleisch", "pilz", "pilze", "wein", "oel", "senf",
  ]);

  function synonymMatchesHaystack(hayPadded, syn, isPrimary) {
    if (!syn) return false;
    const esc = escapeRegex(syn);
    if (isPrimary) {
      if (COMPOUND_SUFFIX_WORDS.has(syn)) {
        return (
          new RegExp("(^|[^a-z0-9])" + esc + "($|[^a-z0-9])").test(hayPadded) ||
          new RegExp(esc + "($|[^a-z0-9])").test(hayPadded)
        );
      }
      if (syn.length >= 5) return hayPadded.indexOf(syn) !== -1;
      if (syn.length >= 3) return new RegExp("(^|[^a-z0-9])" + esc).test(hayPadded);
      return new RegExp("(^|[^a-z0-9])" + esc + "($|[^a-z0-9])").test(hayPadded);
    }
    if (new RegExp("(^|[^a-z0-9])" + esc + "($|[^a-z0-9])").test(hayPadded)) return true;
    if (COMPOUND_SUFFIX_WORDS.has(syn) && new RegExp(esc + "($|[^a-z0-9])").test(hayPadded)) return true;
    if (syn.length >= 5 && syn.indexOf(" ") === -1 && new RegExp("(^|[^a-z0-9])" + esc).test(hayPadded)) return true;
    return false;
  }

  function escapeRegex(str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function fallbackMatchesExcludedFood(haystack, rawTerm) {
    var api = getPlannerApi();
    if (api && typeof api.matchesExcludedFood === "function") {
      return api.matchesExcludedFood(haystack, rawTerm);
    }
    var term = foldText(rawTerm);
    if (!term) return false;
    var hay = foldText(haystack);
    if (!hay) return false;
    var variants = [term];
    if (term.indexOf(" ") === -1) {
      if (term.length > 4 && term.slice(-3) === "ies") variants.push(term.slice(0, -3) + "y");
      if (term.length > 4 && term.slice(-2) === "es") variants.push(term.slice(0, -2));
      if (term.length > 3 && term.slice(-1) === "s" && term.slice(-2) !== "ss") variants.push(term.slice(0, -1));
      else {
        variants.push(term + "s");
        variants.push(term + "es");
      }
    }
    for (var i = 0; i < variants.length; i += 1) {
      var v = variants[i];
      var re = new RegExp("(^|[^a-z0-9])" + escapeRegex(v) + "($|[^a-z0-9])");
      if (re.test(hay)) return true;
      if (v.length >= 5 && v.indexOf(" ") === -1 && new RegExp("(^|[^a-z0-9])" + escapeRegex(v)).test(hay)) return true;
    }
    return false;
  }

  function parseNum(raw) {
    if (raw === null || raw === undefined || raw === "") return NaN;
    const n = parseFloat(String(raw).replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? n : NaN;
  }

  function firstFinite() {
    for (let i = 0; i < arguments.length; i += 1) {
      if (Number.isFinite(arguments[i])) return arguments[i];
    }
    return NaN;
  }

  function getMacroPct(rec, macro) {
    const pre =
      macro === "protein"
        ? rec.proteinPct
        : macro === "carbs"
        ? rec.carbsPct
        : rec.fatPct;
    if (Number.isFinite(pre)) return pre;
    const p100Cal = Number.isFinite(rec.kcal100g) ? rec.kcal100g : NaN;
    const p100P = Number.isFinite(rec.protein100g) ? rec.protein100g : NaN;
    const p100C = Number.isFinite(rec.carbs100g) ? rec.carbs100g : NaN;
    const p100F = Number.isFinite(rec.fat100g) ? rec.fat100g : NaN;
    const p100Sum =
      (Number.isFinite(p100P) ? p100P * 4 : 0) +
      (Number.isFinite(p100C) ? p100C * 4 : 0) +
      (Number.isFinite(p100F) ? p100F * 9 : 0);
    const use100 = (Number.isFinite(p100Cal) && p100Cal > 0) || p100Sum > 0;
    const cal = use100 ? p100Cal : rec.calories;
    const p = use100 ? p100P : rec.protein;
    const c = use100 ? p100C : rec.carbs;
    const f = use100 ? p100F : rec.fat;
    const macroSum =
      (Number.isFinite(p) ? p * 4 : 0) +
      (Number.isFinite(c) ? c * 4 : 0) +
      (Number.isFinite(f) ? f * 9 : 0);
    const denom = Number.isFinite(cal) && cal > 0 ? cal : macroSum;
    if (!(denom > 0)) return NaN;
    const val = macro === "protein" ? p : macro === "carbs" ? c : f;
    if (!Number.isFinite(val)) return NaN;
    const mult = macro === "fat" ? 9 : 4;
    return Math.round(Math.min(100, Math.max(0, (val * mult) / denom * 100)) * 10) / 10;
  }

  function computeNutritionPresets(rec) {
    if (Array.isArray(rec.nutritionPresets) && rec.nutritionPresets.length) {
      return rec.nutritionPresets.map((s) => String(s).toLowerCase());
    }
    const pPct = getMacroPct(rec, "protein");
    const cPct = getMacroPct(rec, "carbs");
    const fPct = getMacroPct(rec, "fat");
    const p100 = rec.protein100g;
    const c100 = rec.carbs100g;
    const f100 = rec.fat100g;
    const cal100 = rec.kcal100g;
    const calSrv = rec.calories;
    const fib100 = rec.fiber100g;
    let fib100kcal = rec.fiber100kcal;
    if (!Number.isFinite(fib100kcal)) {
      if (Number.isFinite(fib100) && Number.isFinite(cal100) && cal100 > 0) {
        fib100kcal = (fib100 / cal100) * 100;
      } else if (Number.isFinite(rec.fiber) && Number.isFinite(calSrv) && calSrv > 0) {
        fib100kcal = (rec.fiber / calSrv) * 100;
      }
    }
    const out = [];
    // Evaluate strictly on per-100g values when present so recipes of different
    // portion sizes are directly comparable; fall back only when per-100g is absent.
    if (Number.isFinite(p100) ? p100 >= 10 : (Number.isFinite(pPct) && pPct >= 20)) {
      out.push("high-protein");
    }
    if (Number.isFinite(c100) ? c100 <= 10 : (Number.isFinite(cPct) && cPct <= 20)) {
      out.push("low-carb");
    }
    if (Number.isFinite(c100) ? c100 >= 25 : (Number.isFinite(cPct) && cPct >= 50)) {
      out.push("high-carb");
    }
    if (Number.isFinite(f100) ? f100 <= 3 : (Number.isFinite(fPct) && fPct <= 25)) {
      out.push("low-fat");
    }
    if (Number.isFinite(cal100) ? cal100 <= 130 : (Number.isFinite(calSrv) && calSrv <= 400)) {
      out.push("low-calorie");
    }
    if (Number.isFinite(fib100) ? fib100 >= 3 : (Number.isFinite(fib100kcal) && fib100kcal >= 1.5)) {
      out.push("high-fiber");
    }
    return out;
  }

  function getNutrientSortValue(rec, mode) {
    if (mode === "protein_desc" || mode === "protein_asc") {
      const sign = mode === "protein_desc" ? -1 : 1;
      const pPct = getMacroPct(rec, "protein");
      if (Number.isFinite(rec.protein100g)) {
        return { rank: 0, primary: sign * rec.protein100g, tiebreak: sign * (Number.isFinite(pPct) ? pPct : 0) };
      }
      if (Number.isFinite(pPct)) {
        return { rank: 1, primary: sign * pPct, tiebreak: sign * (Number.isFinite(rec.protein) ? rec.protein : 0) };
      }
      return { rank: 2, primary: 0, tiebreak: 0 };
    }
    if (mode === "carbs_asc" || mode === "carbs_desc") {
      const sign = mode === "carbs_desc" ? -1 : 1;
      const cPct = getMacroPct(rec, "carbs");
      if (Number.isFinite(rec.carbs100g)) {
        return { rank: 0, primary: sign * rec.carbs100g, tiebreak: sign * (Number.isFinite(cPct) ? cPct : 0) };
      }
      if (Number.isFinite(cPct)) {
        return { rank: 1, primary: sign * cPct, tiebreak: sign * (Number.isFinite(rec.carbs) ? rec.carbs : 0) };
      }
      return { rank: 2, primary: 0, tiebreak: 0 };
    }
    if (mode === "fat_asc" || mode === "fat_desc") {
      const sign = mode === "fat_desc" ? -1 : 1;
      const fPct = getMacroPct(rec, "fat");
      if (Number.isFinite(rec.fat100g)) {
        return { rank: 0, primary: sign * rec.fat100g, tiebreak: sign * (Number.isFinite(fPct) ? fPct : 0) };
      }
      if (Number.isFinite(fPct)) {
        return { rank: 1, primary: sign * fPct, tiebreak: sign * (Number.isFinite(rec.fat) ? rec.fat : 0) };
      }
      return { rank: 2, primary: 0, tiebreak: 0 };
    }
    if (mode === "calories_asc" || mode === "calories_desc") {
      const sign = mode === "calories_desc" ? -1 : 1;
      if (Number.isFinite(rec.kcal100g)) {
        return { rank: 0, primary: sign * rec.kcal100g, tiebreak: sign * (Number.isFinite(rec.calories) ? rec.calories : 0) };
      }
      if (Number.isFinite(rec.calories)) {
        return { rank: 1, primary: sign * rec.calories, tiebreak: 0 };
      }
      return { rank: 2, primary: 0, tiebreak: 0 };
    }
    if (mode === "fiber_desc") {
      if (Number.isFinite(rec.fiber100g)) {
        return { rank: 0, primary: -rec.fiber100g, tiebreak: -(Number.isFinite(rec.fiber) ? rec.fiber : 0) };
      }
      let fib100kcal = rec.fiber100kcal;
      if (!Number.isFinite(fib100kcal) && Number.isFinite(rec.fiber) && Number.isFinite(rec.calories) && rec.calories > 0) {
        fib100kcal = (rec.fiber / rec.calories) * 100;
      }
      if (Number.isFinite(fib100kcal)) {
        return { rank: 1, primary: -fib100kcal, tiebreak: -(Number.isFinite(rec.fiber) ? rec.fiber : 0) };
      }
      if (Number.isFinite(rec.fiber)) {
        return { rank: 1, primary: -rec.fiber, tiebreak: 0 };
      }
      return { rank: 2, primary: 0, tiebreak: 0 };
    }
    return null;
  }

  function activeMacrosForFilters(f) {
    const out = new Set();
    const s = String(f.sort || "");
    if (s.startsWith("protein_")) out.add("protein");
    else if (s.startsWith("carbs_")) out.add("carbs");
    else if (s.startsWith("fat_")) out.add("fat");
    else if (s.startsWith("calories_")) out.add("calories");
    else if (s.startsWith("fiber_")) out.add("fiber");

    (f.nutritionPresets || []).forEach((p) => {
      if (p === "high-protein") out.add("protein");
      else if (p === "low-carb" || p === "high-carb") out.add("carbs");
      else if (p === "low-fat") out.add("fat");
      else if (p === "low-calorie") out.add("calories");
      else if (p === "high-fiber") out.add("fiber");
    });

    if (Number.isFinite(f.minProtein) || Number.isFinite(f.maxProtein)) out.add("protein");
    if (Number.isFinite(f.minCarbs) || Number.isFinite(f.maxCarbs)) out.add("carbs");
    if (Number.isFinite(f.minCalories) || Number.isFinite(f.maxCalories)) out.add("calories");
    if (Number.isFinite(f.maxFat)) out.add("fat");
    if (Number.isFinite(f.minFiber)) out.add("fiber");
    return out;
  }

  function matchesRecipe(rec, filters) {
    const f = filters || {};
    const q = foldText(f.query);
    if (q) {
      const hay = foldText(
        [
          rec.title,
          rec.localizedName || "",
          (rec.alternateNames || []).join(" "),
          rec.searchTerms || "",
          rec.summary,
          rec.course,
          (rec.courses || []).join(" "),
          rec.cuisine,
          rec.season,
          (rec.diets || []).join(" "),
          (rec.tags || []).join(" "),
          (rec.ingredients || []).join(" "),
        ].join(" ")
      );
      const hayPadded = " " + hay + " ";
      const terms = q.split(/\s+/).filter(Boolean);
      for (let i = 0; i < terms.length; i += 1) {
        const syns = expandQueryTerm(terms[i]);
        let hit = false;
        for (let j = 0; j < syns.length; j += 1) {
          const syn = syns[j];
          if (synonymMatchesHaystack(hayPadded, syn, syn === terms[i])) {
            hit = true;
            break;
          }
        }
        if (!hit) return false;
      }
    }

    const ingQuery = foldText(f.ingredient);
    if (ingQuery) {
      const wanted = ingQuery
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const ingHay = foldText((rec.ingredients || []).join(" | "));
      for (let i = 0; i < wanted.length; i += 1) {
        if (ingHay.indexOf(wanted[i]) === -1) return false;
      }
    }

    if (f.course) {
      const targetCourse = foldText(f.course);
      const recCourses = (rec.courses && rec.courses.length ? rec.courses : (rec.course ? [rec.course] : [])).map(foldText);
      if (recCourses.indexOf(targetCourse) === -1) return false;
    }
    if (f.cuisine && foldText(rec.cuisine) !== foldText(f.cuisine)) return false;
    if (f.difficulty && foldText(rec.difficulty) !== foldText(f.difficulty)) return false;
    if (f.season && foldText(rec.season) !== foldText(f.season)) return false;

    if (f.diets && f.diets.length > 0) {
      const haveDiets = (rec.diets || []).map(foldText);
      for (let i = 0; i < f.diets.length; i += 1) {
        if (haveDiets.indexOf(foldText(f.diets[i])) === -1) return false;
      }
    }

    if (f.excludeAllergens && f.excludeAllergens.length > 0) {
      const haveAllergens = (rec.allergens || []).map(foldText);
      for (let i = 0; i < f.excludeAllergens.length; i += 1) {
        const key = foldText(f.excludeAllergens[i]);
        if (key && haveAllergens.indexOf(key) !== -1) return false;
      }
    }

    const exclQuery = String(f.excludeFoods || "").trim();
    if (exclQuery) {
      const banned = exclQuery
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const exclHay = [
        rec.title || "",
        rec.localizedName || "",
        (rec.alternateNames || []).join(" | "),
        (rec.tags || []).join(" | "),
        (rec.ingredients || []).join(" | "),
      ]
        .filter(Boolean)
        .join(" | ");
      for (let i = 0; i < banned.length; i += 1) {
        if (fallbackMatchesExcludedFood(exclHay, banned[i])) return false;
      }
    }

    if (f.maxTime) {
      const mins = rec.totalMin === null || rec.totalMin === undefined || rec.totalMin === "" ? null : parseFloat(rec.totalMin);
      if (f.maxTime === "slow") {
        if (mins === null || mins <= 60) return false;
      } else {
        const cap = parseFloat(f.maxTime);
        if (Number.isFinite(cap) && (mins === null || mins > cap)) return false;
      }
    }

    if (f.nutritionPresets && f.nutritionPresets.length > 0) {
      const havePresets = computeNutritionPresets(rec);
      for (let i = 0; i < f.nutritionPresets.length; i += 1) {
        const pk = String(f.nutritionPresets[i] || "").trim().toLowerCase();
        if (pk && havePresets.indexOf(pk) === -1) return false;
      }
    }

    const use100g = String(f.nutritionBasis || "100g").toLowerCase() !== "serving";
    const checks = [
      [use100g ? rec.protein100g : rec.protein, f.minProtein, f.maxProtein],
      [use100g ? rec.carbs100g : rec.carbs, f.minCarbs, f.maxCarbs],
      [use100g ? rec.kcal100g : rec.calories, f.minCalories, f.maxCalories],
      [use100g ? rec.fat100g : rec.fat, NaN, f.maxFat],
      [use100g ? rec.fiber100g : rec.fiber, f.minFiber, NaN],
    ];
    for (let i = 0; i < checks.length; i += 1) {
      const val = parseNum(checks[i][0]);
      const lo = parseNum(checks[i][1]);
      const hi = parseNum(checks[i][2]);
      if (Number.isFinite(lo) || Number.isFinite(hi)) {
        if (!Number.isFinite(val)) return false;
        if (Number.isFinite(lo) && val < lo) return false;
        if (Number.isFinite(hi) && val > hi) return false;
      }
    }

    return true;
  }

  function sortRecipes(list, mode) {
    const copy = list.slice();
    if (mode === "time") {
      copy.sort((a, b) => {
        const ta = Number.isFinite(a.totalMin) ? a.totalMin : 999999;
        const tb = Number.isFinite(b.totalMin) ? b.totalMin : 999999;
        return ta - tb || String(a.title).localeCompare(String(b.title));
      });
    } else if (mode === "title") {
      copy.sort((a, b) => String(a.title).localeCompare(String(b.title)));
    } else if (mode === "date") {
      copy.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    } else if (mode === "rating") {
      copy.sort((a, b) => (b.rating || 0) - (a.rating || 0) || String(a.title).localeCompare(String(b.title)));
    } else if (
      mode === "protein_desc" ||
      mode === "protein_asc" ||
      mode === "carbs_asc" ||
      mode === "carbs_desc" ||
      mode === "calories_asc" ||
      mode === "calories_desc" ||
      mode === "fat_asc" ||
      mode === "fat_desc" ||
      mode === "fiber_desc"
    ) {
      copy.sort((a, b) => {
        const ka = getNutrientSortValue(a, mode);
        const kb = getNutrientSortValue(b, mode);
        return (
          ka.rank - kb.rank ||
          ka.primary - kb.primary ||
          ka.tiebreak - kb.tiebreak ||
          String(a.title).localeCompare(String(b.title))
        );
      });
    } else {
      copy.sort((a, b) => a.order - b.order);
    }
    return copy;
  }

  function initFinder(rootEl) {
    const grid = rootEl.querySelector("[data-saffron-card-grid]");
    if (!grid) return;
    const cards = Array.from(grid.querySelectorAll("[data-saffron-card]"));
    const items = cards.map((el, idx) => {
      const tRaw = el.dataset.totalMin;
      const rRaw = el.dataset.rating;
      return {
        el,
        order: idx,
        title: el.dataset.title || "",
        localizedName: el.dataset.localizedName || "",
        alternateNames: el.dataset.alternateNames ? el.dataset.alternateNames.split("|").filter(Boolean) : [],
        searchTerms: el.dataset.searchTerms || "",
        summary: (el.querySelector(".saffron-card-summary") || {}).textContent || "",
        course: el.dataset.course || "",
        courses: el.dataset.courses
          ? el.dataset.courses.split("|").filter(Boolean)
          : (el.dataset.course ? [el.dataset.course] : []),
        cuisine: el.dataset.cuisine || "",
        difficulty: el.dataset.difficulty || "",
        season: el.dataset.season || "",
        diets: el.dataset.diets ? el.dataset.diets.split("|").filter(Boolean) : [],
        allergens: el.dataset.allergens ? el.dataset.allergens.split("|").filter(Boolean) : [],
        tags: el.dataset.tags ? el.dataset.tags.split("|").filter(Boolean) : [],
        ingredients: el.dataset.ingredients ? el.dataset.ingredients.split("|").filter(Boolean) : [],
        calories: parseNum(el.dataset.calories),
        protein: parseNum(el.dataset.protein),
        carbs: parseNum(el.dataset.carbs),
        fat: parseNum(el.dataset.fat),
        fiber: parseNum(el.dataset.fiber),
        kcal100g: parseNum(el.dataset.kcal100g),
        protein100g: parseNum(el.dataset.protein100g),
        carbs100g: parseNum(el.dataset.carbs100g),
        fat100g: parseNum(el.dataset.fat100g),
        fiber100g: parseNum(el.dataset.fiber100g),
        proteinPct: parseNum(el.dataset.proteinPct),
        carbsPct: parseNum(el.dataset.carbsPct),
        fatPct: parseNum(el.dataset.fatPct),
        fiber100kcal: parseNum(el.dataset.fiber100kcal),
        nutritionPresets: el.dataset.nutritionPresets
          ? el.dataset.nutritionPresets.split("|").filter(Boolean)
          : [],
        totalMin: tRaw !== undefined && tRaw !== "" ? parseFloat(tRaw) : NaN,
        date: el.dataset.date || "",
        rating: rRaw !== undefined && rRaw !== "" ? parseFloat(rRaw) : 0,
      };
    });

    const qInput = rootEl.querySelector("[data-saffron-finder-q]");
    const ingInput = rootEl.querySelector("[data-saffron-finder-ing]");
    const exclInput = rootEl.querySelector("[data-saffron-finder-exclude]");
    const courseSel = rootEl.querySelector("[data-saffron-filter-course]");
    const timeSel = rootEl.querySelector("[data-saffron-filter-time]");
    const diffSel = rootEl.querySelector("[data-saffron-filter-difficulty]");
    const cuisineSel = rootEl.querySelector("[data-saffron-filter-cuisine]");
    const seasonSel = rootEl.querySelector("[data-saffron-filter-season]");
    const sortSel = rootEl.querySelector("[data-saffron-finder-sort]");
    const dietBtns = Array.from(rootEl.querySelectorAll("[data-saffron-filter-diet]"));
    const nutrBtns = Array.from(rootEl.querySelectorAll("[data-saffron-filter-nutrition]"));
    const nutrDetails = rootEl.querySelector("[data-saffron-nutr-details]");
    const nutrBasisSel = rootEl.querySelector("[data-saffron-nutr-basis]");
    const minProteinInp = rootEl.querySelector("[data-saffron-min-protein]");
    const maxCarbsInp = rootEl.querySelector("[data-saffron-max-carbs]");
    const minCarbsInp = rootEl.querySelector("[data-saffron-min-carbs]");
    const maxCaloriesInp = rootEl.querySelector("[data-saffron-max-calories]");
    const maxFatInp = rootEl.querySelector("[data-saffron-max-fat]");
    const minFiberInp = rootEl.querySelector("[data-saffron-min-fiber]");
    const avoidBtns = Array.from(rootEl.querySelectorAll("[data-saffron-avoid-allergen]"));
    const pantryBtns = Array.from(rootEl.querySelectorAll("[data-saffron-pantry-chip]"));
    const countEl = rootEl.querySelector("[data-saffron-finder-count]");
    const exclStatusEl = rootEl.querySelector("[data-saffron-finder-excl-status]");
    const resetBtn = rootEl.querySelector("[data-saffron-finder-reset]");
    const emptyEl = rootEl.querySelector("[data-saffron-finder-empty]");

    const selectedDiets = new Set();
    const selectedNutrPresets = new Set();
    const avoidedAllergens = new Set();
    const LS_EXCLUSIONS_KEY = "doxtr.saffron.dietaryExclusions.v1";

    function loadSavedExclusions() {
      const api = getPlannerApi();
      if (api && typeof api.loadExclusions === "function") return api.loadExclusions();
      try {
        const raw = localStorage.getItem(LS_EXCLUSIONS_KEY);
        if (!raw) return { allergens: [], foods: [] };
        const p = JSON.parse(raw);
        return {
          allergens: Array.isArray(p.allergens) ? p.allergens : [],
          foods: Array.isArray(p.foods) ? p.foods : [],
        };
      } catch (_) {
        return { allergens: [], foods: [] };
      }
    }

    function persistExclusions(f) {
      const foodsArr = String(f.excludeFoods || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const api = getPlannerApi();
      if (api && typeof api.saveExclusions === "function") {
        api.saveExclusions({ allergens: f.excludeAllergens, foods: foodsArr });
        return;
      }
      try {
        localStorage.setItem(
          LS_EXCLUSIONS_KEY,
          JSON.stringify({ allergens: f.excludeAllergens, foods: foodsArr })
        );
      } catch (_) {}
    }

    function syncAvoidButtons() {
      avoidBtns.forEach((b) => {
        const on = avoidedAllergens.has(b.dataset.saffronAvoidAllergen);
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", String(on));
      });
    }

    function currentFilters() {
      return {
        query: qInput ? qInput.value : "",
        ingredient: ingInput ? ingInput.value : "",
        excludeFoods: exclInput ? exclInput.value : "",
        excludeAllergens: Array.from(avoidedAllergens),
        course: courseSel ? courseSel.value : "",
        maxTime: timeSel ? timeSel.value : "",
        difficulty: diffSel ? diffSel.value : "",
        cuisine: cuisineSel ? cuisineSel.value : "",
        season: seasonSel ? seasonSel.value : "",
        diets: Array.from(selectedDiets),
        nutritionPresets: Array.from(selectedNutrPresets),
        nutritionBasis: nutrBasisSel ? nutrBasisSel.value : "100g",
        minProtein: minProteinInp ? parseNum(minProteinInp.value) : NaN,
        maxCarbs: maxCarbsInp ? parseNum(maxCarbsInp.value) : NaN,
        minCarbs: minCarbsInp ? parseNum(minCarbsInp.value) : NaN,
        maxCalories: maxCaloriesInp ? parseNum(maxCaloriesInp.value) : NaN,
        maxFat: maxFatInp ? parseNum(maxFatInp.value) : NaN,
        minFiber: minFiberInp ? parseNum(minFiberInp.value) : NaN,
        sort: sortSel ? sortSel.value : "default",
      };
    }

    function hasCustomNutr(f) {
      return (
        Number.isFinite(f.minProtein) ||
        Number.isFinite(f.maxCarbs) ||
        Number.isFinite(f.minCarbs) ||
        Number.isFinite(f.maxCalories) ||
        Number.isFinite(f.maxFat) ||
        Number.isFinite(f.minFiber)
      );
    }

    function hasActiveFilters(f) {
      return Boolean(
        f.query ||
          f.ingredient ||
          f.excludeFoods ||
          (f.excludeAllergens && f.excludeAllergens.length > 0) ||
          f.course ||
          f.maxTime ||
          f.difficulty ||
          f.cuisine ||
          f.season ||
          f.diets.length > 0 ||
          (f.nutritionPresets && f.nutritionPresets.length > 0) ||
          hasCustomNutr(f) ||
          f.nutritionBasis === "serving" ||
          (f.sort && f.sort !== "default")
      );
    }

    function syncUrl(f) {
      if (typeof window === "undefined" || !window.history || !window.history.replaceState) return;
      try {
        const params = new URLSearchParams();
        if (f.query) params.set("q", f.query);
        if (f.ingredient) params.set("ing", f.ingredient);
        if (f.excludeFoods) params.set("exclude", f.excludeFoods);
        if (f.excludeAllergens && f.excludeAllergens.length) params.set("avoid", f.excludeAllergens.join(","));
        if (f.course) params.set("course", f.course);
        if (f.maxTime) params.set("time", f.maxTime);
        if (f.difficulty) params.set("level", f.difficulty);
        if (f.cuisine) params.set("cuisine", f.cuisine);
        if (f.season) params.set("season", f.season);
        if (f.diets.length) params.set("diet", f.diets.join(","));
        if (f.nutritionPresets && f.nutritionPresets.length) params.set("nutr", f.nutritionPresets.join(","));
        if (f.nutritionBasis === "serving") params.set("nbasis", "serving");
        if (Number.isFinite(f.minProtein)) params.set("min_p", String(f.minProtein));
        if (Number.isFinite(f.maxCarbs)) params.set("max_c", String(f.maxCarbs));
        if (Number.isFinite(f.minCarbs)) params.set("min_c", String(f.minCarbs));
        if (Number.isFinite(f.maxCalories)) params.set("max_kcal", String(f.maxCalories));
        if (Number.isFinite(f.maxFat)) params.set("max_f", String(f.maxFat));
        if (Number.isFinite(f.minFiber)) params.set("min_fib", String(f.minFiber));
        if (f.sort && f.sort !== "default") params.set("sort", f.sort);
        const qs = params.toString();
        const url = window.location.pathname + (qs ? "?" + qs : "") + window.location.hash;
        window.history.replaceState(null, "", url);
      } catch (_) {}
    }

    function restoreFromUrl() {
      const saved = loadSavedExclusions();
      const params =
        typeof window !== "undefined" && window.location && window.location.search
          ? new URLSearchParams(window.location.search)
          : null;
      if (params) {
        if (qInput && params.get("q")) qInput.value = params.get("q");
        if (ingInput && params.get("ing")) ingInput.value = params.get("ing");
        if (courseSel && params.get("course")) courseSel.value = params.get("course");
        if (timeSel && params.get("time")) timeSel.value = params.get("time");
        if (diffSel && params.get("level")) diffSel.value = params.get("level");
        if (cuisineSel && params.get("cuisine")) cuisineSel.value = params.get("cuisine");
        if (seasonSel && params.get("season")) seasonSel.value = params.get("season");
        if (sortSel && params.get("sort")) sortSel.value = params.get("sort");
        if (nutrBasisSel) {
          const nb = params.get("nbasis");
          if (nb === "serving" || nb === "100g") nutrBasisSel.value = nb;
        }
        if (minProteinInp && params.get("min_p")) minProteinInp.value = params.get("min_p");
        if (maxCarbsInp && params.get("max_c")) maxCarbsInp.value = params.get("max_c");
        if (minCarbsInp && params.get("min_c")) minCarbsInp.value = params.get("min_c");
        if (maxCaloriesInp && params.get("max_kcal")) maxCaloriesInp.value = params.get("max_kcal");
        if (maxFatInp && params.get("max_f")) maxFatInp.value = params.get("max_f");
        if (minFiberInp && params.get("min_fib")) minFiberInp.value = params.get("min_fib");
        if (
          nutrDetails &&
          (params.get("min_p") ||
            params.get("max_c") ||
            params.get("min_c") ||
            params.get("max_kcal") ||
            params.get("max_f") ||
            params.get("min_fib"))
        ) {
          nutrDetails.open = true;
        }
        const dietParam = params.get("diet");
        if (dietParam) {
          dietParam.split(",").forEach((d) => {
            const k = d.trim().toLowerCase();
            if (k) selectedDiets.add(k);
          });
          dietBtns.forEach((b) => {
            const on = selectedDiets.has(b.dataset.saffronFilterDiet);
            b.classList.toggle("is-active", on);
            b.setAttribute("aria-pressed", String(on));
          });
        }
        const nutrParam = params.get("nutr");
        if (nutrParam) {
          nutrParam.split(",").forEach((p) => {
            const k = p.trim().toLowerCase();
            if (k) selectedNutrPresets.add(k);
          });
          nutrBtns.forEach((b) => {
            const on = selectedNutrPresets.has(b.dataset.saffronFilterNutrition);
            b.classList.toggle("is-active", on);
            b.setAttribute("aria-pressed", String(on));
          });
        }
      }
      const hasAvoidParam = Boolean(params && params.has("avoid"));
      const hasExclParam = Boolean(params && params.has("exclude"));
      const avoidSource = hasAvoidParam ? params.get("avoid").split(",") : saved.allergens;
      avoidSource.forEach((a) => {
        const k = foldText(a);
        if (k) avoidedAllergens.add(k);
      });
      syncAvoidButtons();
      if (exclInput) {
        exclInput.value = hasExclParam ? params.get("exclude") : (saved.foods || []).join(", ");
      }
    }

    function syncBasisDisplay(basis) {
      const isServing = basis === "serving";
      [minProteinInp, maxCarbsInp, minCarbsInp, maxCaloriesInp, maxFatInp, minFiberInp].forEach((el) => {
        if (!el) return;
        const unit = el.dataset.unit || (el === maxCaloriesInp ? "kcal" : "g");
        el.placeholder = unit + (isServing ? " / srv" : " / 100 g");
      });
      items.forEach((item) => {
        const chips = Array.from(item.el.querySelectorAll("[data-saffron-macro][data-val-100g]"));
        const has100g = chips.some((c) => Boolean(c.dataset.val100g));
        const show100g = !isServing && has100g;
        chips.forEach((chip) => {
          const valEl = chip.querySelector("[data-saffron-macro-val]");
          if (!valEl) return;
          const v = show100g
            ? (chip.dataset.val100g || chip.dataset.valServing || "")
            : (chip.dataset.valServing || chip.dataset.val100g || "");
          if (v) valEl.textContent = v;
        });
        const basisEl = item.el.querySelector("[data-saffron-macro-basis]");
        if (basisEl) basisEl.textContent = show100g ? "/100g" : "/srv";
        const kcalEl = item.el.querySelector("[data-saffron-meta-kcal]");
        if (kcalEl) {
          const k100 = kcalEl.dataset.kcal100g || "";
          const ksrv = kcalEl.dataset.kcalServing || "";
          if (!isServing && k100) kcalEl.textContent = k100 + " kcal/100g";
          else if (ksrv) kcalEl.textContent = ksrv + " kcal";
          else if (k100) kcalEl.textContent = k100 + " kcal/100g";
        }
      });
    }

    function apply(writeUrl, saveExcl) {
      const f = currentFilters();
      syncBasisDisplay(f.nutritionBasis);
      const sorted = sortRecipes(items, f.sort);
      const activeMacros = activeMacrosForFilters(f);
      let visibleCount = 0;

      sorted.forEach((item) => {
        const ok = matchesRecipe(item, f);
        item.el.hidden = !ok;
        if (ok) visibleCount += 1;
        item.el.querySelectorAll("[data-saffron-macro]").forEach((chip) => {
          chip.classList.toggle("is-highlight", activeMacros.has(chip.dataset.saffronMacro));
        });
        grid.appendChild(item.el);
      });

      if (countEl) {
        countEl.textContent = i18nMsg(
          "finder.showing_count",
          "Showing " + visibleCount + " of " + items.length + " recipes",
          { shown: visibleCount, total: items.length }
        );
      }
      if (exclStatusEl) {
        const foodCount = String(f.excludeFoods || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean).length;
        const activeExclCount = (f.excludeAllergens ? f.excludeAllergens.length : 0) + foodCount;
        if (activeExclCount > 0) {
          exclStatusEl.textContent = activeExclCount + " exclusion" + (activeExclCount === 1 ? "" : "s") + " active (saved)";
          exclStatusEl.hidden = false;
        } else {
          exclStatusEl.textContent = "";
          exclStatusEl.hidden = true;
        }
      }
      if (emptyEl) emptyEl.hidden = visibleCount > 0;
      if (resetBtn) resetBtn.hidden = !hasActiveFilters(f);

      const ingTokens = foldText(f.ingredient)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      pantryBtns.forEach((b) => {
        const chipVal = foldText(b.dataset.saffronPantryChip);
        b.classList.toggle("is-active", ingTokens.indexOf(chipVal) !== -1);
      });

      if (saveExcl) persistExclusions(f);
      if (writeUrl) syncUrl(f);
    }

    [qInput, ingInput, minProteinInp, maxCarbsInp, minCarbsInp, maxCaloriesInp, maxFatInp, minFiberInp].forEach((el) => {
      if (el) el.addEventListener("input", () => apply(true, false));
    });
    if (exclInput) {
      exclInput.addEventListener("input", () => apply(true, true));
    }
    [courseSel, timeSel, diffSel, cuisineSel, seasonSel, sortSel, nutrBasisSel].forEach((el) => {
      if (el) el.addEventListener("change", () => apply(true, false));
    });

    nutrBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = String(btn.dataset.saffronFilterNutrition || "").toLowerCase();
        if (!key) return;
        if (selectedNutrPresets.has(key)) selectedNutrPresets.delete(key);
        else selectedNutrPresets.add(key);
        const on = selectedNutrPresets.has(key);
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
        apply(true, false);
      });
    });

    dietBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.saffronFilterDiet;
        if (selectedDiets.has(key)) selectedDiets.delete(key);
        else selectedDiets.add(key);
        const on = selectedDiets.has(key);
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
        apply(true, false);
      });
    });

    avoidBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.saffronAvoidAllergen;
        if (!key) return;
        if (avoidedAllergens.has(key)) avoidedAllergens.delete(key);
        else avoidedAllergens.add(key);
        syncAvoidButtons();
        apply(true, true);
      });
    });

    pantryBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!ingInput) return;
        const chip = btn.dataset.saffronPantryChip || "";
        const cur = ingInput.value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const folded = cur.map(foldText);
        const idx = folded.indexOf(foldText(chip));
        if (idx !== -1) cur.splice(idx, 1);
        else cur.push(chip);
        ingInput.value = cur.join(", ");
        apply(true, false);
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (qInput) qInput.value = "";
        if (ingInput) ingInput.value = "";
        if (exclInput) exclInput.value = "";
        if (courseSel) courseSel.value = "";
        if (timeSel) timeSel.value = "";
        if (diffSel) diffSel.value = "";
        if (cuisineSel) cuisineSel.value = "";
        if (seasonSel) seasonSel.value = "";
        if (sortSel) sortSel.value = "default";
        if (nutrBasisSel) nutrBasisSel.value = "100g";
        [minProteinInp, maxCarbsInp, minCarbsInp, maxCaloriesInp, maxFatInp, minFiberInp].forEach((el) => {
          if (el) el.value = "";
        });
        selectedDiets.clear();
        selectedNutrPresets.clear();
        avoidedAllergens.clear();
        dietBtns.forEach((b) => {
          b.classList.remove("is-active");
          b.setAttribute("aria-pressed", "false");
        });
        nutrBtns.forEach((b) => {
          b.classList.remove("is-active");
          b.setAttribute("aria-pressed", "false");
        });
        syncAvoidButtons();
        apply(true, true);
      });
    }

    if (typeof window !== "undefined") {
      window.addEventListener("doxtr:exclusions-changed", (ev) => {
        const detail = (ev && ev.detail) || {};
        const nextAllergens = Array.isArray(detail.allergens) ? detail.allergens : [];
        const nextFoods = Array.isArray(detail.foods) ? detail.foods.join(", ") : "";
        const curKey = Array.from(avoidedAllergens).sort().join(",");
        const nextKey = nextAllergens.slice().sort().join(",");
        const curFoods = exclInput ? exclInput.value.trim() : "";
        if (curKey === nextKey && curFoods === nextFoods.trim()) return;
        avoidedAllergens.clear();
        nextAllergens.forEach((a) => avoidedAllergens.add(foldText(a)));
        syncAvoidButtons();
        if (exclInput && document.activeElement !== exclInput) exclInput.value = nextFoods;
        apply(false, false);
      });
    }

    restoreFromUrl();
    apply(false, false);
  }

  function initSubcategoryBar(barEl) {
    const scope = barEl.closest("[data-saffron-finder]") || document;
    const pills = Array.from(barEl.querySelectorAll("[data-saffron-subcat-pill]"));
    const sections = Array.from(scope.querySelectorAll("[data-saffron-subcat-section]"));
    if (!pills.length || !sections.length) return;

    function select(key, updateUrl) {
      const target = String(key || "all").trim().toLowerCase() || "all";
      const hasMatch =
        target === "all" ||
        sections.some((sec) => String(sec.dataset.saffronSubcatSection || "").toLowerCase() === target);
      const eff = hasMatch ? target : "all";
      pills.forEach((btn) => {
        const bKey = String(btn.dataset.saffronSubcatPill || "").toLowerCase();
        const active = bKey === eff;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      sections.forEach((sec) => {
        const sKey = String(sec.dataset.saffronSubcatSection || "").toLowerCase();
        sec.hidden = eff !== "all" && sKey !== eff;
      });
      if (updateUrl && typeof window !== "undefined" && window.history && window.history.replaceState) {
        try {
          const url = new URL(window.location.href);
          if (eff === "all") url.searchParams.delete("sub");
          else url.searchParams.set("sub", eff);
          window.history.replaceState(null, "", url.pathname + url.search + url.hash);
        } catch (_) {}
      }
    }

    pills.forEach((btn) => {
      btn.addEventListener("click", () => select(btn.dataset.saffronSubcatPill || "all", true));
    });

    if (typeof window !== "undefined") {
      try {
        const initial = new URLSearchParams(window.location.search).get("sub");
        if (initial) {
          select(initial, false);
          return;
        }
      } catch (_) {}
    }
    select("all", false);
  }

  function boot() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("[data-saffron-finder]").forEach(initFinder);
    document.querySelectorAll("[data-saffron-subcat-bar]").forEach(initSubcategoryBar);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  return { foldText, computeNutritionPresets, matchesRecipe, sortRecipes, initFinder, initSubcategoryBar, boot };
});
