"""Tests for ``doxtr_html_layout_saffron`` + Node.js unit tests for calculator & finder."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from sphinx.application import Sphinx

import doxtr_html_layout_saffron as html_saffron
from doxtr_theme_core import get_layout


def test_html_layout_saffron_registered() -> None:
    reg = get_layout("html", "saffron")
    assert reg is not None
    assert reg.extension_name == "doxtr_html_layout_saffron"
    assert reg.html_theme_name == "doxtr_saffron"


def test_html_layout_standalone_and_foreign_brand_isolation(tmp_path: Path) -> None:
    # Standalone without doxtr_theme_saffron
    src1 = tmp_path / "src_standalone"
    out1 = tmp_path / "out_standalone"
    src1.mkdir()
    (src1 / "conf.py").write_text(
        """
project = "My Family Recipes"
author = "Home Cook"
extensions = ["doxtr_html_layout_saffron"]
html_theme = "doxtr_saffron"
""",
        encoding="utf-8",
    )
    (src1 / "index.rst").write_text("My Family Recipes\n=================\n\nWelcome.\n", encoding="utf-8")
    Sphinx(src1, src1, out1, tmp_path / "dt1", buildername="html").build(force_all=True)
    idx1 = (out1 / "index.html").read_text(encoding="utf-8")
    assert "My Family Recipes" in idx1
    assert "doxtr-announcement" not in idx1
    assert (out1 / "_static" / "doxtr-saffron.css").is_file()
    assert (out1 / "_static" / "doxtr-recipe-calc.js").is_file()
    assert (out1 / "_static" / "doxtr-kitchen-timers.js").is_file()
    assert (out1 / "_static" / "doxtr-nutrition-mix.js").is_file()
    assert (out1 / "_static" / "doxtr-recipe-finder.js").is_file()
    assert (out1 / "_static" / "doxtr-recipes-index.json").is_file()
    assert (out1 / "doxtr-saffron-sw.js").is_file()
    assert "data-saffron-timer-sound-toggle" in idx1
    assert "data-saffron-timer-tone" in idx1
    assert "data-saffron-timer-sound-test" in idx1
    assert "data-saffron-timer-stop-alarm" in idx1

    # Announcement banner override must work
    out1b = tmp_path / "out_banner"
    Sphinx(
        src1,
        src1,
        out1b,
        tmp_path / "dt1b",
        buildername="html",
        confoverrides={"html_theme_options": {"announcement_banner": "Seasonal Autumn Issue"}},
    ).build(force_all=True)
    assert "Seasonal Autumn Issue" in (out1b / "index.html").read_text(encoding="utf-8")

    # Foreign brand isolation (Solarized must NOT be clobbered)
    pytest.importorskip("doxtr_theme_solarized")
    src2 = tmp_path / "src_solarized"
    out2 = tmp_path / "out_solarized"
    src2.mkdir()
    (src2 / "conf.py").write_text(
        """
project = "Solarized Kitchen"
extensions = ["doxtr_theme_solarized", "doxtr_html_layout_saffron"]
html_theme = "doxtr_saffron"
""",
        encoding="utf-8",
    )
    (src2 / "index.rst").write_text("Solarized Kitchen\n=================\n\nContent.\n", encoding="utf-8")
    Sphinx(src2, src2, out2, tmp_path / "dt2", buildername="html").build(force_all=True)
    idx2 = (out2 / "index.html").read_text(encoding="utf-8")
    assert 'data-doxtr-brand="solarized"' in idx2


def test_html_css_tokens_contract() -> None:
    pkg_dir = Path(html_saffron.__file__).resolve().parent
    css = (pkg_dir / "static" / "doxtr-saffron.css").read_text(encoding="utf-8")
    assert "--dd-font-sans" in css
    assert "--dd-font-body" not in css
    assert "@layer theme" in css
    assert "@media print" in css


def test_html_saffron_full_recipe_index_and_fonts(tmp_path: Path) -> None:
    pytest.importorskip("doxtr_theme_saffron")
    src = tmp_path / "src_full"
    out = tmp_path / "out_full"
    src.mkdir()
    (src / "conf.py").write_text(
        """
project = "Saffron Cookbook"
author = "Test Chef"
extensions = ["doxtr_theme_saffron"]
""",
        encoding="utf-8",
    )
    (src / "index.rst").write_text(
        """
Saffron Cookbook
================

.. recipe-index::

.. toctree::
   shakshuka
""",
        encoding="utf-8",
    )
    (src / "shakshuka.rst").write_text(
        """
Shakshuka
=========

.. recipe:: Baked Shakshuka
   :servings: 2 portions
   :total: 25 min
   :course: Breakfast
   :diet: vegetarian, gluten-free

   .. ingredients::
      4 | eggs
      400 g | crushed tomatoes
      100 g | feta

   .. steps::
      Simmer tomatoes for :timer:`10 min`, crack eggs, bake :timer:`8 min`.
""",
        encoding="utf-8",
    )
    Sphinx(src, src, out, tmp_path / "dt_full", buildername="html").build(force_all=True)
    payload = json.loads((out / "_static" / "doxtr-recipes-index.json").read_text(encoding="utf-8"))
    assert payload["count"] == 1
    assert payload["recipes"][0]["title"] == "Baked Shakshuka"
    tokens_css = (out / "_static" / "doxtr-tokens.css").read_text(encoding="utf-8")
    assert "@font-face" in tokens_css
    assert "CrimsonText-Regular.ttf" in tokens_css
    assert "Lato-Regular.ttf" in tokens_css
    assert "IBMPlexMono-Regular.ttf" in tokens_css


def test_js_recipe_calc_and_finder_via_node() -> None:
    static_dir = Path(html_saffron.__file__).resolve().parent / "static"
    calc_js = str(static_dir / "doxtr-recipe-calc.js")
    finder_js = str(static_dir / "doxtr-recipe-finder.js")

    script = f"""
const assert = require("assert");
const calc = require({json.dumps(calc_js)});
const finder = require({json.dumps(finder_js)});

// Parsing: European comma, dot, fraction, unicode, attached units
assert.strictEqual(calc.parseUserQuantity("1,5", "kg").value, 1.5);
assert.strictEqual(calc.parseUserQuantity("1,5", "kg").decimalSep, ",");
assert.strictEqual(calc.parseUserQuantity("750 g", "kg").typedUnit, "g");
assert.strictEqual(calc.parseUserQuantity("750g", "kg").value, 750);
assert.strictEqual(calc.parseUserQuantity("1 1/2", "cup").value, 1.5);
assert.strictEqual(calc.parseUserQuantity("¾", "cup").value, 0.75);
assert.strictEqual(calc.parseUserQuantity("2–3", "cloves").maxValue, 3);
assert.strictEqual(calc.parseUserQuantity("0", "g"), null);
assert.strictEqual(calc.parseUserQuantity("", "g"), null);

// Scale 1 kg flour -> 1,5 kg (comma decimal)
const s1 = calc.computeScaleFromInput("1,5", 1, "kg", "kg");
assert(Math.abs(s1.factor - 1.5) < 1e-9);
const w1 = calc.formatDisplayQuantity(680 * s1.factor, null, "ml", {{ mode: "original", smartUnits: true, decimalSep: "," }});
assert.strictEqual(w1.number, "1,02");
assert.strictEqual(w1.unit, "l");

// Cross-unit input: 750 g typed into 1 kg flour field
const s2 = calc.computeScaleFromInput("750 g", 1, "kg", "kg");
assert(Math.abs(s2.factor - 0.75) < 1e-9);
const f2 = calc.formatDisplayQuantity(1 * s2.factor, null, "kg", {{ mode: "original", smartUnits: true, decimalSep: "." }});
assert.strictEqual(f2.number, "750");
assert.strictEqual(f2.unit, "g");

// Limited resource: 3 eggs -> 2 eggs
const s3 = calc.computeScaleFromInput("2", 3, "", "");
assert(Math.abs(s3.factor - 2/3) < 1e-9);

// Metric -> US conversion
const usFlour = calc.formatDisplayQuantity(1000, null, "g", {{ mode: "us", smartUnits: true, decimalSep: "." }});
assert.strictEqual(usFlour.unit, "lb");
const usWater = calc.formatDisplayQuantity(236.588, null, "ml", {{ mode: "us", smartUnits: true, decimalSep: "." }});
assert.strictEqual(usWater.unit, "cup");
assert.strictEqual(usWater.number, "1");

// Finder filtering & diacritic folding
const recipes = [
  {{ order: 0, title: "Crème Brûlée", course: "Dessert", cuisine: "French", diets: ["vegetarian", "gluten-free"], ingredients: ["cream", "sugar", "eggs"], totalMin: 50, rating: 4.9 }},
  {{ order: 1, title: "Risotto alla Milanese", course: "Mains", cuisine: "Italian", diets: ["gluten-free"], ingredients: ["carnaroli rice", "saffron", "stock"], totalMin: 35, rating: 5.0 }},
  {{ order: 2, title: "Vegan Miso Bowl", course: "Mains", cuisine: "Japanese", diets: ["vegan", "dairy-free"], ingredients: ["eggplant", "miso", "tofu"], totalMin: 25, rating: 4.7 }},
];
assert.strictEqual(finder.matchesRecipe(recipes[0], {{ query: "creme brulee" }}), true);
assert.strictEqual(finder.matchesRecipe(recipes[1], {{ ingredient: "saffron" }}), true);
assert.strictEqual(finder.matchesRecipe(recipes[1], {{ ingredient: "miso" }}), false);
assert.strictEqual(finder.matchesRecipe(recipes[2], {{ diets: ["vegan"], maxTime: "30" }}), true);
assert.strictEqual(finder.matchesRecipe(recipes[0], {{ maxTime: "30" }}), false);
const byTime = finder.sortRecipes(recipes, "time");
assert.strictEqual(byTime[0].title, "Vegan Miso Bowl");
console.log("JS_UNIT_TESTS_OK");
"""
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    assert "JS_UNIT_TESTS_OK" in proc.stdout


def test_js_timers_and_nutrition_mix_via_node() -> None:
    static_dir = Path(html_saffron.__file__).resolve().parent / "static"
    timers_js = str(static_dir / "doxtr-kitchen-timers.js")
    mix_js = str(static_dir / "doxtr-nutrition-mix.js")

    script = f"""
