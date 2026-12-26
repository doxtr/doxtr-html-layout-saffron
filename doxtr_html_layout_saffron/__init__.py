"""Saffron editorial food-blog HTML5 layout for Sphinx and Doxtr."""

from __future__ import annotations

import json
import re
import shutil
from pathlib import Path
from typing import Any

from docutils.utils import unescape
from sphinx.util import logging

from doxtr_theme_core import (
    add_config_value_if_missing,
    get_active_theme,
    has_explicit_brand_config,
    register_layout,
)

from .navigation import (
    extract_active_chapter_toc,
    extract_top_nav_items,
    get_top_nav_kind,
    resolve_navigation_expand,
    resolve_navigation_layout,
)
from .search_index import SearchIndexBuilder, extract_article_html

try:
    from doxtr_theme_saffron.i18n import (
        LANGUAGE_META as _LANGUAGE_META,
        SUPPORTED_LANGUAGES as _SUPPORTED_LANGUAGES,
        export_js_i18n_payload as _export_js_i18n_payload,
        normalize_lang as _normalize_lang,
        t as _i18n_t,
    )
except Exception:  # pragma: no cover - standalone fallback without theme package
    _SUPPORTED_LANGUAGES = ("en",)
    _LANGUAGE_META = {"en": {"code": "en", "name": "English", "native": "English", "short": "EN"}}

    def _normalize_lang(raw: str | None, *, fallback: str = "en") -> str:
        return "en"

    def _i18n_t(lang: str | None, key: str, default: str | None = None, **kwargs: Any) -> str:
        val = default if default is not None else key
        return val.format(**kwargs) if kwargs else val

    def _export_js_i18n_payload(lang: str | None = None) -> dict[str, Any]:
        return {"lang": "en", "supportedLanguages": list(_LANGUAGE_META.values()), "messages": {}, "thesaurus": {}}

__version__ = "0.12.1"

logger = logging.getLogger(__name__)

THEME_DIR = Path(__file__).resolve().parent
HTML_BUILDERS = frozenset({"html", "dirhtml", "singlehtml", "readthedocs"})
_SKIP_SEARCH_STEMS = frozenset({"search", "genindex", "modindex", "py-modindex", "meal-plan", "downloads"})

ALL_HEADER_TOOLS = ("timers", "plan", "mix", "remix", "kitchen")
DEFAULT_HEADER_DIRECT_TOOLS = ("timers", "plan")
DEFAULT_HEADER_MENU_TOOLS = ("mix", "remix", "kitchen")
_HEADER_TOOL_ALIASES = {
    "timer": "timers",
    "timers": "timers",
    "plan": "plan",
    "meal-plan": "plan",
    "meal_plan": "plan",
    "mealplan": "plan",
    "mix": "mix",
    "mix-bowl": "mix",
    "mix_bowl": "mix",
    "nutrition": "mix",
    "remix": "remix",
    "create": "remix",
    "import": "remix",
    "kitchen": "kitchen",
    "my-kitchen": "kitchen",
    "my_kitchen": "kitchen",
    "kitchen-connect": "kitchen",
    "kitchen_connect": "kitchen",
}


def _parse_header_tool_list(raw: Any, *, warn: Any = None) -> list[str] | None:
    """Normalize a list/tuple/comma-separated header tool setting into canonical IDs."""
    if raw is None:
        return None
    if isinstance(raw, str):
        text = raw.strip()
        if not text or text.lower() in {"none", "off", "false"}:
            return []
        tokens: list[Any] = [part.strip() for part in text.split(",")]
    elif isinstance(raw, (list, tuple, set)):
        tokens = list(raw)
    else:
        if callable(warn):
            warn(raw)
        return []

    seen: set[str] = set()
    out: list[str] = []
    for tok in tokens:
        if tok is None:
            continue
        key = str(tok).strip().lower()
        if not key or key in {"none", "off", "false"}:
            continue
        canon = _HEADER_TOOL_ALIASES.get(key)
        if canon is None:
            if callable(warn):
                warn(tok)
            continue
        if canon not in seen:
            seen.add(canon)
            out.append(canon)
    return out


