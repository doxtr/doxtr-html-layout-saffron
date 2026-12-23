(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.DoxtrRecipeCalc = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const UNICODE_FRACS = {
    "¼": 0.25,
    "½": 0.5,
    "¾": 0.75,
    "⅓": 1 / 3,
    "⅔": 2 / 3,
    "⅕": 0.2,
    "⅖": 0.4,
    "⅗": 0.6,
    "⅘": 0.8,
    "⅙": 1 / 6,
    "⅚": 5 / 6,
    "⅛": 0.125,
    "⅜": 0.375,
    "⅝": 0.625,
    "⅞": 0.875,
  };

  const MASS_TO_G = {
    mg: 0.001,
    milligram: 0.001,
    milligrams: 0.001,
    g: 1,
    gram: 1,
    grams: 1,
    gramm: 1,
    kg: 1000,
    kilogram: 1000,
    kilograms: 1000,
    kilogramm: 1000,
    oz: 28.349523125,
    ounce: 28.349523125,
    ounces: 28.349523125,
    lb: 453.59237,
    lbs: 453.59237,
    pound: 453.59237,
    pounds: 453.59237,
  };

  const VOL_TO_ML = {
    ml: 1,
    milliliter: 1,
    milliliters: 1,
    millilitre: 1,
    cl: 10,
    dl: 100,
    l: 1000,
    liter: 1000,
    liters: 1000,
    litre: 1000,
    litres: 1000,
    tsp: 4.92892159375,
    teaspoon: 4.92892159375,
    teaspoons: 4.92892159375,
    tl: 5,
    tbsp: 14.78676478125,
    tablespoon: 14.78676478125,
    tablespoons: 14.78676478125,
    el: 15,
    "fl oz": 29.5735295625,
    floz: 29.5735295625,
    cup: 236.5882365,
    cups: 236.5882365,
    pt: 473.176473,
    pint: 473.176473,
    pints: 473.176473,
    qt: 946.352946,
    quart: 946.352946,
    quarts: 946.352946,
  };

  const CANON_MASS = {
    mg: "mg",
    milligram: "mg",
    milligrams: "mg",
    g: "g",
    gram: "g",
    grams: "g",
    gramm: "g",
    kg: "kg",
    kilogram: "kg",
    kilograms: "kg",
    kilogramm: "kg",
    oz: "oz",
    ounce: "oz",
    ounces: "oz",
    lb: "lb",
    lbs: "lb",
    pound: "lb",
    pounds: "lb",
  };

  const CANON_VOL = {
    ml: "ml",
    milliliter: "ml",
    milliliters: "ml",
    millilitre: "ml",
    cl: "cl",
    dl: "dl",
    l: "l",
    liter: "l",
    liters: "l",
    litre: "l",
    litres: "l",
    tsp: "tsp",
    teaspoon: "tsp",
    teaspoons: "tsp",
    tl: "TL",
    tbsp: "tbsp",
    tablespoon: "tbsp",
    tablespoons: "tbsp",
    el: "EL",
    "fl oz": "fl oz",
    floz: "fl oz",
    cup: "cup",
    cups: "cup",
    pt: "pt",
    pint: "pt",
    pints: "pt",
    qt: "qt",
    quart: "qt",
    quarts: "qt",
  };

  const UNICODE_KEYS = Object.keys(UNICODE_FRACS).join("");

  function canonicalUnit(raw) {
    const u = String(raw || "").trim().replace(/\.$/, "");
    if (!u) return { unit: "", dim: null };
    const low = u.toLowerCase().replace(/\s+/g, " ").replace(/^fl\. oz$/, "fl oz");
    if (Object.prototype.hasOwnProperty.call(CANON_MASS, low)) {
      return { unit: CANON_MASS[low], dim: "mass" };
    }
    if (Object.prototype.hasOwnProperty.call(CANON_VOL, low)) {
      return { unit: CANON_VOL[low], dim: "volume" };
    }
    return { unit: u, dim: "count" };
  }

  function convertUnit(value, fromUnit, toUnit) {
    const f = canonicalUnit(fromUnit);
    const t = canonicalUnit(toUnit);
    if (!f.unit || !t.unit || f.unit === t.unit) return value;
    if (f.dim !== t.dim) return null;
    if (f.dim === "mass") {
      return (value * MASS_TO_G[f.unit.toLowerCase()]) / MASS_TO_G[t.unit.toLowerCase()];
    }
    if (f.dim === "volume") {
      return (value * VOL_TO_ML[f.unit.toLowerCase()]) / VOL_TO_ML[t.unit.toLowerCase()];
    }
    return null;
  }

  function parseSingleNumber(atom) {
    const s = String(atom || "").trim();
    if (!s) return null;
    // Mixed unicode fraction e.g. "1½" or "1 ½"
    const mUniMix = s.match(new RegExp("^(\\d+)\\s*([" + UNICODE_KEYS + "])$"));
    if (mUniMix) return parseInt(mUniMix[1], 10) + UNICODE_FRACS[mUniMix[2]];
    if (s.length === 1 && Object.prototype.hasOwnProperty.call(UNICODE_FRACS, s)) {
      return UNICODE_FRACS[s];
    }
    // Mixed slash fraction e.g. "1 1/2"
    const mSlashMix = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
    if (mSlashMix) {
      const den = parseInt(mSlashMix[3], 10);
      return den ? parseInt(mSlashMix[1], 10) + parseInt(mSlashMix[2], 10) / den : null;
    }
    // Simple slash fraction e.g. "3/4"
    const mSlash = s.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (mSlash) {
      const den = parseInt(mSlash[2], 10);
      return den ? parseInt(mSlash[1], 10) / den : null;
    }
    // Decimal (, or .) or integer
    const norm = s.replace(",", ".");
    if (/^\d+(?:\.\d+)?$/.test(norm)) {
      const v = parseFloat(norm);
      return Number.isFinite(v) ? v : null;
    }
    return null;
  }

  function parseUserQuantity(raw, fallbackUnit) {
    const text = String(raw || "").trim();
    if (!text) return null;
    const usesComma = text.indexOf(",") !== -1 && text.indexOf(".") === -1;

    // Extract leading number/range atom and optional inline unit
    const atomPat =
      "(?:\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*[" +
      UNICODE_KEYS +
      "]|\\d+\\s*/\\s*\\d+|[" +
      UNICODE_KEYS +
      "]|\\d+[.,]\\d+|\\d+)";
    const re = new RegExp(
      "^\\s*(" +
        atomPat +
        ")(?:\\s*[-–—]\\s*(" +
        atomPat +
        "))?\\s*([A-Za-z.°]+(?:\\s+oz\\.?)?)?\\s*$",
      "i"
    );
    const m = text.match(re);
    if (!m) return null;
    const lo = parseSingleNumber(m[1]);
    if (lo === null || lo <= 0) return null;
    const hi = m[2] ? parseSingleNumber(m[2]) : null;
    const typedUnit = m[3] ? m[3].trim() : "";
    const effectiveUnit = typedUnit || fallbackUnit || "";
    const value = hi !== null && hi > 0 ? lo : lo;
    return {
      value,
      maxValue: hi,
      unit: effectiveUnit,
      typedUnit,
      usesComma,
      decimalSep: usesComma ? "," : text.indexOf(".") !== -1 ? "." : null,
    };
  }

  function formatCleanNumber(value, decimalSep) {
    if (!Number.isFinite(value)) return "";
    let rounded;
    if (Math.abs(value) >= 100) rounded = Math.round(value);
    else if (Math.abs(value) >= 10) rounded = Math.round(value * 10) / 10;
    else rounded = Math.round(value * 100) / 100;

    let str;
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) {
      str = String(Math.round(rounded));
    } else {
      str = rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    }
    return decimalSep === "," ? str.replace(".", ",") : str;
  }

  function formatFractionUS(value) {
    const whole = Math.floor(value + 1e-6);
    const frac = value - whole;
    const candidates = [
      [0, ""],
      [0.125, "⅛"],
      [0.25, "¼"],
      [1 / 3, "⅓"],
      [0.375, "⅜"],
      [0.5, "½"],
      [0.625, "⅝"],
      [2 / 3, "⅔"],
      [0.75, "¾"],
      [0.875, "⅞"],
      [1, ""],
    ];
    let best = candidates[0];
    let bestErr = Math.abs(frac - best[0]);
    for (let i = 1; i < candidates.length; i += 1) {
      const err = Math.abs(frac - candidates[i][0]);
      if (err < bestErr) {
        best = candidates[i];
        bestErr = err;
      }
    }
    if (bestErr <= 0.045) {
      if (best[0] === 1) return String(whole + 1);
      if (best[0] === 0) return String(whole);
      return whole > 0 ? whole + " " + best[1] : best[1];
    }
    return null;
  }

  function adaptDisplayValueAndUnit(val, maxVal, unit, mode, smartUnits) {
    const c = canonicalUnit(unit);
    let outVal = val;
    let outMax = maxVal;
    let outUnit = unit || "";

    if (mode === "metric" && c.dim === "mass") {
      const grams = val * MASS_TO_G[c.unit.toLowerCase()];
      const maxG = maxVal !== null ? maxVal * MASS_TO_G[c.unit.toLowerCase()] : null;
      if (smartUnits && grams >= 1000) {
        return { value: grams / 1000, maxValue: maxG !== null ? maxG / 1000 : null, unit: "kg", dim: "mass" };
      }
      return { value: grams, maxValue: maxG, unit: "g", dim: "mass" };
    }
    if (mode === "metric" && c.dim === "volume") {
      const ml = val * VOL_TO_ML[c.unit.toLowerCase()];
      const maxMl = maxVal !== null ? maxVal * VOL_TO_ML[c.unit.toLowerCase()] : null;
      if (smartUnits && ml >= 1000) {
        return { value: ml / 1000, maxValue: maxMl !== null ? maxMl / 1000 : null, unit: "l", dim: "volume" };
      }
      return { value: ml, maxValue: maxMl, unit: "ml", dim: "volume" };
    }
    if (mode === "us" && c.dim === "mass") {
      const oz = (val * MASS_TO_G[c.unit.toLowerCase()]) / MASS_TO_G.oz;
      const maxOz = maxVal !== null ? (maxVal * MASS_TO_G[c.unit.toLowerCase()]) / MASS_TO_G.oz : null;
      if (smartUnits && oz >= 16) {
        return { value: oz / 16, maxValue: maxOz !== null ? maxOz / 16 : null, unit: "lb", dim: "mass" };
      }
      return { value: oz, maxValue: maxOz, unit: "oz", dim: "mass" };
    }
    if (mode === "us" && c.dim === "volume") {
      const ml = val * VOL_TO_ML[c.unit.toLowerCase()];
      const maxMl = maxVal !== null ? maxVal * VOL_TO_ML[c.unit.toLowerCase()] : null;
      if (ml < 14.2) {
        return { value: ml / VOL_TO_ML.tsp, maxValue: maxMl !== null ? maxMl / VOL_TO_ML.tsp : null, unit: "tsp", dim: "volume" };
      }
      if (ml < 58) {
        return { value: ml / VOL_TO_ML.tbsp, maxValue: maxMl !== null ? maxMl / VOL_TO_ML.tbsp : null, unit: "tbsp", dim: "volume" };
      }
      return { value: ml / VOL_TO_ML.cup, maxValue: maxMl !== null ? maxMl / VOL_TO_ML.cup : null, unit: "cup", dim: "volume" };
    }

    // "original" mode with optional smart metric promotion/demotion
    if (smartUnits && c.dim === "mass") {
      if (c.unit === "g" && outVal >= 1000) {
        outVal /= 1000;
        if (outMax !== null) outMax /= 1000;
        outUnit = "kg";
      } else if (c.unit === "kg" && outVal > 0 && outVal < 1) {
        outVal *= 1000;
        if (outMax !== null) outMax *= 1000;
        outUnit = "g";
      }
    } else if (smartUnits && c.dim === "volume") {
      if (c.unit === "ml" && outVal >= 1000) {
        outVal /= 1000;
        if (outMax !== null) outMax /= 1000;
        outUnit = "l";
      } else if (c.unit === "l" && outVal > 0 && outVal < 1) {
        outVal *= 1000;
        if (outMax !== null) outMax *= 1000;
        outUnit = "ml";
      }
    }
    return { value: outVal, maxValue: outMax, unit: outUnit, dim: c.dim };
  }

  function formatDisplayQuantity(val, maxVal, unit, opts) {
    const o = opts || {};
    const mode = o.mode || "original";
    const smartUnits = o.smartUnits !== false;
    const decSep = o.decimalSep || ".";
    const adapted = adaptDisplayValueAndUnit(val, maxVal !== undefined ? maxVal : null, unit, mode, smartUnits);
    let numStr;
    if (mode === "us" && (adapted.unit === "cup" || adapted.unit === "tsp" || adapted.unit === "tbsp") && adapted.value < 10) {
      numStr = formatFractionUS(adapted.value) || formatCleanNumber(adapted.value, decSep);
      if (adapted.maxValue !== null) {
        const hiStr = formatFractionUS(adapted.maxValue) || formatCleanNumber(adapted.maxValue, decSep);
        numStr = numStr + "–" + hiStr;
      }
    } else {
      numStr = formatCleanNumber(adapted.value, decSep);
      if (adapted.maxValue !== null) {
        numStr = numStr + "–" + formatCleanNumber(adapted.maxValue, decSep);
      }
    }
    return { number: numStr, unit: adapted.unit, rawValue: adapted.value };
  }

  function computeScaleFromInput(rawInput, baseQty, baseUnit, shownUnit) {
    const parsed = parseUserQuantity(rawInput, shownUnit || baseUnit);
    if (!parsed || !(baseQty > 0)) return null;
    let targetInBase = parsed.value;
    const typedOrShown = parsed.typedUnit ? parsed.unit : (shownUnit || baseUnit);
    if (baseUnit && typedOrShown && canonicalUnit(typedOrShown).unit !== canonicalUnit(baseUnit).unit) {
      const converted = convertUnit(parsed.value, typedOrShown, baseUnit);
      if (converted === null) return null;
      targetInBase = converted;
    }
    const factor = targetInBase / baseQty;
    if (!Number.isFinite(factor) || factor <= 0) return null;
    return {
      factor,
      parsed,
      effectiveDisplay: targetInBase,
    };
  }

  // -------------------------------------------------------------------------
  // Browser DOM Controller
  // -------------------------------------------------------------------------
  function formatClock(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const pad = (n) => (n < 10 ? "0" + n : String(n));
    if (hrs > 0) return hrs + ":" + pad(mins) + ":" + pad(secs);
    return pad(mins) + ":" + pad(secs);
  }

  function initRecipeCard(card) {
    const baseServings = parseFloat(card.dataset.baseServings || "4") || 4;
    const yieldUnit = card.dataset.yieldUnit || "servings";
    const smartUnits = card.dataset.smartUnits !== "false";
    let decimalSep = card.dataset.decimalSep === "," ? "," : ".";
    let unitMode = card.dataset.unitSystem || "original";
    let scaleFactor = 1;
    let anchorInput = null;
    let anchorSummary = "";

    const servingsInput = card.querySelector("[data-saffron-servings-input]");
    const decBtn = card.querySelector("[data-saffron-servings-dec]");
    const incBtn = card.querySelector("[data-saffron-servings-inc]");
    const presetBtns = Array.from(card.querySelectorAll("[data-saffron-preset]"));
    const unitBtns = Array.from(card.querySelectorAll("[data-saffron-unit-mode]"));
    const statusBox = card.querySelector("[data-saffron-scale-status]");
    const statusText = card.querySelector("[data-saffron-scale-status-text]");
    const resetBtn = card.querySelector("[data-saffron-reset]");
    const cookBtn = card.querySelector("[data-saffron-cook-mode]");
    const copyBtn = card.querySelector("[data-saffron-copy-list]");
    const printBtn = card.querySelector("[data-saffron-print]");
    const qtyInputs = Array.from(card.querySelectorAll("[data-saffron-qty-input]"));
    const inlineQtys = Array.from(card.querySelectorAll("[data-saffron-inline-qty]"));
    const tempDisplay = card.querySelector("[data-saffron-temp-display]");
    const tempValue = card.querySelector("[data-saffron-temp-value]");

    let wakeLock = null;

    function syncTemp() {
      if (!tempDisplay || !tempValue) return;
      const c = tempDisplay.dataset.tempC;
      const f = tempDisplay.dataset.tempF;
      if (unitMode === "us" && f) {
        tempValue.textContent = f + " °F";
      } else if (c) {
        tempValue.textContent = unitMode === "original" && f ? c + " °C / " + f + " °F" : c + " °C";
      }
    }

    function renderAll(skipInput) {
      // Update servings
      if (servingsInput && servingsInput !== skipInput) {
        servingsInput.value = formatCleanNumber(baseServings * scaleFactor, decimalSep);
      }

      // Update ingredient inputs from immutable base values
      qtyInputs.forEach((inp) => {
        const baseVal = parseFloat(inp.dataset.baseQty || "0");
        const baseMaxRaw = inp.dataset.baseMax;
        const baseMax = baseMaxRaw !== undefined && baseMaxRaw !== "" ? parseFloat(baseMaxRaw) : null;
        const baseUnit = inp.dataset.baseUnit || "";
        const row = inp.closest("[data-saffron-ing-row]");
        const unitSpan = row ? row.querySelector("[data-saffron-qty-unit]") : null;
        const printSpan = row ? row.querySelector("[data-saffron-print-qty]") : null;
        const anchorTag = row ? row.querySelector("[data-saffron-anchor-tag]") : null;

        const disp = formatDisplayQuantity(baseVal * scaleFactor, baseMax !== null ? baseMax * scaleFactor : null, baseUnit, {
          mode: unitMode,
          smartUnits,
          decimalSep,
        });
        if (inp !== skipInput) {
          inp.value = disp.number;
        }
        inp.dataset.shownUnit = disp.unit;
        if (unitSpan) unitSpan.textContent = disp.unit;
        if (printSpan) printSpan.textContent = (disp.number + " " + disp.unit).trim();

        const isAnchor = anchorInput === inp;
        if (row) row.classList.toggle("is-anchor", isAnchor);
        if (anchorTag) anchorTag.hidden = !isAnchor;
      });

      // Update inline :qty: roles in steps
      inlineQtys.forEach((el) => {
        const baseVal = parseFloat(el.dataset.baseQty || "0");
        const baseMaxRaw = el.dataset.baseMax;
        const baseMax = baseMaxRaw !== undefined && baseMaxRaw !== "" ? parseFloat(baseMaxRaw) : null;
        const baseUnit = el.dataset.baseUnit || "";
        if (!(baseVal > 0)) return;
        const disp = formatDisplayQuantity(baseVal * scaleFactor, baseMax !== null ? baseMax * scaleFactor : null, baseUnit, {
          mode: unitMode,
          smartUnits,
          decimalSep,
        });
        el.textContent = (disp.number + " " + disp.unit).trim();
        el.classList.toggle("is-scaled", Math.abs(scaleFactor - 1) > 0.005 || unitMode !== "original");
      });

      // Update preset highlight
      presetBtns.forEach((btn) => {
        const p = parseFloat(btn.dataset.saffronPreset || "1");
        btn.classList.toggle("is-active", Math.abs(scaleFactor - p) < 0.01);
      });

      // Update unit switch highlight
      unitBtns.forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.saffronUnitMode === unitMode);
      });

      syncTemp();

      // Update status banner
      const isScaled = Math.abs(scaleFactor - 1) > 0.005;
      if (statusBox && statusText) {
        if (isScaled) {
          const multStr = "×" + formatCleanNumber(scaleFactor, decimalSep);
          statusText.textContent = anchorSummary
            ? "Scaled " + multStr + " · Driven by " + anchorSummary
            : "Scaled " + multStr + " (" + formatCleanNumber(baseServings * scaleFactor, decimalSep) + " " + yieldUnit + ")";
          statusBox.hidden = false;
        } else {
          statusBox.hidden = true;
        }
      }
      card.dataset.currentScale = String(scaleFactor);
      if (typeof CustomEvent === "function") {
        card.dispatchEvent(
          new CustomEvent("saffron:scaled", {
            detail: { scaleFactor, decimalSep, baseServings },
          })
        );
      }
    }

    function applyServingsChange(rawVal, skipEl) {
      const parsed = parseUserQuantity(rawVal, "");
      if (!parsed) return;
      if (parsed.decimalSep) decimalSep = parsed.decimalSep;
      scaleFactor = parsed.value / baseServings;
      anchorInput = null;
      anchorSummary = "";
      renderAll(skipEl);
    }

    function applyIngredientChange(inp, isCommit) {
      const baseQty = parseFloat(inp.dataset.baseQty || "0");
      const baseUnit = inp.dataset.baseUnit || "";
      const shownUnit = inp.dataset.shownUnit || baseUnit;
      const res = computeScaleFromInput(inp.value, baseQty, baseUnit, shownUnit);
      if (!res) return;
      if (res.parsed.decimalSep) decimalSep = res.parsed.decimalSep;
      scaleFactor = res.factor;
      anchorInput = inp;
      const ingName = inp.dataset.ingredientName || "ingredient";
      const disp = formatDisplayQuantity(baseQty * scaleFactor, null, baseUnit, {
        mode: unitMode,
        smartUnits,
        decimalSep,
      });
      anchorSummary = ingName + " (" + (disp.number + " " + disp.unit).trim() + ")";
      renderAll(isCommit ? null : inp);
    }

    // Bind servings input & steppers
    if (servingsInput) {
      servingsInput.addEventListener("input", () => applyServingsChange(servingsInput.value, servingsInput));
      servingsInput.addEventListener("change", () => applyServingsChange(servingsInput.value, null));
      servingsInput.addEventListener("blur", () => renderAll(null));
      servingsInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          applyServingsChange(servingsInput.value, null);
          servingsInput.blur();
        }
      });
    }
    if (decBtn) {
      decBtn.addEventListener("click", () => {
        const cur = baseServings * scaleFactor;
        const step = cur > 2 ? 1 : 0.5;
        const next = Math.max(0.5, Math.round((cur - step) * 2) / 2);
        scaleFactor = next / baseServings;
        anchorInput = null;
        anchorSummary = "";
        renderAll(null);
      });
    }
    if (incBtn) {
      incBtn.addEventListener("click", () => {
        const cur = baseServings * scaleFactor;
        const step = cur >= 1 ? 1 : 0.5;
        const next = Math.round((cur + step) * 2) / 2;
        scaleFactor = next / baseServings;
        anchorInput = null;
        anchorSummary = "";
        renderAll(null);
      });
    }

    // Bind presets
    presetBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        scaleFactor = parseFloat(btn.dataset.saffronPreset || "1") || 1;
        anchorInput = null;
        anchorSummary = "";
        renderAll(null);
      });
    });

    // Bind unit toggle
    unitBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        unitMode = btn.dataset.saffronUnitMode || "original";
        renderAll(null);
      });
    });

    // Bind Reset
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        scaleFactor = 1;
        anchorInput = null;
        anchorSummary = "";
        renderAll(null);
      });
    }

    // Bind EVERY ingredient input (any-field recalculation!)
    qtyInputs.forEach((inp) => {
      inp.addEventListener("focus", () => {
        setTimeout(() => inp.select && inp.select(), 0);
      });
      inp.addEventListener("input", () => applyIngredientChange(inp, false));
      inp.addEventListener("change", () => applyIngredientChange(inp, true));
      inp.addEventListener("blur", () => renderAll(null));
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          applyIngredientChange(inp, true);
          inp.blur();
        }
      });
    });

    // Checkoff boxes
    card.querySelectorAll("[data-saffron-ing-check]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const row = cb.closest("[data-saffron-ing-row]");
        if (row) row.classList.toggle("is-checked", cb.checked);
      });
    });

    // Step toggles
    card.querySelectorAll("[data-saffron-step-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const step = btn.closest("[data-saffron-step]");
        const done = btn.getAttribute("aria-pressed") !== "true";
        btn.setAttribute("aria-pressed", String(done));
        if (step) step.classList.toggle("is-done", done);
      });
    });

    // Interactive timers (delegate to persistent DoxtrKitchenTimers when loaded)
    card.querySelectorAll("[data-saffron-timer-seconds]").forEach((pill) => {
      const totalSecs = parseInt(pill.dataset.saffronTimerSeconds || "60", 10);
      const origLabel = pill.dataset.timerLabel || formatClock(totalSecs);
      const textEl = pill.querySelector(".saffron-timer-text") || pill;
      let remaining = totalSecs;
      let timerId = null;

      function stop() {
        if (timerId !== null) {
          clearInterval(timerId);
          timerId = null;
        }
        pill.classList.remove("is-running");
      }

      pill.addEventListener("click", () => {
        if (window.DoxtrKitchenTimers && typeof window.DoxtrKitchenTimers.toggleRecipePill === "function") {
          window.DoxtrKitchenTimers.toggleRecipePill(pill);
          return;
        }
        if (pill.classList.contains("is-finished")) {
          pill.classList.remove("is-finished");
          remaining = totalSecs;
          textEl.textContent = origLabel;
          return;
        }
        if (timerId !== null) {
          stop();
          return;
        }
        if (remaining <= 0) remaining = totalSecs;
        pill.classList.add("is-running");
        textEl.textContent = formatClock(remaining);
        timerId = setInterval(() => {
          remaining -= 1;
          if (remaining <= 0) {
            stop();
            pill.classList.add("is-finished");
            textEl.textContent = "Done!";
          } else {
            textEl.textContent = formatClock(remaining);
          }
        }, 1000);
      });

      pill.addEventListener("dblclick", (e) => {
        e.preventDefault();
        if (window.DoxtrKitchenTimers && typeof window.DoxtrKitchenTimers.resetRecipePill === "function") {
          window.DoxtrKitchenTimers.resetRecipePill(pill);
          return;
        }
        stop();
        pill.classList.remove("is-finished");
        remaining = totalSecs;
        textEl.textContent = origLabel;
      });
    });

    // Cook Mode
    if (cookBtn) {
      cookBtn.addEventListener("click", async () => {
        const active = !document.body.classList.contains("saffron-cook-mode");
        document.body.classList.toggle("saffron-cook-mode", active);
        cookBtn.setAttribute("aria-pressed", String(active));
        cookBtn.classList.toggle("is-active", active);
        if (active && navigator.wakeLock && navigator.wakeLock.request) {
          try {
            wakeLock = await navigator.wakeLock.request("screen");
          } catch (_) {}
        } else if (!active && wakeLock && wakeLock.release) {
          try {
            await wakeLock.release();
          } catch (_) {}
          wakeLock = null;
        }
      });
    }

    // Copy Scaled Shopping List
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        const lines = [card.dataset.recipeTitle + " (" + formatCleanNumber(baseServings * scaleFactor, decimalSep) + " " + yieldUnit + ")"];
        card.querySelectorAll("[data-saffron-ing-row]").forEach((row) => {
          const inp = row.querySelector("[data-saffron-qty-input]");
          const unitSpan = row.querySelector("[data-saffron-qty-unit]");
          const nameEl = row.querySelector(".saffron-ing-name");
          const staticEl = row.querySelector(".saffron-qty-field.is-static");
          const amt = inp ? (inp.value + " " + (unitSpan ? unitSpan.textContent : "")).trim() : (staticEl ? staticEl.textContent.trim() : "");
          const nm = nameEl ? nameEl.textContent.trim() : "";
          lines.push("- " + (amt ? amt + " " : "") + nm);
        });
        const text = lines.join("\n");
        try {
          await navigator.clipboard.writeText(text);
          const orig = copyBtn.textContent;
          copyBtn.textContent = "Copied!";
          setTimeout(() => {
            copyBtn.textContent = orig;
          }, 1800);
        } catch (_) {}
      });
    }

    // Print Recipe
    if (printBtn) {
      printBtn.addEventListener("click", () => {
        renderAll(null);
        window.print();
      });
    }

    renderAll(null);
  }

  function boot() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("[data-saffron-recipe]").forEach(initRecipeCard);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  return {
    canonicalUnit,
    convertUnit,
    parseSingleNumber,
    parseUserQuantity,
    formatCleanNumber,
    formatDisplayQuantity,
    computeScaleFromInput,
    initRecipeCard,
    boot,
  };
});
