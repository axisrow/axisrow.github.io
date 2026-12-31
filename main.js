(function () {
  "use strict";

  var root = document.documentElement;
  var skinSelect = document.getElementById("skin-select");
  var siteSkins = skinSelect && window.PortfolioSkins;
  var themeSelect = document.getElementById("theme-select");
  var systemThemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  var menuToggle = document.getElementById("menu-toggle");
  var sectionNavigation = document.getElementById("section-navigation");
  var reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var mobileQuery = window.matchMedia("(max-width: 720px)");
  var menuMobileQuery = window.matchMedia("(max-width: 800px)");
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".section-nav a[data-nav]"));
  var sectionStates = new Map();
  var scenes = [];
  var activatedEffectSelectors = new Set();
  var libraryReady = false;
  var remountTimer = null;
  var updatePauseUi;

  if (!window.PortfolioI18n) {
    root.lang = root.dataset.lang = "en";
    root.classList.remove("lang-loading");
  }

  // Explicit user pause for the background animation, stored separately from
  // the FX speed multiplier (a 0.2x speed still keeps render loops alive; a
  // pause must stop them). Storage failures degrade to an in-memory pause:
  // the toggle keeps working, the choice just isn't remembered across reloads.
  var FX_PAUSE_STORAGE_KEY = "fx-paused";
  function readStoredFxPause() {
    try {
      var saved = localStorage.getItem(FX_PAUSE_STORAGE_KEY);
      if (saved === "1") return true;
      if (saved === "0") return false;
    } catch (error) {}
    return false;
  }
  var fxPaused = readStoredFxPause();
  function storeFxPause(value) {
    fxPaused = value;
    try { localStorage.setItem(FX_PAUSE_STORAGE_KEY, value ? "1" : "0"); } catch (error) {}
  }

  function readStoredThemeChoice() {
    // The <head> bootstrap script already resolved this (and migrated the
    // legacy "theme" key) before main.js loaded; reuse it instead of
    // re-reading localStorage. Fall back to a fresh read only if that
    // bootstrap didn't run (e.g. it errored, or this is a test sandbox).
    var stashed = root.dataset.themeChoice;
    if (stashed === "light" || stashed === "dark" || stashed === "system") return stashed;
    try {
      var saved = localStorage.getItem("theme-choice");
      if (saved === "light" || saved === "dark" || saved === "system") return saved;
    } catch (error) {}
    return "system";
  }

  function resolveTheme(choice) {
    if (choice === "dark") return "dark";
    if (choice === "light") return "light";
    return systemThemeQuery.matches ? "dark" : "light";
  }

  function applyTheme(choice, persist) {
    var next = choice === "dark" || choice === "light" ? choice : "system";
    if (themeSelect) themeSelect.value = next;
    var update = function () {
      root.dataset.themeChoice = next;
      root.dataset.theme = resolveTheme(next);
    };
    if (typeof document !== "undefined" && document.startViewTransition && !reduceMotionQuery.matches) {
      document.startViewTransition(update);
    } else {
      update();
    }
    if (persist) {
      try { localStorage.setItem("theme-choice", next); } catch (error) {}
    }
  }

  applyTheme(readStoredThemeChoice(), false);

  function menuLabel(key, fallback) {
    // i18n.js (loaded before main.js) owns the dictionaries; fall back to the
    // English literal if it failed to load so the button never ends up
    // without an accessible name.
    var lang = root.dataset.lang;
    return window.PortfolioI18n ? window.PortfolioI18n.translate(lang, key) : fallback;
  }

  function closeMenu() {
    if (!menuToggle || !sectionNavigation) return;
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", menuLabel("topbar.menuOpen", "Open section navigation"));
    sectionNavigation.classList.remove("is-open");
  }

  function toggleMenu() {
    if (!menuToggle || !sectionNavigation) return;
    var open = menuToggle.getAttribute("aria-expanded") !== "true";
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", menuLabel(open ? "topbar.menuClose" : "topbar.menuOpen", open ? "Close section navigation" : "Open section navigation"));
    sectionNavigation.classList.toggle("is-open", open);
  }

  // The existing selects own the values, translations and change handlers.
  // Replace only the visible controls once their JS is available.
  function initHeaderPickers(closeEffects) {
    var bar = document.querySelector(".topbar-inner");
    if (!bar) return;
    var active = null;
    var pickers = [];
    var languages = { en: "English", ru: "Русский", zh: "中文", hi: "हिन्दी" };
    var themeIcons = {
      system: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M12 17v3.5M8 20.5h8"/>',
      light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
      dark: '<path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/>'
    };

    function symbol(paths) {
      return '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
    }

    function sync() {
      pickers.forEach(function (picker) {
        var select = picker.select;
        var label = select.parentElement.title;
        picker.title.textContent = label;
        picker.trigger.setAttribute("aria-label", label);
        picker.trigger.title = label;
        picker.items.forEach(function (item, index) {
          var option = select.options[index];
          var text = picker.kind === "lang" ? languages[option.value] || option.textContent : option.textContent;
          item.querySelector(".picker-text").textContent = text;
          item.setAttribute("aria-checked", String(option.selected));
          if (option.selected) picker.trigger.setAttribute("aria-description", text);
        });
        if (picker.kind === "theme") picker.trigger.innerHTML = symbol(themeIcons[select.value]);
      });
    }

    function position() {
      if (!active) return;
      var anchor = active.trigger.getBoundingClientRect();
      var bounds = bar.getBoundingClientRect();
      var menu = active.menu;
      var width = menu.offsetWidth;
      var left = anchor.left + (anchor.width - width) / 2;
      var maxLeft = document.documentElement.clientWidth - width - 12;
      menu.style.left = Math.round(Math.max(12, Math.min(left, maxLeft)) - bounds.left - bar.clientLeft) + "px";
      // On a short landscape screen scroll only the menu, never the page.
      var item = document.activeElement;
      if (menu.contains(item) && menu.scrollHeight > menu.clientHeight) {
        menu.scrollTop = item.offsetTop - (menu.clientHeight - item.offsetHeight) / 2;
      }
    }

    function close(restoreFocus) {
      if (!active) return;
      var picker = active;
      active = null;
      picker.menu.hidden = true;
      picker.trigger.setAttribute("aria-expanded", "false");
      picker.trigger.title = picker.title.textContent;
      if (restoreFocus) picker.trigger.focus({ preventScroll: true });
    }

    function open(picker, index) {
      close(false);
      closeMenu();
      closeEffects();
      active = picker;
      picker.trigger.removeAttribute("title");
      picker.trigger.setAttribute("aria-expanded", "true");
      picker.menu.hidden = false;
      picker.items[index].focus({ preventScroll: true });
      position();
    }

    bar.querySelectorAll(".topbar-actions select").forEach(function (select) {
      var label = select.parentElement;
      if (label.hidden || (select.id === "lang-select" && !window.PortfolioI18n)) return;
      var kind = select.id.split("-")[0];
      var trigger = document.createElement("button");
      trigger.type = "button";
      trigger.id = select.id + "-button";
      trigger.className = "icon-button picker-trigger";
      trigger.setAttribute("aria-haspopup", "menu");
      trigger.setAttribute("aria-expanded", "false");
      var menu = document.createElement("div");
      menu.id = select.id + "-menu";
      menu.className = "picker-menu picker-" + kind;
      menu.hidden = true;
      menu.setAttribute("role", "menu");
      menu.setAttribute("aria-labelledby", trigger.id);
      trigger.setAttribute("aria-controls", menu.id);
      var title = document.createElement("div");
      title.className = "picker-title";
      title.setAttribute("aria-hidden", "true");
      menu.append(title);

      var items = Array.from(select.options, function (option) {
        var item = document.createElement("button");
        item.type = "button";
        item.className = "picker-item";
        item.tabIndex = -1;
        item.setAttribute("role", "menuitemradio");
        item.dataset.value = option.value;
        item.innerHTML = '<span class="picker-art" aria-hidden="true"></span>' +
          '<span class="picker-text"></span>' + symbol('<path d="m5 12 4.5 4.5L19 7"/>');
        if (kind === "theme") item.firstChild.innerHTML = symbol(themeIcons[option.value]);
        if (kind === "lang") {
          item.firstChild.textContent = option.textContent;
          item.querySelector(".picker-text").lang = option.value;
        }
        item.addEventListener("click", function () {
          close(true);
          if (select.value === option.value) return;
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        menu.append(item);
        return item;
      });
      var picker = { select: select, kind: kind, trigger: trigger, title: title, menu: menu, items: items };
      trigger.addEventListener("click", function () {
        if (active === picker) close(true);
        else open(picker, select.selectedIndex);
      });
      trigger.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        open(picker, event.key === "ArrowDown" ? 0 : items.length - 1);
      });
      menu.addEventListener("keydown", function (event) {
        var index = items.indexOf(event.target);
        if (event.key === "Tab") { close(true); return; }
        if (event.key === "ArrowDown") index = (index + 1) % items.length;
        else if (event.key === "ArrowUp") index = (index + items.length - 1) % items.length;
        else if (event.key === "Home") index = 0;
        else if (event.key === "End") index = items.length - 1;
        else if (event.key.length === 1 && event.key.trim() && !event.altKey && !event.ctrlKey && !event.metaKey) {
          var letter = event.key.toLocaleLowerCase();
          for (var i = 1; i <= items.length; i++) {
            var next = (index + i) % items.length;
            if (items[next].textContent.toLocaleLowerCase().startsWith(letter)) {
              index = next;
              break;
            }
          }
        } else return;
        event.preventDefault();
        items[index].focus();
      });
      select.addEventListener("change", function () {
        // A preview shortcut may change the selection while a menu is open.
        close(true);
        sync();
      });
      if (kind !== "theme") trigger.append(label.querySelector("." + kind + "-select-icon"));
      label.hidden = true;
      label.after(trigger, menu);
      pickers.push(picker);
    });
    sync();

    function dismissOutside(event) {
      if (active && !active.trigger.contains(event.target) && !active.menu.contains(event.target)) close(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("click", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", function (event) {
      if (active && event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    });
    window.addEventListener("resize", position);
  }

  function destroyEffects() {
    scenes.forEach(function (scene) {
      effectMountObserver.unobserve(scene.element);
      effectPlaybackObserver.unobserve(scene.element);
      if (scene.controller) scene.controller.destroy();
      // A remount (theme toggle, FX speed slider, media-query change) must
      // not eagerly recreate every effect a visitor has ever scrolled past.
      // Only selectors still visible right now stay "activated"; scenes
      // currently off-screen fall back to lazy (IntersectionObserver-gated)
      // mounting on the next mountEffects() call, same as on first load.
      if (!scene.visible) activatedEffectSelectors.delete(scene.definition.selector);
    });
    scenes = [];
  }

  function effectDefinitions() {
    var dark = root.dataset.theme === "dark";
    var mobile = mobileQuery.matches;
    var reduced = reduceMotionQuery.matches;
    var speedMul = typeof window.__FX_SPEED_MULTIPLIER__ === "function" ? window.__FX_SPEED_MULTIPLIER__() : 1;
    if (siteSkins && root.dataset.skin !== "original") {
      return siteSkins.definitions(dark, mobile, reduced, speedMul);
    }
    var skins = window.PortfolioEffectSkins.create(dark ? "dark" : "light", mobile);
    if (speedMul !== 1) {
      // effect-skins.js deep-freezes every config it returns; mutate a plain
      // clone instead of writing into the frozen `motion` object (which
      // throws in strict mode and aborts the whole effect mount).
      var scaled = {};
      Object.keys(skins).forEach(function (name) {
        var skin = skins[name];
        if (skin && skin.motion && typeof skin.motion.speed === "number") {
          scaled[name] = Object.assign({}, skin, {
            motion: Object.assign({}, skin.motion, { speed: skin.motion.speed * speedMul })
          });
        } else {
          scaled[name] = skin;
        }
      });
      skins = scaled;
    }
    return [
      {
        name: "metaballs",
        selector: "#hero-metaballs",
        surface: "fullscreen",
        staticOnly: reduced,
        options: skins.metaballs
      },
      {
        name: "plasma",
        selector: "#projects-plasma",
        surface: "preview",
        staticOnly: reduced,
        options: skins.plasma
      },
      {
        name: "mandelbrot",
        selector: "#opensource-mandelbrot",
        surface: "preview",
        staticOnly: reduced,
        options: skins.mandelbrot
      },
      // The four section accents below are all banded panels rather than
      // viewports, so they take the "preview" profile slot: the "fullscreen"
      // slot would request a 60fps, full-resolution budget for a strip a few
      // hundred pixels tall.
      {
        name: "starfield",
        selector: "#stars-starfield",
        surface: "preview",
        staticOnly: reduced,
        options: skins.starfield
      },
  {
    name: "feedback",
    selector: "#experience-feedback",
    surface: "preview",
    staticOnly: reduced,
    options: skins.feedback
  },
      {
        name: "rotozoom",
        selector: "#about-rotozoom",
        surface: "preview",
        staticOnly: reduced,
        options: skins.rotozoom
      },
      {
        name: "copperBars",
        selector: "#contact-copper-bars",
        surface: "preview",
        staticOnly: reduced,
        options: skins.copperBars
      }
    ];
  }

  function syncEffectPlayback() {
    var allowed = mobileQuery.matches ? 1 : 2;
    // A user pause routes through the same budget: nothing counts as active,
    // so every mounted controller gets stop() instead of idling at low speed.
    // Every path that could otherwise revive motion (lazy mount, remount,
    // theme change, resize, tab visibility) ends in syncEffectPlayback(), so
    // a paused choice is never self-resumed.
    var active = (document.hidden || fxPaused) ? [] : scenes
      .filter(function (scene) { return scene.controller && !scene.staticOnly && scene.visible; })
      .sort(function (left, right) { return right.ratio - left.ratio; })
      .slice(0, allowed);

    scenes.forEach(function (scene) {
      if (!scene.controller || scene.staticOnly) return;
      if (active.indexOf(scene) !== -1) scene.controller.start();
      else scene.controller.stop();
    });
  }

  // Restore the tuned API v3 visuals for plasma and mandelbrot. After the
  // library refactor the skins (effect-skins.js) only carry algorithmic
  // identity; the execution budgets (`render.*`) and the continuous-coloring
  // controls live here as site-level overrides on top of the skin. The skin
  // does NOT emit a `render` group for plasma (the library owns it via a
  // profile slot), so the group is created before it is written — without that,
  // `config.render.resolution` throws a TypeError that aborts an effect mount
  // and drops the whole site to the static fallback.
  // Exposed on window so the regression test drives this exact code path
  // instead of re-implementing it (which would silently drift out of sync).
  function applyTunedV3Overrides(name, options) {
    var config = JSON.parse(JSON.stringify(options));
    if (name === "plasma") {
      if (!config.render) config.render = {};
      config.field.frequencies = [3, 3, 2, 2.5];
      config.field.aspectCorrection = true;
      config.appearance.contrast = 0.85;
      config.render.resolution = 0.3;
      config.render.smoothing = true;
    } else if (name === "mandelbrot") {
      if (!config.render) config.render = {};
      // Dense continuous colouring: at 0.06 the palette is stretched into a few
      // broad washes and the boundary loses its swirling filigree. 0.35 wraps
      // the palette often enough that ribbons hug the set like the classic
      // demoscene renders, in both themes, without turning the far field into
      // stripes.
      config.appearance.colorScale = 0.35;
      config.appearance.colorCurve = 1;
      config.appearance.colorOffset = 0;
      config.appearance.cycleSpeed = 0.02;
      // Full internal resolution: the preview canvas is upscaled ~2.2x by CSS,
      // so anything lower leaves visible stair-stepping on the set boundary.
      // On the GPU backends a full-res frame costs <1ms; the CPU-only path is
      // downgraded at mount time instead (see cpuOnlyMandelbrot).
      config.render.resolution = 1;
      config.render.smoothing = true;
      if (root.dataset.theme !== "dark" && config.appearance.palette) {
        // Light theme only: the shared palette ramps light-to-dark, which
        // wraps a broad cream band right against the ink interior — a white
        // halo on an already-light page. Re-anchor the ramp on slate at both
        // wrap ends (slate, teal, cream, orange, slate) so the boundary melts
        // into the interior, and shift the cycle phase so the far field stays
        // pale. The dark theme already melts into its ink background.
        var palette = config.appearance.palette;
        config.appearance.palette = [palette[4], palette[2], palette[0], palette[3], palette[4]];
        config.appearance.colorOffset = 0.35;
      }
    } else if (name === "feedback") {
      if (!config.geometry) config.geometry = {};
      if (!config.feedback) config.feedback = {};
      // The ring must keep travelling: a slow orbit lets the recursive loop
      // re-strike the same spot and blow out into a white blob. Wider orbit
      // excursions and thinner strokes spread the trails into ribbons
      // instead. The orbit centre sits in the right half (with the CSS
      // canvas shift) where the mask clears room for the copy.
      config.geometry.sides = 6;
      config.geometry.passes = 3;
      config.geometry.radius = 0.14;
      config.geometry.orbitX = 0.22;
      config.geometry.orbitY = 0.22;
      config.feedback.scalePerSecond = 0.8;
      config.feedback.rotationPerSecond = 0.6;
      if (root.dataset.theme === "dark") {
        // Approved dark look: glowing comet ribbons on ink.
        config.geometry.strokeWidth = 0.0035;
        config.geometry.shadowBlur = 0.03;
        config.feedback.decayPerSecond = 0.35;
      } else {
        // Light theme composites the canvas with the CSS `multiply` blend.
        // The renderer's strokes are additive glow — their hot cores blow
        // out brighter than the cream buffer background, and bright content
        // is invisible under multiply — so the light theme deliberately
        // reads only the warm halo: a soft, slowly breathing tint along the
        // right edge. Fast decay and a soft stroke keep that halo smooth
        // (no pooled cloud, no blown-out holes); the palette re-anchor
        // (same colours, mandelbrot precedent) keeps the tint warm instead
        // of grey.
        var lightRamp = config.appearance.palette;
        config.appearance.palette = [lightRamp[0], lightRamp[1], lightRamp[2], lightRamp[4], lightRamp[3]];
        config.geometry.strokeWidth = 0.004;
        config.geometry.shadowBlur = 0.008;
        config.feedback.decayPerSecond = 0.75;
      }
    }
    return config;
  }
  window.applyTunedV3Overrides = applyTunedV3Overrides;

  function mountEffectScene(scene) {
    if (scene.controller) return;

    var definition = scene.definition;
    var element = scene.element;
    var factory = definition.factory || window.Demoscene[definition.name];
    activatedEffectSelectors.add(definition.selector);
    effectMountObserver.unobserve(element);
    // API v3 takes a descriptor `{ skin, surface, device, config }`. The skin
    // carries only algorithmic identity, motion and colours (see
    // effect-skins.js); execution budgets come from the library's matched
    // (surface, device) profile slot. `device: "auto"` lets the library pick
    // mobile vs desktop from the viewport itself.
    var descriptor = {
      skin: "classic",
      surface: definition.surface,
      device: "auto",
      config: definition.options
    };
    if (!definition.factory) descriptor.config = applyTunedV3Overrides(definition.name, definition.options);
    var controller = factory(element, descriptor);
    if (siteSkins && controller.getStats) element.dataset.backend = controller.getStats().backend;
    var cpuOnlyMandelbrot = definition.name === "mandelbrot"
      && definition.options.render.backend !== "canvas2d"
      && typeof controller.getStats === "function"
      && controller.getStats().backend === "canvas2d";
    if (cpuOnlyMandelbrot) {
      // The CPU fallback paints its one static frame on the main thread and
      // its cost scales with render.resolution (~130ms at 0.45 vs ~640ms at
      // full res on a fast machine). Mounting is cheap — nothing is rendered
      // until renderOnce below — so remount at a reduced resolution first.
      controller.destroy();
      controller = null;
      try {
        descriptor.config.render.resolution = 0.45;
        controller = factory(element, descriptor);
      } catch (error) {
        // The first controller has already been released; leave no partial
        // scene behind when the lower-resolution retry also fails.
        throw error;
      }
    }

    scene.controller = controller;
    // A full-resolution CPU fallback is kept as the correctness path, but
    // the portfolio presents one static frame so an old/no-WebGL browser
    // cannot turn that fallback into a scroll-blocking animation.
    scene.staticOnly = Boolean(definition.staticOnly || cpuOnlyMandelbrot || controller.staticOnly);

    if (scene.staticOnly) {
      if (typeof controller.renderOnce === "function") {
        try {
          controller.renderOnce(0);
        } catch (error) {
          controller.destroy();
          scene.controller = null;
          scenes.splice(scenes.indexOf(scene), 1);
          throw error;
        }
      }
      else {
        controller.destroy();
        scene.controller = null;
        scenes.splice(scenes.indexOf(scene), 1);
      }
    } else {
      if (fxPaused || definition.factory) {
        // Custom controllers wait for the playback budget. Give those and
        // scenes mounted while paused a visible frame before observation.
        controller.stop();
        if (typeof controller.renderOnce === "function") {
          try {
            controller.renderOnce(0);
          } catch (error) {
            controller.destroy();
            scene.controller = null;
            scenes.splice(scenes.indexOf(scene), 1);
            throw error;
          }
        }
      }
      effectPlaybackObserver.observe(element);
    }
  }

  function useStaticFallback(error) {
    destroyEffects();
    root.classList.remove("demoscene-ready");
    root.classList.add("demoscene-fallback");
    if (updatePauseUi) updatePauseUi();
    console.warn("Animated accents are using their static fallback.", error.message);
  }

  var effectMountObserver = new IntersectionObserver(function (entries) {
    try {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        scenes.forEach(function (scene) {
          if (scene.element === entry.target && !scene.controller) mountEffectScene(scene);
        });
      });
    } catch (error) {
      useStaticFallback(error);
    }
  }, { threshold: 0 });

  // Keep playback visibility and intersectionRatio accounting separate from
  // the one-shot mount observer so the existing 2-desktop / 1-mobile budget
  // keeps its original thresholds and viewport margins.
  var effectPlaybackObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      scenes.forEach(function (scene) {
        if (scene.element === entry.target) {
          scene.visible = entry.isIntersecting;
          scene.ratio = entry.intersectionRatio;
        }
      });
    });
    syncEffectPlayback();
  }, { threshold: [0, 0.08, 0.2, 0.4, 0.6, 0.8], rootMargin: "-8% 0px -12% 0px" });

  function mountEffects() {
    destroyEffects();
    if (!libraryReady || !window.Demoscene) {
      root.classList.remove("demoscene-ready");
      root.classList.toggle("demoscene-reduced", reduceMotionQuery.matches);
      return;
    }

    effectDefinitions().forEach(function (definition) {
      var element = document.querySelector(definition.selector);
      var factory = definition.factory || window.Demoscene[definition.name];
      if (!element || typeof factory !== "function") return;
      var scene = {
        controller: null,
        definition: definition,
        element: element,
        staticOnly: Boolean(definition.staticOnly),
        visible: false,
        ratio: 0
      };
      scenes.push(scene);

      if (activatedEffectSelectors.has(definition.selector)) {
        mountEffectScene(scene);
      } else {
        // Observe only until the canvas first meets the viewport. Reduced-
        // motion scenes also take this path, renderOnce(0) immediately on that
        // first intersection, then unsubscribe without entering playback.
        effectMountObserver.observe(element);
      }
    });

    root.classList.remove("demoscene-fallback");
    root.classList.toggle("demoscene-reduced", reduceMotionQuery.matches);
    root.classList.add("demoscene-ready");
    if (updatePauseUi) updatePauseUi();
    syncEffectPlayback();
  }

  function remountEffects() {
    if (!libraryReady) return;
    root.classList.add("effects-changing");
    window.clearTimeout(remountTimer);
    remountTimer = window.setTimeout(function () {
      try {
        mountEffects();
      } catch (error) {
        useStaticFallback(error);
      }
      window.requestAnimationFrame(function () {
        root.classList.remove("effects-changing");
      });
    }, 180);
  }

  if (siteSkins) {
    function applySkin() {
      siteSkins.layout(skinSelect.value, skinSelect.selectedOptions[0].textContent);
    }
    skinSelect.value = root.dataset.skin || "original";
    applySkin();
    skinSelect.parentElement.hidden = false;
    skinSelect.addEventListener("change", function () {
      if (skinSelect.value === root.dataset.skin) return;
      var restore = siteSkins.rememberPlace();
      window.clearTimeout(remountTimer);
      closeMenu();
      root.classList.remove("effects-changing");
      root.classList.add("skin-changing");
      destroyEffects();
      activatedEffectSelectors.clear();
      applySkin();
      try { localStorage.setItem("skin-choice", skinSelect.value); } catch (error) {}
      // Direct links stay shareable, ordinary visits keep their clean URL.
      var url = new URL(window.location.href);
      var param = url.searchParams.has("skin") ? "skin" : "v";
      var linked = url.searchParams.get(param);
      if (linked && Array.from(skinSelect.options).some(function (o) { return o.value === linked; })
          && url.protocol !== "file:") {
        url.searchParams.set(param, skinSelect.value);
        try { window.history.replaceState(window.history.state, "", url); } catch (error) {}
      }
      if (libraryReady) {
        try { mountEffects(); } catch (error) { useStaticFallback(error); }
      }
      restore();
      window.requestAnimationFrame(function () {
        restore();
        root.classList.remove("skin-changing");
      });
    });
  }

  if (themeSelect) {
    themeSelect.addEventListener("change", function () {
      applyTheme(themeSelect.value, true);
      remountEffects();
    });
  }

  systemThemeQuery.addEventListener("change", function () {
    if (root.dataset.themeChoice !== "system") return;
    applyTheme("system", false);
    remountEffects();
  });

  if (menuToggle) {
    menuToggle.addEventListener("click", function () {
      toggleMenu();
    });
  }

  function updateActiveNavigation() {
    var activeId = null;
    var activeRatio = 0;
    sectionStates.forEach(function (ratio, id) {
      if (ratio > activeRatio) {
        activeRatio = ratio;
        activeId = id;
      }
    });
    navLinks.forEach(function (link) {
      var active = link.dataset.nav === activeId;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var target = entry.target;

      if (target.classList.contains("reveal") && entry.isIntersecting) {
        target.classList.add("is-visible");
        observer.unobserve(target);
      }

      if (target.id && sectionStates.has(target.id)) {
        sectionStates.set(target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
      }
    });
    updateActiveNavigation();
    syncEffectPlayback();
  }, { threshold: [0, 0.08, 0.2, 0.4, 0.6, 0.8], rootMargin: "-8% 0px -12% 0px" });

  document.querySelectorAll(".reveal").forEach(function (element) {
    if (reduceMotionQuery.matches) element.classList.add("is-visible");
    else observer.observe(element);
  });
  // Hide unrevealed content only after its observer is ready.
  root.classList.add("js");

  navLinks.forEach(function (link) {
    var section = document.getElementById(link.dataset.nav);
    if (!section) return;
    sectionStates.set(section.id, 0);
    observer.observe(section);
    link.addEventListener("click", closeMenu);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && menuToggle && menuToggle.getAttribute("aria-expanded") === "true") {
      closeMenu();
      menuToggle.focus();
    }
  });

  document.addEventListener("click", function (event) {
    if (!menuMobileQuery.matches || !sectionNavigation || !menuToggle) return;
    if (!sectionNavigation.contains(event.target) && !menuToggle.contains(event.target)) closeMenu();
  });

  function assetBaseUrl() {
    var meta = document.querySelector('meta[name="demoscene-base"]');
    var configured = meta ? meta.getAttribute("content") : "assets/demoscene";
    return new URL(configured.replace(/\/?$/, "/"), window.location.href);
  }

  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = url;
      script.async = true;
      script.onload = resolve;
      script.onerror = function () { reject(new Error("Demoscene bundle failed to load.")); };
      document.head.appendChild(script);
    });
  }

  async function loadDemoscene() {
    var base = assetBaseUrl();
    var localFile = window.location.protocol === "file:";
    var controller = new AbortController();
    var timeout = window.setTimeout(function () { controller.abort(); }, 4000);
    try {
      var manifest;
      var bundle;
      if (localFile) {
        // Browsers do not allow fetch() of a file:// manifest. The vendored
        // bundle is API v3 and can be loaded directly for local previews.
        manifest = { apiVersion: 3 };
        bundle = new URL("demoscene.js", base);
      } else {
        var response = await fetch(new URL("manifest.json", base), {
          cache: "no-store",
          signal: controller.signal
        });
        if (!response.ok) throw new Error("Demoscene manifest is unavailable.");
        manifest = await response.json();
        if (manifest.apiVersion !== 3 || typeof manifest.version !== "string" || typeof manifest.bundle !== "string") {
          throw new Error("Demoscene manifest is incompatible.");
        }
        bundle = new URL(manifest.bundle, base);
        bundle.searchParams.set("v", manifest.version);
      }
      await loadScript(bundle.href);
      // Deliberately only the three original accents, not all seven. The four
      // section effects are inherently optional: mountEffects() already skips a
      // definition whose factory is missing, so a partial bundle costs those
      // accents and nothing else. Listing them here would instead turn "four
      // accents missing" into "entire site in the static fallback" — strictly
      // worse than the degradation this check exists to prevent.
      var requiredEffects = ["metaballs", "plasma", "mandelbrot"];
      if (!window.Demoscene || requiredEffects.some(function (name) {
        return typeof window.Demoscene[name] !== "function";
      })) {
        throw new Error("Demoscene bundle does not expose the required API v3 effects.");
      }
      libraryReady = true;
      mountEffects();
    } catch (error) {
      useStaticFallback(error);
    } finally {
      window.clearTimeout(timeout);
    }
  }

  document.addEventListener("visibilitychange", syncEffectPlayback);
  menuMobileQuery.addEventListener("change", function () {
    if (!menuMobileQuery.matches) closeMenu();
  });
  mobileQuery.addEventListener("change", function () {
    remountEffects();
  });
  reduceMotionQuery.addEventListener("change", function () {
    if (updatePauseUi) updatePauseUi();
    document.querySelectorAll(".reveal").forEach(function (element) {
      element.classList.add("is-visible");
    });
    if (libraryReady) {
      remountEffects();
    } else {
      loadDemoscene();
    }
  });
  window.addEventListener("beforeunload", destroyEffects);

  // ==== Charts of the stars card ==== //
  // The star history and the merged PRs per day share one frame, one axis
  // style, one overlay and the month names. The generator draws that frame in a
  // fixed 960x340 viewBox (profile/sync/generate.py, chart_frame); here it is
  // rebuilt in CSS pixels, so text stays 12px at every width.
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var FONT_PX = 12;
  var MIN_MONTH_GAP = 40; // ~3-char 12px mono label + breathing room

  function chartFrame(width, maximum, labelRows) {
    var ceiling = Math.max(10, Math.ceil(maximum / 10) * 10);
    var height = Math.round(Math.max(180, Math.min(340, width * 340 / 960)));
    // Left margin sized for the widest y label at FONT_PX (IBM Plex
    // Mono is ~0.62em per glyph) plus padding; bottom fits the rows of
    // 12px labels below the axis.
    var left = Math.ceil(String(ceiling).length * FONT_PX * 0.62) + 10;
    var right = 10, top = 10, bottom = FONT_PX + 18 + 16 * (labelRows - 1);
    var plotH = height - top - bottom;
    return {
      width: width,
      height: height,
      left: left,
      right: right,
      top: top,
      base: top + plotH,
      plotW: Math.max(10, width - left - right),
      ceiling: ceiling,
      y: function (value) { return top + plotH * (1 - value / ceiling); }
    };
  }

  // Drop the previous layout (static or rebuilt), then draw the grid and the y
  // labels. Returns add() for the chart's own layers: each one goes below the
  // crosshair and the hover dot, while title and desc stay first.
  function drawFrame(svg, frame) {
    var crosshair = svg.querySelector('.stars-crosshair');
    function add(tag, attrs, text) {
      var el = document.createElementNS(SVG_NS, tag);
      for (var name in attrs) el.setAttribute(name, attrs[name]);
      if (text !== undefined) el.textContent = text;
      svg.insertBefore(el, crosshair && crosshair.parentNode === svg ? crosshair : svg.lastChild);
    }
    svg.querySelectorAll('.stars-hit-area, .stars-grid, .stars-y-label, .stars-line, .stars-end, .stars-x-label, .pr-bars').forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    add('rect', { class: 'stars-hit-area', x: frame.left, y: 0, width: frame.plotW, height: frame.height, fill: 'transparent' });
    [0, Math.ceil(frame.ceiling / 2), frame.ceiling].forEach(function (value) {
      var y = frame.y(value).toFixed(1);
      add('line', { class: 'stars-grid', x1: frame.left, x2: frame.left + frame.plotW, y1: y, y2: y });
      // text-anchor end keeps 3-digit ceilings from spilling a few
      // px into the plot area (the default 'start' would draw from
      // x rightwards into the grid).
      add('text', { class: 'stars-y-label', x: frame.left - 6, y: y, 'text-anchor': 'end' }, value);
    });
    if (crosshair) {
      crosshair.setAttribute('y1', frame.top.toFixed(1));
      crosshair.setAttribute('y2', frame.base.toFixed(1));
    }
    svg.setAttribute('viewBox', '0 0 ' + frame.width + ' ' + frame.height);
    return add;
  }

  // Crosshair, hover dot and tooltip of one chart.
  function chartOverlay(svg, tooltip) {
    var crosshair = svg.querySelector('.stars-crosshair');
    var hoverDot = svg.querySelector('.stars-hover-dot');
    var tooltipValue = tooltip && tooltip.querySelector('.stars-tooltip-value');
    var tooltipDate = tooltip && tooltip.querySelector('.stars-tooltip-date');
    return {
      show: function (x, y, value, date) {
        if (crosshair) {
          crosshair.setAttribute('x1', x);
          crosshair.setAttribute('x2', x);
          crosshair.setAttribute('opacity', '1');
        }
        if (hoverDot) {
          hoverDot.setAttribute('cx', x);
          hoverDot.setAttribute('cy', y);
          hoverDot.setAttribute('opacity', '1');
        }
        if (tooltipValue) tooltipValue.textContent = value;
        if (tooltipDate) tooltipDate.textContent = date;
        if (tooltip) tooltip.classList.add('is-active');
      },
      hide: function () {
        if (crosshair) crosshair.setAttribute('opacity', '0');
        if (hoverDot) hoverDot.setAttribute('opacity', '0');
        if (tooltip) tooltip.classList.remove('is-active');
      }
    };
  }

  // Merged PRs per UTC+8 calendar day. The scroller is a real horizontal scroll
  // area, so touch, trackpad, scrollbar and arrow keys pan it natively. Its
  // track is as long as the whole series at the current zoom; the drawing stays
  // in view and shows the days that scroll position stands for.
  function initTimeline() {
    var panel = document.getElementById('pr-timeline');
    if (!panel || typeof ResizeObserver === 'undefined' || !document.createElementNS) return null;
    var scroller = panel.querySelector('.pr-scroll');
    var track = scroller.querySelector('.pr-track');
    var stage = scroller.querySelector('.pr-stage');
    var svg = stage.querySelector('svg');
    var scrubber = panel.querySelector('.pr-scrubber');
    var tooltip = panel.querySelector('.stars-tooltip');
    var tooltipSplit = tooltip.querySelector('.pr-tooltip-split');
    var windowDates = panel.querySelector('.pr-window strong');
    var windowTotals = panel.querySelector('.pr-window span');
    var legendDay = panel.querySelector('.pr-legend .pr-tone-day span');
    var legendNight = panel.querySelector('.pr-legend .pr-tone-night span');
    var status = panel.querySelector('[role="status"]');
    var presets = panel.querySelectorAll('[data-days]');
    var zooms = panel.querySelectorAll('[data-zoom]');

    function read(name) { return scroller.getAttribute('data-' + name).split(' ').map(Number); }
    var total = read('total'), night = read('night'), upstream = read('upstream');
    var firstDay = Date.parse(scroller.getAttribute('data-start') + 'T00:00:00Z');
    var count = total.length;
    var minDays = Math.min(14, count);

    var overlay = chartOverlay(svg, tooltip);
    var view = { start: 0, days: count }; // the window, in days; fractions happen while it moves
    var frame = null;                     // set once the tab is open and has a width
    var perDay = 0;                       // CSS pixels per day
    var scrolled = 0;                     // the scroll position the drawing stands for
    var marked = null;                    // the day under the crosshair
    var statusTimer = null;

    function iso(day) { return new Date(firstDay + day * 86400000).toISOString().slice(0, 10); }
    function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
    function xAt(day) { return frame.left + (day - view.start) * perDay; }
    // Where a pointer is across the plot, 0 to 1.
    function across(clientX) {
      return clamp((clientX - stage.getBoundingClientRect().left - frame.left) / frame.plotW, 0, 1);
    }
    function dayAt(clientX) {
      return clamp(Math.floor(view.start + across(clientX) * view.days), 0, count - 1);
    }
    // New numbers for a translated line. They live in data-i18n-vars, where
    // i18n.js reads them again when the language changes.
    function say(el, english, numbers) {
      var vars = JSON.parse(el.getAttribute('data-i18n-vars'));
      for (var name in numbers) vars[name] = String(numbers[name]);
      el.setAttribute('data-i18n-vars', JSON.stringify(vars));
      el.textContent = menuLabel(el.getAttribute('data-i18n'), english).replace(/\{(\w+)\}/g, function (match, key) {
        return key in vars ? vars[key] : match;
      });
    }

    function mark(day) {
      marked = day;
      if (day === null) { overlay.hide(); return; }
      var x = clamp(xAt(day + 0.5), frame.left, frame.left + frame.plotW);
      overlay.show(x.toFixed(1), frame.y(total[day]).toFixed(1), String(total[day]), iso(day));
      say(tooltipSplit, 'day {day} · night {night} · upstream {up}', { day: total[day] - night[day], night: night[day], up: upstream[day] });
      tooltip.classList.toggle('is-left', x > frame.width / 2);
      scrubber.value = String(day);
      scrubber.setAttribute('aria-valuetext', iso(day) + ' · ' + total[day] + ' · ' + tooltipSplit.textContent);
    }

    // Night at the baseline, the rest of the day on top. Wide columns get a
    // rounded top and a gap; a day narrower than a pixel is still drawn.
    function drawBars(add) {
      var width = Math.min(24, perDay - (perDay >= 6 ? 2 : perDay >= 3 ? 1 : 0));
      var wide = width >= 4;
      var shapes = { day: '', night: '' };
      function column(name, x0, x1, low, high, isTop) {
        var r = wide && isTop ? Math.min(4, (x1 - x0) / 2, low - high) : 0;
        shapes[name] += 'M' + x0.toFixed(2) + ' ' + low.toFixed(2) + 'V' + (high + r).toFixed(2) +
          (r ? 'q0 ' + -r.toFixed(2) + ' ' + r.toFixed(2) + ' ' + -r.toFixed(2) : '') + 'H' + (x1 - r).toFixed(2) +
          (r ? 'q' + r.toFixed(2) + ' 0 ' + r.toFixed(2) + ' ' + r.toFixed(2) : '') + 'V' + low.toFixed(2) + 'Z';
      }
      for (var day = Math.max(0, Math.floor(view.start)); day < Math.min(count, view.start + view.days); day++) {
        var x0 = Math.max(frame.left, xAt(day + 0.5) - width / 2);
        var x1 = Math.min(frame.left + frame.plotW, xAt(day + 0.5) + width / 2);
        if (x1 <= x0) continue;
        var top = frame.y(total[day]), split = frame.y(night[day]);
        if (night[day]) column('night', x0, x1, frame.base, split, night[day] === total[day]);
        if (night[day] < total[day]) {
          var gap = wide && night[day] ? Math.min(2, Math.max(0, split - top - 1.5)) : 0;
          column('day', x0, x1, split - gap, top, true);
        }
      }
      ['day', 'night'].forEach(function (name) {
        if (shapes[name]) add('path', { class: 'pr-bars pr-tone-' + name, fill: 'currentColor', d: shapes[name] });
      });
    }

    // Far out: months over years. Close up: day numbers over months. The period
    // that is already running at the left edge keeps its label there.
    function drawAxis(add) {
      var near = perDay >= 2.4;
      var dayStep = perDay >= 24 ? 1 : perDay >= 12 ? 2 : perDay >= 4.8 ? 5 : 10;
      var monthStep = [1, 2, 3, 4, 6].filter(function (step) { return step * 30 * perDay >= MIN_MONTH_GAP; })[0] || 12;
      var periods = [];
      var from = Math.max(0, Math.floor(view.start));
      function label(x, row, text, anchor, key) {
        var attrs = { class: 'stars-x-label', x: x.toFixed(1), y: frame.base + FONT_PX + 6 + 16 * row, 'text-anchor': anchor };
        if (key) attrs['data-i18n'] = key;
        add('text', attrs, text);
      }
      for (var day = from; day < Math.min(count, view.start + view.days); day++) {
        var date = new Date(firstDay + day * 86400000);
        var number = date.getUTCDate(), month = date.getUTCMonth();
        var x = xAt(day), middle = xAt(day + 0.5);
        var opens = number === 1 && x >= frame.left;
        if (near) {
          var shown = dayStep === 1 || (dayStep === 2 ? number % 2 === 1 && number < 31 : number === 1 || (number % dayStep === 0 && number <= 30 - dayStep));
          if (shown && middle >= frame.left && middle <= frame.left + frame.plotW) label(middle, 0, String(number), 'middle');
        } else if (opens && month % monthStep === 0 && x <= frame.width - 34) {
          label(x, 0, menuLabel('month.' + MONTHS[month], MONTHS[month]), 'start', 'month.' + MONTHS[month]);
        }
        if (opens) {
          add('line', { class: 'stars-grid', x1: x.toFixed(1), x2: x.toFixed(1), y1: month ? frame.base : frame.top, y2: frame.base + 5 });
        }
        if (day === from || (opens && (near || month === 0))) {
          var period = { x: Math.max(frame.left, x), text: iso(day).slice(0, near ? 7 : 4) };
          var room = near ? 60 : 38;
          if (periods.length && period.x - periods[periods.length - 1].x < room) periods.pop();
          if (!periods.length || period.x <= frame.width - room) periods.push(period);
        }
      }
      periods.forEach(function (period) { label(period.x, 1, period.text, 'start'); });
    }

    // What the window holds: every day whose middle is inside it. The end is
    // open, so a window of 15 days is 15 days wherever it starts.
    function report() {
      var first = clamp(Math.ceil(view.start - 0.5), 0, count - 1);
      var last = clamp(Math.ceil(view.start + view.days - 0.5) - 1, 0, count - 1);
      var sums = { merged: 0, night: 0, up: 0, quiet: 0 };
      for (var day = first; day <= last; day++) {
        sums.merged += total[day];
        sums.night += night[day];
        sums.up += upstream[day];
        if (!total[day]) sums.quiet++;
      }
      var dates = iso(first) + ' – ' + iso(last);
      if (dates !== windowDates.textContent) {
        windowDates.textContent = dates;
        // Spoken once the window rests; the scrubber speaks for itself.
        clearTimeout(statusTimer);
        if (document.activeElement !== scrubber) statusTimer = setTimeout(function () {
          status.textContent = windowDates.textContent + ' · ' + windowTotals.textContent;
        }, 500);
      }
      say(windowTotals, 'merged\u00a0{merged}, of them upstream\u00a0{up}\u00a0· days without merges\u00a0{quiet}',
        { merged: sums.merged, up: sums.up, quiet: sums.quiet });
      say(legendDay, 'Day {from}–{to}: {n}', { n: sums.merged - sums.night });
      say(legendNight, 'Night {from}–{to}: {n}', { n: sums.night });
      presets.forEach(function (button) {
        var days = Math.min(count, Number(button.dataset.days));
        var active = days === view.days && Math.abs(view.start - (button.dataset.edge === 'start' ? 0 : count - days)) < 0.5;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      zooms.forEach(function (button) {
        button.setAttribute('aria-disabled', String(view.days === (button.dataset.zoom > 1 ? count : minDays)));
      });
      // The scrubber starts from a day on screen, so focusing it never jumps away.
      if (marked === null) scrubber.value = String(clamp(Number(scrubber.value), first, last));
    }

    function draw() {
      var add = drawFrame(svg, frame);
      drawAxis(add);
      drawBars(add);
      mark(marked !== null && marked + 0.5 >= view.start && marked + 0.5 < view.start + view.days ? marked : null);
      report();
    }

    // Move the window: the track gets its length for this zoom, the scroll
    // position the window's first day.
    function place(days, start) {
      view.days = clamp(days, minDays, count);
      view.start = clamp(start, 0, count - view.days);
      perDay = frame.plotW / view.days;
      stage.style.width = frame.width + 'px';
      track.style.width = frame.width + (count - view.days) * perDay + 'px';
      scroller.scrollLeft = view.start * perDay;
      scrolled = scroller.scrollLeft;
      draw();
    }

    // Zoom while the day at `at` (0 to 1 across the plot) stays where it is.
    function zoomTo(days, at) {
      days = clamp(days, minDays, count);
      place(days, view.start + (view.days - days) * at);
    }
    function zoomBy(factor) { // around the marked day, else around the middle
      zoomTo(view.days * factor, marked === null ? 0.5 : (marked + 0.5 - view.start) / view.days);
    }

    function refresh() {
      var width = scroller.clientWidth;
      if (width < 60) return; // the tab is closed
      if (frame && frame.width === width && scroller.scrollLeft === scrolled) return;
      if (!frame || frame.width !== width) {
        frame = chartFrame(width, Math.max.apply(null, total), 2);
        scrubber.style.width = frame.plotW + 'px';
        scrubber.style.marginLeft = frame.left + 'px';
      }
      place(view.days, view.start);
    }

    var waiting = false;
    scroller.addEventListener('scroll', function () {
      if (waiting) return;
      waiting = true;
      window.requestAnimationFrame(function () {
        waiting = false;
        if (!frame || !scroller.clientWidth || scroller.scrollLeft === scrolled) return;
        scrolled = scroller.scrollLeft;
        // The last pixel is the last day, whatever the browser rounds.
        var atEnd = scroller.scrollWidth - scroller.clientWidth - scrolled < 1;
        view.start = atEnd ? count - view.days : clamp(scrolled / perDay, 0, count - view.days);
        draw();
      });
    });

    presets.forEach(function (button) {
      button.addEventListener('click', function () {
        place(Number(button.dataset.days), button.dataset.edge === 'start' ? 0 : count);
      });
    });
    zooms.forEach(function (button) {
      button.addEventListener('click', function () { zoomBy(Number(button.dataset.zoom)); });
    });

    // Ctrl or Cmd with the wheel, which is also what a trackpad pinch sends.
    // The plain wheel keeps scrolling the page.
    scroller.addEventListener('wheel', function (event) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(view.days * Math.exp(clamp(event.deltaY, -30, 30) * 0.01), across(event.clientX));
    }, { passive: false });

    // Two fingers zoom; one finger is the browser's own scrolling.
    var pinch = null;
    function fingers(touches) {
      return {
        gap: Math.max(24, Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)),
        at: across((touches[0].clientX + touches[1].clientX) / 2)
      };
    }
    scroller.addEventListener('touchstart', function (event) {
      if (event.touches.length !== 2) { pinch = null; return; }
      var start = fingers(event.touches);
      pinch = { gap: start.gap, days: view.days, day: view.start + start.at * view.days };
    }, { passive: true });
    scroller.addEventListener('touchmove', function (event) {
      if (!pinch || event.touches.length !== 2) return;
      if (event.cancelable) event.preventDefault();
      var now = fingers(event.touches);
      var days = clamp(pinch.days * pinch.gap / now.gap, minDays, count);
      place(days, pinch.day - now.at * days);
    }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (type) {
      scroller.addEventListener(type, function () { pinch = null; });
    });

    // A mouse has no swipe: it drags the days. Without a pressed button it
    // reads them, like on the star chart. A tap selects a day.
    var drag = null;
    stage.addEventListener('pointerdown', function (event) {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      drag = { x: event.clientX, left: scroller.scrollLeft };
      stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'touch' || !frame) return;
      if (drag && (stage.classList.contains('is-dragging') || Math.abs(event.clientX - drag.x) > 4)) {
        stage.classList.add('is-dragging');
        scroller.scrollLeft = drag.left + drag.x - event.clientX;
      } else {
        mark(dayAt(event.clientX));
      }
    });
    ['pointerup', 'pointercancel'].forEach(function (type) {
      stage.addEventListener(type, function () {
        drag = null;
        stage.classList.remove('is-dragging');
      });
    });
    stage.addEventListener('pointerleave', function (event) {
      if (event.pointerType !== 'touch' && document.activeElement !== scrubber) mark(null);
    });
    stage.addEventListener('click', function (event) { mark(dayAt(event.clientX)); });

    // The scrubber reads single days, and brings a day outside the window into it.
    function pick() {
      var day = Number(scrubber.value);
      var start = Math.min(day, Math.max(view.start, day + 1 - view.days));
      if (start !== view.start) place(view.days, start);
      mark(day);
    }
    scrubber.addEventListener('focus', pick);
    scrubber.addEventListener('input', pick);
    scrubber.addEventListener('blur', function () { mark(null); });

    panel.addEventListener('keydown', function (event) {
      if (event.ctrlKey || event.metaKey || event.altKey || !frame) return;
      if (event.key === 'Escape') mark(null);
      if (event.target !== scroller && event.target !== scrubber) return;
      if (event.key === '+' || event.key === '=') zoomBy(0.5);
      else if (event.key === '-') zoomBy(2);
      else if (event.target === scroller && event.key === 'Home') place(view.days, 0);
      else if (event.target === scroller && event.key === 'End') place(view.days, count);
      else return;
      event.preventDefault();
    });

    [panel.querySelector('.pr-range'), panel.querySelector('.pr-zoom'), scrubber].forEach(function (control) { control.hidden = false; });
    new ResizeObserver(function () { window.requestAnimationFrame(refresh); }).observe(scroller);
    return { refresh: refresh };
  }

  // One card, two charts. The tab list appears only when it works: without
  // JavaScript both charts are simply on the page.
  function initChartTabs(timeline) {
    var list = document.querySelector('.chart-tabs');
    if (!list) return;
    var tabs = Array.from(list.querySelectorAll('[role="tab"]'));
    function owns(tab) { return tab.getAttribute('aria-controls').split(' '); }

    function show(tab) {
      if (tab.getAttribute('aria-selected') === 'true' && !list.hidden) return;
      var top = list.getBoundingClientRect().top;
      tabs.forEach(function (other) {
        var active = other === tab;
        other.setAttribute('aria-selected', String(active));
        other.tabIndex = active ? 0 : -1;
        owns(other).forEach(function (id) { document.getElementById(id).hidden = !active; });
      });
      if (timeline) timeline.refresh();
      // On a phone the copy above the tabs changes height with them: keep the
      // tabs under the finger.
      if (!list.hidden) window.scrollBy({ top: list.getBoundingClientRect().top - top, behavior: 'instant' });
      list.hidden = false;
    }
    // A link to either chart opens its tab.
    function follow(id, jump) {
      tabs.forEach(function (tab) {
        if (!id || owns(tab).indexOf(id) === -1) return;
        show(tab);
        if (jump) document.getElementById(id).scrollIntoView();
      });
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { show(tab); });
    });
    list.addEventListener('keydown', function (event) {
      var step = { ArrowLeft: -1, ArrowRight: 1, Home: -tabs.indexOf(event.target), End: -1 - tabs.indexOf(event.target) }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      var next = tabs[(tabs.indexOf(event.target) + step + tabs.length) % tabs.length];
      show(next);
      next.focus({ preventScroll: true });
    });
    document.querySelectorAll('a[href="#pr-timeline"]').forEach(function (link) {
      link.addEventListener('click', function () { follow('pr-timeline', false); });
    });
    window.addEventListener('hashchange', function () { follow(window.location.hash.slice(1), true); });
    show(tabs[0]);
    follow(window.location.hash.slice(1), true);
  }

  // ==== Interactive UI Features ==== //
  function initInteractiveFeatures() {
    // Scroll progress bar
    var scrollBar = document.getElementById('scroll-progress');
    if (scrollBar) {
      var onScroll = function () {
        var doc = document.documentElement;
        var scrollTop = doc.scrollTop || document.body.scrollTop;
        var scrollHeight = doc.scrollHeight - doc.clientHeight;
        var percent = scrollHeight > 0 ? (scrollTop / scrollHeight) * 100 : 0;
        scrollBar.style.width = percent + '%';
      };
      window.addEventListener('scroll', onScroll);
      onScroll();
    }

    var resume = document.querySelector('.resume-button');
    if (resume) resume.addEventListener('click', function () { window.print(); });

    var viewer = document.getElementById('diagram-viewer');
    if (viewer && typeof viewer.showModal === 'function') {
      document.querySelectorAll('.diagram-open').forEach(function (button) {
        button.hidden = false;
        button.addEventListener('click', function () {
          var panel = button.closest('.case-study');
          viewer.querySelector('h2').textContent = panel.querySelector('.case-name').textContent;
          viewer.appendChild(panel.querySelector('.case-workflow').cloneNode(true));
          viewer.showModal();
        });
      });
      viewer.addEventListener('close', function () { viewer.querySelector('figure').remove(); });
    }

    // Stars chart tooltip & crosshair
    var starsSvg = document.querySelector('.stars-chart svg');
    if (starsSvg) {
      var overlay   = chartOverlay(starsSvg, document.querySelector('.stars-chart .stars-tooltip'));
      var hitArea   = starsSvg.querySelector('.stars-hit-area');
      var polyline  = starsSvg.querySelector('.stars-line');
      var points    = [];
      // The adaptive rebuild below replaces the static hit-area rect, so
      // hover listeners must live on the svg itself when it is active.
      var seriesAttr = polyline ? polyline.getAttribute('data-series') : null;
      var series = seriesAttr ? seriesAttr.trim().split(/\s+/).map(function (v) { return +v; }) : null;
      var adaptive = !!(series && series.length > 1 && !series.some(isNaN) &&
        typeof ResizeObserver !== 'undefined' && document.createElementNS);
      var hoverTarget = adaptive ? starsSvg : (hitArea || starsSvg);
      // Derive the actual calendar date for a hovered point by linearly
      // interpolating between the chart's start/end dates (the generator
      // spaces points evenly by day index across that range — see
      // profile/sync/generate.py's x()) instead of snapping to one of the
      // 6 coarse month-tick labels, which every point in that month would
      // otherwise share.
      var titleMeta = starsSvg.querySelector('#stars-chart-title');
      var descMeta = starsSvg.querySelector('#stars-chart-desc');
      var startDate = null, endDate = null;
      try {
        if (titleMeta) startDate = JSON.parse(titleMeta.getAttribute('data-i18n-vars') || '{}').startDate;
        if (descMeta) endDate = JSON.parse(descMeta.getAttribute('data-i18n-vars') || '{}').endDate;
      } catch (e) {}
      var startMs = startDate ? Date.parse(startDate + 'T00:00:00Z') : null;
      var endMs = endDate ? Date.parse(endDate + 'T00:00:00Z') : null;
      function getDateForIdx(idx, count) {
        if (startMs === null || endMs === null || count < 2) return '';
        var ms = startMs + (idx / (count - 1)) * (endMs - startMs);
        return new Date(ms).toISOString().slice(0, 10);
      }
      var viewBox = starsSvg.viewBox.baseVal;
      function nearest(svgX) {
        var best = null, bestDist = Infinity;
        points.forEach(function (p) {
          var d = Math.abs(p.x - svgX);
          if (d < bestDist) { bestDist = d; best = p; }
        });
        return best;
      }
      function clientToSvgX(clientX) {
        var r = starsSvg.getBoundingClientRect();
        return ((clientX - r.left) / r.width) * viewBox.width;
      }
      var scrubber = document.querySelector('.stars-scrubber');
      function showPoint(n) {
        if (!n) return;
        var date = n.date || getDateForX(n.x);
        if (scrubber) {
          scrubber.value = String(n.idx);
          scrubber.setAttribute('aria-valuetext', date + ' · ' + n.stars + '★');
        }
        overlay.show(n.x, n.y, n.stars + '★', date);
      }
      var hidePoint = overlay.hide;
      function showSelectedDate() { showPoint(points[Number(scrubber.value)]); }
      hoverTarget.addEventListener('pointermove', function (e) {
        showPoint(nearest(clientToSvgX(e.clientX)));
      });
      hoverTarget.addEventListener('pointerleave', function () {
        if (!scrubber || document.activeElement !== scrubber) hidePoint();
      });
      if (scrubber) {
        scrubber.hidden = false;
        scrubber.addEventListener('focus', showSelectedDate);
        scrubber.addEventListener('input', showSelectedDate);
        scrubber.addEventListener('blur', hidePoint);
        scrubber.addEventListener('keydown', function (event) {
          if (event.key === 'Escape') hidePoint();
        });
      }

      // Adaptive geometry. The static markup is a 960x340 viewBox that scales
      // down as an image: on a ~370px phone its 11-unit labels render at ~4px.
      // When the generator's data-series attribute (raw daily totals — same
      // source as the polyline) and platform ResizeObserver are available,
      // rebuild the geometry in CSS pixels so text stays >=12px, margins and
      // tick spacing recompute for the available width, and fewer month
      // labels show on narrow containers (the data series itself is never
      // dropped). Any failure here falls back to the static no-JS markup.
      if (adaptive) {
        try {
          var renderW = 0;
          function renderChart(cssW) {
            cssW = Math.round(cssW);
            // If the container is collapsed/hidden at init (cssW 0), keep the
            // hover interactive against the static markup until the observer
            // delivers a usable width — points would otherwise stay empty.
            if (!cssW || cssW < 60) { buildStaticPoints(); return; }
            if (cssW === renderW) return;
            renderW = cssW;
            var count = series.length;
            var frame = chartFrame(cssW, Math.max.apply(null, series), 1);
            var left = frame.left, right = frame.right;
            function xAt(i) { return left + frame.plotW * i / (count - 1); }
            var add = drawFrame(starsSvg, frame);

            points = series.map(function (value, i) {
              return { x: xAt(i), y: frame.y(value), stars: value, date: getDateForIdx(i, count), idx: i };
            });
            add('polyline', {
              class: 'stars-line',
              points: points.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' '),
              'data-series': seriesAttr
            });
            var last = points[points.length - 1];
            add('circle', { class: 'stars-end', cx: last.x.toFixed(1), cy: last.y.toFixed(1), r: 5 });

            // Month labels: same day-1 (plus series start) anchors as the
            // generator, thinned to MIN_MONTH_GAP so narrow containers show
            // fewer labels instead of overlapping ones; first/last kept.
            var candidates = [];
            for (var i = 0; i < count; i++) {
              var d = new Date(startMs + (i / (count - 1)) * (endMs - startMs));
              if (i === 0 || d.getUTCDate() === 1) candidates.push({ x: xAt(i), month: d.getUTCMonth() });
            }
            var kept = [];
            candidates.forEach(function (candidate) {
              if (!kept.length || candidate.x - kept[kept.length - 1].x >= MIN_MONTH_GAP) kept.push(candidate);
            });
            var lastCandidate = candidates[candidates.length - 1];
            if (lastCandidate && kept[kept.length - 1] !== lastCandidate &&
                kept.length > 1 && lastCandidate.x - kept[kept.length - 2].x < MIN_MONTH_GAP) {
              kept[kept.length - 1] = lastCandidate;
            }
            kept.forEach(function (candidate, i) {
              var x = Math.min(Math.max(candidate.x, left), cssW - right);
              var attrs = { class: 'stars-x-label', x: x.toFixed(1), y: frame.base + FONT_PX + 6, 'data-i18n': 'month.' + MONTHS[candidate.month] };
              // Keep edge labels from being clipped by the container.
              if (i === 0 && x - left < 14) attrs['text-anchor'] = 'start';
              else if (i === kept.length - 1 && (cssW - right) - x < 14) attrs['text-anchor'] = 'end';
              else attrs['text-anchor'] = 'middle';
              add('text', attrs, menuLabel(attrs['data-i18n'], MONTHS[candidate.month]));
            });
            if (scrubber && document.activeElement === scrubber) showSelectedDate();
          }
          renderChart(starsSvg.getBoundingClientRect().width);
          var starsResizeObserver = new ResizeObserver(function (entries) {
            // Updating the viewBox can change the SVG's height. Keep the write
            // outside the resize notification phase when changing skins.
            var width = entries[entries.length - 1].contentRect.width;
            if (Math.round(width) !== renderW) {
              window.requestAnimationFrame(function () { renderChart(width); });
            }
          });
          starsResizeObserver.observe(starsSvg);
        } catch (e) {
          console.warn('stars chart adaptive layout failed; keeping static markup', e);
        }
      } else if (polyline) {
        // Static fallback (no-JS-shaped markup or missing ResizeObserver).
        buildStaticPoints();
      }
      // Static fallback (no-JS-shaped markup, missing ResizeObserver, or a
      // collapsed container before the first usable width): reverse-engineer
      // the values from the rendered y labels and polyline coordinates,
      // deriving the scale from the chart's own labels instead of a hardcoded
      // ceiling — the generator computes it dynamically, so a fixed constant
      // silently desyncs.
      function buildStaticPoints() {
        if (!polyline || points.length) return;
        var yLabels = [];
        starsSvg.querySelectorAll('.stars-y-label').forEach(function (el) {
          var value = parseFloat(el.textContent);
          var y = parseFloat(el.getAttribute('y'));
          if (!isNaN(value) && !isNaN(y)) yLabels.push({ value: value, y: y });
        });
        var yZero = null, yCeiling = null;
        yLabels.forEach(function (label) {
          if (yZero === null || label.y > yZero.y) yZero = label;
          if (yCeiling === null || label.value > yCeiling.value) yCeiling = label;
        });
        if (yZero && yCeiling && yCeiling.y !== yZero.y) {
          polyline.getAttribute('points').trim().split(/\s+/).forEach(function (pt, i) {
            var xy = pt.split(',');
            if (xy.length === 2) {
              var y = +xy[1];
              var stars = Math.round(yZero.value + ((y - yZero.y) / (yCeiling.y - yZero.y)) * (yCeiling.value - yZero.value));
              points.push({ x: +xy[0], y: y, stars: Math.max(0, stars), idx: i });
            }
          });
        }
      }
      // Shared by the static fallback above: map a polyline x back to the
      // calendar date via the chart's own x extents. The x extents are cached
      // on first use — this runs on every pointermove, so re-parsing the full
      // polyline points string per event would be wasteful. (The adaptive
      // path rebuilds the polyline but resolves dates from n.date directly,
      // so the cache never goes stale there.)
      var chartXExtent = null;
      function getDateForX(x) {
        if (!polyline) return '';
        if (chartXExtent === null) {
          var pointsList = polyline.getAttribute('points').trim().split(/\s+/);
          chartXExtent = {
            startX: pointsList.length ? +pointsList[0].split(',')[0] : null,
            endX: pointsList.length ? +pointsList[pointsList.length - 1].split(',')[0] : null
          };
        }
        if (startMs === null || endMs === null || chartXExtent.startX === null || chartXExtent.endX === null || chartXExtent.endX === chartXExtent.startX) return '';
        var ratio = Math.min(1, Math.max(0, (x - chartXExtent.startX) / (chartXExtent.endX - chartXExtent.startX)));
        var ms = startMs + ratio * (endMs - startMs);
        return new Date(ms).toISOString().slice(0, 10);
      }
    }
    initChartTabs(initTimeline());

    // Copy buttons & toast
    var toast = document.getElementById('copy-toast');
    var toastTimer = null;
    function showToast() {
      if (!toast) return;
      clearTimeout(toastTimer);
      toast.textContent = menuLabel('common.copied', 'Copied to clipboard!');
      toast.classList.add('is-active');
      toastTimer = setTimeout(function () {
        toast.classList.remove('is-active');
        toast.textContent = '';
      }, 2000);
    }
    // Fallback for browsers/contexts without the async Clipboard API (e.g.
    // non-secure origins): still surface the toast on success so a copy
    // failure isn't silently swallowed with only a console.error.
    function legacyCopy(text) {
      var textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      var copied = false;
      var execError = null;
      try { copied = document.execCommand('copy'); } catch (e) { execError = e; copied = false; }
      document.body.removeChild(textarea);
      if (copied) showToast();
      else console.error('Copy to clipboard failed.', execError || new Error('document.execCommand("copy") returned false'));
    }
    document.querySelectorAll('.copy-button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var text = btn.dataset.copyText;
        if (!text) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(showToast).catch(function (clipboardError) {
            console.error('navigator.clipboard.writeText failed, falling back to execCommand.', clipboardError);
            legacyCopy(text);
          });
        } else {
          legacyCopy(text);
        }
      });
    });

    // Project filter pills
    var pills = document.querySelectorAll('.filter-pill');
    var groups = document.querySelectorAll('.project-group');
    function filterProjects(filter) {
      pills.forEach(function (pill) {
        var selected = pill.dataset.filter === filter;
        pill.classList.toggle('is-active', selected);
        pill.setAttribute('aria-pressed', String(selected));
      });
      groups.forEach(function (group) {
        group.classList.toggle('is-hidden', filter !== 'all' && group.dataset.category !== filter);
      });
    }
    pills.forEach(function (pill) {
      pill.addEventListener('click', function () { filterProjects(pill.dataset.filter); });
    });
    function revealCase(hash) {
      if (!hash || !hash.startsWith('#case-')) return;
      var target = document.getElementById(hash.slice(1));
      if (!target || !target.closest('.project-group.is-hidden')) return;
      filterProjects('all');
      target.focus({ preventScroll: true });
      target.scrollIntoView();
    }
    document.querySelectorAll('a[href^="#case-"]').forEach(function (link) {
      link.addEventListener('click', function () { revealCase(link.hash); });
    });
    window.addEventListener('hashchange', function () { revealCase(window.location.hash); });

    // Keep search outside the groups so the field remains available with zero results.
    var search = document.getElementById('pr-search');
    if (search) {
      var repositories = Array.from(document.querySelectorAll('.proof-repo'), function (group) {
        var name = group.querySelector('summary span').textContent.toLowerCase();
        var rows = Array.from(group.querySelectorAll('li'), function (item) {
          return { item: item, text: name + ' ' + item.querySelector('a, .proof-archived').textContent.toLowerCase() };
        });
        var more = group.querySelector('.proof-more');
        var count = group.querySelector('.proof-count');
        var matches = [];
        var shown = 0;
        function nextPage() {
          var first = shown;
          shown = Math.min(matches.length, first + 10);
          matches.slice(first, shown).forEach(function (row) { row.item.hidden = false; });
          more.hidden = shown === matches.length;
          if (first && matches[first]) {
            var link = matches[first].item.querySelector('a');
            if (link) link.focus();
          }
        }
        more.addEventListener('click', nextPage);

        return function filterRepo(terms) {
          shown = 0;
          matches = rows.filter(function (row) {
            row.item.hidden = true;
            return terms.every(function (term) { return row.text.includes(term); });
          });
          count.textContent = String(matches.length);
          group.hidden = !matches.length;
          group.open = Boolean(terms.length && matches.length);
          nextPage();
          return matches.length;
        };
      });
      function searchContributions() {
        var terms = search.value.toLowerCase().match(/\S+/g) || [];
        var total = 0;
        repositories.forEach(function (filterRepo) { total += filterRepo(terms); });
        document.getElementById('pr-count').textContent = String(total);
        document.getElementById('pr-empty').hidden = total !== 0;
      }
      search.addEventListener('input', searchContributions);
      searchContributions();
    }

    // FX Playground
    var fxToggle = document.getElementById('fx-toggle');
    var fxPanel = document.getElementById('fx-playground');
    var fxClose = document.getElementById('fx-close');
    var fxSpeed = document.getElementById('fx-speed');
    var fxSpeedVal = document.getElementById('fx-speed-val');
    var fxReset = document.getElementById('fx-reset');
    var fxPause = document.getElementById('fx-pause');
    var fxPauseState = document.getElementById('fx-pause-state');
    // The closed panel must be absent from the tab order and from the
    // accessibility tree until it is opened: `inert` immediately on close,
    // `hidden` after the close transition ends (timer fallback covers
    // reduced motion and a missing/cancelled transitionend).
    var fxHideTimer = null;
    function focusFxToggle() {
      if (fxToggle && typeof fxToggle.focus === 'function') fxToggle.focus();
    }
    // Registered once, not per close: a per-close listener only removes
    // itself when the transition actually fires, so reduced motion / zero-
    // duration transitions (where the 280ms timer wins) would accumulate a
    // listener per open/close cycle.
    var hidePanel = function () {
      fxHideTimer = null;
      if (!fxPanel.classList.contains('is-open')) fxPanel.hidden = true;
    };
    var onFxClose = function (e) {
      if (e && e.target !== fxPanel) return;
      if (fxHideTimer) {
        clearTimeout(fxHideTimer);
        fxHideTimer = null;
      }
      hidePanel();
    };
    if (fxPanel && typeof fxPanel.addEventListener === 'function') {
      fxPanel.addEventListener('transitionend', onFxClose);
    }
    function setFxPanelOpen(open) {
      if (fxHideTimer) {
        clearTimeout(fxHideTimer);
        fxHideTimer = null;
      }
      if (open) {
        fxPanel.hidden = false;
        fxPanel.inert = false;
        // Force a style flush so the open transition actually plays after
        // un-hiding the panel in the same tick.
        if (typeof fxPanel.getBoundingClientRect === 'function') fxPanel.getBoundingClientRect();
        fxPanel.classList.add('is-open');
        fxPanel.setAttribute('aria-hidden', 'false');
        if (fxToggle) fxToggle.setAttribute('aria-expanded', 'true');
        if (fxClose && typeof fxClose.focus === 'function') fxClose.focus();
      } else {
        fxPanel.classList.remove('is-open');
        fxPanel.setAttribute('aria-hidden', 'true');
        fxPanel.inert = true;
        if (fxToggle) fxToggle.setAttribute('aria-expanded', 'false');
        var active = document.activeElement;
        if (active && typeof fxPanel.contains === 'function' && fxPanel.contains(active)) focusFxToggle();
        fxHideTimer = setTimeout(hidePanel, 280);
      }
    }
    if (fxToggle && fxPanel) {
      fxToggle.addEventListener('click', function () {
        setFxPanelOpen(!fxPanel.classList.contains('is-open'));
      });
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        if (fxPanel.classList.contains('is-open')) setFxPanelOpen(false);
      });
    }
    if (fxClose && fxPanel) fxClose.addEventListener('click', function () {
      setFxPanelOpen(false);
    });
    initHeaderPickers(function () {
      if (fxPanel && fxPanel.classList.contains("is-open")) setFxPanelOpen(false);
    });
    if (fxSpeed && fxSpeedVal) {
      var updateSpeed = function (remount) {
        var v = parseFloat(fxSpeed.value).toFixed(1);
        fxSpeedVal.textContent = v + 'x';
        window.__FX_SPEED_MULTIPLIER__ = function () { return parseFloat(fxSpeed.value); };
        // Apply the new speed to already-mounted effects, not just the next
        // unrelated remount (theme toggle, media-query change). remountEffects()
        // is already debounced 180ms, so this is safe on every 'input' tick.
        if (remount) remountEffects();
      };
      fxSpeed.addEventListener('input', function () { updateSpeed(true); });
      updateSpeed(false);
    }
    if (fxReset) {
      fxReset.addEventListener('click', function () {
        if (fxSpeed) fxSpeed.value = '1';
        if (fxSpeed && fxSpeedVal) fxSpeedVal.textContent = '1.0x';
        window.__FX_SPEED_MULTIPLIER__ = function () { return 1; };
        // Reset restores speed only. An explicit pause is a separate user
        // choice; resetting the speed must not silently unpause the page.
        remountEffects();
      });
    }
    if (fxPause) {
      // A system preference or a failed bundle takes precedence over user pause.
      updatePauseUi = function () {
        var fallback = root.classList.contains("demoscene-fallback");
        var limited = reduceMotionQuery.matches || fallback;
        fxPause.checked = !limited && !fxPaused;
        fxPause.disabled = limited;
        if (fxSpeed) fxSpeed.disabled = limited;
        if (fxReset) fxReset.disabled = limited;
        if (fxPauseState) {
          var state = fallback ? 'unavailable' : reduceMotionQuery.matches ? 'reduced' : fxPaused ? 'paused' : 'running';
          var key = 'fx.state.' + state;
          var labels = { unavailable: 'Unavailable', reduced: 'System limit', paused: 'Paused', running: 'Running' };
          // Keep the key in the attribute so a later language switch
          // re-translates the state through the ordinary data-i18n pass.
          fxPauseState.setAttribute('data-i18n', key);
          fxPauseState.textContent = menuLabel(key, labels[state]);
        }
      };
      fxPause.addEventListener('change', function () {
        if (fxPause.disabled) return;
        storeFxPause(!fxPause.checked);
        updatePauseUi();
        // No remount: appearance and speed are untouched, so routing through
        // the existing playback mechanism is enough — pausing stops every
        // controller, resuming restarts at most the current scene budget
        // (2 desktop / 1 mobile), and reduced-motion scenes stay static.
        syncEffectPlayback();
      });
      updatePauseUi();
    }
  }

  // Initialise UI features after DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInteractiveFeatures);
  } else {
    initInteractiveFeatures();
  }

  // Load Demoscene after UI init
  loadDemoscene();
}());
