/* doxtr-saffron-header.js: Configurable direct vs Tools-menu items, overflow folding, viewport clamping, tight top-nav guard, and drawer proxies */
((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.DoxtrSaffronHeader = api;
  }
  if (typeof document !== "undefined") {
    const boot = () => api.init(document, typeof window !== "undefined" ? window : globalThis);
    if (document.readyState === "interactive" || document.readyState === "complete") {
      boot();
    } else {
      document.addEventListener("DOMContentLoaded", boot);
    }
  }
})(typeof window !== "undefined" ? window : globalThis, () => {
  "use strict";

  const DROPDOWN_PAIRS = [
    { btn: "[data-saffron-tools-btn]", dd: "[data-saffron-tools-dropdown]" },
    { btn: "[data-saffron-lang-btn]", dd: "[data-saffron-lang-dropdown]" },
    { btn: "[data-doxtr-top-nav-more-btn]", dd: "[data-doxtr-top-nav-dropdown]" },
    { btn: "[data-doxtr-social-btn]", dd: "[data-doxtr-social-dropdown]" },
  ];

  function parseBadgeCount(el) {
    if (!el || el.hidden) return 0;
    const raw = String(el.textContent || "").trim();
    const num = parseInt(raw, 10);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }

  function computeOverflowNeeded(metrics) {
    if (!metrics) return false;
    if (metrics.innerScrollW > metrics.innerClientW + 1) return true;
    if (metrics.startRight > metrics.endLeft - 4) return true;
    if (metrics.menuVisible) {
      if (metrics.menuW < 32 || metrics.menuRight > metrics.endLeft - 2) return true;
    }
    if (metrics.navVisible && metrics.navW < 210) return true;
    return false;
  }

  function closeDropdownEl(doc, btnSel, ddSel) {
    if (!doc || typeof doc.querySelector !== "function") return;
    const dd = doc.querySelector(ddSel);
    const btn = doc.querySelector(btnSel);
    if (dd && !dd.hidden) dd.hidden = true;
    if (btn && btn.getAttribute("aria-expanded") === "true") {
      btn.setAttribute("aria-expanded", "false");
    }
  }

  function closeOtherMenus(doc, exceptDd) {
    if (!doc) return;
    for (const pair of DROPDOWN_PAIRS) {
      const dd = doc.querySelector(pair.dd);
      if (dd && dd !== exceptDd && !dd.hidden) {
        closeDropdownEl(doc, pair.btn, pair.dd);
      }
    }
  }

  function clampDropdownToViewport(dropdownEl, win, margin = 8) {
    if (!dropdownEl || dropdownEl.hidden) return;
    const viewW = win && Number.isFinite(win.innerWidth) ? win.innerWidth : 0;
    if (viewW <= 0 || typeof dropdownEl.getBoundingClientRect !== "function") return;

    if (dropdownEl.style) {
      dropdownEl.style.left = "";
      dropdownEl.style.right = "";
      dropdownEl.style.transform = "";
      dropdownEl.style.maxWidth = `calc(100vw - ${margin * 2}px)`;
    }

    const rect = dropdownEl.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;

    let shift = 0;
    if (rect.right > viewW - margin) {
      shift = (viewW - margin) - rect.right;
    }
    if (rect.left + shift < margin) {
      shift = margin - rect.left;
    }
    if (Math.abs(shift) > 0.5 && dropdownEl.style) {
      dropdownEl.style.transform = `translateX(${Math.round(shift)}px)`;
    }
  }

  function initToolsMenu(doc, win) {
    const wrap = doc.querySelector("[data-saffron-tools-menu]");
    if (!wrap || wrap.getAttribute("data-saffron-tools-bound") === "true") return null;
    const btn = wrap.querySelector("[data-saffron-tools-btn]");
    const dropdown = wrap.querySelector("[data-saffron-tools-dropdown]");
    if (!btn || !dropdown) return null;
    wrap.setAttribute("data-saffron-tools-bound", "true");

    const toolsBadge = wrap.querySelector("[data-saffron-tools-badge]");

    function getItems() {
      return Array.from(dropdown.querySelectorAll('[role="menuitem"], button, a'));
    }

    function openMenu(focusFirst) {
      if (wrap.hidden) return;
      closeOtherMenus(doc, dropdown);
      dropdown.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      clampDropdownToViewport(dropdown, win);
      if (focusFirst) {
        const items = getItems();
        if (items.length && typeof items[0].focus === "function") {
          items[0].focus();
        }
      }
    }

    function closeMenu(returnFocus) {
      if (dropdown.hidden) return;
      dropdown.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      if (returnFocus && typeof btn.focus === "function") {
        btn.focus();
      }
    }

    function syncAggregateBadge() {
      if (!toolsBadge) return;
      let total = 0;
      dropdown.querySelectorAll(".saffron-header-badge").forEach((el) => {
        total += parseBadgeCount(el);
      });
      if (total > 0) {
        toolsBadge.textContent = String(total);
        toolsBadge.hidden = false;
      } else {
        toolsBadge.textContent = "0";
        toolsBadge.hidden = true;
      }
      const timerInMenu = dropdown.querySelector("[data-saffron-timer-tray-toggle]");
      btn.classList.toggle("has-finished", Boolean(timerInMenu && timerInMenu.classList.contains("has-finished")));
    }

    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      if (dropdown.hidden) {
        openMenu(false);
      } else {
        closeMenu(false);
      }
    });

    btn.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openMenu(true);
      } else if (event.key === "Escape" && !dropdown.hidden) {
        event.preventDefault();
        closeMenu(true);
      }
    });

    dropdown.addEventListener("keydown", (event) => {
      const items = getItems();
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (!items.length) return;
      const active = doc.activeElement && typeof doc.activeElement.closest === "function"
        ? doc.activeElement.closest('[role="menuitem"]')
        : doc.activeElement;
      const idx = items.indexOf(active);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        const next = idx < 0 ? 0 : (idx + 1) % items.length;
        items[next].focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const prev = idx <= 0 ? items.length - 1 : idx - 1;
        items[prev].focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0].focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1].focus();
      }
    });

    dropdown.addEventListener("click", (event) => {
      const item = event.target && typeof event.target.closest === "function"
        ? event.target.closest('[role="menuitem"]')
        : null;
      if (item) {
        closeMenu(false);
      }
    });

    doc.addEventListener("click", (event) => {
      if (!dropdown.hidden && !wrap.contains(event.target)) {
        closeMenu(false);
      }
    });

    doc.addEventListener("focusin", (event) => {
      if (!dropdown.hidden && !wrap.contains(event.target)) {
        closeMenu(false);
      }
    });

    if (typeof MutationObserver === "function") {
      const header = doc.querySelector(".doxtr-saffron-header") || doc;
      const badgeObs = new MutationObserver(syncAggregateBadge);
      ["[data-saffron-timer-badge]", "[data-saffron-plan-badge]", "[data-saffron-mix-badge]"].forEach((sel) => {
        const el = header.querySelector(sel);
        if (el) {
          badgeObs.observe(el, {
            attributes: true,
            attributeFilter: ["hidden", "class"],
            characterData: true,
            childList: true,
            subtree: true,
          });
        }
      });
      const timerBtn = header.querySelector("[data-saffron-timer-tray-toggle]");
      if (timerBtn) {
        badgeObs.observe(timerBtn, { attributes: true, attributeFilter: ["class"] });
      }
    }
    syncAggregateBadge();

    return { openMenu, closeMenu, syncAggregateBadge };
  }

  function initToolsOverflow(doc, win, onSyncBadge) {
    const headerInner = doc.querySelector(".doxtr-saffron-header .doxtr-header-inner");
    const directBar = doc.querySelector("[data-saffron-direct-tools]");
    const toolsWrap = doc.querySelector("[data-saffron-tools-menu]");
    const dropdown = doc.querySelector("[data-saffron-tools-dropdown]");
    const startEl = headerInner ? headerInner.querySelector(".doxtr-header-start") : null;
    const endEl = headerInner ? headerInner.querySelector(".doxtr-header-end") : null;
    const navEl = headerInner ? headerInner.querySelector("[data-doxtr-top-nav]") : null;
    const menuBtn = headerInner ? headerInner.querySelector("[data-doxtr-open-drawer]") : null;
    if (!headerInner || !directBar || !toolsWrap || !dropdown || !startEl || !endEl) return null;
    if (directBar.getAttribute("data-saffron-overflow-bound") === "true") return null;
    directBar.setAttribute("data-saffron-overflow-bound", "true");

    const directOriginItems = Array.from(
      directBar.querySelectorAll('[data-saffron-tool-origin="direct"]')
    );
    const menuOriginItems = Array.from(
      dropdown.querySelectorAll('[data-saffron-tool-origin="menu"]')
    );
    const firstMenuItem = menuOriginItems.length ? menuOriginItems[0] : null;
    let lastSig = directOriginItems.map((el) => el.getAttribute("data-saffron-tool-id") || "").join(",");

    function measureOverflow() {
      const csNav = navEl && typeof win.getComputedStyle === "function" ? win.getComputedStyle(navEl) : null;
      const csMenu = menuBtn && typeof win.getComputedStyle === "function" ? win.getComputedStyle(menuBtn) : null;
      const startRect = startEl.getBoundingClientRect();
      const endRect = endEl.getBoundingClientRect();
      const navVisible = Boolean(csNav && csNav.display !== "none");
      const menuVisible = Boolean(csMenu && csMenu.display !== "none");
      const navRect = navVisible && navEl ? navEl.getBoundingClientRect() : null;
      const menuRect = menuVisible && menuBtn ? menuBtn.getBoundingClientRect() : null;

      return {
        innerScrollW: headerInner.scrollWidth,
        innerClientW: headerInner.clientWidth,
        startRight: startRect.right,
        endLeft: endRect.left,
        navVisible,
        navW: navRect ? navRect.width : 0,
        menuVisible,
        menuW: menuRect ? menuRect.width : 0,
        menuRight: menuRect ? menuRect.right : 0,
      };
    }

    function dispatchLayout() {
      if (typeof win.dispatchEvent === "function" && typeof Event === "function") {
        try {
          win.dispatchEvent(new Event("doxtr:layoutchange"));
        } catch (_) {}
      }
    }

    function update() {
      if (directOriginItems.length === 0) {
        directBar.hidden = true;
        toolsWrap.hidden = menuOriginItems.length === 0;
        if (typeof onSyncBadge === "function") onSyncBadge();
        return;
      }

      // Restore direct-origin items first so wider viewports bring them back in order.
      directOriginItems.forEach((item) => {
        item.removeAttribute("role");
        directBar.appendChild(item);
      });
      directBar.hidden = false;
      toolsWrap.hidden = menuOriginItems.length === 0;

      // Fold rightmost direct items into the top of the Tools menu until nothing overlaps or starves.
      const folded = [];
      let safety = directOriginItems.length + 1;
      while (safety > 0 && directBar.children.length > 0 && computeOverflowNeeded(measureOverflow())) {
        safety -= 1;
        toolsWrap.hidden = false;
        const last = directBar.lastElementChild;
        if (!last) break;
        last.setAttribute("role", "menuitem");
        folded.unshift(last);
        if (firstMenuItem && firstMenuItem.parentNode === dropdown) {
          dropdown.insertBefore(last, firstMenuItem);
        } else {
          dropdown.insertBefore(last, dropdown.firstChild);
        }
      }
      // Ensure folded items remain in their original direct-bar order at the top of the dropdown.
      if (folded.length > 1) {
        const anchor = firstMenuItem && firstMenuItem.parentNode === dropdown ? firstMenuItem : dropdown.children[folded.length] || null;
        for (const item of folded) {
          dropdown.insertBefore(item, anchor);
        }
      }

      directBar.hidden = directBar.children.length === 0;
      toolsWrap.hidden = dropdown.children.length === 0;
      if (toolsWrap.hidden) {
        closeDropdownEl(doc, "[data-saffron-tools-btn]", "[data-saffron-tools-dropdown]");
      }

      if (typeof onSyncBadge === "function") onSyncBadge();

      const nextSig = Array.from(directBar.children)
        .map((el) => el.getAttribute("data-saffron-tool-id") || "")
        .join(",");
      if (nextSig !== lastSig) {
        lastSig = nextSig;
        dispatchLayout();
      }
    }

    let rafId = null;
    function schedule() {
      if (typeof win.requestAnimationFrame === "function") {
        if (rafId !== null && typeof win.cancelAnimationFrame === "function") {
          win.cancelAnimationFrame(rafId);
        }
        rafId = win.requestAnimationFrame(() => {
          rafId = null;
          update();
        });
      } else {
        update();
      }
    }

    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(schedule);
      ro.observe(headerInner);
    }
    win.addEventListener("resize", schedule);
    win.addEventListener("orientationchange", schedule);

    if (typeof MutationObserver === "function") {
      const bObs = new MutationObserver(schedule);
      ["[data-saffron-timer-badge]", "[data-saffron-plan-badge]", "[data-saffron-mix-badge]"].forEach((sel) => {
        const el = headerInner.querySelector(sel);
        if (el) {
          bObs.observe(el, { attributes: true, attributeFilter: ["hidden"], childList: true });
        }
      });
    }

    if (doc.fonts && doc.fonts.ready && typeof doc.fonts.ready.then === "function") {
      doc.fonts.ready.then(schedule).catch(() => {});
    }

    update();
    return { update };
  }

  function initDropdownGuards(doc, win) {
    const observed = [];
    for (const pair of DROPDOWN_PAIRS) {
      const dd = doc.querySelector(pair.dd);
      if (!dd) continue;
      observed.push(dd);
      if (typeof MutationObserver === "function") {
        const obs = new MutationObserver(() => {
          if (!dd.hidden) {
            closeOtherMenus(doc, dd);
            const raf = typeof win.requestAnimationFrame === "function"
              ? win.requestAnimationFrame.bind(win)
              : (fn) => fn();
            raf(() => clampDropdownToViewport(dd, win));
          }
        });
        obs.observe(dd, { attributes: true, attributeFilter: ["hidden"] });
      }
    }

    const onResize = () => {
      for (const dd of observed) {
        if (!dd.hidden) clampDropdownToViewport(dd, win);
      }
    };
    win.addEventListener("resize", onResize);
    win.addEventListener("orientationchange", onResize);
  }

  function initTightTopNavGuard(doc, win) {
    const navEl = doc.querySelector("[data-doxtr-top-nav]");
    if (!navEl || navEl.getAttribute("data-saffron-tight-bound") === "true") return null;
    navEl.setAttribute("data-saffron-tight-bound", "true");

    const homeEl = navEl.querySelector(".doxtr-top-nav-home");
    const moreWrap = navEl.querySelector("[data-doxtr-top-nav-more]");
    const moreBtn = navEl.querySelector("[data-doxtr-top-nav-more-btn]");
    const dropdownEl = navEl.querySelector("[data-doxtr-top-nav-dropdown]");
    if (!homeEl || !moreWrap || !dropdownEl) return null;

    let cachedHomeWidth = 74;
    let isTight = false;

    function measure(el) {
      if (!el || typeof el.getBoundingClientRect !== "function") return 0;
      const rect = el.getBoundingClientRect();
      return rect && Number.isFinite(rect.width) ? Math.ceil(rect.width) : 0;
    }

    function syncHomeClone(shouldHaveClone) {
      const existing = dropdownEl.querySelector("[data-saffron-tight-home-clone]");
      if (shouldHaveClone && !existing) {
        const clone = doc.createElement("a");
        clone.href = homeEl.getAttribute("href") || "index.html";
        clone.textContent = (homeEl.textContent || "Recipes").trim();
        clone.className = "doxtr-top-nav-item saffron-tight-home-clone" +
          (homeEl.classList.contains("is-active") ? " is-active" : "");
        clone.setAttribute("role", "menuitem");
        clone.setAttribute("data-saffron-tight-home-clone", "true");
        if (homeEl.getAttribute("aria-current") === "page") {
          clone.setAttribute("aria-current", "page");
        }
        dropdownEl.insertBefore(clone, dropdownEl.firstChild);
      } else if (!shouldHaveClone && existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      if (moreBtn) {
        const hasActiveOverflow = Boolean(
          dropdownEl.querySelector(".is-active, [aria-current='page'], [data-active='true']")
        );
        moreBtn.classList.toggle("has-active", hasActiveOverflow);
      }
    }

    function dispatchLayout() {
      if (typeof win.dispatchEvent === "function" && typeof Event === "function") {
        try {
          win.dispatchEvent(new Event("doxtr:layoutchange"));
        } catch (_) {}
      }
    }

    function evaluate() {
      const cs = typeof win.getComputedStyle === "function" ? win.getComputedStyle(navEl) : null;
      if (cs && cs.display === "none") {
        if (isTight) {
          isTight = false;
          navEl.classList.remove("is-nav-tight");
          syncHomeClone(false);
        }
        return;
      }

      const navW = measure(navEl);
      if (navW <= 0) return;

      if (!isTight) {
        const hw = measure(homeEl);
        if (hw > 20) cachedHomeWidth = hw;
      }
      const moreW = !moreWrap.hidden ? Math.max(measure(moreWrap), 68) : 68;
      const threshold = cachedHomeWidth + moreW + 10;

      const shouldTight = !moreWrap.hidden && navW < threshold;
      const shouldUntight = isTight && (moreWrap.hidden || navW >= threshold + 8);

      if (shouldTight && !isTight) {
        isTight = true;
        navEl.classList.add("is-nav-tight");
        syncHomeClone(true);
        dispatchLayout();
      } else if (shouldUntight) {
        isTight = false;
        navEl.classList.remove("is-nav-tight");
        syncHomeClone(false);
        dispatchLayout();
      } else if (isTight) {
        const existing = dropdownEl.querySelector("[data-saffron-tight-home-clone]");
        if (!existing) {
          syncHomeClone(true);
        } else if (dropdownEl.firstChild !== existing) {
          dropdownEl.insertBefore(existing, dropdownEl.firstChild);
        }
      }
    }

    let rafId = null;
    function schedule() {
      if (typeof win.requestAnimationFrame === "function") {
        if (rafId !== null && typeof win.cancelAnimationFrame === "function") {
          win.cancelAnimationFrame(rafId);
        }
        rafId = win.requestAnimationFrame(() => {
          rafId = null;
          evaluate();
        });
      } else {
        evaluate();
      }
    }

    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(schedule);
      ro.observe(navEl);
      if (navEl.parentElement) ro.observe(navEl.parentElement);
    }
    if (typeof MutationObserver === "function") {
      const mo = new MutationObserver(schedule);
      mo.observe(moreWrap, { attributes: true, attributeFilter: ["hidden"] });
    }
    win.addEventListener("resize", schedule);
    win.addEventListener("orientationchange", () => {
      dispatchLayout();
      schedule();
    });

    if (doc.fonts && doc.fonts.ready && typeof doc.fonts.ready.then === "function") {
      doc.fonts.ready.then(schedule).catch(() => {});
    }
    schedule();
    return { evaluate };
  }

  function initDrawerProxies(doc, win) {
    const dialog = doc.getElementById("doxtr-mobile-drawer");
    if (!dialog || dialog.getAttribute("data-saffron-proxy-bound") === "true") return;
    dialog.setAttribute("data-saffron-proxy-bound", "true");

    dialog.addEventListener("click", (event) => {
      const target = event.target;
      if (!target || typeof target.closest !== "function") return;

      const proxy = target.closest("[data-saffron-drawer-proxy]");
      if (proxy) {
        const selector = proxy.getAttribute("data-saffron-drawer-proxy");
        if (dialog.open && typeof dialog.close === "function") {
          dialog.close();
        }
        if (selector) {
          const raf = typeof win.requestAnimationFrame === "function"
            ? win.requestAnimationFrame.bind(win)
            : (fn) => fn();
          raf(() => {
            const realBtn = doc.querySelector(selector);
            if (realBtn && typeof realBtn.click === "function") {
              realBtn.click();
            }
          });
        }
        return;
      }

      const anchor = target.closest('a[href^="#"]');
      if (anchor && dialog.open && typeof dialog.close === "function") {
        dialog.close();
      }
    });
  }

  function initLanguageMenu(doc, win) {
    // Persist language preference when clicking any header or drawer language link
    doc.querySelectorAll("[data-saffron-lang-choice]").forEach((link) => {
      if (link.getAttribute("data-saffron-lang-bound") === "true") return;
      link.setAttribute("data-saffron-lang-bound", "true");
      link.addEventListener("click", () => {
        const code = link.getAttribute("data-saffron-lang-choice") || "";
        if (code && win && win.localStorage) {
          try {
            win.localStorage.setItem("doxtr.saffron.lang", code);
          } catch (_) {}
        }
      });
    });

    const wrap = doc.querySelector("[data-saffron-lang-menu]");
    if (!wrap || wrap.getAttribute("data-saffron-lang-menu-bound") === "true") return;
    const btn = wrap.querySelector("[data-saffron-lang-btn]");
    const dropdown = wrap.querySelector("[data-saffron-lang-dropdown]");
    if (!btn || !dropdown) return;
    wrap.setAttribute("data-saffron-lang-menu-bound", "true");

    function closeMenu(returnFocus) {
      if (dropdown.hidden) return;
      dropdown.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      if (returnFocus && typeof btn.focus === "function") btn.focus();
    }

    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      if (dropdown.hidden) {
        closeOtherMenus(doc, dropdown);
        dropdown.hidden = false;
        btn.setAttribute("aria-expanded", "true");
        clampDropdownToViewport(dropdown, win);
      } else {
        closeMenu(false);
      }
    });

    dropdown.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    });

    doc.addEventListener("click", (event) => {
      if (!dropdown.hidden && !wrap.contains(event.target)) {
        closeMenu(false);
      }
    });
  }

  function init(doc, win) {
    if (!doc) return;
    const menuApi = initToolsMenu(doc, win);
    initLanguageMenu(doc, win);
    initToolsOverflow(doc, win, menuApi ? menuApi.syncAggregateBadge : null);
    initDropdownGuards(doc, win);
    initTightTopNavGuard(doc, win);
    initDrawerProxies(doc, win);
  }

  return {
    init,
    clampDropdownToViewport,
    parseBadgeCount,
    computeOverflowNeeded,
    closeOtherMenus,
  };
});