const assert = require("assert");
const timers = require({json.dumps(timers_js)});
const mix = require({json.dumps(mix_js)});

// Multi-recipe persistent timers + wall-clock expiry catch-up + .ics VALARM
const now = 1700000000000;
let list = [];
list = timers.upsertTimer(list, {{ id: "sourdough::0", recipeId: "sourdough", recipeTitle: "Country Sourdough", label: "45 min", totalSeconds: 2700, remainingSeconds: 2700, endAtMs: now + 2700000, state: "running" }}, now);
list = timers.upsertTimer(list, {{ id: "bolognese::1", recipeId: "bolognese", recipeTitle: "Spaghetti Bolognese", label: "9 min", totalSeconds: 540, remainingSeconds: 540, endAtMs: now + 540000, state: "running" }}, now);
assert.strictEqual(list.length, 2);

const recMid = timers.reconcileTimers(list, now + 60000);
assert.strictEqual(recMid.newlyFinished.length, 0);
assert.strictEqual(recMid.timers[1].remainingSeconds, 480);

const recEnd = timers.reconcileTimers(list, now + 600000);
assert.strictEqual(recEnd.newlyFinished.length, 1);
assert.strictEqual(recEnd.newlyFinished[0].id, "bolognese::1");
assert.strictEqual(recEnd.timers[1].state, "finished");
assert.strictEqual(recEnd.timers[0].state, "running");

const ics = timers.buildTimerIcs(list[1], now);
assert(ics.includes("BEGIN:VCALENDAR"));
assert(ics.includes("BEGIN:VALARM"));
assert(ics.includes("TRIGGER:PT0S"));
assert(ics.includes("Spaghetti Bolognese"));

// Alarm sound settings, tones, silenced lifecycle, and PCM WAV synthesis
assert.deepStrictEqual(Object.keys(timers.ALARM_TONES), ["alarm", "bell", "chime"]);
const mem = new Map();
const mockStorage = {{
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
}};
assert.deepStrictEqual(timers.loadSoundSettings(mockStorage), {{ enabled: true, tone: "alarm" }});
timers.saveSoundSettings({{ enabled: false, tone: "bell" }}, mockStorage);
assert.deepStrictEqual(timers.loadSoundSettings(mockStorage), {{ enabled: false, tone: "bell" }});
timers.saveSoundSettings({{ enabled: true, tone: "unknown" }}, mockStorage);
assert.deepStrictEqual(timers.loadSoundSettings(mockStorage), {{ enabled: true, tone: "alarm" }});

assert.strictEqual(timers.hasRingingTimers(recMid.timers), false);
assert.strictEqual(timers.hasRingingTimers(recEnd.timers), true);
assert.strictEqual(recEnd.timers[1].silenced, false);
const silencedList = recEnd.timers.map((t) => (t.id === "bolognese::1" ? Object.assign({{}}, t, {{ silenced: true }}) : t));
assert.strictEqual(timers.hasRingingTimers(silencedList), false);

for (const tone of ["alarm", "bell", "chime"]) {{
  const uri = timers.buildAlarmWavDataUri(tone);
  assert(uri.startsWith("data:audio/wav;base64,"), "bad prefix for " + tone);
  const raw = Buffer.from(uri.slice("data:audio/wav;base64,".length), "base64");
  assert(raw.length > 10000, "wav too short for " + tone + ": " + raw.length);
  assert.strictEqual(raw.subarray(0, 4).toString("ascii"), "RIFF");
  assert.strictEqual(raw.subarray(8, 16).toString("ascii"), "WAVEfmt ");
  assert.strictEqual(raw.subarray(36, 40).toString("ascii"), "data");
}}

// Mixed nutrition: 500 g spaghetti + 375 g bolognese -> 100 g & 135 g
const comps = [
  {{ name: "Cooked Spaghetti", weightG: 500, basis: "total", nutrients: [
    {{ label: "Calories", value: 790, unit: "kcal" }},
    {{ label: "Protein", value: 29, unit: "g" }},
    {{ label: "Carbs", value: 155, unit: "g" }},
    {{ label: "Fat", value: 4.5, unit: "g" }},
  ] }},
  {{ name: "Bolognese Sauce", weightG: 375, basis: "total", nutrients: [
    {{ label: "Calories", value: 540, unit: "kcal" }},
    {{ label: "Protein", value: 36, unit: "g" }},
    {{ label: "Carbs", value: 21, unit: "g" }},
    {{ label: "Fat", value: 34, unit: "g" }},
  ] }},
];
const prof135 = mix.computeMixProfile(comps, 135);
assert.strictEqual(prof135.totalWeightG, 875);
assert.strictEqual(prof135.batchPercent, 15.4);
const map100 = Object.fromEntries(prof135.per100g.map(n => [n.label, mix.formatNutrient(n.value, n.unit, ".")]));
assert.strictEqual(map100.Calories, "152 kcal");
assert.strictEqual(map100.Protein, "7.4 g");
assert.strictEqual(map100.Carbs, "20.1 g");
assert.strictEqual(map100.Fat, "4.4 g");
const map135 = Object.fromEntries(prof135.perPortion.map(n => [n.label, mix.formatNutrient(n.value, n.unit, ".")]));
assert.strictEqual(map135.Calories, "205 kcal");
assert.strictEqual(map135.Protein, "10 g");
assert.strictEqual(map135.Carbs, "27.2 g");
assert.strictEqual(map135.Fat, "5.9 g");

// Override total weight (e.g. reduced to 800 g after simmering)
const prof800 = mix.computeMixProfile(comps, 100, 800);
assert.strictEqual(prof800.totalWeightG, 800);
assert.strictEqual(mix.formatNutrient(prof800.per100g[0].value, "kcal", "."), "166 kcal");

// Live ingredient-level recalculation (Option C)
const ingList = [
  {{ index: 0, name: "Olive oil", status: "matched", included: true, grams: 100, per_100g: {{ calories: 884, fatContent: 100, proteinContent: 0, carbohydrateContent: 0 }} }},
  {{ index: 1, name: "Parsley", status: "matched", included: true, grams: 50, per_100g: {{ calories: 36, fatContent: 0.79, proteinContent: 2.97, carbohydrateContent: 6.33 }} }},
  {{ index: 2, name: "Boiling water", status: "skipped_medium", included: false, grams: 0, per_100g: {{}} }},
];
const ipFull = mix.computeIngredientMixProfile(ingList, 100);
assert.strictEqual(ipFull.totalWeightG, 150);
assert.strictEqual(Math.round(ipFull.total[0].value), 902);
// Halve olive oil -> 50 g oil + 50 g parsley = 100 g total, 460 kcal
const ingHalf = ingList.map(it => it.index === 0 ? Object.assign({{}}, it, {{ grams: 50 }}) : it);
const ipHalf = mix.computeIngredientMixProfile(ingHalf, 50);
assert.strictEqual(ipHalf.totalWeightG, 100);
assert.strictEqual(Math.round(ipHalf.total[0].value), 460);
assert.strictEqual(Math.round(ipHalf.perPortion[0].value), 230);
// Exclude olive oil completely
const ingNoOil = ingList.map(it => it.index === 0 ? Object.assign({{}}, it, {{ included: false }}) : it);
const ipNoOil = mix.computeIngredientMixProfile(ingNoOil, 50);
assert.strictEqual(ipNoOil.totalWeightG, 50);
assert.strictEqual(Math.round(ipNoOil.total[0].value), 18);
// Override total cooked weight
const ipOverride = mix.computeIngredientMixProfile(ingList, 100, 200);
assert.strictEqual(ipOverride.totalWeightG, 200);
assert.strictEqual(Math.round(ipOverride.per100g[0].value), 451);

console.log("JS_TIMERS_AND_MIX_OK");
"""
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    assert "JS_TIMERS_AND_MIX_OK" in proc.stdout

    css_txt = (static_dir / "doxtr-saffron.css").read_text(encoding="utf-8")
    for tok in (".saffron-nutr-source", ".saffron-nutr-breakdown", ".saffron-nutr-bd-row"):
        assert tok in css_txt


def test_remix_modal_js_bookmarklet_and_css(tmp_path: Path) -> None:
    static_dir = Path(html_saffron.__file__).resolve().parent / "static"
    remix_js = static_dir / "doxtr-recipe-remix.js"
    assert remix_js.is_file()
    partial_html = Path(html_saffron.__file__).resolve().parent / "partials" / "remix_modal.html"
    assert partial_html.is_file()
    css_txt = (static_dir / "doxtr-saffron.css").read_text(encoding="utf-8")
    for tok in (".saffron-remix-modal", ".saffron-bookmarklet-chip", ".saffron-remix-tabs"):
        assert tok in css_txt

    # Ensure HTML build emits Remix modal, header pill, script, and contribute data attrs
    src = tmp_path / "src_remix"
    out = tmp_path / "out_remix"
    src.mkdir()
    (src / "conf.py").write_text(
        'project = "RemixBook"\n'
        'extensions = ["doxtr_html_layout_saffron"]\n'
        'html_theme = "doxtr_saffron"\n'
        'doxtr_theme_saffron_contribute_url = "https://github.com/doxtr/doxkitchen"\n',
        encoding="utf-8",
    )
    (src / "index.rst").write_text("RemixBook\n=========\n\nHi.\n", encoding="utf-8")
    Sphinx(src, src, out, tmp_path / "dt_r", buildername="html").build(force_all=True)
    idx_txt = (out / "index.html").read_text(encoding="utf-8")
    assert "doxtr-remix-modal" in idx_txt
    assert "data-saffron-open-remix" in idx_txt
    assert "doxtr-recipe-remix.js" in idx_txt
    assert (out / "_static" / "doxtr-recipe-remix.js").is_file()

    # Node.js unit tests for pure DoxtrRecipeRemix helpers + bookmarklet syntax validation
    script = f"""
