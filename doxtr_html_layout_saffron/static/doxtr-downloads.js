(function () {
  "use strict";

  var SUPPORTED = [
    { code: "en", short: "EN", native: "English" },
    { code: "de", short: "DE", native: "Deutsch" },
    { code: "fr", short: "FR", native: "Français" },
    { code: "it", short: "IT", native: "Italiano" },
    { code: "es", short: "ES", native: "Español" },
    { code: "mt", short: "MT", native: "Malti" }
  ];

  function t(key, vars, fallback) {
    var bundle = window.__DOXTR_SAFFRON_I18N__;
    var msgs = (bundle && bundle.messages) || {};
    var parts = String(key || "").split(".");
    var cur = msgs;
    for (var i = 0; i < parts.length; i += 1) {
      if (cur && typeof cur === "object" && Object.prototype.hasOwnProperty.call(cur, parts[i])) {
        cur = cur[parts[i]];
      } else {
        cur = undefined;
        break;
      }
    }
    var text = typeof cur === "string" ? cur : (fallback !== undefined ? fallback : key);
    if (vars && typeof vars === "object") {
      Object.keys(vars).forEach(function (k) {
        text = text.replace(new RegExp("\\{" + k + "\\}", "g"), String(vars[k]));
      });
    }
    return text;
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatBytes(bytes) {
    var n = Number(bytes || 0);
    if (!isFinite(n) || n <= 0) return "";
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
    if (n >= 1024) return Math.round(n / 1024) + " KB";
    return Math.round(n) + " B";
  }

  function resolveDownloadHref(fileObj, rootPrefix, hasLocalePrefix) {
    if (!fileObj) return "";
    var rel = String(fileObj.rel_url || "").replace(/^\/+/, "");
    if (rel) {
      // Multi-path static layout places downloads at <site>/_static/downloads/...
      // while localized pages live at <site>/<lang>/downloads.html
      if (hasLocalePrefix) {
        return rootPrefix + "../" + rel;
      }
      return rootPrefix + rel;
    }
    return String(fileObj.url || "");
  }

  function detectInitialLang(rootEl, availableLangs) {
    var avail = {};
    availableLangs.forEach(function (c) { avail[c] = true; });
    try {
      var params = new URLSearchParams(window.location.search || "");
      var qLang = String(params.get("lang") || "").trim().toLowerCase();
      if (qLang && avail[qLang]) return qLang;
    } catch (e) {}
    var defLang = String(
      (rootEl && rootEl.getAttribute("data-saffron-default-lang")) ||
      (document.body && document.body.getAttribute("data-saffron-lang")) ||
      "en"
    ).trim().toLowerCase();
    if (defLang && avail[defLang]) return defLang;
    return availableLangs[0] || "en";
  }

  function detectLocalePrefix(manifest) {
    var path = String(window.location.pathname || "");
    var langs = (manifest && manifest.languages) || SUPPORTED.map(function (m) { return m.code; });
    for (var i = 0; i < langs.length; i += 1) {
      var re = new RegExp("/" + langs[i] + "(?:/|$)");
      if (re.test(path)) return true;
    }
    return false;
  }

  function renderFormatButton(fileObj, opts) {
    if (!fileObj) return "";
    var href = resolveDownloadHref(fileObj, opts.rootPrefix, opts.hasLocalePrefix);
    var sizeTxt = formatBytes(fileObj.size_bytes);
    var kindCls = opts.kind === "dark" ? "is-dark" : (opts.kind === "epub" ? "is-epub" : "is-light");
    var iconSvg = opts.kind === "epub"
      ? '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 3.5h8.5a2 2 0 0 1 2 2v11H6.5a2 2 0 0 0-2 2V3.5Z"/><path d="M4.5 16.5a2 2 0 0 1 2-2h8.5"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.2v9.2M6.5 9.2 10 12.7l3.5-3.5M4 15.8h12"/></svg>';
    var filename = esc(fileObj.filename || "");
    var label = esc(opts.label || "");
    var hint = opts.hint ? '<span class="saffron-dl-btn-hint">' + esc(opts.hint) + "</span>" : "";
    var meta = sizeTxt ? '<span class="saffron-dl-btn-size">' + esc(sizeTxt) + "</span>" : "";
    return (
      '<a class="saffron-dl-btn ' + kindCls + '" href="' + esc(href) + '" download="' + filename + '">' +
        '<span class="saffron-dl-btn-top">' +
          '<span class="saffron-dl-btn-icon">' + iconSvg + "</span>" +
          '<span class="saffron-dl-btn-label">' + label + "</span>" +
          meta +
        "</span>" +
        hint +
      "</a>"
    );
  }

  function initDownloadsPage() {
    var rootEl = document.querySelector("[data-saffron-downloads]");
    if (!rootEl) return;

    var langBar = rootEl.querySelector("[data-saffron-dl-lang-bar]");
    var catBar = rootEl.querySelector("[data-saffron-dl-cat-bar]");
    var statusEl = rootEl.querySelector("[data-saffron-dl-status]");
    var allEl = rootEl.querySelector("[data-saffron-dl-all]");
    var gridEl = rootEl.querySelector("[data-saffron-dl-categories]");
    var emptyEl = rootEl.querySelector("[data-saffron-dl-empty]");
    var rootPrefix = String((document.body && document.body.getAttribute("data-saffron-root")) || "");
    if (rootPrefix && !rootPrefix.endsWith("/")) rootPrefix += "/";

    var state = {
      manifest: null,
      lang: "en",
      category: "all"
    };

    function render() {
      var manifest = state.manifest;
      if (!manifest || !manifest.editions) {
        if (statusEl) statusEl.textContent = t("downloads.empty_state", null, "No compiled cookbooks are available yet.");
        if (allEl) allEl.innerHTML = "";
        if (gridEl) gridEl.innerHTML = "";
        if (emptyEl) emptyEl.hidden = false;
        return;
      }

      var hasLocalePrefix = detectLocalePrefix(manifest);
      var langs = Array.isArray(manifest.languages) && manifest.languages.length
        ? manifest.languages
        : Object.keys(manifest.editions);
      if (!manifest.editions[state.lang]) {
        state.lang = langs[0] || "en";
      }

      var langMetaByCode = {};
      SUPPORTED.forEach(function (m) { langMetaByCode[m.code] = m; });
      if (Array.isArray(manifest.language_meta)) {
        manifest.language_meta.forEach(function (m) {
          if (m && m.code) langMetaByCode[m.code] = m;
        });
      }

      if (langBar) {
        langBar.innerHTML = langs.map(function (code) {
          var meta = langMetaByCode[code] || { code: code, short: code.toUpperCase(), native: code.toUpperCase() };
          var active = code === state.lang;
          return (
            '<button type="button" class="saffron-dl-pill' + (active ? " is-active" : "") + '" ' +
              'data-saffron-dl-lang="' + esc(code) + '" aria-pressed="' + (active ? "true" : "false") + '">' +
              '<span class="saffron-dl-pill-code">' + esc(meta.short || code.toUpperCase()) + "</span>" +
              '<span class="saffron-dl-pill-name">' + esc(meta.native || code) + "</span>" +
            "</button>"
          );
        }).join("");
      }

      var edition = manifest.editions[state.lang] || {};
      var cats = Array.isArray(edition.categories) ? edition.categories : [];
      var catValid = state.category === "all" || cats.some(function (c) { return c.slug === state.category; });
      if (!catValid) state.category = "all";

      if (catBar) {
        var allBtnActive = state.category === "all";
        var pills = [
          '<button type="button" class="saffron-dl-cat-pill' + (allBtnActive ? " is-active" : "") + '" ' +
            'data-saffron-dl-cat="all" aria-pressed="' + (allBtnActive ? "true" : "false") + '">' +
            esc(t("downloads.category_filter_all", null, "All Categories")) +
          "</button>"
        ];
        cats.forEach(function (cat) {
          var active = state.category === cat.slug;
          pills.push(
            '<button type="button" class="saffron-dl-cat-pill' + (active ? " is-active" : "") + '" ' +
              'data-saffron-dl-cat="' + esc(cat.slug) + '" aria-pressed="' + (active ? "true" : "false") + '">' +
              esc(cat.title || cat.slug) +
              (cat.recipe_count ? ' <span class="saffron-dl-cat-count">' + esc(cat.recipe_count) + "</span>" : "") +
            "</button>"
          );
        });
        catBar.innerHTML = pills.join("");
      }

      var activeMeta = langMetaByCode[state.lang] || { native: state.lang.toUpperCase() };
      var countSuffix = edition.all && edition.all.recipe_count
        ? " · " + t("downloads.recipes_count", { count: edition.all.recipe_count }, edition.all.recipe_count + " recipes")
        : "";
      if (statusEl) {
        statusEl.textContent = (activeMeta.native || state.lang.toUpperCase()) + countSuffix +
          (manifest.version ? " · " + t("downloads.edition_label", null, "Edition") + " " + manifest.version : "");
      }

      var formatOptsBase = {
        rootPrefix: rootPrefix,
        hasLocalePrefix: hasLocalePrefix
      };

      var showAny = false;
      if (allEl) {
        if (state.category === "all" && edition.all && edition.all.files) {
          showAny = true;
          var af = edition.all.files;
          allEl.hidden = false;
          allEl.innerHTML =
            '<article class="saffron-dl-card saffron-dl-card-featured">' +
              '<div class="saffron-dl-card-head">' +
                '<div>' +
                  '<span class="saffron-dl-kicker">' + esc(activeMeta.native || state.lang.toUpperCase()) + " · " +
                    esc(t("downloads.recipes_count", { count: edition.all.recipe_count || 0 }, (edition.all.recipe_count || 0) + " recipes")) +
                  "</span>" +
                  '<h2 class="saffron-dl-card-title">' + esc(edition.all.title || t("downloads.all_recipes_title", null, "Complete Recipe Database")) + "</h2>" +
                  '<p class="saffron-dl-card-desc">' + esc(edition.all.description || t("downloads.all_recipes_desc", null, "")) + "</p>" +
                "</div>" +
              "</div>" +
              '<div class="saffron-dl-actions is-featured">' +
                renderFormatButton(af.pdf_light, Object.assign({ kind: "light", label: t("downloads.pdf_light", null, "PDF (Light)"), hint: t("downloads.light_hint", null, "") }, formatOptsBase)) +
                renderFormatButton(af.pdf_dark, Object.assign({ kind: "dark", label: t("downloads.pdf_dark", null, "PDF (Dark)"), hint: t("downloads.dark_hint", null, "") }, formatOptsBase)) +
                renderFormatButton(af.epub, Object.assign({ kind: "epub", label: t("downloads.epub", null, "ePub"), hint: t("downloads.epub_hint", null, "") }, formatOptsBase)) +
              "</div>" +
            "</article>";
        } else {
          allEl.hidden = true;
          allEl.innerHTML = "";
        }
      }

      var filteredCats = state.category === "all"
        ? cats
        : cats.filter(function (c) { return c.slug === state.category; });

      var catsWrap = rootEl.querySelector(".saffron-downloads-categories-wrap");
      if (gridEl) {
        if (filteredCats.length) {
          showAny = true;
          if (catsWrap) catsWrap.hidden = false;
          gridEl.innerHTML = filteredCats.map(function (cat) {
            var cf = cat.files || {};
            return (
              '<article class="saffron-dl-card" data-saffron-dl-card="' + esc(cat.slug) + '">' +
                '<div class="saffron-dl-card-head">' +
                  '<span class="saffron-dl-kicker">' + esc(t("downloads.recipes_count", { count: cat.recipe_count || 0 }, (cat.recipe_count || 0) + " recipes")) + "</span>" +
                  '<h3 class="saffron-dl-card-title">' + esc(cat.title || cat.slug) + "</h3>" +
                  (cat.description ? '<p class="saffron-dl-card-desc">' + esc(cat.description) + "</p>" : "") +
                "</div>" +
                '<div class="saffron-dl-actions">' +
                  renderFormatButton(cf.pdf_light, Object.assign({ kind: "light", label: t("downloads.pdf_light", null, "PDF (Light)") }, formatOptsBase)) +
                  renderFormatButton(cf.pdf_dark, Object.assign({ kind: "dark", label: t("downloads.pdf_dark", null, "PDF (Dark)") }, formatOptsBase)) +
                  renderFormatButton(cf.epub, Object.assign({ kind: "epub", label: t("downloads.epub", null, "ePub") }, formatOptsBase)) +
                "</div>" +
              "</article>"
            );
          }).join("");
        } else {
          if (catsWrap) catsWrap.hidden = true;
          gridEl.innerHTML = "";
        }
      }

      if (emptyEl) emptyEl.hidden = showAny;
    }

    rootEl.addEventListener("click", function (ev) {
      var langBtn = ev.target.closest("[data-saffron-dl-lang]");
      if (langBtn) {
        state.lang = String(langBtn.getAttribute("data-saffron-dl-lang") || "en");
        try {
          var u = new URL(window.location.href);
          u.searchParams.set("lang", state.lang);
          window.history.replaceState({}, "", u.toString());
        } catch (e) {}
        render();
        return;
      }
      var catBtn = ev.target.closest("[data-saffron-dl-cat]");
      if (catBtn) {
        state.category = String(catBtn.getAttribute("data-saffron-dl-cat") || "all");
        render();
      }
    });

    function bootstrap(manifest) {
      state.manifest = manifest || null;
      var langs = (manifest && Array.isArray(manifest.languages) && manifest.languages.length)
        ? manifest.languages
        : (manifest && manifest.editions ? Object.keys(manifest.editions) : ["en"]);
      state.lang = detectInitialLang(rootEl, langs);
      render();
    }

    if (window.__DOXTR_DOWNLOADS_MANIFEST__ && window.__DOXTR_DOWNLOADS_MANIFEST__.editions) {
      bootstrap(window.__DOXTR_DOWNLOADS_MANIFEST__);
      return;
    }

    var fallbackUrls = [
      rootPrefix + "../api/v1/downloads.json",
      rootPrefix + "api/v1/downloads.json",
      "/api/v1/downloads.json"
    ];
    (function tryNext(idx) {
      if (idx >= fallbackUrls.length) {
        bootstrap(null);
        return;
      }
      fetch(fallbackUrls[idx], { credentials: "same-origin" })
        .then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.json();
        })
        .then(bootstrap)
        .catch(function () { tryNext(idx + 1); });
    })(0);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDownloadsPage);
  } else {
    initDownloadsPage();
  }
})();
