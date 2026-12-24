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

__version__ = "0.7.1"

logger = logging.getLogger(__name__)

THEME_DIR = Path(__file__).resolve().parent
HTML_BUILDERS = frozenset({"html", "dirhtml", "singlehtml", "readthedocs"})
_SKIP_SEARCH_STEMS = frozenset({"search", "genindex", "modindex", "py-modindex"})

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


def _on_builder_inited(app: Any) -> None:
    if not _is_saffron_html_active(app):
        return
    if _has_sphinx_needs(app):
        app.add_css_file("doxtr-saffron-needs.css", priority=875)
    if not getattr(app, "_doxtr_nav_js_added", False):
        app.add_js_file("doxtr-nav.js", priority=610)
        app._doxtr_nav_js_added = True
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
        "saffron_public_base_url",
        str(getattr(app.config, "doxtr_theme_saffron_public_base_url", "") or "").strip().rstrip("/"),
    )

    body = context.get("body") or ""
    raw_title = context.get("title") or pagename
    clean_title = unescape(str(raw_title))
    if "<" in clean_title:
        clean_title = re.sub(r"<[^>]+>", "", clean_title)
    _get_collector(app).add_html_page(pagename, clean_title, body)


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

        collector.write_outputs(outdir / "_static")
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

    app.add_html_theme("doxtr_saffron", str(THEME_DIR))
    app.add_html_theme("doxtr_html_layout_saffron", str(THEME_DIR))
    app.add_html_theme("saffron", str(THEME_DIR))

    app.connect("builder-inited", _on_builder_inited)
    app.connect("html-page-context", _inject_page_context, priority=650)
    app.connect("build-finished", _on_build_finished, priority=700)

    return {
        "version": __version__,
        "parallel_read_safe": True,
        "parallel_write_safe": True,
    }