const assert = require("assert");
const remix = require({json.dumps(str(remix_js))});

assert.strictEqual(remix.slugify("Crème Brûlée & Saffron!"), "creme-brulee-saffron");
assert.strictEqual(remix.formatIsoDuration("1 h 15 min"), "PT1H15M");
assert.strictEqual(remix.formatIsoDuration("25 min"), "PT25M");
assert.strictEqual(remix.isoToHumanDuration("PT1H15M"), "1 h 15 min");

const grouped = remix.parseGroupedIngredients("[Pasta]\\n200 g spaghetti\\n\\n[Sauce]\\n300 g tomatoes\\n1 tbsp olive oil");
assert.strictEqual(grouped.recipeIngredient.length, 3);
assert.deepStrictEqual(grouped.ingredientGroups, [
  {{ name: "Pasta", count: 1 }},
  {{ name: "Sauce", count: 2 }},
]);
const roundTrip = remix.formatGroupedIngredients(grouped.recipeIngredient, grouped.ingredientGroups);
assert(roundTrip.includes("[Pasta]") && roundTrip.includes("[Sauce]"));

const form = remix.schemaToFormState({{
  "@context": "https://schema.org",
  "@type": "Recipe",
  identifier: "ragu",
  name: "Ragù ½ Pot",
  prepTime: "PT15M",
  cookTime: "PT1H15M",
  recipeCategory: "Mains",
  image: {{ "@type": "ImageObject", url: "../../_images/ragu.jpg", caption: "Ragù" }},
  recipeIngredient: ["200 g spaghetti", "300 g beef"],
  recipeInstructions: [{{ "@type": "HowToStep", text: "Simmer for 45 min." }}],
  additionalProperty: [{{ "@type": "PropertyValue", name: "ingredientGroups", value: '[{{"name":"Base","count":2}}]' }}],
  review: [{{ text: "strip me" }}]
}}, {{ asCopy: true, docname: "mains/ragu" }});
assert.strictEqual(form.name, "Ragù ½ Pot (Copy)");
assert.strictEqual(form.chapter, "mains");
assert.strictEqual(form.image, "../images/ragu.jpg");
assert.strictEqual(form.prepTime, "15 min");
assert.strictEqual(form.cookTime, "1 h 15 min");

const outLd = remix.buildRecipeJsonLd(form);
assert.strictEqual(outLd["@type"], "Recipe");
assert.strictEqual(outLd.prepTime, "PT15M");
assert.strictEqual(outLd.cookTime, "PT1H15M");
assert.strictEqual(outLd.totalTime, "PT1H30M");
assert.strictEqual(outLd.isBasedOn, "ragu");
assert.strictEqual(outLd.review, undefined);

// Import parser: JSON-LD, HTML ld+json, Microdata, Plain text
const p1 = remix.parseImportInput(JSON.stringify({{ "@type": "Recipe", name: "Soup", review: [1] }}));
assert.strictEqual(p1.format, "json-ld");
assert.strictEqual(p1.recipe.review, undefined);

const p2 = remix.parseImportInput('<html><script type="application/ld+json">{{"@graph":[{{"@type":"Recipe","name":"Pie"}} ]}}</script></html>');
assert.strictEqual(p2.format, "json-ld");
assert.strictEqual(p2.recipe.name, "Pie");

const p3 = remix.parseImportInput('<div itemscope itemtype="https://schema.org/Recipe"><h1 itemprop="name">Salad</h1><li itemprop="recipeIngredient">100 g kale</li><p itemprop="recipeInstructions">Toss.</p></div>');
assert.strictEqual(p3.format, "microdata");
assert.strictEqual(p3.recipe.name, "Salad");

const p4 = remix.parseImportInput("Pancakes\\n\\nIngredients:\\n- 200 g flour\\n- 2 eggs\\n\\nSteps:\\n1. Whisk.\\n2. Fry.");
assert.strictEqual(p4.format, "plain-text");
assert.strictEqual(p4.recipe.name, "Pancakes");
assert.strictEqual(p4.recipe.recipeIngredient.length, 2);
assert.strictEqual(p4.recipe.recipeInstructions.length, 2);

// UTF-8 base64url hash round-trip
const hash = remix.encodeImportHash({{ "@type": "Recipe", name: "Ragù ½°C Käse" }});
const dec = remix.decodeImportHash(hash);
assert.strictEqual(dec.mode, "recipe");
assert.strictEqual(dec.recipe.name, "Ragù ½°C Käse");
assert.strictEqual(remix.decodeImportHash("#saffron-import=clipboard").mode, "clipboard");

// GitHub deep link normal & >7500-char fallback
const ghOk = remix.buildGitHubNewFileUrl({{
  repoUrl: "https://github.com/doxtr/doxkitchen",
  branch: "main",
  sourceDir: "source",
  chapter: "mains",
  slug: "my-dish",
  jsonText: '{{"name":"My Dish"}}',
}});
assert.strictEqual(ghOk.valueOmitted, false);
assert(ghOk.url.startsWith("https://github.com/doxtr/doxkitchen/new/main/source/mains?filename=my-dish.jsonld&value="));

const ghBig = remix.buildGitHubNewFileUrl({{
  repoUrl: "https://github.com/doxtr/doxkitchen",
  branch: "main",
  sourceDir: "source",
  chapter: "mains",
  slug: "big-dish",
  jsonText: "x".repeat(9000),
}});
assert.strictEqual(ghBig.valueOmitted, true);
assert(!ghBig.url.includes("&value="));

// Bookmarklet JS syntax check
const bm = remix.buildBookmarkletHref("https://doxtr.github.io/doxkitchen/");
assert(bm.startsWith("javascript:"));
new Function(bm.slice("javascript:".length));

// Multi-image preservation across schemaToFormState -> buildRecipeJsonLd (extra gallery + step photos)
const multiState = remix.schemaToFormState({{
  "@context": "https://schema.org",
  "@type": "Recipe",
  identifier: "multi-bun",
  name: "Multi Bun",
  image: [
    {{ "@type": "ImageObject", url: "../_images/hero.jpg", caption: "Hero" }},
    {{ "@type": "ImageObject", url: "../_images/crumb.jpg", caption: "Crumb shot" }}
  ],
  recipeIngredient: ["500 g flour"],
  recipeInstructions: [
    {{ "@type": "HowToStep", text: "Knead dough.", image: {{ "@type": "ImageObject", url: "../_images/knead.jpg", caption: "Windowpane test" }} }},
    {{ "@type": "HowToStep", text: "Bake 20 min." }}
  ]
}}, {{ asCopy: true }});
assert.strictEqual(multiState.image, "../images/hero.jpg");
assert.strictEqual(multiState.preserved.extraImages.length, 1);
assert.strictEqual(multiState.preserved.extraImages[0].url, "../images/crumb.jpg");
assert.strictEqual(multiState.preserved.stepImages[0][0].url, "../images/knead.jpg");
const multiOut = remix.buildRecipeJsonLd(multiState);
assert(Array.isArray(multiOut.image) && multiOut.image.length === 2);
assert.strictEqual(multiOut.image[1].url, "../images/crumb.jpg");
assert.strictEqual(multiOut.recipeInstructions[0].image.url, "../images/knead.jpg");
multiState.includeExtraImages = false;
const multiOptOut = remix.buildRecipeJsonLd(multiState);
assert(!Array.isArray(multiOptOut.image));
assert.strictEqual(multiOptOut.image.url, "../images/hero.jpg");
assert.strictEqual(multiOptOut.recipeInstructions[0].image.url, "../images/knead.jpg");
console.log("JS_REMIX_OK");
"""
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    assert "JS_REMIX_OK" in proc.stdout


def test_kitchen_connect_modal_js_and_css(tmp_path: Path) -> None:
    pkg_dir = Path(html_saffron.__file__).resolve().parent
    kc_js = pkg_dir / "static" / "doxtr-kitchen-connect.js"
    assert kc_js.is_file()
    assert (pkg_dir / "partials" / "kitchen_connect_modal.html").is_file()
    css_txt = (pkg_dir / "static" / "doxtr-saffron.css").read_text(encoding="utf-8")
    for tok in (".saffron-personal-bar", ".saffron-kitchen-modal", ".saffron-send-kitchen-btn"):
        assert tok in css_txt

    src = tmp_path / "src_kc"
    out = tmp_path / "out_kc"
    src.mkdir()
    (src / "conf.py").write_text(
        'project = "OpenRecipeDemo"\n'
        'extensions = ["doxtr_html_layout_saffron"]\n'
        'html_theme = "doxtr_saffron"\n'
        'doxtr_theme_saffron_kitchen_connect = True\n'
        'doxtr_theme_saffron_public_base_url = "https://openrecipe.eu"\n',
        encoding="utf-8",
    )
    (src / "index.rst").write_text("OpenRecipeDemo\n==============\n\nWelcome.\n", encoding="utf-8")
    Sphinx(src, src, out, tmp_path / "dt_kc", buildername="html").build(force_all=True)
    idx_txt = (out / "index.html").read_text(encoding="utf-8")
    assert "doxtr-kitchen-connect-modal" in idx_txt
    assert "data-saffron-pi-include-extra" in idx_txt
    assert "data-saffron-open-kitchen-connect" in idx_txt
    assert "doxtr-kitchen-connect.js" in idx_txt
    assert 'data-saffron-public-base-url="https://openrecipe.eu"' in idx_txt
    assert (out / "_static" / "doxtr-kitchen-connect.js").is_file()

    script = f"""
const assert = require("assert");
const kc = require({json.dumps(str(kc_js))});