def resolve_header_tools(
    config: Any,
    context: dict[str, Any] | None = None,
    *,
    kitchen_connect: bool = False,
    user_option_keys: set[str] | frozenset[str] | None = None,
    warn: Any = None,
) -> tuple[list[str], list[str], str]:
    """Return ``(direct_tools, menu_tools, menu_label)`` honoring conf.py & theme options."""
    theme_opts = getattr(config, "html_theme_options", None) or {}
    ctx = context or {}
    enabled = ALL_HEADER_TOOLS if kitchen_connect else tuple(t for t in ALL_HEADER_TOOLS if t != "kitchen")

    def _warn_unknown(val: Any) -> None:
        if callable(warn):
            warn(val)
        else:
            logger.warning(
                "[Doxtr HTML Saffron] Unknown header tool ID %r; expected one of %s.",
                val,
                ", ".join(ALL_HEADER_TOOLS),
            )

    direct_raw = getattr(config, "doxtr_theme_saffron_header_direct_tools", None)
    if direct_raw is None and isinstance(theme_opts, dict) and "header_direct_tools" in theme_opts:
        if user_option_keys is None or "header_direct_tools" in user_option_keys:
            direct_raw = theme_opts.get("header_direct_tools")

    menu_raw = getattr(config, "doxtr_theme_saffron_header_menu_tools", None)
    if menu_raw is None and isinstance(theme_opts, dict) and "header_menu_tools" in theme_opts:
        if user_option_keys is None or "header_menu_tools" in user_option_keys:
            menu_raw = theme_opts.get("header_menu_tools")

    parsed_direct = _parse_header_tool_list(direct_raw, warn=_warn_unknown)
    parsed_menu = _parse_header_tool_list(menu_raw, warn=_warn_unknown)

    if parsed_direct is None and parsed_menu is None:
        direct_list = [t for t in DEFAULT_HEADER_DIRECT_TOOLS if t in enabled]
        menu_list = [t for t in DEFAULT_HEADER_MENU_TOOLS if t in enabled]
    elif parsed_direct is not None and parsed_menu is None:
        direct_list = [t for t in parsed_direct if t in enabled]
        direct_set = set(direct_list)
        menu_list = [t for t in enabled if t not in direct_set]
    elif parsed_direct is None and parsed_menu is not None:
        menu_list = [t for t in parsed_menu if t in enabled]
        menu_set = set(menu_list)
        direct_list = [t for t in DEFAULT_HEADER_DIRECT_TOOLS if t in enabled and t not in menu_set]
    else:
        direct_list = [t for t in parsed_direct if t in enabled]
        direct_set = set(direct_list)
        menu_list = [t for t in parsed_menu if t in enabled and t not in direct_set]

    label_raw = getattr(config, "doxtr_theme_saffron_header_tools_menu_label", "")
    label = str(label_raw or "").strip()
    if not label and isinstance(theme_opts, dict) and "header_tools_menu_label" in theme_opts:
        if user_option_keys is None or "header_tools_menu_label" in user_option_keys:
            label = str(theme_opts.get("header_tools_menu_label") or "").strip()
    if not label and user_option_keys is not None and "header_tools_menu_label" in user_option_keys:
        label = str(ctx.get("theme_header_tools_menu_label") or "").strip()
    if not label:
        label = _i18n_t(_normalize_lang(getattr(config, "language", None)), "nav.tools")

    return direct_list, menu_list, label

register_layout(
    "html",
    "saffron",
    "doxtr_html_layout_saffron",
    html_theme_name="doxtr_saffron",
    priority=100,
)


def _is_saffron_html_active(app: Any) -> bool:
    builder = getattr(app, "builder", None)
    if builder is None:
        return False
    name = str(getattr(builder, "name", "") or "").lower()
    if name.startswith("epub"):
        return False
    if getattr(builder, "format", None) != "html" and name not in HTML_BUILDERS:
        return False
    theme = getattr(builder, "theme", None)
    if theme is not None and hasattr(theme, "get_theme_dirs"):
        dirs = {Path(str(d)).resolve() for d in theme.get_theme_dirs()}
        return THEME_DIR.resolve() in dirs
    return True


