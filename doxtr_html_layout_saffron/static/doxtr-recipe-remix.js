/*!
 * Doxtr Saffron — Client-Side Recipe Remix Editor, Importer & Bookmarklet.
 * 100% static HTML5 (zero backend required; never loaded in EPUB3).
 *
 * Exports pure helper functions on ``window.DoxtrRecipeRemix`` and CommonJS
 * ``module.exports`` for Node.js unit testing.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.DoxtrRecipeRemix = api;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null), function () {
  "use strict";

  var IMPORT_HASH_PREFIX = "#saffron-import=";
  var BLOAT_KEYS = [
    "review",
    "video",
    "publisher",
    "mainEntityOfPage",
    "comment",
    "commentCount",
    "interactionStatistic",
    "potentialAction",
    "thumbnailUrl",
    "speakable",
    "@id"
  ];
  var DIET_URI_TO_LABEL = {
    VeganDiet: "vegan",
    VegetarianDiet: "vegetarian",
    GlutenFreeDiet: "gluten-free",
    LowLactoseDiet: "dairy-free",
    DiabeticDiet: "diabetic",
    HalalDiet: "halal",
    HinduDiet: "hindu",
    KosherDiet: "kosher",
    LowCalorieDiet: "low-calorie",
    LowFatDiet: "low-fat",
    LowSaltDiet: "low-salt"
  };
  var DIET_LABEL_TO_URI = {
    vegan: "https://schema.org/VeganDiet",
    vegetarian: "https://schema.org/VegetarianDiet",
    "gluten-free": "https://schema.org/GlutenFreeDiet",
    "gluten free": "https://schema.org/GlutenFreeDiet",
    "dairy-free": "https://schema.org/LowLactoseDiet",
    "dairy free": "https://schema.org/LowLactoseDiet",
    "lactose-free": "https://schema.org/LowLactoseDiet",
    "low-calorie": "https://schema.org/LowCalorieDiet",
    "low-fat": "https://schema.org/LowFatDiet",
    "low-salt": "https://schema.org/LowSaltDiet",
    kosher: "https://schema.org/KosherDiet",
    halal: "https://schema.org/HalalDiet"
  };

  function slugify(text) {
    var s = String(text || "");
    if (s.normalize) {
      s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    }
    s = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return s || "my-recipe";
  }

  function decodeEntities(raw) {
    return String(raw || "")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&nbsp;/gi, " ")
      .replace(/&#(\d+);/g, function (_, n) {
        return String.fromCharCode(parseInt(n, 10));
      })
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) {
        return String.fromCharCode(parseInt(h, 16));
      });
  }

  function cleanText(raw) {
    return decodeEntities(String(raw || ""))
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function formatIsoDuration(raw) {
    var text = String(raw || "").trim();
    if (!text) return "";
    if (/^P(?:(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+S)?)?)$/i.test(text)) {
      return text.toUpperCase();
    }
    var hours = 0;
    var mins = 0;
    var hMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:hours?|hrs?|hr|h)\b/i);
    var mMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:minutes?|mins?|min|m)\b/i);
    var dMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:days?|d)\b/i);
    if (dMatch) hours += parseFloat(dMatch[1].replace(",", ".")) * 24;
    if (hMatch) hours += parseFloat(hMatch[1].replace(",", "."));
    if (mMatch) mins += parseFloat(mMatch[1].replace(",", "."));
    if (!dMatch && !hMatch && !mMatch && /^\d+$/.test(text)) {
      mins = parseInt(text, 10);
    }
    var totalMin = Math.round(hours * 60 + mins);
    if (!totalMin || totalMin <= 0) return "";
    var outH = Math.floor(totalMin / 60);
    var outM = totalMin % 60;
    var out = "PT";
    if (outH > 0) out += outH + "H";
    if (outM > 0) out += outM + "M";
    return out === "PT" ? "" : out;
  }

  function isoToHumanDuration(iso) {
    var text = String(iso || "").trim();
    if (!text) return "";
    var m = text.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/i);
    if (!m) return text;
    var days = parseInt(m[1] || "0", 10);
    var hours = parseInt(m[2] || "0", 10) + days * 24;
    var mins = parseInt(m[3] || "0", 10);
    var parts = [];
    if (hours > 0) parts.push(hours + " h");
    if (mins > 0) parts.push(mins + " min");
    return parts.join(" ");
  }

  function parseGroupedIngredients(text) {
    var lines = String(text || "").split(/\r?\n/);
    var recipeIngredient = [];
    var groups = [];
    var current = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var grp = line.match(/^\[\s*(.+?)\s*\]$/);
      if (grp) {
        current = { name: grp[1], count: 0 };
        groups.push(current);
        continue;
      }
      recipeIngredient.push(line);
      if (current) {
        current.count += 1;
      }
    }
    var nonEmptyGroups = groups.filter(function (g) {
      return g.count > 0;
    });
    return {
      recipeIngredient: recipeIngredient,
      ingredientGroups: nonEmptyGroups
    };
  }

  function formatGroupedIngredients(recipeIngredient, ingredientGroups) {
    var ings = Array.isArray(recipeIngredient) ? recipeIngredient : [];
    var groups = Array.isArray(ingredientGroups) ? ingredientGroups : [];
    if (!groups.length) return ings.join("\n");
    var lines = [];
    var idx = 0;
    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g] || {};
      var count = parseInt(grp.count || "0", 10);
      if (grp.name && count > 0) {
        if (lines.length) lines.push("");
        lines.push("[" + grp.name + "]");
      }
      for (var c = 0; c < count && idx < ings.length; c++) {
        lines.push(String(ings[idx++]));
      }
    }
    while (idx < ings.length) {
      lines.push(String(ings[idx++]));
    }
    return lines.join("\n");
  }

  function stripBloat(schema) {
    var out = {};
    if (!schema || typeof schema !== "object") return out;
    Object.keys(schema).forEach(function (k) {
      if (BLOAT_KEYS.indexOf(k) === -1) {
        out[k] = schema[k];
      }
    });
    return out;
  }

  function extractPropMap(schema) {
    var map = {};
    var arr = schema && Array.isArray(schema.additionalProperty) ? schema.additionalProperty : [];
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i];
      if (item && typeof item === "object" && item.name) {
        map[String(item.name)] = item.value;
      }
    }
    return map;
  }

  function extractImageUrl(imageField) {
    if (!imageField) return "";
    if (typeof imageField === "string") return imageField.trim();
    if (Array.isArray(imageField)) {
      for (var i = 0; i < imageField.length; i++) {
        var found = extractImageUrl(imageField[i]);
        if (found) return found;
      }
      return "";
    }
    if (typeof imageField === "object") {
      var u = imageField.url || imageField.contentUrl || "";
      if (Array.isArray(u)) u = u[0] || "";
      return String(u || "").trim();
    }
    return "";
  }

  function extractImageEntries(imageField) {
    var out = [];
    var seen = {};
    function visit(item) {
      if (!item) return;
      if (Array.isArray(item)) {
        for (var i = 0; i < item.length; i++) visit(item[i]);
        return;
      }
      if (typeof item === "string") {
        var u = item.trim().replace(/^(?:\.\.\/)+_images\//, "../images/").replace(/^_images\//, "../images/");
        if (u && !seen[u]) {
          seen[u] = true;
          out.push({ "@type": "ImageObject", url: u });
        }
        return;
      }
      if (typeof item === "object") {
        var raw = item.url || item.contentUrl || "";
        var urls = Array.isArray(raw) ? raw : [raw];
        var cap = cleanText(item.caption || item.name || "");
        for (var j = 0; j < urls.length; j++) {
          var us = String(urls[j] || "").trim().replace(/^(?:\.\.\/)+_images\//, "../images/").replace(/^_images\//, "../images/");
          if (us && !seen[us]) {
            seen[us] = true;
            var obj = { "@type": "ImageObject", url: us };
            if (cap) obj.caption = cap;
            out.push(obj);
          }
        }
      }
    }
    visit(imageField);
    return out;
  }

  function flattenInstructions(raw) {
    var steps = [];
    var stepImages = [];
    var notes = [];
    function visit(item) {
      if (!item) return;
      if (typeof item === "string") {
        var t = cleanText(item);
        if (t) {
          steps.push(t);
          stepImages.push([]);
        }
        return;
      }
      if (Array.isArray(item)) {
        item.forEach(visit);
        return;
      }
      if (typeof item === "object") {
        var tp = String(item["@type"] || "");
        if (tp === "HowToSection" || Array.isArray(item.itemListElement)) {
          visit(item.itemListElement);
          return;
        }
        if (tp === "HowToTip") {
          var nt = cleanText(item.text || item.description || "");
          if (nt) notes.push(nt);
          return;
        }
        var st = cleanText(item.text || item.name || item.description || "");
        if (st) {
          steps.push(st);
          stepImages.push(extractImageEntries(item.image));
        }
      }
    }
    visit(raw);
    return { steps: steps, stepImages: stepImages, notes: notes };
  }

  function normalizeDietLabels(rawDiet) {
    if (!rawDiet) return [];
    var list = Array.isArray(rawDiet) ? rawDiet : [rawDiet];
    return list
      .map(function (d) {
        var s = String(d || "").trim();
        var tail = s.split("/").pop();
        return DIET_URI_TO_LABEL[tail] || tail.toLowerCase();
      })
      .filter(Boolean);
  }

  function normalizeStringList(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map(function (x) { return cleanText(x); }).filter(Boolean);
    }
    return String(raw)
      .split(",")
      .map(function (x) { return cleanText(x); })
      .filter(Boolean);
  }

  function inferChapter(schema, docname) {
    if (docname && docname.indexOf("/") !== -1) {
      return docname.split("/")[0];
    }
    var cat = "";
    if (schema && schema.recipeCategory) {
      cat = Array.isArray(schema.recipeCategory)
        ? String(schema.recipeCategory[0] || "")
        : String(schema.recipeCategory || "");
    }
    return cat ? slugify(cat) : "mains";
  }

  function schemaToFormState(schema, meta) {
    var m = meta || {};
    var cleaned = stripBloat(schema || {});
    var props = extractPropMap(cleaned);
    var groupList = [];
    if (props.ingredientGroups) {
      try {
        var parsedGroups = typeof props.ingredientGroups === "string"
          ? JSON.parse(props.ingredientGroups)
          : props.ingredientGroups;
        if (Array.isArray(parsedGroups)) groupList = parsedGroups;
      } catch (_err) {
        groupList = [];
      }
    }

    var inst = flattenInstructions(cleaned.recipeInstructions);
    var rawYield = Array.isArray(cleaned.recipeYield)
      ? cleaned.recipeYield[0]
      : (cleaned.recipeYield || "");
    var rawCat = Array.isArray(cleaned.recipeCategory)
      ? cleaned.recipeCategory.map(cleanText).filter(Boolean).join(", ")
      : cleanText(cleaned.recipeCategory || "");
    var rawCuisine = Array.isArray(cleaned.recipeCuisine)
      ? cleaned.recipeCuisine[0]
      : (cleaned.recipeCuisine || "");
    var author = "";
    if (typeof cleaned.author === "string") {
      author = cleaned.author;
    } else if (Array.isArray(cleaned.author) && cleaned.author[0]) {
      author = typeof cleaned.author[0] === "string" ? cleaned.author[0] : (cleaned.author[0].name || "");
    } else if (cleaned.author && typeof cleaned.author === "object") {
      author = cleaned.author.name || "";
    }

    var allImgEntries = extractImageEntries(cleaned.image);
    var imgUrl = allImgEntries.length ? allImgEntries[0].url : "";
    var imgCaption = allImgEntries.length && allImgEntries[0].caption ? allImgEntries[0].caption : "";
    var extraImages = allImgEntries.length > 1 ? allImgEntries.slice(1) : [];

    var toolList = [];
    if (Array.isArray(cleaned.tool)) {
      toolList = cleaned.tool
        .map(function (t) {
          return typeof t === "string" ? cleanText(t) : cleanText(t && t.name);
        })
        .filter(Boolean);
    }

    var origTitle = cleanText(cleaned.name || "");
    var isFork = Boolean(m.asCopy);
    var finalTitle = isFork && origTitle ? origTitle + " (Copy)" : origTitle;
    var origId = cleaned.identifier ? String(cleaned.identifier) : slugify(origTitle);
    var finalSlug = isFork ? slugify(origId + "-copy") : slugify(origId);
    var basedOn = cleaned.isBasedOn
      ? String(cleaned.isBasedOn)
      : (isFork ? origId : (m.sourceRef || ""));

    var preserved = {};
    if (cleaned.hasPart && !isFork) preserved.hasPart = cleaned.hasPart;
    else if (cleaned.hasPart && isFork) preserved.hasPart = cleaned.hasPart;
    if (cleaned.nutrition) preserved.nutrition = cleaned.nutrition;
    if (cleaned.aggregateRating) preserved.aggregateRating = cleaned.aggregateRating;
    if (imgCaption) preserved.imageCaption = imgCaption;
    if (extraImages.length) preserved.extraImages = extraImages;
    if (inst.stepImages && inst.stepImages.some(function (arr) { return arr.length > 0; })) {
      preserved.stepImages = inst.stepImages;
    }

    return {
      name: finalTitle,
      slug: finalSlug,
      chapter: m.chapter || inferChapter(cleaned, m.docname || ""),
      subtitle: cleanText(props.subtitle || ""),
      description: cleanText(cleaned.description || ""),
      recipeYield: cleanText(rawYield || "4 servings"),
      prepTime: isoToHumanDuration(cleaned.prepTime || ""),
      cookTime: isoToHumanDuration(cleaned.cookTime || ""),
      restTime: cleanText(props.restTime || ""),
      difficulty: cleanText(props.difficulty || ""),
      course: cleanText(rawCat || ""),
      cuisine: cleanText(rawCuisine || ""),
      diets: normalizeDietLabels(cleaned.suitableForDiet).join(", "),
      tags: normalizeStringList(cleaned.keywords).join(", "),
      author: cleanText(author),
      isBasedOn: cleanText(basedOn),
      image: imgUrl,
      ingredients: formatGroupedIngredients(cleaned.recipeIngredient || [], groupList),
      steps: inst.steps.join("\n"),
      equipment: toolList.join("\n"),
      note: inst.notes.join("\n\n"),
      preserved: preserved
    };
  }

  function buildRecipeJsonLd(state) {
    var s = state || {};
    var title = String(s.name || "").trim() || "Untitled Recipe";
    var slug = slugify(s.slug || title);
    var today = new Date().toISOString().slice(0, 10);

    var doc = {
      "@context": "https://schema.org",
      "@type": "Recipe",
      identifier: slug,
      name: title
    };

    if (String(s.description || "").trim()) doc.description = String(s.description).trim();
    if (String(s.author || "").trim()) {
      doc.author = { "@type": "Person", name: String(s.author).trim() };
    }
    doc.datePublished = today;
    if (String(s.isBasedOn || "").trim()) doc.isBasedOn = String(s.isBasedOn).trim();
    if (String(s.recipeYield || "").trim()) doc.recipeYield = String(s.recipeYield).trim();

    var prepIso = formatIsoDuration(s.prepTime);
    var cookIso = formatIsoDuration(s.cookTime);
    var restIso = formatIsoDuration(s.restTime);
    if (prepIso) doc.prepTime = prepIso;
    if (cookIso) doc.cookTime = cookIso;
    if (prepIso || cookIso || restIso) {
      var totalMin = 0;
      [prepIso, cookIso, restIso].forEach(function (iso) {
        var m = String(iso || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/i);
        if (m) {
          totalMin += parseInt(m[1] || "0", 10) * 1440;
          totalMin += parseInt(m[2] || "0", 10) * 60;
          totalMin += parseInt(m[3] || "0", 10);
        }
      });
      if (totalMin > 0) {
        doc.totalTime = formatIsoDuration(String(totalMin));
      }
    }

    var courseCats = [];
    var seenCourseCats = {};
    String(s.course || "")
      .split(",")
      .forEach(function (part) {
        var c = String(part || "").trim();
        var low = c.toLowerCase();
        if (c && !seenCourseCats[low]) {
          seenCourseCats[low] = true;
          courseCats.push(c);
        }
      });
    if (courseCats.length === 1) doc.recipeCategory = courseCats[0];
    else if (courseCats.length > 1) doc.recipeCategory = courseCats;
    if (String(s.cuisine || "").trim()) doc.recipeCuisine = String(s.cuisine).trim();

    var diets = normalizeStringList(s.diets).map(function (d) {
      return DIET_LABEL_TO_URI[d.toLowerCase()] || d;
    });
    if (diets.length) doc.suitableForDiet = diets;

    var tags = normalizeStringList(s.tags);
    if (tags.length) doc.keywords = tags.join(", ");

    var img = String(s.image || "").trim();
    var extraList =
      s.includeExtraImages !== false && s.preserved && Array.isArray(s.preserved.extraImages)
        ? s.preserved.extraImages
        : [];
    if (img) {
      var imgObj = { "@type": "ImageObject", url: img };
      if (s.preserved && s.preserved.imageCaption) {
        imgObj.caption = s.preserved.imageCaption;
      }
      doc.image = extraList.length ? [imgObj].concat(extraList) : imgObj;
    } else if (extraList.length) {
      doc.image = extraList.length === 1 ? extraList[0] : extraList;
    }

    if (s.preserved && s.preserved.aggregateRating) {
      doc.aggregateRating = s.preserved.aggregateRating;
    }

    var grouped = parseGroupedIngredients(s.ingredients || "");
    doc.recipeIngredient = grouped.recipeIngredient;

    var stepLines = String(s.steps || "")
      .split(/\r?\n/)
      .map(function (x) { return x.trim(); })
      .filter(Boolean);
    var stepImagesPreserved =
      s.preserved && Array.isArray(s.preserved.stepImages) ? s.preserved.stepImages : [];
    var instructions = stepLines.map(function (text, idx) {
      var stepObj = { "@type": "HowToStep", text: text };
      var sImgs = stepImagesPreserved[idx];
      if (Array.isArray(sImgs) && sImgs.length === 1) {
        stepObj.image = sImgs[0];
      } else if (Array.isArray(sImgs) && sImgs.length > 1) {
        stepObj.image = sImgs;
      }
      return stepObj;
    });
    var noteText = String(s.note || "").trim();
    if (noteText) {
      instructions.push({
        "@type": "HowToTip",
        additionalType: "tip",
        name: "Chef's Note",
        text: noteText
      });
    }
    doc.recipeInstructions = instructions;

    var equipItems = String(s.equipment || "")
      .split(/\r?\n|,/)
      .map(function (x) { return x.trim(); })
      .filter(Boolean);
    if (equipItems.length) {
      doc.tool = equipItems.map(function (name) {
        return { "@type": "HowToTool", name: name };
      });
    }

    if (s.preserved && s.preserved.nutrition) doc.nutrition = s.preserved.nutrition;
    if (s.preserved && s.preserved.hasPart) doc.hasPart = s.preserved.hasPart;

    var props = [];
    if (String(s.subtitle || "").trim()) {
      props.push({ "@type": "PropertyValue", name: "subtitle", value: String(s.subtitle).trim() });
    }
    if (String(s.difficulty || "").trim()) {
      props.push({ "@type": "PropertyValue", name: "difficulty", value: String(s.difficulty).trim() });
    }
    if (String(s.restTime || "").trim()) {
      props.push({ "@type": "PropertyValue", name: "restTime", value: String(s.restTime).trim() });
    }
    if (grouped.ingredientGroups.length) {
      props.push({
        "@type": "PropertyValue",
        name: "ingredientGroups",
        value: JSON.stringify(grouped.ingredientGroups)
      });
    }
    if (props.length) doc.additionalProperty = props;

    return doc;
  }

  function isRecipeObject(obj) {
    if (!obj || typeof obj !== "object") return false;
    var t = obj["@type"];
    if (!t) return false;
    if (Array.isArray(t)) {
      return t.some(function (x) { return /(?:^|[/:])Recipe$/i.test(String(x)); });
    }
    return /(?:^|[/:])Recipe$/i.test(String(t));
  }

  function findRecipeInJson(data) {
    if (!data) return null;
    if (Array.isArray(data)) {
      for (var i = 0; i < data.length; i++) {
        var found = findRecipeInJson(data[i]);
        if (found) return found;
      }
      return null;
    }
    if (typeof data === "object") {
      if (isRecipeObject(data)) return data;
      if (Array.isArray(data["@graph"])) {
        return findRecipeInJson(data["@graph"]);
      }
      if (data.mainEntity) {
        return findRecipeInJson(data.mainEntity);
      }
    }
    return null;
  }

  function extractMicrodataFromHtml(htmlText) {
    if (!/itemtype\s*=\s*["'][^"']*schema\.org\/Recipe/i.test(htmlText)) {
      return null;
    }
    function grabAll(prop) {
      var vals = [];
      var re = new RegExp(
        "<([a-z0-9]+)[^>]*itemprop\\s*=\\s*[\"']" + prop + "[\"'][^>]*>([\\s\\S]*?)<\\/\\1>",
        "gi"
      );
      var m;
      while ((m = re.exec(htmlText)) !== null) {
        var tag = m[0];
        var cm = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
        var val = cleanText(cm ? cm[1] : m[2]);
        if (val) vals.push(val);
      }
      // Also match self-closing meta/img itemprop tags
      var selfRe = new RegExp(
        "<(?:meta|link|img)[^>]*itemprop\\s*=\\s*[\"']" + prop + "[\"'][^>]*>",
        "gi"
      );
      while ((m = selfRe.exec(htmlText)) !== null) {
        var attr = m[0].match(/\b(?:content|src|href)\s*=\s*["']([^"']+)["']/i);
        if (attr && attr[1]) {
          var s = cleanText(attr[1]);
          if (s && vals.indexOf(s) === -1) vals.push(s);
        }
      }
      return vals;
    }

    var name = grabAll("name")[0] || "";
    var ings = grabAll("recipeIngredient").concat(grabAll("ingredients"));
    var steps = grabAll("recipeInstructions");
    if (!name && !ings.length && !steps.length) return null;

    var rec = {
      "@context": "https://schema.org",
      "@type": "Recipe",
      name: name || "Imported Recipe",
      recipeIngredient: ings,
      recipeInstructions: steps.map(function (s) { return { "@type": "HowToStep", text: s }; })
    };
    var desc = grabAll("description")[0];
    var yld = grabAll("recipeYield")[0];
    var prep = grabAll("prepTime")[0];
    var cook = grabAll("cookTime")[0];
    var cat = grabAll("recipeCategory")[0];
    var cui = grabAll("recipeCuisine")[0];
    var img = grabAll("image")[0];
    if (desc) rec.description = desc;
    if (yld) rec.recipeYield = yld;
    if (prep) rec.prepTime = prep;
    if (cook) rec.cookTime = cook;
    if (cat) rec.recipeCategory = cat;
    if (cui) rec.recipeCuisine = cui;
    if (img) rec.image = img;
    return rec;
  }

  function parsePlainTextRecipe(text) {
    var lines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); });
    var nonEmpty = lines.filter(Boolean);
    if (!nonEmpty.length) {
      throw new Error("Paste JSON-LD, webpage HTML, or recipe text first.");
    }
    var title = nonEmpty[0].replace(/^#+\s*/, "");
    var section = "body";
    var ings = [];
    var steps = [];
    var desc = [];
    for (var i = 1; i < lines.length; i++) {
      var line = lines[i];
      if (!line) continue;
      if (/^(?:ingredients?|zutaten)\s*:?$/i.test(line)) {
        section = "ings";
        continue;
      }
      if (/^(?:steps?|instructions?|directions?|method|zubereitung)\s*:?$/i.test(line)) {
        section = "steps";
        continue;
      }
      if (section === "ings") {
        ings.push(line.replace(/^[-*•]\s+/, ""));
      } else if (section === "steps") {
        steps.push(line.replace(/^\d+[.)]\s+/, "").replace(/^[-*•]\s+/, ""));
      } else if (/^[-*•]\s+/.test(line)) {
        ings.push(line.replace(/^[-*•]\s+/, ""));
      } else if (/^\d+[.)]\s+/.test(line)) {
        steps.push(line.replace(/^\d+[.)]\s+/, ""));
      } else {
        desc.push(line);
      }
    }
    return {
      "@context": "https://schema.org",
      "@type": "Recipe",
      name: title,
      description: desc.join(" "),
      recipeIngredient: ings,
      recipeInstructions: steps.map(function (s) { return { "@type": "HowToStep", text: s }; })
    };
  }

  function parseImportInput(rawText) {
    var text = String(rawText || "").trim();
    if (!text) {
      throw new Error("Paste JSON-LD, webpage HTML, or plain-text recipe first.");
    }
    // 1) Raw JSON / JSON-LD
    if (text.charAt(0) === "{" || text.charAt(0) === "[") {
      var parsed = JSON.parse(text);
      var rec = findRecipeInJson(parsed);
      if (rec) return { recipe: stripBloat(rec), format: "json-ld" };
      if (parsed && typeof parsed === "object" && (parsed.name || parsed.recipeIngredient)) {
        parsed["@context"] = "https://schema.org";
        parsed["@type"] = "Recipe";
        return { recipe: stripBloat(parsed), format: "json-ld" };
      }
    }
    // 2) HTML containing <script type="application/ld+json">
    var scriptRe = /<script[^>]*type\s*=\s*["'][^"']*ld\+json[^"']*["'][^>]*>([\s\S]*?)<\/script>/gi;
    var match;
    while ((match = scriptRe.exec(text)) !== null) {
      try {
        var jsonChunk = JSON.parse(match[1].trim());
        var found = findRecipeInJson(jsonChunk);
        if (found) return { recipe: stripBloat(found), format: "json-ld" };
      } catch (_err) {
        // continue scanning subsequent ld+json tags
      }
    }
    // 3) HTML Microdata
    if (/<[a-z]/i.test(text)) {
      var md = extractMicrodataFromHtml(text);
      if (md) return { recipe: md, format: "microdata" };
    }
    // 4) Plain text fallback
    return { recipe: parsePlainTextRecipe(text), format: "plain-text" };
  }

  function utf8ToBase64Url(str) {
    var b64;
    if (typeof Buffer !== "undefined" && typeof TextEncoder === "undefined") {
      b64 = Buffer.from(str, "utf8").toString("base64");
    } else if (typeof TextEncoder !== "undefined" && typeof btoa === "function") {
      var bytes = new TextEncoder().encode(str);
      var bin = "";
      for (var i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      b64 = btoa(bin);
    } else {
      b64 = Buffer.from(str, "utf8").toString("base64");
    }
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64UrlToUtf8(b64url) {
    var b64 = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    if (typeof Buffer !== "undefined" && typeof TextDecoder === "undefined") {
      return Buffer.from(b64, "base64").toString("utf8");
    }
    if (typeof atob === "function" && typeof TextDecoder !== "undefined") {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new TextDecoder("utf-8").decode(bytes);
    }
    return Buffer.from(b64, "base64").toString("utf8");
  }

  function encodeImportHash(recipeObj) {
    return IMPORT_HASH_PREFIX + utf8ToBase64Url(JSON.stringify(stripBloat(recipeObj)));
  }

  function decodeImportHash(hashString) {
    var h = String(hashString || "");
    if (h.indexOf(IMPORT_HASH_PREFIX) !== 0) return null;
    var payload = h.slice(IMPORT_HASH_PREFIX.length);
    if (!payload) return null;
    if (payload === "clipboard") {
      return { mode: "clipboard", recipe: null };
    }
    var rawJson = base64UrlToUtf8(payload);
    var parsed = JSON.parse(rawJson);
    var rec = findRecipeInJson(parsed) || parsed;
    if (!rec || typeof rec !== "object") {
      throw new Error("Invalid recipe payload in URL hash.");
    }
    return { mode: "recipe", recipe: stripBloat(rec) };
  }

  function buildGitHubNewFileUrl(opts) {
    var o = opts || {};
    var repoUrl = String(o.repoUrl || "").trim().replace(/\/+$/, "").replace(/\.git$/i, "");
    if (!repoUrl) return { url: "", valueOmitted: false };
    var branch = String(o.branch || "main").trim() || "main";
    var sourceDir = String(o.sourceDir || "source").trim().replace(/^\/+|\/+$/g, "");
    var chapter = String(o.chapter || "").trim().replace(/^\/+|\/+$/g, "");
    var slug = slugify(o.slug || "my-recipe");
    var folderParts = [sourceDir, chapter].filter(Boolean).join("/");
    var base = repoUrl + "/new/" + encodeURIComponent(branch) + (folderParts ? "/" + folderParts : "");
    var filename = slug + ".jsonld";
    var fullUrl = base + "?filename=" + encodeURIComponent(filename) + "&value=" + encodeURIComponent(String(o.jsonText || ""));
    if (fullUrl.length > 7500) {
      return {
        url: base + "?filename=" + encodeURIComponent(filename),
        valueOmitted: true
      };
    }
    return { url: fullUrl, valueOmitted: false };
  }

  function buildBookmarkletHref(targetBaseUrl) {
    var target = String(targetBaseUrl || "").trim() || "/";
    var code = [
      "(function(){",
      "var T=" + JSON.stringify(target) + ";",
      "function ok(o){if(!o||typeof o!='object')return 0;var t=o['@type'];return Array.isArray(t)?t.some(function(x){return/Recipe$/i.test(x)}):/Recipe$/i.test(t||'')}",
      "function find(x){if(!x)return null;if(Array.isArray(x)){for(var i=0;i<x.length;i++){var f=find(x[i]);if(f)return f}return null}if(typeof x=='object'){if(ok(x))return x;if(x['@graph'])return find(x['@graph']);if(x.mainEntity)return find(x.mainEntity)}return null}",
      "var r=null,ss=document.querySelectorAll('script[type*=\"ld+json\"]');",
      "for(var i=0;i<ss.length&&!r;i++){try{r=find(JSON.parse(ss[i].textContent||''))}catch(e){}}",
      "if(!r){var m=document.querySelector('[itemtype*=\"schema.org/Recipe\"]');if(m){function ga(p){return[].map.call(m.querySelectorAll('[itemprop=\"'+p+'\"]'),function(e){return(e.getAttribute('content')||e.getAttribute('src')||e.textContent||'').trim()}).filter(Boolean)}r={'@context':'https://schema.org','@type':'Recipe',name:ga('name')[0]||document.title,description:ga('description')[0]||'',recipeYield:ga('recipeYield')[0]||'',prepTime:ga('prepTime')[0]||'',cookTime:ga('cookTime')[0]||'',image:ga('image')[0]||'',recipeIngredient:ga('recipeIngredient').concat(ga('ingredients')),recipeInstructions:ga('recipeInstructions').map(function(t){return{'@type':'HowToStep',text:t}})}}}",
      "if(!r){alert('No schema.org/Recipe data found on this page.');return}",
      "var c={};Object.keys(r).forEach(function(k){if(['review','video','publisher','comment','commentCount','mainEntityOfPage','interactionStatistic','potentialAction','thumbnailUrl','speakable','@id'].indexOf(k)<0)c[k]=r[k]});",
      "if(!c.isBasedOn)c.isBasedOn=location.href;",
      "var j=JSON.stringify(c),u=new TextEncoder().encode(j),b='';for(var i=0;i<u.length;i++)b+=String.fromCharCode(u[i]);",
      "var e=btoa(b).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');",
      "if(e.length<=14000){window.open(T+'#saffron-import='+e,'_blank')}",
      "else{var p=navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(JSON.stringify(c,null,2)):Promise.reject();p.then(function(){window.open(T+'#saffron-import=clipboard','_blank')},function(){prompt('Copy this recipe JSON-LD:',j)})}",
      "})();"
    ].join("");
    return "javascript:" + code;
  }

  function resolveSiteRootUrl(doc, loc) {
    var rootAttr = (doc && doc.body && doc.body.getAttribute("data-saffron-root")) || "";
    try {
      return new URL(rootAttr || "./", loc.href).href.split("#")[0];
    } catch (_err) {
      return String(loc.href || "/").split("#")[0];
    }
  }

  function readPageJsonLdRecipes(doc) {
    var out = [];
    var scripts = doc.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < scripts.length; i++) {
      try {
        var parsed = JSON.parse(scripts[i].textContent || "");
        var rec = findRecipeInJson(parsed);
        if (rec) out.push(stripBloat(rec));
      } catch (_err) {
        // ignore invalid json-ld blocks
      }
    }
    return out;
  }

  function initRemixModal() {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    var dialog = document.getElementById("doxtr-remix-modal");
    if (!dialog || dialog.dataset.saffronRemixBound === "true") return;
    dialog.dataset.saffronRemixBound = "true";

    var body = document.body;
    var contributeUrl = body.getAttribute("data-saffron-contribute-url") || "";
    var contributeBranch = body.getAttribute("data-saffron-contribute-branch") || "main";
    var contributeDir = body.getAttribute("data-saffron-contribute-dir") || "source";

    var q = function (sel) { return dialog.querySelector(sel); };
    var sourceSelect = q("[data-saffron-remix-source-select]");
    var blankBtn = q("[data-saffron-remix-blank]");
    var chapterInput = q("[data-saffron-remix-chapter]");
    var nameInput = q("[data-saffron-remix-name]");
    var slugInput = q("[data-saffron-remix-slug]");
    var yieldInput = q("[data-saffron-remix-yield]");
    var subtitleInput = q("[data-saffron-remix-subtitle]");
    var descInput = q("[data-saffron-remix-description]");
    var prepInput = q("[data-saffron-remix-prep]");
    var cookInput = q("[data-saffron-remix-cook]");
    var restInput = q("[data-saffron-remix-rest]");
    var diffInput = q("[data-saffron-remix-difficulty]");
    var courseInput = q("[data-saffron-remix-course]");
    var cuisineInput = q("[data-saffron-remix-cuisine]");
    var dietsInput = q("[data-saffron-remix-diets]");
    var tagsInput = q("[data-saffron-remix-tags]");
    var authorInput = q("[data-saffron-remix-author]");
    var basedOnInput = q("[data-saffron-remix-based-on]");
    var imageInput = q("[data-saffron-remix-image]");
    var ingInput = q("[data-saffron-remix-ingredients]");
    var stepsInput = q("[data-saffron-remix-steps]");
    var equipInput = q("[data-saffron-remix-equipment]");
    var noteInput = q("[data-saffron-remix-note]");
    var previewEl = q("[data-saffron-remix-preview]");
    var downloadBtn = q("[data-saffron-remix-download]");
    var copyBtn = q("[data-saffron-remix-copy]");
    var githubLink = q("[data-saffron-remix-github]");
    var statusEl = q("[data-saffron-remix-status]");
    var importInput = q("[data-saffron-remix-import-input]");
    var importParseBtn = q("[data-saffron-remix-import-parse]");
    var importStatusEl = q("[data-saffron-remix-import-status]");
    var bookmarkletLink = q("[data-saffron-bookmarklet]");
    var bookmarkletCopyBtn = q("[data-saffron-bookmarklet-copy]");
    var closeBtn = q("[data-saffron-remix-close]");

    var slugManuallyEdited = false;
    var preservedBag = {};
    var statusTimer = null;

    function setStatus(el, msg, isError) {
      if (!el) return;
      el.textContent = msg || "";
      el.classList.toggle("is-error", Boolean(isError));
      if (el === statusEl && msg) {
        if (statusTimer) clearTimeout(statusTimer);
        statusTimer = setTimeout(function () {
          el.textContent = "";
          el.classList.remove("is-error");
        }, 4000);
      }
    }

    // Wire bookmarklet with live root URL
    var siteRoot = resolveSiteRootUrl(document, window.location);
    var bmHref = buildBookmarkletHref(siteRoot);
    if (bookmarkletLink) {
      bookmarkletLink.setAttribute("href", bmHref);
    }

    // Populate cookbook recipe selector from window.__DOXTR_RECIPES_INDEX__
    function getIndexRecipes() {
      var idx = window.__DOXTR_RECIPES_INDEX__;
      return idx && Array.isArray(idx.recipes) ? idx.recipes : [];
    }

    if (sourceSelect) {
      getIndexRecipes().forEach(function (rec) {
        var opt = document.createElement("option");
        opt.value = rec.id || "";
        opt.textContent = rec.title || rec.id || "Recipe";
        sourceSelect.appendChild(opt);
      });
    }

    function switchTab(tabName) {
      dialog.querySelectorAll("[data-saffron-remix-tab]").forEach(function (btn) {
        var active = btn.getAttribute("data-saffron-remix-tab") === tabName;
        btn.setAttribute("aria-selected", active ? "true" : "false");
        btn.classList.toggle("is-active", active);
      });
      dialog.querySelectorAll("[data-saffron-remix-panel]").forEach(function (panel) {
        panel.hidden = panel.getAttribute("data-saffron-remix-panel") !== tabName;
      });
    }

    function readFormState() {
      return {
        name: nameInput ? nameInput.value : "",
        slug: slugInput ? slugInput.value : "",
        chapter: chapterInput ? chapterInput.value : "",
        subtitle: subtitleInput ? subtitleInput.value : "",
        description: descInput ? descInput.value : "",
        recipeYield: yieldInput ? yieldInput.value : "",
        prepTime: prepInput ? prepInput.value : "",
        cookTime: cookInput ? cookInput.value : "",
        restTime: restInput ? restInput.value : "",
        difficulty: diffInput ? diffInput.value : "",
        course: courseInput ? courseInput.value : "",
        cuisine: cuisineInput ? cuisineInput.value : "",
        diets: dietsInput ? dietsInput.value : "",
        tags: tagsInput ? tagsInput.value : "",
        author: authorInput ? authorInput.value : "",
        isBasedOn: basedOnInput ? basedOnInput.value : "",
        image: imageInput ? imageInput.value : "",
        ingredients: ingInput ? ingInput.value : "",
        steps: stepsInput ? stepsInput.value : "",
        equipment: equipInput ? equipInput.value : "",
        note: noteInput ? noteInput.value : "",
        preserved: preservedBag
      };
    }

    function updatePreview() {
      var st = readFormState();
      var doc = buildRecipeJsonLd(st);
      var jsonText = JSON.stringify(doc, null, 2) + "\n";
      var fname = doc.identifier + ".jsonld";
      if (previewEl) previewEl.textContent = jsonText;
      if (downloadBtn) downloadBtn.textContent = "Download " + fname;
      if (githubLink) {
        if (contributeUrl) {
          var gh = buildGitHubNewFileUrl({
            repoUrl: contributeUrl,
            branch: contributeBranch,
            sourceDir: contributeDir,
            chapter: st.chapter || inferChapter(doc, ""),
            slug: doc.identifier,
            jsonText: jsonText
          });
          githubLink.href = gh.url;
          githubLink.hidden = false;
          githubLink.dataset.valueOmitted = gh.valueOmitted ? "true" : "false";
        } else {
          githubLink.hidden = true;
        }
      }
      return { doc: doc, jsonText: jsonText, filename: fname };
    }

    function applyFormState(st, opts) {
      var o = opts || {};
      preservedBag = st.preserved || {};
      slugManuallyEdited = Boolean(o.lockSlug);
      if (nameInput) nameInput.value = st.name || "";
      if (slugInput) slugInput.value = st.slug || slugify(st.name || "");
      if (chapterInput) chapterInput.value = st.chapter || "mains";
      if (subtitleInput) subtitleInput.value = st.subtitle || "";
      if (descInput) descInput.value = st.description || "";
      if (yieldInput) yieldInput.value = st.recipeYield || "4 servings";
      if (prepInput) prepInput.value = st.prepTime || "";
      if (cookInput) cookInput.value = st.cookTime || "";
      if (restInput) restInput.value = st.restTime || "";
      if (diffInput) diffInput.value = st.difficulty || "";
      if (courseInput) courseInput.value = st.course || "";
      if (cuisineInput) cuisineInput.value = st.cuisine || "";
      if (dietsInput) dietsInput.value = st.diets || "";
      if (tagsInput) tagsInput.value = st.tags || "";
      if (authorInput) authorInput.value = st.author || "";
      if (basedOnInput) basedOnInput.value = st.isBasedOn || "";
      if (imageInput) imageInput.value = st.image || "";
      if (ingInput) ingInput.value = st.ingredients || "";
      if (stepsInput) stepsInput.value = st.steps || "";
      if (equipInput) equipInput.value = st.equipment || "";
      if (noteInput) noteInput.value = st.note || "";
      updatePreview();
    }

    function findRecipePayloadById(rid) {
      // 1) Inline <script type="application/ld+json"> on active page (works offline/file://)
      var pageRecipes = readPageJsonLdRecipes(document);
      var cardEl = rid ? document.querySelector('[data-recipe-id="' + rid.replace(/"/g, "") + '"]') : document.querySelector("[data-saffron-recipe]");
      var docname = (cardEl && cardEl.getAttribute("data-recipe-docname")) || body.getAttribute("data-saffron-pagename") || "";
      for (var i = 0; i < pageRecipes.length; i++) {
        if (!rid || String(pageRecipes[i].identifier || "") === rid || slugify(pageRecipes[i].name) === rid) {
          return { schema: pageRecipes[i], docname: docname };
        }
      }
      // 2) Global cookbook index
      var idxList = getIndexRecipes();
      for (var j = 0; j < idxList.length; j++) {
        if (idxList[j].id === rid) {
          return {
            schema: idxList[j].schema_jsonld || idxList[j],
            docname: idxList[j].docname || ""
          };
        }
      }
      return null;
    }

    function openModalWithRecipe(rid, tabName) {
      if (rid) {
        var found = findRecipePayloadById(rid);
        if (found) {
          applyFormState(schemaToFormState(found.schema, { asCopy: true, docname: found.docname }));
          setStatus(statusEl, "Loaded copy of recipe — tweak and download .jsonld");
        }
      } else if (nameInput && !nameInput.value.trim()) {
        var pageRecs = readPageJsonLdRecipes(document);
        if (pageRecs.length) {
          var card = document.querySelector("[data-saffron-recipe]");
          var dn = (card && card.getAttribute("data-recipe-docname")) || "";
          applyFormState(schemaToFormState(pageRecs[0], { asCopy: true, docname: dn }));
        } else {
          applyFormState({ name: "", slug: "my-recipe", chapter: "mains", recipeYield: "4 servings" });
        }
      }
      switchTab(tabName || "editor");
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "open");
      }
    }

    function closeModal() {
      if (typeof dialog.close === "function" && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }

    // Event bindings
    dialog.querySelectorAll("[data-saffron-remix-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab(btn.getAttribute("data-saffron-remix-tab"));
      });
    });

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    dialog.addEventListener("click", function (ev) {
      if (ev.target === dialog) closeModal();
    });

    if (nameInput) {
      nameInput.addEventListener("input", function () {
        if (!slugManuallyEdited && slugInput) {
          slugInput.value = slugify(nameInput.value);
        }
        updatePreview();
      });
    }
    if (slugInput) {
      slugInput.addEventListener("input", function () {
        slugManuallyEdited = Boolean(slugInput.value.trim());
        updatePreview();
      });
    }

    dialog.querySelectorAll(
      "[data-saffron-remix-chapter],[data-saffron-remix-yield],[data-saffron-remix-subtitle]," +
      "[data-saffron-remix-description],[data-saffron-remix-prep],[data-saffron-remix-cook]," +
      "[data-saffron-remix-rest],[data-saffron-remix-difficulty],[data-saffron-remix-course]," +
      "[data-saffron-remix-cuisine],[data-saffron-remix-diets],[data-saffron-remix-tags]," +
      "[data-saffron-remix-author],[data-saffron-remix-based-on],[data-saffron-remix-image]," +
      "[data-saffron-remix-ingredients],[data-saffron-remix-steps],[data-saffron-remix-equipment]," +
      "[data-saffron-remix-note]"
    ).forEach(function (el) {
      el.addEventListener("input", updatePreview);
    });

    if (sourceSelect) {
      sourceSelect.addEventListener("change", function () {
        var rid = sourceSelect.value;
        if (!rid) return;
        var found = findRecipePayloadById(rid);
        if (found) {
          applyFormState(schemaToFormState(found.schema, { asCopy: true, docname: found.docname }));
          setStatus(statusEl, "Loaded copy of " + (found.schema.name || rid));
        }
      });
    }

    if (blankBtn) {
      blankBtn.addEventListener("click", function () {
        if (sourceSelect) sourceSelect.value = "";
        applyFormState({ name: "", slug: "my-recipe", chapter: "mains", recipeYield: "4 servings" });
        setStatus(statusEl, "Cleared editor for a new recipe.");
      });
    }

    if (downloadBtn) {
      downloadBtn.addEventListener("click", function () {
        var out = updatePreview();
        var blob = new Blob([out.jsonText], { type: "application/ld+json;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = out.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        setStatus(statusEl, "Downloaded " + out.filename);
      });
    }

    function copyText(txt, onOk, onErr) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(onOk, onErr);
      } else {
        try {
          var ta = document.createElement("textarea");
          ta.value = txt;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
          onOk();
        } catch (err) {
          onErr(err);
        }
      }
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var out = updatePreview();
        copyText(
          out.jsonText,
          function () { setStatus(statusEl, "Copied " + out.filename + " to clipboard."); },
          function () { setStatus(statusEl, "Could not copy to clipboard.", true); }
        );
      });
    }

    if (githubLink) {
      githubLink.addEventListener("click", function () {
        if (githubLink.dataset.valueOmitted === "true") {
          var out = updatePreview();
          copyText(
            out.jsonText,
            function () { setStatus(statusEl, "Recipe is large — JSON-LD copied; paste into GitHub editor."); },
            function () {}
          );
        }
      });
    }

    if (importParseBtn && importInput) {
      importParseBtn.addEventListener("click", function () {
        try {
          var res = parseImportInput(importInput.value);
          applyFormState(schemaToFormState(res.recipe, { asCopy: false }));
          switchTab("editor");
          setStatus(statusEl, "Imported recipe (" + res.format + ") — review & download .jsonld");
          setStatus(importStatusEl, "");
        } catch (err) {
          setStatus(importStatusEl, err && err.message ? err.message : "Could not parse recipe.", true);
        }
      });
    }

    if (bookmarkletCopyBtn) {
      bookmarkletCopyBtn.addEventListener("click", function () {
        copyText(
          bmHref,
          function () { setStatus(importStatusEl, "Bookmarklet URL copied — paste it as a new bookmark URL."); },
          function () { setStatus(importStatusEl, "Could not copy bookmarklet URL.", true); }
        );
      });
    }

    // Bind global triggers (recipe card Remix buttons & header Remix pill)
    document.addEventListener("click", function (ev) {
      var target = ev.target;
      if (!target || typeof target.closest !== "function") return;
      var cardBtn = target.closest("[data-saffron-remix-recipe]");
      if (cardBtn) {
        ev.preventDefault();
        openModalWithRecipe(cardBtn.getAttribute("data-saffron-remix-recipe"), "editor");
        return;
      }
      var headerBtn = target.closest("[data-saffron-open-remix]");
      if (headerBtn) {
        ev.preventDefault();
        openModalWithRecipe("", "editor");
      }
    });

    function checkImportHash() {
      var h = window.location.hash || "";
      if (h.indexOf(IMPORT_HASH_PREFIX) !== 0) return;
      try {
        var decoded = decodeImportHash(h);
        if (!decoded) return;
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        }
        if (decoded.mode === "clipboard") {
          openModalWithRecipe("", "import");
          setStatus(importStatusEl, "Recipe was large — press Ctrl+V / Cmd+V above and click Load into Editor.");
        } else if (decoded.recipe) {
          applyFormState(schemaToFormState(decoded.recipe, { asCopy: false }));
          openModalWithRecipe("__keep__", "editor");
          setStatus(statusEl, "Imported recipe from bookmarklet — review & download .jsonld");
        }
      } catch (err) {
        openModalWithRecipe("", "import");
        setStatus(importStatusEl, "Could not decode bookmarklet payload: " + (err && err.message || err), true);
      }
    }

    // Special guard: when openModalWithRecipe("__keep__") is called after hash import
    var origOpen = openModalWithRecipe;
    openModalWithRecipe = function (rid, tabName) {
      if (rid === "__keep__") {
        switchTab(tabName || "editor");
        if (typeof dialog.showModal === "function") {
          if (!dialog.open) dialog.showModal();
        } else {
          dialog.setAttribute("open", "open");
        }
        return;
      }
      return origOpen(rid, tabName);
    };

    window.addEventListener("hashchange", checkImportHash);
    checkImportHash();
  }

  function boot() {
    initRemixModal();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  return {
    IMPORT_HASH_PREFIX: IMPORT_HASH_PREFIX,
    slugify: slugify,
    cleanText: cleanText,
    formatIsoDuration: formatIsoDuration,
    isoToHumanDuration: isoToHumanDuration,
    parseGroupedIngredients: parseGroupedIngredients,
    formatGroupedIngredients: formatGroupedIngredients,
    schemaToFormState: schemaToFormState,
    buildRecipeJsonLd: buildRecipeJsonLd,
    parseImportInput: parseImportInput,
    encodeImportHash: encodeImportHash,
    decodeImportHash: decodeImportHash,
    buildGitHubNewFileUrl: buildGitHubNewFileUrl,
    buildBookmarkletHref: buildBookmarkletHref,
    initRemixModal: initRemixModal,
    boot: boot
  };
});