assert.strictEqual(kc.normalizePiUrl("openrecipe.local:8080/"), "http://openrecipe.local:8080");
assert.strictEqual(kc.normalizePiUrl("https://kitchen.example.eu/"), "https://kitchen.example.eu");
assert.strictEqual(kc.isHttpsUrl("http://openrecipe.local:8080"), false);
assert.strictEqual(kc.isHttpsUrl("https://kitchen.example.eu"), true);
assert.strictEqual(
  kc.buildPiImportUrl("http://pi.local:8080", "https://openrecipe.eu/_static/recipes/hildabroetchen.jsonld"),
  "http://pi.local:8080/import?url=https%3A%2F%2Fopenrecipe.eu%2F_static%2Frecipes%2Fhildabroetchen.jsonld"
);
assert.strictEqual(
  kc.buildPiImportUrl(
    "http://pi.local:8080",
    "https://openrecipe.eu/_static/recipes/hildabroetchen.jsonld",
    {{ includeExtraImages: false }}
  ),
  "http://pi.local:8080/import?url=https%3A%2F%2Fopenrecipe.eu%2F_static%2Frecipes%2Fhildabroetchen.jsonld&include_extra_images=0"
);

const mem = new Map();
const storage = {{ getItem: (k) => mem.get(k) || null, setItem: (k, v) => mem.set(k, String(v)) }};
let st = kc.loadLocalState(storage);
st = kc.setRecipePref(st, "hildabroetchen", {{ favorite: true, rating: 5, preferredYield: 20, note: "Extra lemon" }});
kc.saveLocalState(st, storage);
const loaded = kc.loadLocalState(storage);
assert.strictEqual(loaded.recipes.hildabroetchen.favorite, true);
assert.strictEqual(loaded.recipes.hildabroetchen.rating, 5);
assert.strictEqual(loaded.recipes.hildabroetchen.preferredYield, 20);
assert.deepStrictEqual(kc.countStats(loaded), {{ total: 1, favorites: 1, rated: 1, yields: 1, notes: 1 }});

const backup = kc.exportBackupJson(loaded);
const merged = kc.importBackupJson(kc.setRecipePref({{}}, "pasta", {{ favorite: true }}), backup);
assert.strictEqual(kc.countStats(merged).total, 2);
console.log("JS_KITCHEN_CONNECT_OK");
"""
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    assert "JS_KITCHEN_CONNECT_OK" in proc.stdout


def test_allergen_exclusions_and_weekly_meal_planner_js_and_templates(tmp_path: Path) -> None:
    import zipfile

    src = tmp_path / "src_mp"
    src.mkdir()
    (src / "conf.py").write_text(
        'project = "MealPlanTest"\n'
        'extensions = ["doxtr_theme_saffron"]\n'
        'html_theme = "doxtr_saffron"\n'
        'doxtr_theme_saffron_kitchen_connect = True\n',
        encoding="utf-8",
    )
    (src / "index.rst").write_text("Cookbook\n========\n\n.. recipe-index::\n", encoding="utf-8")

    out = tmp_path / "html_mp"
    Sphinx(src, src, out, tmp_path / "dt_mp", buildername="html").build(force_all=True)
    index_html = (out / "index.html").read_text(encoding="utf-8")
    assert "doxtr-meal-planner.js" in index_html
    assert 'id="doxtr-meal-plan-modal"' in index_html
    assert "data-saffron-plan-recipe-search" in index_html
    assert "data-saffron-plan-recipe-list" in index_html
    assert "data-saffron-open-meal-plan" in index_html
    assert "data-saffron-search-exclusions" in index_html

    # EPUB3 must remain static and exclude meal planner modal/script
    epub_out = tmp_path / "epub_mp"
    Sphinx(src, src, epub_out, tmp_path / "dt_mp_e", buildername="epub").build(force_all=True)
    ep = next(epub_out.glob("*.epub"))
    with zipfile.ZipFile(ep) as zf:
        for name in zf.namelist():
            if name.endswith(".xhtml"):
                body = zf.read(name).decode("utf-8")
                assert "doxtr-meal-plan-modal" not in body
                assert "doxtr-meal-planner.js" not in body

    mp_js = out / "_static" / "doxtr-meal-planner.js"
    finder_js = out / "_static" / "doxtr-recipe-finder.js"
    assert mp_js.is_file() and finder_js.is_file()

    script = f"""
const assert = require("assert");
const mp = require({json.dumps(str(mp_js))});
const finder = require({json.dumps(str(finder_js))});

const almondCard = {{
  title: "Charred Broccolini",
  allergens: ["nuts", "dairy"],
  ingredients: ["broccolini", "burrata", "toasted slivered almonds"],
  diets: [],
  tags: []
}};
const soupCard = {{
  title: "Butternut Squash Veloute",
  allergens: [],
  ingredients: ["butternut squash", "nutmeg", "vegetable stock"],
  diets: ["vegan"],
  tags: []
}};
const eggplantCard = {{
  title: "Miso Eggplant",
  allergens: ["soy"],
  ingredients: ["Japanese eggplant", "white miso"],
  diets: ["vegan"],
  tags: []
}};

assert.strictEqual(finder.matchesRecipe(almondCard, {{ excludeAllergens: ["nuts"] }}), false);
assert.strictEqual(finder.matchesRecipe(soupCard, {{ excludeAllergens: ["nuts"] }}), true);
assert.strictEqual(finder.matchesRecipe(almondCard, {{ excludeFoods: "almonds" }}), false);
assert.strictEqual(finder.matchesRecipe(eggplantCard, {{ excludeFoods: "egg" }}), true);
assert.strictEqual(mp.isRecipeExcluded(almondCard, {{ allergens: ["nuts"], foods: [] }}), true);
assert.strictEqual(mp.isRecipeExcluded({{ title: "Cake", ingredients: [{{ name: "almond flour" }}] }}, {{ allergens: [], foods: ["almonds"] }}), true);

const recipesById = {{
  pasta: {{
    id: "pasta",
    title: "Pasta",
    base_servings: 4,
    yield_unit: "servings",
    ingredients: [{{ name: "spaghetti", amount_raw: "400 g" }}],
    nutrition_summary: {{
      per_serving: {{ calories: 500, proteinContent: 20, carbohydrateContent: 75, fatContent: 12, fiberContent: 5, sodiumContent: 400 }}
    }}
  }},
  soup: {{
    id: "soup",
    title: "Soup",
    base_servings: 2,
    yield_unit: "servings",
    ingredients: [{{ name: "squash", amount_raw: "500 g" }}],
    nutrition_summary: {{
      per_serving: {{ calories: 250, proteinContent: 10, carbohydrateContent: 35, fatContent: 8, fiberContent: 6, sodiumContent: 300 }}
    }}
  }}
}};

let plan = mp.addMealEntry({{ version: 1, dailyKcalTarget: 2000, entries: [] }}, {{ date: "2026-12-21", slot: "dinner", recipeId: "pasta", servings: 2 }});
plan = mp.addMealEntry(plan, {{ date: "2026-12-22", slot: "lunch", recipeId: "soup", servings: 1 }});
const weekStats = mp.computeWeekNutrition(plan.entries, recipesById, "2026-12-21");
assert.strictEqual(weekStats.totalMeals, 2);
assert.strictEqual(weekStats.plannedDaysCount, 2);
assert.strictEqual(weekStats.weekTotals.calories, 1250);
assert.strictEqual(weekStats.weekTotals.proteinContent, 50);
assert.strictEqual(Math.round(weekStats.dailyAvgPlanned.calories), 625);
assert.strictEqual(weekStats.macroPct.protein + weekStats.macroPct.carbs + weekStats.macroPct.fat, 100);

const copied = mp.copyWeekEntries(plan, "2026-12-21", "2026-12-28");
assert.strictEqual(copied.copiedCount, 2);
const nextStats = mp.computeWeekNutrition(copied.plan.entries, recipesById, "2026-12-28");
assert.strictEqual(nextStats.weekTotals.calories, 1250);

const shoppingText = mp.buildWeekShoppingText(plan.entries, recipesById, "2026-12-21");
assert.ok(shoppingText.includes("spaghetti"));
assert.ok(shoppingText.includes("squash"));

// Searchable meal-planner combobox filtering & ranking
const searchable = [
  {{ id: "hildabroetchen", title: "Hildabrötchen", course: "Desserts", tags: ["cookie"], ingredient_names: ["flour", "quince jelly"] }},
  {{ id: "spaghetti-bolognese", title: "Spaghetti Bolognese", course: "Mains", tags: ["pasta"], ingredient_names: ["beef", "tomato"] }},
  {{ id: "pasta-salad", title: "Pasta Salad", course: "Salads", tags: ["summer"], ingredient_names: ["pasta", "nutmeg"] }},
  {{ id: "almond-cake", title: "Almond Cake", course: "Desserts", allergens: ["nuts"], ingredient_names: ["almonds"] }},
  {{ id: "quick-soup", title: "Quick Soup", course: "Soups", tags: [], ingredient_names: ["carrot", "nutmeg"] }},
  {{ id: "bolognese-bake", title: "Baked Bolognese", course: "Mains", tags: [], ingredient_names: ["beef"] }}
];
// Diacritic folding (both NFKD "hildabrotchen" and German transliteration "hildabroetchen")
const rUmlaut = mp.filterPlanRecipes(searchable, "hildabrotchen");
assert.strictEqual(rUmlaut.totalMatches, 1);
assert.strictEqual(rUmlaut.items[0].recipe.id, "hildabroetchen");
const rUmlautOe = mp.filterPlanRecipes(searchable, "hildabroetchen");
assert.strictEqual(rUmlautOe.totalMatches, 1);
assert.strictEqual(rUmlautOe.items[0].recipe.id, "hildabroetchen");
// Title ranking: "Spaghetti Bolognese" / "Baked Bolognese"
const rBol = mp.filterPlanRecipes(searchable, "bolog");
assert.strictEqual(rBol.totalMatches, 2);
// Ingredient search
const rNut = mp.filterPlanRecipes(searchable, "nutmeg");
assert.deepStrictEqual(rNut.items.map((x) => x.recipe.id).sort(), ["pasta-salad", "quick-soup"]);
// Exclusion hiding & showExcluded override
const rExcl = mp.filterPlanRecipes(searchable, "almond", {{ exclusions: {{ allergens: ["nuts"], foods: [] }}, showExcluded: false }});
assert.strictEqual(rExcl.totalMatches, 0);
assert.strictEqual(rExcl.hiddenByExclusions, 1);
const rShowExcl = mp.filterPlanRecipes(searchable, "almond", {{ exclusions: {{ allergens: ["nuts"], foods: [] }}, showExcluded: true }});
assert.strictEqual(rShowExcl.totalMatches, 1);
assert.strictEqual(rShowExcl.items[0].excluded, true);
// Limit truncation
const rLim = mp.filterPlanRecipes(searchable, "", {{ limit: 2 }});
assert.strictEqual(rLim.items.length, 2);
assert.strictEqual(rLim.totalMatches, 6);

