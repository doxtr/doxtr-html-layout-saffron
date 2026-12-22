(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.DoxtrRecipeFinder = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const FOLD_MAP = {
    ß: "ss",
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
      .replace(/[ßøæœłđðþ]/g, (c) => FOLD_MAP[c] || c)
      .normalize("NFKD")
      .replace(/\p{Mn}+/gu, "")
      .trim();
  }

  function matchesRecipe(rec, filters) {
    const f = filters || {};
    const q = foldText(f.query);
    if (q) {
      const hay = foldText(
        [
          rec.title,
          rec.summary,
          rec.course,
          rec.cuisine,
          rec.season,
          (rec.diets || []).join(" "),
          (rec.tags || []).join(" "),
          (rec.ingredients || []).join(" "),
        ].join(" ")
      );
      const terms = q.split(/\s+/).filter(Boolean);
      for (let i = 0; i < terms.length; i += 1) {
        if (hay.indexOf(terms[i]) === -1) return false;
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

    if (f.course && foldText(rec.course) !== foldText(f.course)) return false;
    if (f.cuisine && foldText(rec.cuisine) !== foldText(f.cuisine)) return false;
    if (f.difficulty && foldText(rec.difficulty) !== foldText(f.difficulty)) return false;
    if (f.season && foldText(rec.season) !== foldText(f.season)) return false;

    if (f.diets && f.diets.length > 0) {
      const haveDiets = (rec.diets || []).map(foldText);
      for (let i = 0; i < f.diets.length; i += 1) {
        if (haveDiets.indexOf(foldText(f.diets[i])) === -1) return false;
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
        summary: (el.querySelector(".saffron-card-summary") || {}).textContent || "",
        course: el.dataset.course || "",
        cuisine: el.dataset.cuisine || "",
        difficulty: el.dataset.difficulty || "",
        season: el.dataset.season || "",
        diets: el.dataset.diets ? el.dataset.diets.split("|").filter(Boolean) : [],
        tags: el.dataset.tags ? el.dataset.tags.split("|").filter(Boolean) : [],
        ingredients: el.dataset.ingredients ? el.dataset.ingredients.split("|").filter(Boolean) : [],
        totalMin: tRaw !== undefined && tRaw !== "" ? parseFloat(tRaw) : NaN,
        date: el.dataset.date || "",
        rating: rRaw !== undefined && rRaw !== "" ? parseFloat(rRaw) : 0,
      };
    });

    const qInput = rootEl.querySelector("[data-saffron-finder-q]");
    const ingInput = rootEl.querySelector("[data-saffron-finder-ing]");
    const courseSel = rootEl.querySelector("[data-saffron-filter-course]");
    const timeSel = rootEl.querySelector("[data-saffron-filter-time]");
    const diffSel = rootEl.querySelector("[data-saffron-filter-difficulty]");
    const cuisineSel = rootEl.querySelector("[data-saffron-filter-cuisine]");
    const seasonSel = rootEl.querySelector("[data-saffron-filter-season]");
    const sortSel = rootEl.querySelector("[data-saffron-finder-sort]");
    const dietBtns = Array.from(rootEl.querySelectorAll("[data-saffron-filter-diet]"));
    const pantryBtns = Array.from(rootEl.querySelectorAll("[data-saffron-pantry-chip]"));
    const countEl = rootEl.querySelector("[data-saffron-finder-count]");
    const resetBtn = rootEl.querySelector("[data-saffron-finder-reset]");
    const emptyEl = rootEl.querySelector("[data-saffron-finder-empty]");

    const selectedDiets = new Set();

    function currentFilters() {
      return {
        query: qInput ? qInput.value : "",
        ingredient: ingInput ? ingInput.value : "",
        course: courseSel ? courseSel.value : "",
        maxTime: timeSel ? timeSel.value : "",
        difficulty: diffSel ? diffSel.value : "",
        cuisine: cuisineSel ? cuisineSel.value : "",
        season: seasonSel ? seasonSel.value : "",
        diets: Array.from(selectedDiets),
        sort: sortSel ? sortSel.value : "default",
      };
    }

    function hasActiveFilters(f) {
      return Boolean(
        f.query ||
          f.ingredient ||
          f.course ||
          f.maxTime ||
          f.difficulty ||
          f.cuisine ||
          f.season ||
          f.diets.length > 0 ||
          (f.sort && f.sort !== "default")
      );
    }

    function syncUrl(f) {
      if (typeof window === "undefined" || !window.history || !window.history.replaceState) return;
      try {
        const params = new URLSearchParams();
        if (f.query) params.set("q", f.query);
        if (f.ingredient) params.set("ing", f.ingredient);
        if (f.course) params.set("course", f.course);
        if (f.maxTime) params.set("time", f.maxTime);
        if (f.difficulty) params.set("level", f.difficulty);
        if (f.cuisine) params.set("cuisine", f.cuisine);
        if (f.season) params.set("season", f.season);
        if (f.diets.length) params.set("diet", f.diets.join(","));
        const qs = params.toString();
        const url = window.location.pathname + (qs ? "?" + qs : "") + window.location.hash;
        window.history.replaceState(null, "", url);
      } catch (_) {}
    }

    function restoreFromUrl() {
      if (typeof window === "undefined" || !window.location || !window.location.search) return;
      const params = new URLSearchParams(window.location.search);
      if (qInput && params.get("q")) qInput.value = params.get("q");
      if (ingInput && params.get("ing")) ingInput.value = params.get("ing");
      if (courseSel && params.get("course")) courseSel.value = params.get("course");
      if (timeSel && params.get("time")) timeSel.value = params.get("time");
      if (diffSel && params.get("level")) diffSel.value = params.get("level");
      if (cuisineSel && params.get("cuisine")) cuisineSel.value = params.get("cuisine");
      if (seasonSel && params.get("season")) seasonSel.value = params.get("season");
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
    }

    function apply(writeUrl) {
      const f = currentFilters();
      const sorted = sortRecipes(items, f.sort);
      let visibleCount = 0;

      sorted.forEach((item) => {
        const ok = matchesRecipe(item, f);
        item.el.hidden = !ok;
        if (ok) visibleCount += 1;
        grid.appendChild(item.el);
      });

      if (countEl) {
        countEl.textContent = "Showing " + visibleCount + " of " + items.length + " recipes";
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

      if (writeUrl) syncUrl(f);
    }

    [qInput, ingInput].forEach((el) => {
      if (el) el.addEventListener("input", () => apply(true));
    });
    [courseSel, timeSel, diffSel, cuisineSel, seasonSel, sortSel].forEach((el) => {
      if (el) el.addEventListener("change", () => apply(true));
    });

    dietBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.saffronFilterDiet;
        if (selectedDiets.has(key)) selectedDiets.delete(key);
        else selectedDiets.add(key);
        const on = selectedDiets.has(key);
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
        apply(true);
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
        apply(true);
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (qInput) qInput.value = "";
        if (ingInput) ingInput.value = "";
        if (courseSel) courseSel.value = "";
        if (timeSel) timeSel.value = "";
        if (diffSel) diffSel.value = "";
        if (cuisineSel) cuisineSel.value = "";
        if (seasonSel) seasonSel.value = "";
        if (sortSel) sortSel.value = "default";
        selectedDiets.clear();
        dietBtns.forEach((b) => {
          b.classList.remove("is-active");
          b.setAttribute("aria-pressed", "false");
        });
        apply(true);
      });
    }

    restoreFromUrl();
    apply(false);
  }

  function boot() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("[data-saffron-finder]").forEach(initFinder);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  return { foldText, matchesRecipe, sortRecipes, initFinder, boot };
});