def _has_sphinx_needs(app: Any) -> bool:
    exts = set((getattr(app, "extensions", None) or {}).keys())
    cfg_exts = getattr(getattr(app, "config", None), "extensions", None) or ()
    exts.update(str(e) for e in cfg_exts)
    return bool({"sphinx_needs", "sphinxcontrib.needs"} & exts)


def _get_collector(app: Any) -> SearchIndexBuilder:
    collector = getattr(app, "_doxtr_saffron_search_collector", None)
    if collector is None:
        collector = SearchIndexBuilder()
        app._doxtr_saffron_search_collector = collector
    return collector


def _active_lang(app: Any) -> str:
    return _normalize_lang(getattr(getattr(app, "config", None), "language", None))


def _resolve_language_list(config: Any) -> list[dict[str, str]]:
    raw = getattr(config, "doxtr_theme_saffron_languages", None) or []
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in raw:
        if isinstance(item, dict):
            code = _normalize_lang(item.get("code"), fallback="")
            if not code or code in seen:
                continue
            seen.add(code)
            meta = dict(_LANGUAGE_META.get(code, {"code": code, "name": code.upper(), "native": code.upper(), "short": code.upper()}))
            for k in ("name", "native", "short"):
                if item.get(k):
                    meta[k] = str(item[k])
            out.append(meta)
        else:
            code = str(item or "").strip().lower()
            if code in _LANGUAGE_META and code not in seen:
                seen.add(code)
                out.append(dict(_LANGUAGE_META[code]))
    return out


def _on_builder_inited(app: Any) -> None:
    if not _is_saffron_html_active(app):
        return
    if _has_sphinx_needs(app):
        app.add_css_file("doxtr-saffron-needs.css", priority=875)
    app.add_js_file("doxtr-saffron-i18n.js", priority=605)
    if not getattr(app, "_doxtr_nav_js_added", False):
        app.add_js_file("doxtr-nav.js", priority=610)
        app._doxtr_nav_js_added = True
    app.add_js_file("doxtr-saffron-header.js", priority=615)
    if not getattr(app, "_doxtr_lightbox_js_added", False):
        app.add_js_file("doxtr-lightbox.js", priority=640)
        app._doxtr_lightbox_js_added = True
    app.add_js_file("doxtr-search-index.js", priority=650)
    app.add_js_file("doxtr-search.js", priority=660)
    app.add_js_file("doxtr-recipes-index.js", priority=670)
    app.add_js_file("doxtr-kitchen-timers.js", priority=675)
    app.add_js_file("doxtr-recipe-calc.js", priority=680)
    app.add_js_file("doxtr-nutrition-mix.js", priority=685)
    app.add_js_file("doxtr-meal-planner.js", priority=688)
    app.add_js_file("doxtr-recipe-finder.js", priority=690)
    app.add_js_file("doxtr-recipe-remix.js", priority=695)
    if bool(getattr(app.config, "doxtr_theme_saffron_downloads_enabled", False)):
        app.add_js_file("doxtr-downloads.js", priority=696)
    if bool(getattr(app.config, "doxtr_theme_saffron_kitchen_connect", False)):
        app.add_js_file("doxtr-kitchen-connect.js", priority=698)