console.log("JS_ALLERGENS_AND_PLANNER_OK");
"""
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    assert "JS_ALLERGENS_AND_PLANNER_OK" in proc.stdout


def test_responsive_header_tools_drawer_and_split_inline_toc(tmp_path: Path) -> None:
    """Header groups secondary tools under Tools menu, drawer proxies tools, left sidebar carries split TOC."""
    from sphinx.application import Sphinx

    src = tmp_path / "src_hdr"
    (src / "bread").mkdir(parents=True)
    (src / "conf.py").write_text(
        'project = "HeaderTest"\n'
        'html_title = "HeaderTest — Your Recipe Database"\n'
        'html_short_title = "HeaderTest"\n'
        'extensions = ["doxtr_theme_saffron"]\n'
        'html_theme = "doxtr_saffron"\n'
        'doxtr_theme_saffron_kitchen_connect = True\n'
        'html_theme_options = {\n'
        '    "repo_url": "https://github.com/openrecipe-eu/openrecipe.eu",\n'
        '    "brand_subtitle": "Your Recipe Database",\n'
        '    "navigation_layout": "split",\n'
        '}\n',
        encoding="utf-8",
    )
    (src / "index.rst").write_text(
        "Home\n====\n\n.. toctree::\n   :maxdepth: 2\n\n   bread/index\n",
        encoding="utf-8",
    )
    (src / "bread" / "index.rst").write_text(
        "Bread & Baking\n==============\n\n.. toctree::\n   :maxdepth: 1\n\n   boule\n",
        encoding="utf-8",
    )
    (src / "bread" / "boule.rst").write_text(
        "Country Boule\n=============\n\nMix flour and water.\n\nBaking\n------\n\nBake hot.\n\nCooling\n-------\n\nCool fully.\n",
        encoding="utf-8",
    )

    out = tmp_path / "html_hdr"
    Sphinx(src, src, out, tmp_path / "dt_hdr", buildername="html").build(force_all=True)

    bread_html = (out / "bread" / "index.html").read_text(encoding="utf-8")
    # Header structure: Tools dropdown + brand subtitle + header JS + single canonical triggers
    assert "doxtr-saffron-header.js" in bread_html
    assert "data-saffron-tools-menu" in bread_html
    assert "data-saffron-tools-btn" in bread_html
    assert "data-saffron-tools-dropdown" in bread_html
    assert "data-saffron-tools-badge" in bread_html
    import re

    assert "Your Recipe Database" in bread_html
    # Exactly one canonical header button per attribute (drawer proxies reference them inside [...])
    for attr in (
        "data-saffron-timer-tray-toggle",
        "data-saffron-open-meal-plan",
        "data-saffron-open-mix",
        "data-saffron-open-remix",
        "data-saffron-open-kitchen-connect",
        "data-saffron-plan-badge",
        "data-saffron-mix-badge",
    ):
        assert len(re.findall(rf'(?<!\[){re.escape(attr)}', bread_html)) == 1, attr

    # Drawer includes tool proxies and project link
    assert 'data-saffron-drawer-proxy="[data-saffron-timer-tray-toggle]"' in bread_html
    assert 'data-saffron-drawer-proxy="[data-saffron-open-meal-plan]"' in bread_html
    assert 'data-saffron-drawer-proxy="[data-saffron-open-kitchen-connect]"' in bread_html
    assert "saffron-drawer-social" in bread_html

    # Split-mode left sidebar includes inline active-chapter TOC for 960px-1199px tablets
    assert "saffron-sidebar-inline-toc" in bread_html
    assert "Country Boule" in bread_html

    boule_html = (out / "bread" / "boule.html").read_text(encoding="utf-8")
    assert "saffron-drawer-outline" in boule_html
    assert "saffron-sidebar-inline-toc" in boule_html

    hdr_js = out / "_static" / "doxtr-saffron-header.js"
    assert hdr_js.is_file()
    node_check = subprocess.run(
        [
            "node",
            "-e",
            f'const assert = require("assert"); const h = require({json.dumps(str(hdr_js))}); '
            'assert.strictEqual(h.parseBadgeCount({hidden: true, textContent: "4"}), 0); '
            'assert.strictEqual(h.parseBadgeCount({hidden: false, textContent: "3"}), 3); '
            'assert.strictEqual(h.parseBadgeCount({hidden: false, textContent: "abc"}), 0); '
            'assert.strictEqual(h.computeOverflowNeeded({innerScrollW: 375, innerClientW: 375, startRight: 180, endLeft: 190, menuVisible: true, menuW: 34, menuRight: 42, navVisible: false, navW: 0}), false); '
            'assert.strictEqual(h.computeOverflowNeeded({innerScrollW: 410, innerClientW: 375, startRight: 180, endLeft: 190, menuVisible: true, menuW: 34, menuRight: 42, navVisible: false, navW: 0}), true); '
            'assert.strictEqual(h.computeOverflowNeeded({innerScrollW: 375, innerClientW: 375, startRight: 180, endLeft: 40, menuVisible: true, menuW: 34, menuRight: 42, navVisible: false, navW: 0}), true); '
            'assert.strictEqual(h.computeOverflowNeeded({innerScrollW: 834, innerClientW: 834, startRight: 200, endLeft: 500, menuVisible: true, menuW: 36, menuRight: 52, navVisible: true, navW: 120}), true); '
            'console.log("HEADER_JS_OK");',
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    assert "HEADER_JS_OK" in node_check.stdout

    # Verify default direct vs menu split (timers & plan direct; mix, remix, kitchen in Tools menu)
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(bread_html, "html.parser")
    direct_ids = [b["data-saffron-tool-id"] for b in soup.select("[data-saffron-direct-tools] [data-saffron-tool-id]")]
    menu_ids = [b["data-saffron-tool-id"] for b in soup.select("[data-saffron-tools-dropdown] [data-saffron-tool-id]")]
    assert direct_ids == ["timers", "plan"], direct_ids
    assert menu_ids == ["mix", "remix", "kitchen"], menu_ids
    assert soup.select_one(".saffron-tools-trigger-label").get_text(strip=True) == "Tools"
    assert not soup.select_one("[data-saffron-tools-menu]").has_attr("hidden")


def test_configurable_header_direct_and_menu_tools(tmp_path: Path) -> None:
    """conf.py and html_theme_options configure direct vs menu header tools and menu label."""
    from bs4 import BeautifulSoup
    from sphinx.application import Sphinx

    def build_with(name: str, conf_extra: str) -> BeautifulSoup:
        src = tmp_path / f"src_{name}"
        src.mkdir()
        (src / "conf.py").write_text(
            'project = "CfgTest"\n'
            'extensions = ["doxtr_theme_saffron"]\n'
            'html_theme = "doxtr_saffron"\n'
            'doxtr_theme_saffron_kitchen_connect = True\n'
            + conf_extra,
            encoding="utf-8",
        )
        (src / "index.rst").write_text("Home\n====\n\nContent.\n", encoding="utf-8")
        out = tmp_path / f"out_{name}"
        Sphinx(src, src, out, tmp_path / f"dt_{name}", buildername="html").build(force_all=True)
        return BeautifulSoup((out / "index.html").read_text(encoding="utf-8"), "html.parser")

    # 1. Override direct only -> remaining enabled tools auto-populate menu
    s1 = build_with("direct_only", 'doxtr_theme_saffron_header_direct_tools = ["timers", "mix"]\n')
    assert [b["data-saffron-tool-id"] for b in s1.select("[data-saffron-direct-tools] [data-saffron-tool-id]")] == ["timers", "mix"]
    assert [b["data-saffron-tool-id"] for b in s1.select("[data-saffron-tools-dropdown] [data-saffron-tool-id]")] == ["plan", "remix", "kitchen"]

    # 2. All 5 direct via html_theme_options comma-string, menu='none' -> tools-menu starts hidden for dynamic overflow
    s2 = build_with(
        "all_direct",
        'html_theme_options = {"header_direct_tools": "timers, plan, mix, remix, kitchen", "header_menu_tools": "none"}\n',
    )
    assert [b["data-saffron-tool-id"] for b in s2.select("[data-saffron-direct-tools] [data-saffron-tool-id]")] == [
        "timers", "plan", "mix", "remix", "kitchen"
    ]
    assert s2.select("[data-saffron-tools-dropdown] [data-saffron-tool-id]") == []
    assert s2.select_one("[data-saffron-tools-menu]").has_attr("hidden")

    # 3. Empty direct, subset in menu, custom label -> drawer matches configured tools
    s3 = build_with(
        "menu_only",
        'doxtr_theme_saffron_header_direct_tools = []\n'
        'doxtr_theme_saffron_header_menu_tools = ["timers", "plan", "mix"]\n'
        'doxtr_theme_saffron_header_tools_menu_label = "More Tools"\n',
    )
    assert s3.select("[data-saffron-direct-tools] [data-saffron-tool-id]") == []
    assert [b["data-saffron-tool-id"] for b in s3.select("[data-saffron-tools-dropdown] [data-saffron-tool-id]")] == ["timers", "plan", "mix"]
    assert s3.select_one(".saffron-tools-trigger-label").get_text(strip=True) == "More Tools"
    assert len(s3.select("#doxtr-mobile-drawer [data-saffron-drawer-proxy]")) == 3


def test_modal_scroll_height_contract() -> None:
    """All Saffron <dialog> modals share --saffron-modal-max-h so inner cards never clip."""
    import re

    static_dir = Path(html_saffron.__file__).resolve().parent / "static"
    css = (static_dir / "doxtr-saffron.css").read_text(encoding="utf-8")

    # Helper to extract the rule body for an exact selector (first occurrence or all occurrences)
    def rule_blocks(selector: str) -> list[str]:
        pattern = re.compile(rf"(?m)^[ \t]*{re.escape(selector)}\s*\{{([^}}]*)\}}")
        return pattern.findall(css)

    base_dialog_blocks = rule_blocks("dialog.doxtr-search-modal")
    assert base_dialog_blocks, "Missing dialog.doxtr-search-modal rule"
    base_dialog = "\n".join(base_dialog_blocks)
    assert "--saffron-modal-max-h:" in base_dialog
    assert "max-height: var(--saffron-modal-max-h);" in base_dialog
    assert "display: flex" not in base_dialog, "display: flex must only be on dialog.doxtr-search-modal[open]"

    open_dialog_blocks = rule_blocks("dialog.doxtr-search-modal[open]")
    assert open_dialog_blocks, "Missing dialog.doxtr-search-modal[open] rule"
    open_dialog = "\n".join(open_dialog_blocks)
    assert "display: flex;" in open_dialog
    assert "flex-direction: column;" in open_dialog

    card_blocks = rule_blocks(".doxtr-search-dialog-card")
    assert card_blocks
    assert "max-height: calc(var(--saffron-modal-max-h) - 4px);" in "\n".join(card_blocks)

    for modal_sel in (
        ".saffron-plan-modal",
        ".saffron-remix-modal",
        ".saffron-kitchen-modal",
        ".saffron-mix-modal",
    ):
        blocks = rule_blocks(modal_sel)
        assert blocks, f"Missing {modal_sel}"
        body = "\n".join(blocks)
        assert "--saffron-modal-max-h:" in body, f"{modal_sel} must set --saffron-modal-max-h"
        assert "max-height: 92vh" not in body

    for card_sel in (
        ".saffron-plan-card",
        ".saffron-remix-card",
        ".saffron-kitchen-card",
        ".saffron-mix-card",
    ):
        blocks = rule_blocks(card_sel)
        assert blocks, f"Missing {card_sel}"
        body = "\n".join(blocks)
        assert "max-height: 90vh" not in body, f"{card_sel} must not hardcode max-height: 90vh"
        assert "max-height: 88vh" not in body, f"{card_sel} must not hardcode max-height: 88vh"
        assert "overscroll-behavior: contain;" in body, f"{card_sel} missing overscroll-behavior: contain"
        child_blocks = rule_blocks(f"{card_sel} > *")
        assert child_blocks and "flex-shrink: 0;" in "\n".join(child_blocks), (
            f"{card_sel} > * must set flex-shrink: 0"
        )

    assert "#doxtr-meal-plan-modal[open]" in css
    mp_js = (static_dir / "doxtr-meal-planner.js").read_text(encoding="utf-8")
    assert "cardEl.scrollTop = 0" in mp_js
    assert "preventScroll: true" in mp_js
    assert "(pointer: coarse)" in mp_js


def test_meal_plan_overview_page_and_board_view_model(tmp_path: Path) -> None:
    """Dedicated /meal-plan.html overview page, nav links, EPUB isolation, and board JS view model."""
    import zipfile

    src = tmp_path / "src_board"
    src.mkdir()
    (src / "conf.py").write_text(
        'project = "BoardTest"\n'
        'extensions = ["doxtr_theme_saffron"]\n'
        'html_theme = "doxtr_saffron"\n'
        'doxtr_theme_saffron_kitchen_connect = True\n',
        encoding="utf-8",
    )
    (src / "index.rst").write_text("Cookbook\n========\n\n.. recipe-index::\n", encoding="utf-8")

    out = tmp_path / "html_board"
    Sphinx(src, src, out, tmp_path / "dt_board", buildername="html").build(force_all=True)

    board_html = (out / "meal-plan.html").read_text(encoding="utf-8")
    assert "data-saffron-plan-board" in board_html
    assert "saffron-board-masthead" in board_html
    assert 'data-saffron-board-jump="today"' in board_html
    assert 'data-saffron-board-jump="this"' in board_html
    assert 'data-saffron-board-jump="next"' in board_html
    assert 'data-saffron-board-jump="prev"' in board_html
    assert "data-saffron-board-display-toggle" in board_html
    assert 'data-has-left="false"' in board_html

    index_html = (out / "index.html").read_text(encoding="utf-8")
    assert 'href="meal-plan.html"' in index_html
    assert index_html.count("data-saffron-plan-board-link") >= 3  # modal + tools menu + drawer

    search_idx = (out / "_static" / "doxtr-search-index.json").read_text(encoding="utf-8")
    assert "meal-plan" not in json.dumps([p.get("url") for p in json.loads(search_idx).get("docs", [])])

    # EPUB3 must remain 100% static without meal-plan board page
    epub_out = tmp_path / "epub_board"
    Sphinx(src, src, epub_out, tmp_path / "dt_board_e", buildername="epub").build(force_all=True)
    assert not (epub_out / "meal-plan.html").exists()
    ep = next(epub_out.glob("*.epub"))
    with zipfile.ZipFile(ep) as zf:
        for name in zf.namelist():
            if name.endswith(".xhtml"):
                assert "data-saffron-plan-board" not in zf.read(name).decode("utf-8")

    # Node.js unit checks for parseBoardParams, buildBoardUrl, computeBoardViewModel
    mp_js = out / "_static" / "doxtr-meal-planner.js"
    script = f"""
