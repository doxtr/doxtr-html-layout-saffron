(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.DoxtrNutritionMix = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const MIX_STORAGE_KEY = "doxtr:saffron:mix:v1";

  function parseDecimal(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
    const text = String(raw || "").trim().replace(/\s*g$/i, "").replace(",", ".");
    if (!text) return null;
    const v = parseFloat(text);
    return Number.isFinite(v) ? v : null;
  }

  function formatNutrientNumber(value, unit, decSep) {
    if (!Number.isFinite(value)) return "";
    const lowUnit = String(unit || "").toLowerCase();
    let out;
    if ((lowUnit === "kcal" || lowUnit === "cal" || lowUnit === "kj") && Math.abs(value) >= 10) {
      out = String(Math.round(value));
    } else if (Math.abs(value) >= 100) {
      out = String(Math.round(value));
    } else if (Math.abs(value) >= 10) {
      const r = Math.round(value * 10) / 10;
      out = Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1).replace(/0+$/, "").replace(/\.$/, "");
    } else {
      let r = Math.round(value * 100) / 100;
      if (Math.abs(r) >= 1) r = Math.round(value * 10) / 10;
      out = Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    }
    return decSep === "," ? out.replace(".", ",") : out;
  }

  function formatNutrient(value, unit, decSep) {
    const n = formatNutrientNumber(value, unit, decSep);
    return unit ? (n + " " + unit).trim() : n;
  }

  /**
   * Combine weighted dish components (each with basis "total" or "per_100g")
   * and compute nutrients for both 100 g of the homogeneous mix and an arbitrary
   * eaten weight in grams (e.g., 500 g spaghetti + 375 g sauce -> 135 g eaten).
   */
  function computeMixProfile(components, eatenGrams, totalWeightOverride) {
    const map = new Map();
    const order = [];
    let sumWeightG = 0;

    (components || []).forEach((comp) => {
      if (!comp) return;
      const w = parseDecimal(comp.weightG);
      if (w === null || w <= 0) return;
      sumWeightG += w;
      const basis = comp.basis === "per_100g" ? "per_100g" : "total";
      const factor = basis === "per_100g" ? w / 100 : 1;
      (comp.nutrients || []).forEach((n) => {
        const val = parseDecimal(n.value);
        if (val === null) return;
        const label = String(n.label || "").trim();
        const key = label.toLowerCase();
        if (!key) return;
        if (!map.has(key)) {
          map.set(key, { label, unit: String(n.unit || "").trim(), total: 0 });
          order.push(key);
        }
        const bucket = map.get(key);
        bucket.total += val * factor;
        if (!bucket.unit && n.unit) bucket.unit = String(n.unit).trim();
      });
    });

    const overrideW = parseDecimal(totalWeightOverride);
    const totalWeightG = overrideW !== null && overrideW > 0 ? overrideW : sumWeightG;
    const eaten = Math.max(0, parseDecimal(eatenGrams) || 0);
    const ratio100 = totalWeightG > 0 ? 100 / totalWeightG : 0;
    const ratioEaten = totalWeightG > 0 ? eaten / totalWeightG : 0;

    const total = [];
    const per100g = [];
    const perPortion = [];
    order.forEach((key) => {
      const b = map.get(key);
      total.push({ label: b.label, unit: b.unit, value: b.total });
      per100g.push({ label: b.label, unit: b.unit, value: b.total * ratio100 });
      perPortion.push({ label: b.label, unit: b.unit, value: b.total * ratioEaten });
    });

    return {
      sumWeightG,
      totalWeightG,
      eatenGrams: eaten,
      batchPercent: totalWeightG > 0 ? Math.round(ratioEaten * 1000) / 10 : 0,
      total,
      per100g,
      perPortion,
    };
  }

  // -------------------------------------------------------------------------
  // Browser DOM Controller: In-Card Calculator + Cross-Recipe Mix Bowl Modal
  // -------------------------------------------------------------------------
  function safeLoadMix() {
    try {
      const raw = localStorage.getItem(MIX_STORAGE_KEY);
      if (!raw) return { eatenGrams: 135, items: [] };
      const parsed = JSON.parse(raw);
      return {
        eatenGrams: parseDecimal(parsed.eatenGrams) || 135,
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
    } catch (_) {
      return { eatenGrams: 135, items: [] };
    }
  }

  function safeSaveMix(state) {
    try {
      localStorage.setItem(MIX_STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function updateMixBadge() {
    const badge = document.querySelector("[data-saffron-mix-badge]");
    if (!badge) return;
    const state = safeLoadMix();
    badge.textContent = String(state.items.length);
    badge.hidden = state.items.length === 0;
  }

  function initNutritionCard(el) {
    const dataScript = el.querySelector("[data-saffron-nutrition-data]");
    if (!dataScript) return;
    let payload;
    try {
      payload = JSON.parse(dataScript.textContent || "{}");
    } catch (_) {
      return;
    }

    const decSep = el.dataset.decimalSep === "," ? "," : ".";
    const baseTotalW = Number(payload.totalWeightG) || 0;
    const baseServW = Number(payload.servingWeightG) || 0;
    const hasComponents = Array.isArray(payload.components) && payload.components.length > 0;
    const baseComponents = hasComponents
      ? payload.components.map((c) => ({
          name: c.name,
          weightG: Number(c.weight_g) || 0,
          basis: c.basis || "total",
          nutrients: (c.nutrients || []).map((n) => ({
            label: n.label,
            value: Number(n.value) || 0,
            unit: n.unit || "",
          })),
        }))
      : [
          {
            name: payload.recipeTitle || "Dish",
            weightG: baseTotalW,
            basis: "per_100g",
            nutrients: (payload.nutrientsPer100g || []).map((n) => ({
              label: n.label,
              value: Number(n.value) || 0,
              unit: n.unit || "",
            })),
          },
        ];

    let liveComponents = baseComponents.map((c) => Object.assign({}, c));
    let totalWeightOverride = null;
    const eatenInput = el.querySelector("[data-saffron-nutr-eaten]");
    const totalInput = el.querySelector("[data-saffron-nutr-total-weight]");
    const compInputs = Array.from(el.querySelectorAll("[data-saffron-comp-weight]"));
    const badgeEl = el.querySelector("[data-saffron-nutr-badge]");
    const pctEl = el.querySelector("[data-saffron-nutr-pct]");
    const addMixBtn = el.querySelector("[data-saffron-add-to-mix]");

    function activeProfile() {
      const eaten = eatenInput ? parseDecimal(eatenInput.value) || 0 : 100;
      return computeMixProfile(liveComponents, eaten, totalWeightOverride);
    }

    function render(skipEl) {
      const prof = activeProfile();
      if (totalInput && totalInput !== skipEl && prof.totalWeightG > 0) {
        totalInput.value = formatNutrientNumber(prof.totalWeightG, "g", decSep);
      }
      if (badgeEl && prof.totalWeightG > 0) {
        const est = payload.isEstimated && !hasComponents ? "est. " : "";
        badgeEl.textContent = est + formatNutrientNumber(prof.totalWeightG, "g", decSep) + " g mixed";
      }
      if (pctEl && prof.totalWeightG > 0) {
        pctEl.textContent =
          formatNutrientNumber(prof.batchPercent, "%", decSep) +
          "% of " +
          formatNutrientNumber(prof.totalWeightG, "g", decSep) +
          " g";
      }
      const p100Map = new Map();
      prof.per100g.forEach((n) => p100Map.set(n.label.toLowerCase(), n));
      const pPortMap = new Map();
      prof.perPortion.forEach((n) => pPortMap.set(n.label.toLowerCase(), n));

      el.querySelectorAll("[data-saffron-nutr-card]").forEach((card) => {
        const key = String(card.dataset.nutrLabel || "").toLowerCase();
        const valEl = card.querySelector("[data-saffron-nutr-val]");
        const p100El = card.querySelector("[data-saffron-nutr-per100]");
        const pVal = pPortMap.get(key);
        const r100 = p100Map.get(key);
        if (valEl && pVal) valEl.textContent = formatNutrient(pVal.value, pVal.unit, decSep);
        if (p100El && r100) p100El.textContent = "Per 100 g: " + formatNutrient(r100.value, r100.unit, decSep);
      });
    }

    if (eatenInput) {
      eatenInput.addEventListener("input", () => render(eatenInput));
      eatenInput.addEventListener("change", () => render(null));
    }
    if (totalInput) {
      totalInput.addEventListener("input", () => {
        const v = parseDecimal(totalInput.value);
        totalWeightOverride = v !== null && v > 0 ? v : null;
        render(totalInput);
      });
      totalInput.addEventListener("change", () => render(null));
    }
    compInputs.forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = parseInt(inp.dataset.compIndex || "0", 10);
        const newW = parseDecimal(inp.value);
        const baseC = baseComponents[idx];
        if (!baseC || newW === null || newW <= 0) return;
        const ratio = baseC.weightG > 0 ? newW / baseC.weightG : 1;
        liveComponents[idx] = {
          name: baseC.name,
          weightG: newW,
          basis: baseC.basis,
          nutrients: baseC.nutrients.map((n) => ({
            label: n.label,
            value: baseC.basis === "total" ? n.value * ratio : n.value,
            unit: n.unit,
          })),
        };
        totalWeightOverride = null;
        render(inp);
      });
    });

    el.querySelectorAll("[data-saffron-nutr-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = btn.dataset.saffronNutrPreset;
        const prof = activeProfile();
        if (!eatenInput) return;
        if (p === "100") eatenInput.value = "100";
        else if (p === "serving" && baseServW > 0) eatenInput.value = formatNutrientNumber(baseServW, "g", decSep);
        else if (p === "batch" && prof.totalWeightG > 0) eatenInput.value = formatNutrientNumber(prof.totalWeightG, "g", decSep);
        render(null);
      });
    });

    // React when user scales the recipe card itself (saffron:scaled event)
    const recipeCard = el.closest("[data-saffron-recipe]");
    if (recipeCard) {
      recipeCard.addEventListener("saffron:scaled", (ev) => {
        const factor = (ev.detail && ev.detail.scaleFactor) || 1;
        liveComponents = baseComponents.map((baseC) => ({
          name: baseC.name,
          weightG: baseC.weightG * factor,
          basis: baseC.basis,
          nutrients: baseC.nutrients.map((n) => ({
            label: n.label,
            value: baseC.basis === "total" ? n.value * factor : n.value,
            unit: n.unit,
          })),
        }));
        totalWeightOverride = null;
        compInputs.forEach((inp) => {
          const idx = parseInt(inp.dataset.compIndex || "0", 10);
          if (liveComponents[idx]) {
            inp.value = formatNutrientNumber(liveComponents[idx].weightG, "g", decSep);
          }
        });
        render(null);
      });
    }

    if (addMixBtn) {
      addMixBtn.addEventListener("click", () => {
        const prof = activeProfile();
        const state = safeLoadMix();
        state.items.push({
          id: "dish-" + Date.now(),
          name: payload.recipeTitle || "Recipe Dish",
          weightG: Math.round(prof.totalWeightG * 10) / 10,
          basis: "per_100g",
          nutrients: prof.per100g.map((n) => ({ label: n.label, value: Math.round(n.value * 100) / 100, unit: n.unit })),
        });
        safeSaveMix(state);
        updateMixBadge();
        openMixModal();
      });
    }

    render(null);
  }

  function renderMixModal() {
    const dialog = document.getElementById("doxtr-mix-modal");
    if (!dialog) return;
    const state = safeLoadMix();
    const eatenInp = dialog.querySelector("[data-saffron-mix-eaten]");
    const listEl = dialog.querySelector("[data-saffron-mix-items]");
    const resultsEl = dialog.querySelector("[data-saffron-mix-results]");
    const summaryEl = dialog.querySelector("[data-saffron-mix-summary]");
    const recipeSel = dialog.querySelector("[data-saffron-mix-recipe-select]");

    if (recipeSel && recipeSel.options.length <= 1) {
      const idxData = (window.__DOXTR_RECIPES_INDEX__ && window.__DOXTR_RECIPES_INDEX__.recipes) || [];
      idxData.forEach((rec) => {
        const prof = rec.nutrition_profile;
        if (!prof || !prof.nutrients_per_100g || !prof.nutrients_per_100g.length) return;
        const opt = document.createElement("option");
        opt.value = rec.id;
        opt.textContent = rec.title + (prof.total_weight_g ? " (" + Math.round(prof.total_weight_g) + " g)" : "");
        recipeSel.appendChild(opt);
      });
    }

    if (eatenInp && document.activeElement !== eatenInp) {
      eatenInp.value = String(state.eatenGrams);
    }

    if (listEl) {
      listEl.innerHTML = "";
      if (!state.items.length) {
        listEl.innerHTML = '<p class="saffron-dock-empty">No components yet. Add a recipe from above, add a custom component, or load the Spaghetti Bolognese demo (500 g + 375 g).</p>';
      } else {
        state.items.forEach((item, idx) => {
          const row = document.createElement("div");
          row.className = "saffron-mix-row";

          const nm = document.createElement("span");
          nm.className = "saffron-mix-row-name";
          const nutrPreview = (item.nutrients || [])
            .map((n) => formatNutrient(n.value, n.unit, "."))
            .join(" · ");
          nm.innerHTML =
            "<strong>" +
            escapeHtml(item.name) +
            "</strong> <small>(" +
            (item.basis === "per_100g" ? "per 100 g" : "whole batch") +
            (nutrPreview ? ": " + escapeHtml(nutrPreview) : "") +
            ")</small>";
          row.appendChild(nm);

          const wWrap = document.createElement("span");
          wWrap.className = "saffron-comp-input-wrap";
          const wInp = document.createElement("input");
          wInp.type = "text";
          wInp.inputMode = "decimal";
          wInp.className = "saffron-nutr-input";
          wInp.value = String(item.weightG);
          wInp.setAttribute("aria-label", "Weight for " + item.name);
          wInp.addEventListener("input", () => {
            const v = parseDecimal(wInp.value);
            if (v !== null && v > 0) {
              const s = safeLoadMix();
              if (s.items[idx]) {
                s.items[idx].weightG = v;
                safeSaveMix(s);
                renderMixResultsOnly(dialog, s);
              }
            }
          });
          wWrap.appendChild(wInp);
          const u = document.createElement("span");
          u.className = "saffron-nutr-unit";
          u.textContent = "g";
          wWrap.appendChild(u);
          row.appendChild(wWrap);

          const rm = document.createElement("button");
          rm.type = "button";
          rm.className = "saffron-dock-btn is-dismiss";
          rm.textContent = "×";
          rm.addEventListener("click", () => {
            const s = safeLoadMix();
            s.items.splice(idx, 1);
            safeSaveMix(s);
            updateMixBadge();
            renderMixModal();
          });
          row.appendChild(rm);
          listEl.appendChild(row);
        });
      }
    }

    renderMixResultsOnly(dialog, state, summaryEl, resultsEl);
  }

  function renderMixResultsOnly(dialog, state, summaryElOpt, resultsElOpt) {
    const summaryEl = summaryElOpt || dialog.querySelector("[data-saffron-mix-summary]");
    const resultsEl = resultsElOpt || dialog.querySelector("[data-saffron-mix-results]");
    const prof = computeMixProfile(state.items, state.eatenGrams);
    if (summaryEl) {
      summaryEl.textContent =
        prof.totalWeightG > 0
          ? "Mixed total: " +
            formatNutrientNumber(prof.totalWeightG, "g", ".") +
            " g · Eating " +
            formatNutrientNumber(prof.eatenGrams, "g", ".") +
            " g (" +
            formatNutrientNumber(prof.batchPercent, "%", ".") +
            "%)"
          : "Add components to calculate mixed nutrients.";
    }
    if (!resultsEl) return;
    resultsEl.innerHTML = "";
    prof.perPortion.forEach((p, i) => {
      const r100 = prof.per100g[i];
      const card = document.createElement("div");
      card.className = "saffron-nutr-item";
      card.innerHTML =
        '<span class="saffron-nutr-val">' +
        escapeHtml(formatNutrient(p.value, p.unit, ".")) +
        "</span>" +
        '<span class="saffron-nutr-lbl">' +
        escapeHtml(p.label) +
        "</span>" +
        '<span class="saffron-nutr-per100">Per 100 g: ' +
        escapeHtml(formatNutrient(r100.value, r100.unit, ".")) +
        "</span>";
      resultsEl.appendChild(card);
    });
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function openMixModal() {
    const dialog = document.getElementById("doxtr-mix-modal");
    if (!dialog) return;
    renderMixModal();
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function bindMixModal() {
    const openBtn = document.querySelector("[data-saffron-open-mix]");
    const dialog = document.getElementById("doxtr-mix-modal");
    if (openBtn) openBtn.addEventListener("click", openMixModal);
    if (!dialog) return;
    const closeBtn = dialog.querySelector("[data-saffron-mix-close]");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
      });
    }
    const eatenInp = dialog.querySelector("[data-saffron-mix-eaten]");
    if (eatenInp) {
      eatenInp.addEventListener("input", () => {
        const v = parseDecimal(eatenInp.value);
        if (v !== null && v >= 0) {
          const s = safeLoadMix();
          s.eatenGrams = v;
          safeSaveMix(s);
          renderMixResultsOnly(dialog, s);
        }
      });
    }
    const addRecBtn = dialog.querySelector("[data-saffron-mix-add-recipe]");
    const recipeSel = dialog.querySelector("[data-saffron-mix-recipe-select]");
    if (addRecBtn && recipeSel) {
      addRecBtn.addEventListener("click", () => {
        const rid = recipeSel.value;
        const idxData = (window.__DOXTR_RECIPES_INDEX__ && window.__DOXTR_RECIPES_INDEX__.recipes) || [];
        const rec = idxData.find((r) => r.id === rid);
        if (!rec || !rec.nutrition_profile) return;
        const prof = rec.nutrition_profile;
        const s = safeLoadMix();
        s.items.push({
          id: "rec-" + Date.now(),
          name: rec.title,
          weightG: Math.round((prof.total_weight_g || 100) * 10) / 10,
          basis: "per_100g",
          nutrients: (prof.nutrients_per_100g || []).map((n) => ({
            label: n.label,
            value: Number(n.value) || 0,
            unit: n.unit || "",
          })),
        });
        safeSaveMix(s);
        updateMixBadge();
        renderMixModal();
      });
    }
    const demoBtn = dialog.querySelector("[data-saffron-mix-demo]");
    if (demoBtn) {
      demoBtn.addEventListener("click", () => {
        const s = {
          eatenGrams: 135,
          items: [
            {
              id: "demo-pasta",
              name: "Cooked Spaghetti",
              weightG: 500,
              basis: "total",
              nutrients: [
                { label: "Calories", value: 790, unit: "kcal" },
                { label: "Protein", value: 29, unit: "g" },
                { label: "Carbs", value: 155, unit: "g" },
                { label: "Fat", value: 4.5, unit: "g" },
              ],
            },
            {
              id: "demo-sauce",
              name: "Bolognese Sauce",
              weightG: 375,
              basis: "total",
              nutrients: [
                { label: "Calories", value: 540, unit: "kcal" },
                { label: "Protein", value: 36, unit: "g" },
                { label: "Carbs", value: 21, unit: "g" },
                { label: "Fat", value: 34, unit: "g" },
              ],
            },
          ],
        };
        safeSaveMix(s);
        updateMixBadge();
        renderMixModal();
      });
    }
    const clearBtn = dialog.querySelector("[data-saffron-mix-clear]");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        safeSaveMix({ eatenGrams: 100, items: [] });
        updateMixBadge();
        renderMixModal();
      });
    }
    const customForm = dialog.querySelector("[data-saffron-mix-custom-form]");
    if (customForm) {
      customForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const getVal = (sel) => (customForm.querySelector(sel) || {}).value || "";
        const name = getVal("[data-saffron-mix-c-name]").trim() || "Custom Component";
        const weightG = parseDecimal(getVal("[data-saffron-mix-c-weight]")) || 0;
        if (weightG <= 0) return;
        const basis = getVal("[data-saffron-mix-c-basis]") === "per_100g" ? "per_100g" : "total";
        const nutrients = [];
        [
          ["Calories", "kcal", "[data-saffron-mix-c-kcal]"],
          ["Protein", "g", "[data-saffron-mix-c-protein]"],
          ["Carbs", "g", "[data-saffron-mix-c-carbs]"],
          ["Fat", "g", "[data-saffron-mix-c-fat]"],
        ].forEach(([lbl, unit, sel]) => {
          const v = parseDecimal(getVal(sel));
          if (v !== null) nutrients.push({ label: lbl, value: v, unit });
        });
        if (!nutrients.length) return;
        const s = safeLoadMix();
        s.items.push({ id: "custom-" + Date.now(), name, weightG, basis, nutrients });
        safeSaveMix(s);
        updateMixBadge();
        customForm.reset();
        renderMixModal();
      });
    }
  }

  function boot() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("[data-saffron-nutrition]").forEach(initNutritionCard);
    updateMixBadge();
    bindMixModal();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  return {
    MIX_STORAGE_KEY,
    parseDecimal,
    formatNutrientNumber,
    formatNutrient,
    computeMixProfile,
    initNutritionCard,
    openMixModal,
    boot,
  };
});