def _inject_page_context(
    app: Any,
    pagename: str,
    templatename: str,
    context: dict[str, Any],
    doctree: Any,
) -> None:
    if not _is_saffron_html_active(app):
        return

    user_option_keys = getattr(app, "_doxtr_user_html_theme_option_keys", None)
    if "doxtr_navigation_expand" not in context:
        context["doxtr_navigation_expand"] = resolve_navigation_expand(
            app.config,
            context,
            user_option_keys=user_option_keys,
        )
    if "doxtr_navigation_layout" not in context:
        nav_layout = resolve_navigation_layout(
            app.config,
            context,
            user_option_keys=user_option_keys,
        )
        context["doxtr_navigation_layout"] = nav_layout
        if nav_layout == "split":
            try:
                nav_depth = int(context.get("theme_navigation_depth", 4) or 4)
            except (TypeError, ValueError):
                nav_depth = 4
            split_info = extract_active_chapter_toc(app, pagename, context, maxdepth=nav_depth)
            context["doxtr_split_toc_html"] = split_info["html"]
            context["doxtr_split_toc_title"] = split_info["title"]
            context["doxtr_split_toc_href"] = split_info["href"]
            context["doxtr_split_toc_is_root_current"] = split_info["is_root_current"]
            context["doxtr_has_right_sidebar"] = bool(split_info["has_items"]) or bool(
                context.get("display_toc")
            )
        else:
            context.setdefault("doxtr_split_toc_html", "")
            context.setdefault("doxtr_split_toc_title", "")
            context.setdefault("doxtr_split_toc_href", "")
            context.setdefault("doxtr_split_toc_is_root_current", False)
            context["doxtr_has_right_sidebar"] = bool(context.get("display_toc"))

    context["doxtr_top_nav_items"] = extract_top_nav_items(app, pagename, context)
    context["doxtr_top_nav_kind"] = get_top_nav_kind(app.config)
    context.setdefault(
        "saffron_show_logo",
        bool(getattr(app.config, "doxtr_theme_saffron_show_logo", True)),
    )
    context.setdefault(
        "saffron_contribute_url",
        str(getattr(app.config, "doxtr_theme_saffron_contribute_url", "") or "").strip(),
    )
    context.setdefault(
        "saffron_contribute_branch",
        str(getattr(app.config, "doxtr_theme_saffron_contribute_branch", "main") or "main").strip(),
    )
    context.setdefault(
        "saffron_contribute_dir",
        str(getattr(app.config, "doxtr_theme_saffron_contribute_dir", "source") or "source").strip(),
    )
    context.setdefault(
        "saffron_kitchen_connect",
        bool(getattr(app.config, "doxtr_theme_saffron_kitchen_connect", False)),
    )
    context.setdefault(
        "saffron_downloads_enabled",
        bool(getattr(app.config, "doxtr_theme_saffron_downloads_enabled", False)),
    )
    context.setdefault(
        "saffron_downloads_manifest",
        str(getattr(app.config, "doxtr_theme_saffron_downloads_manifest", "_static/doxtr-downloads-manifest.js") or "_static/doxtr-downloads-manifest.js"),
    )
    direct_tools, menu_tools, tools_menu_label = resolve_header_tools(
        app.config,
        context,
        kitchen_connect=bool(context["saffron_kitchen_connect"]),
        user_option_keys=user_option_keys,
    )
    context["saffron_header_direct_tools"] = direct_tools
    context["saffron_header_menu_tools"] = menu_tools
    context["saffron_header_tools_menu_label"] = tools_menu_label
    context["saffron_drawer_tools"] = list(direct_tools) + [t for t in menu_tools if t not in direct_tools]
    context.setdefault(
        "saffron_public_base_url",
        str(getattr(app.config, "doxtr_theme_saffron_public_base_url", "") or "").strip().rstrip("/"),
    )
    lang = _active_lang(app)
    context["saffron_lang"] = lang
    context["saffron_t"] = lambda key, default=None, **kw: _i18n_t(lang, key, default=default, **kw)
    lang_list = _resolve_language_list(app.config)
    context["saffron_languages"] = lang_list
    url_pat = str(getattr(app.config, "doxtr_theme_saffron_language_url_pattern", "../{lang}/{pagename}.html") or "../{lang}/{pagename}.html")
    depth_prefix = "../" * pagename.count("/")
    lang_links: list[dict[str, Any]] = []
    pub_base = str(context.get("saffron_public_base_url") or "").strip().rstrip("/")
    site_root_base = re.sub(r"/(?:en|de|fr|it|es|mt)$", "", pub_base) if pub_base else ""
    hreflang_tags: list[str] = []
    for meta in lang_list:
        lcode = meta["code"]
        rel_href = f"{depth_prefix}{url_pat.format(lang=lcode, pagename=pagename)}"
        lang_links.append({**meta, "href": rel_href, "active": lcode == lang})
        if site_root_base:
            abs_href = f"{site_root_base}/{lcode}/{pagename}.html"
            hreflang_tags.append(f'<link rel="alternate" hreflang="{lcode}" href="{abs_href}" />')
    if site_root_base and any(m["code"] == "en" for m in lang_list):
        hreflang_tags.append(f'<link rel="alternate" hreflang="x-default" href="{site_root_base}/en/{pagename}.html" />')
    context["saffron_language_links"] = lang_links
    if hreflang_tags:
        existing_meta = str(context.get("metatags", "") or "")
        context["metatags"] = existing_meta + "\n" + "\n".join(hreflang_tags) + "\n"

    if pagename not in _SKIP_SEARCH_STEMS:
        body = context.get("body") or ""
        raw_title = context.get("title") or pagename
        clean_title = unescape(str(raw_title))
        if "<" in clean_title:
            clean_title = re.sub(r"<[^>]+>", "", clean_title)
        _get_collector(app).add_html_page(pagename, clean_title, body)