const assert = require("assert");
const mp = require({json.dumps(str(mp_js))});
const today = "2026-12-25"; // Friday
const thisWeek = "2026-12-21"; // Monday

const parsed = mp.parseBoardParams("?view=today&date=2026-12-25&display=1&hide_empty=1&nutrition=0&allergens=1&photos=0&title=Cantina+Menu&theme=dark", today);
assert.strictEqual(parsed.mode, "today");
assert.strictEqual(parsed.date, "2026-12-25");
assert.strictEqual(parsed.display, true);
assert.strictEqual(parsed.hideEmpty, true);
assert.strictEqual(parsed.showNutrition, false);
assert.strictEqual(parsed.showAllergens, true);
assert.strictEqual(parsed.showPhotos, false);
assert.strictEqual(parsed.title, "Cantina Menu");
assert.strictEqual(parsed.theme, "dark");

const built = mp.buildBoardUrl("/meal-plan.html", parsed, today);
const roundTrip = mp.parseBoardParams(built.split("?")[1] || "", today);
assert.strictEqual(roundTrip.mode, "today");
assert.strictEqual(roundTrip.display, true);
assert.strictEqual(roundTrip.hideEmpty, true);
assert.strictEqual(roundTrip.showNutrition, false);
assert.strictEqual(roundTrip.showPhotos, false);
assert.strictEqual(roundTrip.title, "Cantina Menu");
assert.strictEqual(roundTrip.theme, "dark");

const recipesById = {{
  pasta: {{ id: "pasta", title: "Pasta", allergens: ["gluten"], nutrition_summary: {{ per_serving: {{ calories: 500, proteinContent: 20, carbohydrateContent: 75, fatContent: 12 }} }} }},
  salad: {{ id: "salad", title: "Almond Salad", allergens: ["nuts"], nutrition_summary: {{ per_serving: {{ calories: 300, proteinContent: 10, carbohydrateContent: 20, fatContent: 20 }} }} }}
}};
const plan = {{
  version: 1,
  dailyKcalTarget: 2000,
  entries: [
    {{ id: "e1", date: "2026-12-25", slot: "lunch", recipeId: "pasta", servings: 1 }},
    {{ id: "e2", date: "2026-12-25", slot: "dinner", recipeId: "salad", servings: 1 }},
    {{ id: "e3", date: "2026-12-21", slot: "dinner", recipeId: "pasta", servings: 2 }}
  ]
}};

const vmToday = mp.computeBoardViewModel(plan, recipesById, {{ mode: "today", date: "2026-12-25" }}, today);
assert.strictEqual(vmToday.relativeKind, "today");
assert.strictEqual(vmToday.totalVisibleMeals, 2);
assert.deepStrictEqual(vmToday.presentAllergens.map(a => a.key), ["gluten", "nuts"]);

const vmThis = mp.computeBoardViewModel(plan, recipesById, {{ mode: "week", week: thisWeek, hideEmpty: false }}, today);
assert.strictEqual(vmThis.relativeKind, "this");
assert.strictEqual(vmThis.visibleDays.length, 7);

const vmHideEmpty = mp.computeBoardViewModel(plan, recipesById, {{ mode: "week", week: thisWeek, hideEmpty: true }}, today);
assert.strictEqual(vmHideEmpty.visibleDays.length, 2);
assert.strictEqual(vmHideEmpty.totalVisibleMeals, 3);

const vmNext = mp.computeBoardViewModel(plan, recipesById, {{ mode: "week", week: "2026-12-28" }}, today);
assert.strictEqual(vmNext.relativeKind, "next");
const vmPrev = mp.computeBoardViewModel(plan, recipesById, {{ mode: "week", week: "2026-12-14" }}, today);
assert.strictEqual(vmPrev.relativeKind, "prev");
const vmCustom = mp.computeBoardViewModel(plan, recipesById, {{ mode: "week", week: "2027-01-11" }}, today);
assert.strictEqual(vmCustom.relativeKind, "custom");

