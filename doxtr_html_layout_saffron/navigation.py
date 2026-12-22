"""Top-level Part / Chapter and split navigation helpers for the Grid HTML layout."""

from __future__ import annotations

from doxtr_html_layout_core.navigation import (
    VALID_NAVIGATION_EXPAND_MODES,
    VALID_NAVIGATION_LAYOUT_MODES,
    extract_active_chapter_toc,
    extract_top_nav_items,
    get_top_nav_kind,
    normalize_navigation_expand,
    normalize_navigation_layout,
    resolve_navigation_expand,
    resolve_navigation_layout,
)

__all__ = [
    "VALID_NAVIGATION_EXPAND_MODES",
    "VALID_NAVIGATION_LAYOUT_MODES",
    "extract_active_chapter_toc",
    "extract_top_nav_items",
    "get_top_nav_kind",
    "normalize_navigation_expand",
    "normalize_navigation_layout",
    "resolve_navigation_expand",
    "resolve_navigation_layout",
]