def _collect_extra_pages(app: Any) -> list[tuple[str, dict[str, Any], str]]:
    """Emit standalone HTML-only pages (skipped for EPUB3 and singlehtml)."""
    if not _is_saffron_html_active(app):
        return []
    builder_name = str(getattr(getattr(app, "builder", None), "name", "") or "").lower()
    if builder_name == "singlehtml":
        return []
    lang = _active_lang(app)
    pages: list[tuple[str, dict[str, Any], str]] = [
        (
            "meal-plan",
            {
                "title": _i18n_t(lang, "board.page_title"),
                "saffron_full_bleed_page": True,
            },
            "meal_plan.html",
        )
    ]
    if bool(getattr(app.config, "doxtr_theme_saffron_downloads_enabled", False)):
        pages.append(
            (
                "downloads",
                {
                    "title": _i18n_t(lang, "downloads.page_title"),
                    "saffron_full_bleed_page": True,
                },
                "downloads.html",
            )
        )
    return pages


def _write_i18n_bundle(app: Any, static_dir: Path) -> None:
    """Emit ``_static/doxtr-saffron-i18n.js`` with UI messages and culinary thesaurus."""
    static_dir.mkdir(parents=True, exist_ok=True)
    lang = _active_lang(app)
    payload = _export_js_i18n_payload(lang)
    json_text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    (static_dir / "doxtr-saffron-i18n.js").write_text(
        f"window.__DOXTR_SAFFRON_I18N__ = {json_text};\n",
        encoding="utf-8",
    )


def _write_recipes_index(app: Any, static_dir: Path) -> None:
    """Serialize all registered recipes to ``_static/doxtr-recipes-index.{json,js}``."""
    static_dir.mkdir(parents=True, exist_ok=True)
    store = getattr(getattr(app, "env", None), "doxtr_saffron_recipes", None) or {}
    recipes: list[dict[str, Any]] = []
    for docname in sorted(store):
        for rec in store[docname]:
            item = dict(rec)
            rid = str(item.get("id") or "")
            item["url"] = f"{docname}.html#{rid}" if rid else f"{docname}.html"
            img_rel = str(item.get("image") or "")
            item["image_url"] = f"_images/{Path(img_rel).name}" if img_rel else ""
            recipes.append(item)

    payload = {"version": 1, "count": len(recipes), "recipes": recipes}
    json_text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    (static_dir / "doxtr-recipes-index.json").write_text(json_text, encoding="utf-8")
    (static_dir / "doxtr-recipes-index.js").write_text(
        f"window.__DOXTR_RECIPES_INDEX__ = {json_text};\n",
        encoding="utf-8",
    )