// Strict meal slot ordering: breakfast -> lunch -> dinner -> snack (regression test for 0 || 9 bug)
assert.strictEqual(mp.getMealSlotRank("breakfast"), 0);
assert(mp.getMealSlotRank("breakfast") < mp.getMealSlotRank("lunch"));
assert(mp.getMealSlotRank("lunch") < mp.getMealSlotRank("dinner"));
assert(mp.getMealSlotRank("dinner") < mp.getMealSlotRank("snack"));
const reversePlan = {{
  version: 1,
  dailyKcalTarget: 2000,
  entries: [
    {{ id: "r1", date: "2026-12-25", slot: "snack", recipeId: "salad", servings: 1 }},
    {{ id: "r2", date: "2026-12-25", slot: "dinner", recipeId: "pasta", servings: 1 }},
    {{ id: "r3", date: "2026-12-25", slot: "lunch", recipeId: "salad", servings: 1 }},
    {{ id: "r4", date: "2026-12-25", slot: "breakfast", recipeId: "pasta", servings: 1 }}
  ]
}};
const expectedOrder = ["breakfast", "lunch", "dinner", "snack"];
const nutrOrder = mp.computeWeekNutrition(reversePlan.entries, recipesById, thisWeek).days["2026-12-25"].entries.map(e => e.slot);
assert.deepStrictEqual(nutrOrder, expectedOrder);
const todayOrder = mp.computeBoardViewModel(reversePlan, recipesById, {{ mode: "today", date: "2026-12-25" }}, today).todayDay.entries.map(e => e.slot);
assert.deepStrictEqual(todayOrder, expectedOrder);
const weekDay = mp.computeBoardViewModel(reversePlan, recipesById, {{ mode: "week", week: thisWeek }}, today).visibleDays.find(d => d.date === "2026-12-25");
assert.deepStrictEqual(weekDay.entries.map(e => e.slot), expectedOrder);
const shopText = mp.buildWeekShoppingText(reversePlan.entries, recipesById, thisWeek);
assert(shopText.indexOf("· breakfast:") < shopText.indexOf("· lunch:"));
assert(shopText.indexOf("· lunch:") < shopText.indexOf("· dinner:"));
assert(shopText.indexOf("· dinner:") < shopText.indexOf("· snack:"));

console.log("BOARD_VIEW_MODEL_OK");
"""
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    assert "BOARD_VIEW_MODEL_OK" in proc.stdout


def test_multilingual_nav_language_switcher_hreflang_and_search_folding(tmp_path: Path) -> None:
    from doxtr_html_layout_saffron.search_index import fold_token_variants

    assert "hobz" in fold_token_variants("Ħobż")
    assert "hobz" in fold_token_variants("ħobż")

    src = tmp_path / "src_ml"
    src.mkdir()
    (src / "conf.py").write_text(
        "\n".join(
            [
                "project = 'MultiTest'",
                "language = 'de'",
                "extensions = ['doxtr_theme_saffron', 'doxtr_html_layout_saffron']",
                "doxtr_theme_saffron_languages = ['en', 'de', 'fr', 'it', 'es', 'mt']",
                "doxtr_theme_saffron_public_base_url = 'https://example.org/de'",
                "html_theme = 'doxtr_saffron'",
            ]
        ),
        encoding="utf-8",
    )
    (src / "index.rst").write_text("Start\n=====\n\nHallo Welt.\n", encoding="utf-8")
    out = tmp_path / "out_de"
    Sphinx(src, src, out, tmp_path / "dt_ml", buildername="html").build(force_all=True)

    html = (out / "index.html").read_text(encoding="utf-8")
    assert ">Rezepte<" in html
    assert ">Werkzeuge<" in html
    assert 'data-saffron-lang="de"' in html
    assert 'data-saffron-lang-menu' in html
    assert 'href="../mt/index.html"' in html
    assert 'hreflang="mt" href="https://example.org/mt/index.html"' in html
    assert 'hreflang="x-default" href="https://example.org/en/index.html"' in html
    assert (out / "_static" / "doxtr-saffron-i18n.js").is_file()
    i18n_js = (out / "_static" / "doxtr-saffron-i18n.js").read_text(encoding="utf-8")
    assert "window.__DOXTR_SAFFRON_I18N__" in i18n_js
    assert '"hobz"' in i18n_js
    assert '"brot"' in i18n_js

    # Verify JS cross-lingual finder & excluded-food matching via node
    static_dir = Path(__file__).resolve().parent.parent / "doxtr_html_layout_saffron" / "static"
    finder_js = static_dir / "doxtr-recipe-finder.js"
    planner_js = static_dir / "doxtr-meal-planner.js"
    script = f"""
const assert = require("assert");
const fs = require("fs");
global.window = {{}};
eval(fs.readFileSync({json.dumps(str(out / '_static' / 'doxtr-saffron-i18n.js'))}, "utf8"));
const finder = require({json.dumps(str(finder_js))});
const mp = require({json.dumps(str(planner_js))});
global.window.DoxtrMealPlanner = mp;

const hobz = {{
  title: "Ħobż tal-Malti",
  localizedName: "Maltesisches Sauerteigbrot",
  alternateNames: ["Maltese Sourdough Bread"],
  searchTerms: "hobz tal malti maltese bread brot pain pane pan",
  summary: "Crusty hearth loaf",
  course: "bread & baking",
  cuisine: "maltese",
  ingredients: ["500 g bread flour"],
  tags: ["sourdough"],
  allergens: ["gluten"]
}};
assert.strictEqual(finder.foldText("Ħobż tal-Malti"), "hobz tal malti");
assert.strictEqual(finder.matchesRecipe(hobz, {{ query: "Brot" }}), true);
assert.strictEqual(finder.matchesRecipe(hobz, {{ query: "hobz tal malti" }}), true);
assert.strictEqual(finder.matchesRecipe(hobz, {{ query: "maltese bread" }}), true);
assert.strictEqual(finder.matchesRecipe({{ title: "Hildabrötchen", ingredients: ["100 g almonds"], tags: [], allergens: ["nuts"] }}, {{ excludeFoods: "Mandeln" }}), false);
assert.strictEqual(finder.matchesRecipe({{ title: "Charred Broccolini", ingredients: ["30 g geröstete Mandelstifte"], tags: [], allergens: ["nuts"] }}, {{ excludeFoods: "Mandeln" }}), false);
assert.strictEqual(finder.matchesRecipe({{ title: "Dark Chocolate Torte", ingredients: ["100 ml panna fresca", "40 g almond flour"], tags: ["dessert"], allergens: ["nuts"] }}, {{ query: "Brot" }}), false);
assert.strictEqual(finder.matchesRecipe({{ title: "Butternut Velouté", ingredients: ["1 l brodo vegetale"], tags: ["soup"], allergens: [] }}, {{ query: "Brot" }}), false);
assert.strictEqual(finder.matchesRecipe({{ title: "Hildabrötchen", ingredients: ["750 g flour"], tags: ["cookies"], allergens: ["gluten"] }}, {{ query: "Brot" }}), false);
assert.strictEqual(finder.matchesRecipe({{ title: "Stew", ingredients: ["1 l broth"], tags: [], allergens: [] }}, {{ query: "Brot" }}), false);
assert.strictEqual(finder.matchesRecipe({{ title: "Baslerbrot", ingredients: ["500 g Halbweissmehl"], tags: ["swiss"], allergens: ["gluten"] }}, {{ query: "Brot" }}), true);
assert.strictEqual(finder.matchesRecipe({{ title: "Baslerbrot", ingredients: ["500 g Halbweissmehl"], tags: ["swiss"], allergens: ["gluten"] }}, {{ query: "bread" }}), true);
console.log("JS_MULTILINGUAL_OK");
"""
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    assert "JS_MULTILINGUAL_OK" in proc.stdout


def test_lang_dropdown_opaque_tokens_and_downloads_page(tmp_path: Path) -> None:
    css = (
        Path(__file__).resolve().parent.parent
        / "doxtr_html_layout_saffron"
        / "static"
        / "doxtr-saffron.css"
    ).read_text(encoding="utf-8")
    for bad in ("--doxtr-surface", "--doxtr-border", "--doxtr-text", "--doxtr-primary", "--doxtr-page", "--doxtr-font-body"):
        assert bad not in css, f"Undefined CSS variable {bad} leaked into doxtr-saffron.css"
    assert ".saffron-lang-dropdown {" in css
    assert "background-color: var(--dd-bg);" in css

    src = tmp_path / "src_dl"
    src.mkdir()
    (src / "conf.py").write_text(
        "\n".join(
            [
                "project = 'DownloadsTest'",
                "language = 'de'",
                "extensions = ['doxtr_theme_saffron', 'doxtr_html_layout_saffron']",
                "doxtr_theme_saffron_languages = ['en', 'de', 'fr', 'it', 'es', 'mt']",
                "doxtr_theme_saffron_downloads_enabled = True",
                "html_theme = 'doxtr_saffron'",
            ]
        ),
        encoding="utf-8",
    )
    (src / "index.rst").write_text("Start\n=====\n\nHallo.\n", encoding="utf-8")
    out = tmp_path / "out_dl"
    Sphinx(src, src, out, tmp_path / "dt_dl", buildername="html").build(force_all=True)

    assert (out / "downloads.html").is_file()
    assert (out / "_static" / "doxtr-downloads.js").is_file()
    dl_html = (out / "downloads.html").read_text(encoding="utf-8")
    assert 'data-saffron-downloads' in dl_html
    assert 'data-saffron-default-lang="de"' in dl_html
    assert "Kochbuch-Downloads" in dl_html
    idx_html = (out / "index.html").read_text(encoding="utf-8")
    assert "data-saffron-downloads-link" in idx_html
    assert 'href="downloads.html"' in idx_html


def test_multi_category_finder_and_remix_via_node() -> None:
    import shutil
    node = shutil.which("node")
    if not node:
        pytest.skip("node not installed")
    static_dir = Path(__file__).resolve().parent.parent / "doxtr_html_layout_saffron" / "static"
    finder_js = str(static_dir / "doxtr-recipe-finder.js")
    remix_js = str(static_dir / "doxtr-recipe-remix.js")
    script = f"""
const assert = require("assert");
const finder = require({json.dumps(finder_js)});
const remix = require({json.dumps(remix_js)});

const gb = {{
  title: "Grießbrei",
  course: "desserts",
  courses: ["desserts", "mains"],
  diets: ["vegetarian"],
  ingredients: ["milk", "semolina", "sugar"],
  tags: ["comfort"],
  totalMin: 15
}};
assert.strictEqual(finder.matchesRecipe(gb, {{ course: "desserts" }}), true);
assert.strictEqual(finder.matchesRecipe(gb, {{ course: "mains" }}), true);
assert.strictEqual(finder.matchesRecipe(gb, {{ course: "drinks" }}), false);
assert.strictEqual(finder.matchesRecipe(gb, {{ query: "mains" }}), true);

const state = remix.schemaToFormState({{
  "@context": "https://schema.org",
  "@type": "Recipe",
  identifier: "griessbrei",
  name: "Grießbrei",
  recipeYield: "4 servings",
  recipeCategory: ["Desserts", "Mains"],
  recipeIngredient: ["1 l milk", "100 g semolina"],
  recipeInstructions: [{{ "@type": "HowToStep", text: "Simmer for 5 min." }}]
}});
assert.strictEqual(state.course, "Desserts, Mains");
const ldMulti = remix.buildRecipeJsonLd(state);
assert.deepStrictEqual(ldMulti.recipeCategory, ["Desserts", "Mains"]);

const ldSingle = remix.buildRecipeJsonLd({{ ...state, course: "Mains" }});
assert.strictEqual(ldSingle.recipeCategory, "Mains");
const ldDedup = remix.buildRecipeJsonLd({{ ...state, course: "Desserts, Mains, desserts" }});
assert.deepStrictEqual(ldDedup.recipeCategory, ["Desserts", "Mains"]);

const gbHier = {{
  title: "Grießbrei",
  course: "desserts",
  courses: ["desserts", "desserts / puddings & sweet porridges", "mains", "mains / sweet mains"],
  diets: ["vegetarian"],
  ingredients: ["milk", "semolina"],
  tags: [],
  totalMin: 15
}};
assert.strictEqual(finder.matchesRecipe(gbHier, {{ course: "mains" }}), true);
assert.strictEqual(finder.matchesRecipe(gbHier, {{ course: "mains / sweet mains" }}), true);
assert.strictEqual(finder.matchesRecipe(gbHier, {{ course: "mains / pasta & noodles" }}), false);
assert.strictEqual(finder.matchesRecipe(gbHier, {{ course: "desserts / puddings & sweet porridges" }}), true);
const stHier = remix.schemaToFormState({{
  "@context": "https://schema.org",
  "@type": "Recipe",
  identifier: "griessbrei",
  name: "Grießbrei",
  recipeYield: "4 servings",
  recipeCategory: ["Desserts / Puddings & Sweet Porridges", "Mains / Sweet Mains"],
  recipeIngredient: ["1 l milk"],
  recipeInstructions: [{{ "@type": "HowToStep", text: "Simmer." }}]
}});
assert.strictEqual(stHier.course, "Desserts / Puddings & Sweet Porridges, Mains / Sweet Mains");
assert.deepStrictEqual(remix.buildRecipeJsonLd(stHier).recipeCategory, [
  "Desserts / Puddings & Sweet Porridges",
  "Mains / Sweet Mains"
]);
console.log("MULTI_CAT_NODE_OK");
"""
    proc = subprocess.run([node, "-e", script], capture_output=True, text=True, check=False)
    assert proc.returncode == 0, proc.stderr + proc.stdout
    assert "MULTI_CAT_NODE_OK" in proc.stdout


def test_nutrition_filters_and_sorting_via_node() -> None:
    import shutil

    node = shutil.which("node")
    assert node is not None
    static_dir = Path(html_saffron.__file__).resolve().parent / "static"
    finder_js = str(static_dir / "doxtr-recipe-finder.js")

    script = f"""
const assert = require("assert");
const finder = require({json.dumps(finder_js)});

const items = [
  {{
    order: 0, title: "Herb Roast Chicken", diets: [], ingredients: [],
    calories: 540, protein: 44, carbs: 6, fat: 37, fiber: 2,
    kcal100g: 222, protein100g: 15.8, carbs100g: 2.4, fat100g: 16.5, fiber100g: 0.4,
    totalMin: 75
  }},
  {{
    order: 1, title: "Baslerbrot", diets: ["vegan"], ingredients: [],
    calories: 1764, protein: 64.9, carbs: 344.1, fat: 8.9, fiber: 27.8,
    kcal100g: 194, protein100g: 7.2, carbs100g: 37.9, fat100g: 1.0, fiber100g: 3.1,
    totalMin: 180
  }},
  {{
    order: 2, title: "Hildabroetchen", diets: [], ingredients: [],
    calories: 201, protein: 2.0, carbs: 31.0, fat: 7.8, fiber: 0.6,
    kcal100g: 414, protein100g: 4.2, carbs100g: 63.9, fat100g: 16.1, fiber100g: 1.2,
    totalMin: 60
  }},
  {{
    order: 3, title: "Butternut Squash Veloute", diets: ["vegetarian"], ingredients: [],
    calories: 290, protein: 6.0, carbs: 31.0, fat: 17.0, fiber: 6.9,
    kcal100g: 65, protein100g: 1.4, carbs100g: 7.3, fat100g: 3.9, fiber100g: 1.2,
    totalMin: 40
  }},
  {{
    order: 4, title: "Mystery Recipe", diets: [], ingredients: [],
    calories: NaN, protein: NaN, carbs: NaN, fat: NaN, fiber: NaN,
    kcal100g: NaN, protein100g: NaN, carbs100g: NaN, fat100g: NaN, fiber100g: NaN,
    totalMin: 20
  }}
];

assert.deepStrictEqual(finder.computeNutritionPresets(items[0]), ["high-protein", "low-carb"]);
assert.strictEqual(finder.computeNutritionPresets(items[1]).includes("high-protein"), false);
assert.strictEqual(finder.computeNutritionPresets(items[1]).includes("high-carb"), true);
assert.strictEqual(finder.computeNutritionPresets(items[1]).includes("low-fat"), true);
assert.strictEqual(finder.computeNutritionPresets(items[1]).includes("high-fiber"), true);
assert.strictEqual(finder.computeNutritionPresets(items[2]).includes("high-carb"), true);
assert.strictEqual(finder.computeNutritionPresets(items[2]).includes("low-calorie"), false);
assert.strictEqual(finder.computeNutritionPresets(items[3]).includes("low-calorie"), true);
assert.strictEqual(finder.computeNutritionPresets(items[3]).includes("low-carb"), true);
assert.strictEqual(finder.computeNutritionPresets(items[3]).includes("high-fiber"), false);

assert.strictEqual(finder.matchesRecipe(items[0], {{ nutritionPresets: ["high-protein", "low-carb"] }}), true);
assert.strictEqual(finder.matchesRecipe(items[1], {{ nutritionPresets: ["high-protein"] }}), false);
// Default basis (no nutritionBasis passed) is per-100g
assert.strictEqual(finder.matchesRecipe(items[1], {{ minProtein: 10 }}), false);
assert.strictEqual(finder.matchesRecipe(items[0], {{ minProtein: 10 }}), true);
assert.strictEqual(finder.matchesRecipe(items[1], {{ nutritionBasis: "serving", minProtein: 50 }}), true);
assert.strictEqual(finder.matchesRecipe(items[0], {{ nutritionBasis: "100g", minProtein: 12, maxCarbs: 5 }}), true);
assert.strictEqual(finder.matchesRecipe(items[0], {{ nutritionBasis: "serving", minProtein: 50 }}), false);
assert.strictEqual(finder.matchesRecipe(items[4], {{ nutritionBasis: "serving", maxCalories: 500 }}), false);

// Every sort mode places missing nutrition LAST (asc & desc)
const modes = [
  "protein_desc", "protein_asc",
  "carbs_asc", "carbs_desc",
  "calories_asc", "calories_desc",
  "fat_asc", "fat_desc",
  "fiber_desc",
];
for (const m of modes) {{
  const sorted = finder.sortRecipes(items, m);
  assert.strictEqual(sorted[sorted.length - 1].title, "Mystery Recipe", m + " missing last");
}}
assert.strictEqual(finder.sortRecipes(items, "protein_desc")[0].title, "Herb Roast Chicken");
assert.strictEqual(finder.sortRecipes(items, "protein_asc")[0].title, "Butternut Squash Veloute");
assert.strictEqual(finder.sortRecipes(items, "carbs_asc")[0].title, "Herb Roast Chicken");
assert.strictEqual(finder.sortRecipes(items, "carbs_desc")[0].title, "Hildabroetchen");
assert.strictEqual(finder.sortRecipes(items, "calories_asc")[0].title, "Butternut Squash Veloute");
assert.strictEqual(finder.sortRecipes(items, "calories_desc")[0].title, "Hildabroetchen");
assert.strictEqual(finder.sortRecipes(items, "fat_asc")[0].title, "Baslerbrot");
assert.strictEqual(finder.sortRecipes(items, "fat_desc")[0].title, "Herb Roast Chicken");
assert.strictEqual(finder.sortRecipes(items, "fiber_desc")[0].title, "Baslerbrot");
console.log("NUTR_FINDER_NODE_OK");
"""
    proc = subprocess.run([node, "-e", script], capture_output=True, text=True, check=False)
    assert proc.returncode == 0, proc.stderr + proc.stdout
    assert "NUTR_FINDER_NODE_OK" in proc.stdout