def _on_build_finished(app: Any, exception: Exception | None) -> None:
    if exception is not None or not _is_saffron_html_active(app):
        return
    outdir = Path(str(getattr(app, "outdir", "") or ""))
    if not outdir.is_dir():
        return
    builder_name = str(getattr(getattr(app, "builder", None), "name", "") or "").lower()
    if builder_name == "singlehtml":
        _write_i18n_bundle(app, outdir / "_static")
        _write_recipes_index(app, outdir / "_static")
        return

    try:
        collector = _get_collector(app)
        found_docs = set(getattr(getattr(app, "env", None), "found_docs", ()) or ())
        for cached_name in list(collector.pages):
            if found_docs and cached_name not in found_docs:
                del collector.pages[cached_name]

        for docname in sorted(found_docs):
            if docname in collector.pages or docname in _SKIP_SEARCH_STEMS:
                continue
            html_file = (
                outdir / docname / "index.html"
                if builder_name == "dirhtml" and docname != "index"
                else outdir / f"{docname}.html"
            )
            if html_file.is_file():
                page_title, article_html = extract_article_html(
                    html_file.read_text(encoding="utf-8", errors="replace")
                )
                collector.add_html_page(
                    docname, unescape(page_title or docname), article_html
                )

        # Enrich search index with multilingual recipe alternate names, localized titles & concepts
        store = getattr(getattr(app, "env", None), "doxtr_saffron_recipes", None) or {}
        for docname, rec_list in store.items():
            extra_terms: list[str] = []
            for rec in rec_list or ():
                if rec.get("localized_name"):
                    extra_terms.append(str(rec["localized_name"]))
                extra_terms.extend(str(a) for a in (rec.get("alternate_names") or ()) if a)
                extra_terms.extend(str(st) for st in (rec.get("search_terms") or ()) if st)
            if extra_terms and docname in collector.pages:
                recs = collector.pages[docname]
                if isinstance(recs, list) and recs:
                    recs[0].extra_text = " ".join(extra_terms)
                elif hasattr(recs, "extra_text"):
                    recs.extra_text = " ".join(extra_terms)

        collector.write_outputs(outdir / "_static")
        _write_i18n_bundle(app, outdir / "_static")
        _write_recipes_index(app, outdir / "_static")
        sw_src = THEME_DIR / "static" / "doxtr-saffron-sw.js"
        if sw_src.is_file():
            shutil.copy2(sw_src, outdir / "doxtr-saffron-sw.js")
    except Exception as exc:  # pragma: no cover
        logger.warning("[Doxtr HTML Saffron] Failed writing search/recipe index: %s", exc)


def setup(app: Any) -> dict[str, Any]:
    """Sphinx extension entry point for ``doxtr_html_layout_saffron``."""
    app.setup_extension("doxtr_html_layout_core")

    # Respect any foreign brand already chosen (e.g., Solarized, Aubergine, custom ThemeSpec)
    active = get_active_theme(app.config)
    if active.name == "core" and not has_explicit_brand_config(app.config):
        pass

    register_layout(
        "html",
        "saffron",
        "doxtr_html_layout_saffron",
        html_theme_name="doxtr_saffron",
        priority=100,
    )
    add_config_value_if_missing(app, "doxtr_navigation_expand", None, "html")
    add_config_value_if_missing(app, "doxtr_navigation_layout", None, "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_contribute_url", "", "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_contribute_branch", "main", "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_contribute_dir", "source", "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_kitchen_connect", False, "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_public_base_url", "", "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_header_direct_tools", None, "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_header_menu_tools", None, "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_header_tools_menu_label", "", "html")
    add_config_value_if_missing(app, "doxtr_theme_saffron_languages", [], "env")
    add_config_value_if_missing(app, "doxtr_theme_saffron_language_url_pattern", "../{lang}/{pagename}.html", "html")

    app.add_html_theme("doxtr_saffron", str(THEME_DIR))
    app.add_html_theme("doxtr_html_layout_saffron", str(THEME_DIR))
    app.add_html_theme("saffron", str(THEME_DIR))

    app.connect("builder-inited", _on_builder_inited)
    app.connect("html-page-context", _inject_page_context, priority=650)
    app.connect("html-collect-pages", _collect_extra_pages)
    app.connect("build-finished", _on_build_finished, priority=700)

    return {
        "version": __version__,
        "parallel_read_safe": True,
        "parallel_write_safe": True,
    }
