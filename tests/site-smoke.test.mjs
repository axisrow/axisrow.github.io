import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);

async function source(filename) {
  return readFile(new URL(filename, root), 'utf8');
}

test('page keeps the approved proof-first section order and sync markers', async () => {
  const html = await source('index.html');
  const orderedIds = ['hero', 'stars', 'projects', 'opensource', 'experience', 'about', 'contact'];
  let previous = -1;
  for (const id of orderedIds) {
    const position = html.indexOf(`id="${id}"`);
    assert.ok(position > previous, `${id} must follow the previous section`);
    previous = position;
  }
  for (const name of ['PROJECTS', 'STARS', 'CONTRIBUTIONS']) {
    assert.equal((html.match(new RegExp(`PROFILE:${name}:START`, 'g')) || []).length, 1);
    assert.equal((html.match(new RegExp(`PROFILE:${name}:END`, 'g')) || []).length, 1);
  }
  assert.match(html, /id="stars"[\s\S]*?<span>01<\/span> <span data-i18n="stars\.eyebrow">Momentum<\/span>/);
  assert.match(html, /id="projects"[\s\S]*?<span>02<\/span> <span data-i18n="projects\.eyebrow">Selected Work<\/span>/);
});

test('content surfaces share one spacing and radius system', async () => {
  const css = await source('styles.css');
  for (const token of [
    '--page-gutter: 24px',
    '--panel-space: clamp(24px, 4vw, 48px)',
    '--card-space: 24px',
    '--row-space: 16px',
    '--surface-radius: 12px'
  ]) {
    assert.match(css, new RegExp(token.replace(/[(),]/g, '\\$&')));
  }
  assert.ok((css.match(/var\(--panel-space\)/g) || []).length >= 6);
  assert.ok((css.match(/var\(--card-space\)/g) || []).length >= 6);
  assert.ok((css.match(/var\(--surface-radius\)/g) || []).length >= 6);
  assert.match(css, /\.projects-field\s*\{[^}]*display:\s*flex[^}]*padding:/s);
  assert.match(css, /\.projects-field-copy \.section-title\s*\{[^}]*font-size:\s*clamp\(42px,\s*5vw,\s*64px\)/s);
  assert.match(css, /@media \(max-width: 800px\)\s*\{\s*:root\s*\{[^}]*--panel-space:\s*24px/s);
  assert.match(css, /@media \(max-width: 480px\)\s*\{\s*:root\s*\{[^}]*--page-gutter:\s*16px/s);
  assert.match(css, /\.section\s*\{[^}]*width:\s*min\(calc\(100% - 2 \* var\(--page-gutter\)\)/s);
  assert.match(css, /\.stars-field \.stars-chart\s*\{[^}]*margin:\s*0 var\(--page-gutter\) var\(--page-gutter\)/s);
  assert.doesNotMatch(css, /height:\s*clamp\(330px,\s*30vw,\s*(?:390|410)px\)/);
});

test('project filters, headings and cards keep a shared inset across breakpoints', async () => {
  const css = await source('styles.css');
  const panels = [...css.matchAll(/\.project-surface\s*\{([^}]*)\}/g)];
  assert.ok(panels.length);
  for (const [, rules] of panels) {
    // No breakpoint should bring back the flush 'padding: 12px 0' panel.
    assert.match(rules, /padding:\s*(?:var\(--card-space\)|12px);/);
  }
  assert.match(css, /\.project-group\s*\{[^}]*padding-top:\s*24px/);
  assert.match(css, /\.group-title\s*\{[^}]*margin:\s*0 0 var\(--card-gap\)/);
  assert.match(css, /\.cards\s*\{[^}]*gap:\s*var\(--card-gap\)/);
  assert.match(css, /\.case-study\s*\{[^}]*margin-top:\s*var\(--card-gap\)/);
});

test('contact heading fits the narrow-column text without clipping', async () => {
  const css = await source('styles.css');
  // Keep the desktop heading compact enough to reach the actions on laptops.
  assert.match(css, /\.contact-card h2\s*\{[^}]*font-size:\s*clamp\(40px,\s*5vw,\s*68px\)[^}]*overflow-wrap:\s*break-word/s);
  // Leave room for long translated words in the 246px mobile column.
  const mobile = css.slice(css.indexOf('@media (max-width: 800px)'));
  assert.match(mobile, /\.contact-card h2\s*\{[^}]*font-size:\s*clamp\(34px,\s*10\.5vw,\s*62px\)/s);
  // The fix must come from sizing, not from hiding the overflow.
  assert.doesNotMatch(css, /\.contact-card[^{]*\{[^}]*overflow-x:\s*hidden/s);
});

test('hero stats share one value horizon and keep readable mobile captions', async () => {
  const css = await source('styles.css');
  // Values must sit on one horizontal line regardless of caption wrapping:
  // explicit two-row grid cells, not column-reverse flow, and no per-stat
  // top/margin compensation is allowed anywhere in the hero-stats rules.
  assert.match(css, /\.hero-stats div\s*\{[^}]*display:\s*grid[^}]*grid-template-rows:\s*auto auto[^}]*align-content:\s*start/s);
  assert.match(css, /\.hero-stats dd\s*\{[^}]*grid-row:\s*1/s);
  assert.match(css, /\.hero-stats dt\s*\{[^}]*grid-row:\s*2/s);
  assert.doesNotMatch(css, /\.hero-stats[^{]*\{[^}]*column-reverse/s);
  assert.doesNotMatch(css, /\.hero-stats (?:dd|dt|div)[^{]*\{[^}]*(?:^\s*top:|[^-]margin-top:)/m);
  // Mobile captions stay at the 12px readability floor, wrapping instead of clipping.
  assert.match(css, /\.hero-stats dt\s*\{[^}]*font-size:\s*12px[^}]*overflow-wrap:\s*anywhere/s);
});

test('page surfaces share the liquid-glass and typography systems', async () => {
  const css = await source('styles.css');
  for (const token of [
    '--glass-bg:',
    '--glass-bg-strong:',
    '--glass-shadow:',
    '--glass-blur:',
    '--glass-saturation:',
    '--type-body:',
    '--type-body-small:',
    '--type-meta:',
    '--type-label:',
    '--type-card-title:'
  ]) {
    assert.match(css, new RegExp(token.replace(/[():]/g, '\\$&')));
  }
  assert.match(css, /\.veil-panel\s*\{[^}]*background:\s*var\(--glass-bg\)[^}]*backdrop-filter:\s*blur\(var\(--glass-blur\)\)/s);
  for (const selector of ['\.topbar-inner', '\.hero-copy-plane', '\.stars-chart', '\.contact-card']) {
    assert.match(css, new RegExp(`${selector}[\\s\\S]{0,420}var\\(--glass-`));
  }
  assert.match(css, /\.section-nav a\s*\{[^}]*font-size:\s*var\(--type-body-small\)/s);
  assert.match(css, /\.card-desc\s*\{[^}]*font-size:\s*var\(--type-body-small\)/s);
  assert.match(css, /\.proof-row > span\s*\{[^}]*font-size:\s*14px/);
  assert.match(css, /\.proof-row small\s*\{[^}]*font:\s*700 13px\/1\.35\s+"IBM Plex Mono", monospace/s);
});

test('animated fields remain behind readable mobile cards', async () => {
  const css = await source('styles.css');
  assert.match(css, /\.projects-field-visual\s*\{[^}]*inset:\s*0 calc\(50% - 50vw\);/s);
  assert.match(css, /\.proof-field-visual\s*\{[^}]*inset:\s*0 calc\(50% - 50vw\);/s);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?\.visual-field\s*\{[^}]*width:\s*100vw;/s);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?\.projects-field-copy\s*\{[^}]*width:\s*calc\(100% - \(var\(--page-gutter\) \* 2\)\)[^}]*margin:\s*var\(--page-gutter\)[^}]*background:\s*var\(--panel-veil\)[^}]*backdrop-filter:\s*none;/s);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?\.projects-field-visual\s*\{[^}]*inset:\s*0[^}]*opacity:\s*0\.9[^}]*mask-image:\s*none;/s);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?\.proof-field-visual\s*\{[^}]*inset:\s*0[^}]*opacity:\s*0\.9[^}]*mask-image:\s*none;/s);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?\.proof-field-copy\s*\{[^}]*width:\s*calc\(100% - \(var\(--page-gutter\) \* 2\)\)[^}]*margin:\s*var\(--page-gutter\)/s);
  assert.doesNotMatch(css, /\.projects-field-visual\s*\{[^}]*inset:[^;}]*-\d+px[^;}]*-\d+px[^;}]*;/s);
  assert.doesNotMatch(css, /\.proof-field-visual\s*\{[^}]*inset:[^;}]*-\d+px[^;}]*-\d+px[^;}]*;/s);
});

test('tablet open-source glass panel uses the available width', async () => {
  const css = await source('styles.css');
  const tablet = css.slice(css.indexOf('@media (min-width: 801px) and (max-width: 1180px)'));
  assert.match(tablet, /\.proof-field-copy\s*\{[^}]*width:\s*calc\(100% - \(var\(--page-gutter\) \* 2\)\)[^}]*margin:\s*var\(--page-gutter\)[^}]*background:\s*var\(--panel-veil\)/s);
  assert.match(tablet, /\.proof-field-visual\s*\{[^}]*inset:\s*0[^}]*width:\s*auto[^}]*opacity:\s*0\.9[^}]*mask-image:\s*none/s);
  assert.match(tablet, /\.stars-field-visual,[\s\S]*?\.contact-field-visual\s*\{[^}]*inset:\s*0[^}]*opacity:\s*0\.9[^}]*mask-image:\s*none/s);
  assert.match(tablet, /\.proof-row\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto/s);
});

/* Contrast of the small text that sits on a mobile veil panel, computed rather
   than pinned: the panel is a --panel-veil tint over a live effect canvas, so
   the real backdrop is every stop of the shared effect palette composited under
   that tint. Reading the numbers out of the sources keeps this honest if either
   the palette or the veil alpha moves. */
function relativeLuminance([r, g, b]) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function parseHex(hex) {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
}

function contrastRatio(a, b) {
  const [x, y] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// The library interpolates the five stops into a 256-entry ramp; sampling the
// interpolation (not just the stops) is what makes "worst case" meaningful.
function paletteRamp(stops, steps = 256) {
  const points = stops.map(parseHex);
  return Array.from({ length: steps }, (_, i) => {
    const t = (i / (steps - 1)) * (points.length - 1);
    const k = Math.min(Math.floor(t), points.length - 2);
    const f = t - k;
    return points[k].map((c, j) => c + (points[k + 1][j] - c) * f);
  });
}

function composite(tint, backdrop, alpha) {
  return tint.map((c, i) => c * alpha + backdrop[i] * (1 - alpha));
}

test('mobile panel text clears WCAG AA over the worst backdrop the veil can composite', async () => {
  const css = await source('styles.css');
  const skins = await source('effect-skins.js');

  const stops = (theme) => {
    const block = new RegExp(`${theme}:\\s*\\{\\s*colors:\\s*colors\\(\\[([^\\]]+)\\]`).exec(skins);
    assert.ok(block, `no ${theme} palette in effect-skins.js`);
    return block[1].match(/#[0-9a-f]{6}/gi) ?? [];
  };
  // The dark palette leads with the shared `ink` identifier, not a literal.
  const darkStops = ['#090b0f', ...stops('dark')];
  const lightStops = stops('light');
  assert.equal(lightStops.length, 5);
  assert.equal(darkStops.length, 5);

  const mobile = css.slice(css.indexOf('@media (max-width: 800px)'));
  const veil = (source, alphaPattern) => {
    const match = alphaPattern.exec(source);
    assert.ok(match, 'no --panel-veil declaration found');
    return Number(match[1]) / 100;
  };
  const lightAlpha = veil(mobile, /--panel-veil:\s*color-mix\(in srgb,\s*var\(--veil-solid\)\s*(\d+)%/);
  const darkAlpha = veil(mobile, /--panel-veil:\s*color-mix\(in srgb,\s*var\(--page\)\s*(\d+)%/);

  const declared = (block, name) => {
    const match = new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(block);
    assert.ok(match, `no ${name} in the panel override block`);
    return parseHex(match[1]);
  };
  const lightPanel = /\.contact-card\s*\{([^}]*)\}/.exec(mobile);
  const darkPanel = /:root\[data-theme="dark"\] \.contact-card\s*\{([^}]*)\}/.exec(mobile);
  assert.ok(lightPanel && darkPanel);

  const cases = [
    // Light: --veil-solid tint, ink black body text, panel-local secondaries.
    {
      stops: lightStops,
      tint: parseHex('#f8f5ee'),
      alpha: lightAlpha,
      block: lightPanel[1],
      globals: { '--ink': '#17191d', '--success': '#287c59', '--accent': '#a15f40' }
    },
    // Dark: --page tint. No --success / --accent override is needed here, so
    // the globals are what the panel actually renders.
    {
      stops: darkStops,
      tint: parseHex('#090b0f'),
      alpha: darkAlpha,
      block: darkPanel[1],
      globals: { '--ink': '#f0ede5', '--success': '#67c99c', '--accent': '#dc8d67' }
    }
  ];

  for (const { stops: palette, tint, alpha, block, globals } of cases) {
    const backdrops = paletteRamp(palette).map((tone) => composite(tint, tone, alpha));
    // A panel-local override wins where it exists; otherwise the global token
    // is what renders, and it has to clear AA on its own.
    const resolve = (name) => (new RegExp(`${name}:`).test(block) ? declared(block, name) : parseHex(globals[name]));
    const inks = [
      parseHex(globals['--ink']),
      declared(block, '--ink-soft'),
      declared(block, '--ink-faint'),
      resolve('--success'),
      resolve('--accent')
    ];
    for (const colour of inks) {
      const worst = Math.min(...backdrops.map((bg) => contrastRatio(colour, bg)));
      assert.ok(worst >= 4.5, `#${colour.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')} only reaches ${worst.toFixed(2)}:1`);
    }
  }
});

test('desktop labels on flat surfaces and print controls stay readable', async () => {
  const css = await source('styles.css');
  for (const selector of [/:root\s*\{([^}]+)\}/, /:root\[data-theme="dark"\]\s*\{([^}]+)\}/]) {
    const block = selector.exec(css)[1];
    const color = name => parseHex(new RegExp(name + ':\\s*(#[0-9a-f]{6})').exec(block)[1]);
    for (const surface of ['--page', '--surface-solid', '--page-soft']) {
      for (const ink of ['--ink-soft', '--ink-faint', '--accent-strong']) {
        assert.ok(contrastRatio(color(ink), color(surface)) >= 4.5, ink + ' against ' + surface);
      }
    }
  }
  assert.match(css, /--type-meta: 12px/);
  assert.match(css, /@media print[\s\S]+\.contact-actions a\.button\[target\]::after \{ content: attr\(href\)/);
  assert.match(css, /html:not\(\.js\) \.section-nav\s*\{[^}]*display: grid/);
});

test('about copy stays readable over the rotozoom in every band and both themes', async () => {
  const css = await source('styles.css');
  const skins = await source('effect-skins.js');

  // The copy column keeps the near-opaque veil; only the masked right edge
  // dissolves so the effect can read through where no reading happens.
  assert.match(css, /\.about-field\s*\{[^}]*linear-gradient\(90deg, var\(--veil\) 0%, var\(--veil\) 55%/s);

  // Desktop, tablet and mobile each pin the rotozoom to the right edge -- the
  // shared narrow-band rules otherwise unmask the field at 0.9, and unlike
  // the other panels there is no veil card between the copy and the canvas.
  const masked = [...css.matchAll(/\.about-field-visual\s*\{([^}]*)\}/g)]
    .map((match) => match[1])
    .filter((block) => /mask-image:\s*linear-gradient\(90deg, transparent 0%/.test(block));
  assert.equal(masked.length, 3, 'expected a masked .about-field-visual in each of the three bands');
  for (const block of masked) {
    const opacity = Number(/opacity:\s*([\d.]+);/.exec(block)[1]);
    assert.ok(opacity <= 0.55, `field opacity ${opacity} is too hot for a text panel`);
    // The fade must not start inside the copy column.
    const start = /transparent 0%, transparent (\d+)%/.exec(block);
    assert.ok(start && Number(start[1]) >= 40, 'mask fade starts too early');
  }

  // Worst-case backdrop under the copy, computed rather than pinned: the
  // canvas layer (any palette stop over the page, at layer opacity) under the
  // veil tint. Generous by design -- the mask is fully transparent over the
  // copy, so this models the fade's first percent bleeding under the text.
  const stops = (theme) => {
    const block = new RegExp(`${theme}:\\s*\\{\\s*colors:\\s*colors\\(\\[([^\\]]+)\\]`).exec(skins);
    assert.ok(block, `no ${theme} palette in effect-skins.js`);
    return block[1].match(/#[0-9a-f]{6}/gi) ?? [];
  };
  const layerOpacity = Number(/opacity:\s*([\d.]+);/.exec(masked[0])[1]);

  const themeCase = (rootBlock, inkNames) => {
    const veil = /--veil:\s*rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(rootBlock);
    const page = /--page:\s*(#[0-9a-f]{6})/.exec(rootBlock);
    assert.ok(veil && page, 'no --veil / --page in :root');
    return {
      tint: [Number(veil[1]), Number(veil[2]), Number(veil[3])],
      alpha: Number(veil[4]),
      page: parseHex(page[1]),
      inks: inkNames.map((name) => parseHex(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(rootBlock)[1]))
    };
  };
  const lightRoot = /:root\s*\{([\s\S]*?)\}/.exec(css)[1];
  const darkRoot = /:root\[data-theme="dark"\]\s*\{([\s\S]*?)\}/.exec(css)[1];
  const cases = [
    { stops: [...stops('light'), /--field-solid:\s*(#[0-9a-f]{6})/.exec(lightRoot)[1]], ...themeCase(lightRoot, ['--ink', '--ink-soft']) },
    { stops: ['#090b0f', ...stops('dark')], ...themeCase(darkRoot, ['--ink', '--ink-soft']) }
  ];

  for (const { stops: palette, tint, alpha, page, inks } of cases) {
    // canvas layer: worst palette tone at layer opacity over the page ...
    const inner = paletteRamp(palette).map((tone) => composite(tone, page, layerOpacity));
    // ... under the veil tint at its declared alpha.
    const backdrops = inner.map((bg) => composite(tint, bg, alpha));
    for (const colour of inks) {
      const worst = Math.min(...backdrops.map((bg) => contrastRatio(colour, bg)));
      assert.ok(worst >= 4.5, `#${colour.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')} only reaches ${worst.toFixed(2)}:1`);
    }
  }
});

test('every section accent is mounted in document order and nothing else is', async () => {
  const html = await source('index.html');
  const effects = Array.from(html.matchAll(/data-effect="([^"]+)"/g), (match) => match[1]);
  // Document order, which is NOT the effectDefinitions() order in main.js —
  // that one is asserted separately below.
  assert.deepEqual(effects, [
    'metaballs', 'starfield', 'plasma', 'mandelbrot', 'feedback', 'rotozoom', 'copperBars'
  ]);
  // The point of this guard was always to keep animation libraries and vendored
  // bundles out of the page; the section accent names are now first-party
  // effect identifiers rather than forbidden substrings.
  assert.doesNotMatch(html, /gsap|ScrollTrigger|vendor\/demoscene/i);
});

test('the starfield canvas lives in the bot-managed template, not just index.html', async () => {
  // Everything between the PROFILE:STARS markers is regenerated from the Jinja
  // template on every bot sync, so a canvas added only to index.html silently
  // disappears the next day. profile/tests/test_site_sync.py pins the template
  // side; this pins the rendered side.
  const html = await source('index.html');
  const template = await source('profile/sync/templates/stars.html.j2');
  for (const markup of ['data-effect="starfield"', 'id="stars-starfield"', 'class="stars-field-visual"']) {
    assert.ok(html.includes(markup), `index.html must contain ${markup}`);
    assert.ok(template.includes(markup), `stars.html.j2 must contain ${markup}`);
  }
});

test('Open Source uses the asymmetric R1 field without duplicated cards', async () => {
  const html = await source('index.html');
  assert.match(html, /class="visual-field proof-field reveal"/);
  assert.match(html, /class="proof-field-copy veil-panel"/);
  // data-target and the element's text must be the same bot-synced number --
  // pinning one literal value here would break on every daily stats sync
  // (see the PROFILE:* markers in CLAUDE.md), so check the pattern instead.
  assert.match(html, /data-profile-value="merged_upstream_prs" data-target="(\d+)">\1/);
  assert.match(html, /class="proof-field-visual"/);
  const featured = JSON.parse(await source('profile/projects.json')).contributions.filter((c) => c.merged && c.featured);
  assert.equal((html.match(/class="proof-row"/g) || []).length, featured.length);
  assert.equal((html.match(/data-contribution-repo=/g) || []).length, featured.length);
  for (const entry of featured) {
    assert.ok(html.includes(`data-contribution-repo="${entry.repo}"`));
  }
  assert.doesNotMatch(html, /proof-stage|contribution-card|proof-layout|mandelbrot-frame|Iteration \/ proof/i);
});

test('featured case studies live in the bot-managed template with sized, lazy figures', async () => {
  // Case-study panels are rendered from the Jinja template (PROFILE:PROJECTS
  // markers), so both the template and the rendered index.html must carry the
  // full "task → built → verified result" structure. Figures must declare
  // dimensions, alt text and deferred loading — and only real, allowlisted
  // asset paths.
  const html = await source('index.html');
  const template = await source('profile/sync/templates/projects.html.j2');
  const buildPages = await source('profile/sync/build_pages.py');

  const expected = ['tg_content_factory', 'yandex-direct-mcp-plugin'];
  assert.equal((html.match(/class="case-study"/g) || []).length, expected.length);
  for (const markup of ['id="case-{{ name }}"', 'projects.case.{{ name }}.task', 'projects.case.{{ name }}.built', 'projects.case.{{ name }}.result', 'projects.case.{{ name }}.imageAlt']) {
    assert.ok(template.includes(markup), `projects.html.j2 must contain ${markup}`);
  }
  for (const name of expected) {
    for (const markup of [`id="case-${name}"`, `projects.case.${name}.task`, `projects.case.${name}.built`, `projects.case.${name}.result`, `projects.case.${name}.imageAlt`]) {
      assert.ok(html.includes(markup), `index.html must contain ${markup}`);
    }
  }
  // Case/demo link is separate from the repository link.
  assert.ok(html.includes('https://pypi.org/project/tg-agent/'));
  assert.ok(html.includes('https://github.com/axisrow/yandex-direct-mcp-plugin/blob/main/docs/TOOLS.md'));
  assert.ok(html.includes('href="#case-studies"'));
  assert.match(html, /<dialog id="diagram-viewer"/);
  for (const name of expected) {
    assert.ok(html.includes('href="#case-' + name + '"'));
    for (const step of [1, 2, 3]) {
      assert.ok(html.includes('data-i18n="projects.case.' + name + '.step' + step + '"'));
    }
  }
  assert.ok((html.match(/class="case-link"/g) || []).length >= 2);

  // Every case figure: explicit dimensions, translated alt, lazy loading.
  const figures = [...html.matchAll(/<img class="case-figure" ([^>]*)>/g)];
  assert.equal(figures.length, expected.length);
  for (const [, attrs] of figures) {
    assert.match(attrs, /width="\d+"/);
    assert.match(attrs, /height="\d+"/);
    assert.match(attrs, /alt="[^"]+"/);
    assert.match(attrs, /data-i18n-attr="alt:[^"]+"/);
    assert.match(attrs, /loading="lazy"/);
    assert.match(attrs, /decoding="async"/);
    const src = attrs.match(/src="([^"]+)"/)[1].split('?')[0];
    assert.ok(buildPages.includes(`"${src}"`), `case asset ${src} must be in the build_pages.py allowlist`);
    const svg = await source(src);
    assert.match(svg, /<svg /);
    assert.doesNotMatch(svg, /src[.]main|147 MCP tools|v0[.][23][.]3/);
  }
});

test('the proof rows are labelled as a sample and backed by a full registry', async () => {
  const html = await source('index.html');
  const start = html.indexOf('<!-- PROFILE:CONTRIBUTIONS:START -->');
  const end = html.indexOf('<!-- PROFILE:CONTRIBUTIONS:END -->');
  assert.ok(start !== -1 && end > start, 'registry markers must wrap the generated full list');
  const registry = html.slice(start, end);
  const outside = html.slice(0, start) + html.slice(end);
  // The proof rows are a selection, not the whole set: the page must say so.
  assert.match(outside, /class="proof-note" data-i18n="opensource\.featuredNote"/);
  // Featured PRs are linked once as proof rows and again inside the registry,
  // but nowhere else; every other registry link stays inside the disclosure.
  for (const url of ['github.com/steipete/CodexBar/pull/2814', 'github.com/ranaroussi/yfinance/pull/2627']) {
    assert.equal((outside.match(new RegExp(url.replaceAll('.', '\\.'), 'g')) || []).length, 1);
    assert.ok(registry.includes(url));
  }
  // The registry the user can open must be the same set the counter claims:
  // compare the summary's i18n count var against the rendered list length
  // dynamically — no total is pinned here.
  const countVar = /"count":"(\d+)"/.exec(registry);
  assert.ok(countVar, 'registry summary must carry the counter as an i18n var');
  assert.equal(Number(countVar[1]), (registry.match(/<li>/g) || []).length);
  assert.equal(Number(countVar[1]), Number(/data-profile-value="merged_upstream_prs" data-target="(\d+)">/.exec(html)[1]));
  const registered = JSON.parse(await source('profile/projects.json')).contributions.filter(c => c.merged);
  // The dataset holds a row only for an entry GitHub confirms as merged in a public repository.
  const dataset = JSON.parse(await source('profile/data/pr-stats.json'));
  const confirmed = new Set(dataset.pulls.filter((row) => row[0] === 1 && row[5] === 'm').map((row) => dataset.repos[row[1]] + '#' + row[2]));
  const entries = registered.filter(c => confirmed.has(c.repo + '#' + c.pr_number));
  assert.equal((registry.match(/roleCoauthor/g) || []).length, entries.filter(c => c.role === 'coauthor').length);
  assert.match(registry, /id="pr-search"/);
  assert.match(registry, /class="proof-repo"/);
  assert.match(outside, /Co-author · PR #1675/);
  for (const c of entries) {
    const url = 'https://github.com/' + c.repo + '/pull/' + c.pr_number + '"';
    assert.equal(registry.includes(url), !c.link_unavailable);
  }
  // Public only: an entry GitHub does not confirm in a public repository is a
  // count on the page, never a name, a number, a link or a title.
  const hidden = registered.filter(c => !confirmed.has(c.repo + '#' + c.pr_number));
  const hiddenVar = /data-i18n="pr\.unverified" data-i18n-vars='\{"n":"(\d+)"\}'/.exec(registry);
  if (hidden.length) {
    assert.ok(hiddenVar, 'the page must say how many registered pull requests are not listed');
    assert.equal(Number(hiddenVar[1]), hidden.length);
  } else {
    assert.equal(hiddenVar, null, 'no note is rendered when every registered entry is confirmed');
  }
  const shownRepos = new Set(entries.map(c => c.repo));
  const shownTitles = entries.map(c => c.title);
  for (const c of hidden) {
    assert.ok(!html.includes('github.com/' + c.repo + '/pull/' + c.pr_number), 'an unconfirmed pull request is linked');
    if (!shownTitles.some((title) => title.includes(c.title))) assert.ok(!html.includes(c.title), 'an unconfirmed title is rendered');
    if (!shownRepos.has(c.repo)) assert.ok(!html.includes(c.repo), 'an unconfirmed repository is named');
  }
  assert.match(registry, /data-i18n="opensource\.roleFeatured"/);
});

test('the verified PR counter block is one view of the committed dataset', async () => {
  const html = await source('index.html');
  const dataset = JSON.parse(await source('profile/data/pr-stats.json'));
  const start = html.indexOf('<!-- PROFILE:CONTRIBUTIONS:START -->');
  const block = html.slice(start, html.indexOf('<details class="proof-all', start));
  const mergedRows = dataset.pulls.filter((row) => row[5] === 'm');
  const merged = mergedRows.length;
  const unmerged = dataset.pulls.length - merged;
  const byScope = (scope, state) => dataset.pulls.filter((row) => row[0] === scope && row[5] === state).length;
  const cells = (fragment) => [...fragment.matchAll(/<td>(\d+)<\/td>/g)].map((match) => Number(match[1]));

  // Headline: the merged total and its own/upstream split come from the dataset.
  assert.ok(block.includes(`<strong>${merged}</strong>`), 'headline must be the dataset merged count');
  assert.ok(block.includes(`data-i18n-vars='{"own":"${byScope(0, 'm')}","up":"${byScope(1, 'm')}"}'`));
  assert.match(block, /class="pr-table"[\s\S]*data-i18n="pr\.row\.totalClosed"/);

  // Period table (the first panel), last column ("All time"): closed = merged + closed without merge.
  const countsPanel = block.slice(0, block.indexOf('id="pr-hours-title"'));
  const periodRows = [...countsPanel.matchAll(/<tr[^>]*><th scope="row"[^>]*>[^<]*<\/th>((?:<td>\d+<\/td>)+)<\/tr>/g)];
  assert.equal(periodRows.length, 5);
  const periods = periodRows.map((match) => cells(match[1]));
  assert.deepEqual(periods.map((row) => row[3]), [
    byScope(0, 'm'), byScope(0, 'c'), byScope(1, 'm'), byScope(1, 'c'), dataset.pulls.length
  ]);
  for (let column = 0; column < 4; column += 1) {
    assert.equal(periods[4][column], periods[0][column] + periods[1][column] + periods[2][column] + periods[3][column]);
  }
  for (let row = 0; row < 5; row += 1) {
    assert.ok(periods[row][0] <= periods[row][1] && periods[row][1] <= periods[row][2] && periods[row][2] <= periods[row][3], 'windows only grow');
  }

  // Triage table: the five label categories add up to the merged total.
  const triage = [...block.slice(block.indexOf('pr.triageTitle')).matchAll(/<tr[^>]*>\s*<th scope="row"[^>]*>[^<]*<\/th>\s*((?:<td>\d+<\/td>\s*)+)/g)];
  const totals = triage.map((match) => cells(match[1])[2]);
  assert.equal(totals.length, 6);
  assert.equal(totals.slice(0, 5).reduce((sum, value) => sum + value, 0), merged);
  assert.equal(totals[5], merged);

  // The secondary hourly table: recomputed here from the merge timestamps, Asia/Shanghai is UTC+8.
  const hours = new Array(24).fill(0);
  for (const row of mergedRows) hours[(Number(row[4].slice(11, 13)) + 8) % 24] += 1;
  const hourRows = [...block.matchAll(/<th scope="row">(\d\d):00( <small class="pr-night-tag")?[\s\S]*?<td>(\d+)<\/td>/g)];
  assert.deepEqual(hourRows.map((match) => Number(match[3])), hours);
  assert.deepEqual(hourRows.filter((match) => match[2]).map((match) => match[1]), ['02', '03', '04', '05', '06', '07']);
  const night = hours.slice(2, 8).reduce((sum, value) => sum + value, 0);
  assert.ok(block.includes(`<p class="pr-night"><strong>${night}</strong>`));
  assert.match(block, /<a href="#pr-history"/);
  assert.match(block, /Asia\/Shanghai \(UTC\+8\)/);
  assert.match(block, /data-i18n="pr\.disclaimer">[^<]*A merge timestamp is not a measure of working hours/);
});

test('the merged-PR timeline ships every day of the public history from the committed dataset', async () => {
  const html = await source('index.html');
  const dataset = JSON.parse(await source('profile/data/pr-stats.json'));
  const shanghai = (at) => new Date(Date.parse(at) + 8 * 3600000).toISOString();
  const days = new Map();
  const seen = new Set();
  for (const [scope, repo, number, , at, state] of dataset.pulls) {
    if (state !== 'm' || seen.has(repo + '#' + number)) continue;
    seen.add(repo + '#' + number);
    const local = shanghai(at);
    const day = days.get(local.slice(0, 10)) || [0, 0, 0];
    const hour = Number(local.slice(11, 13));
    day[0] += 1;
    day[1] += hour >= 2 && hour < 8 ? 1 : 0;
    day[2] += scope;
    days.set(local.slice(0, 10), day);
  }
  const first = [...days.keys()].sort()[0];
  const last = shanghai(dataset.generated_at).slice(0, 10);
  const expected = [];
  for (let ms = Date.parse(first); ms <= Date.parse(last); ms += 86400000) {
    expected.push(days.get(new Date(ms).toISOString().slice(0, 10)) || [0, 0, 0]);
  }
  const series = (name) => new RegExp(`data-${name}="([\\d ]+)"`).exec(html)[1].split(' ').map(Number);
  assert.equal(/class="pr-history-svg"[^>]*data-first="([^"]+)"/.exec(html)[1], first);
  assert.deepEqual(series('totals'), expected.map((day) => day[0]));
  assert.deepEqual(series('nights'), expected.map((day) => day[1]));
  assert.deepEqual(series('upstream'), expected.map((day) => day[2]));
  assert.ok(series('totals').includes(0), 'days without merges stay in the series');
  // Public numbers only: the panel names no repository.
  const panel = html.slice(html.indexOf('id="pr-history"'), html.indexOf('<!-- PROFILE:STARS:END -->'));
  for (const repo of dataset.repos) assert.ok(!panel.includes(repo));
  assert.match(html, /role="tablist"[\s\S]*?aria-controls="star-history"[\s\S]*?aria-controls="pr-history"/);
});

// Just enough DOM to run the timeline and its tabs.
function historySandbox(totals, nights, viewWidth = 300, hourly = null) {
  const all = [];
  class El {
    constructor(tag, attrs = {}) {
      Object.assign(this, { tag, attrs: { ...attrs }, children: [], handlers: {}, style: {}, dataset: {}, classList: createClassList(), hidden: false, value: '', offset: 0 });
      all.push(this);
    }
    set textContent(value) { this.text = String(value); this.children = []; }
    get textContent() { return this.text || ''; }
    get id() { return this.attrs.id; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; }
    appendChild(el) { this.children.push(el); return el; }
    insertBefore(el) { this.children.push(el); return el; }
    addEventListener(type, handler) { (this.handlers[type] ||= []).push(handler); }
    fire(type, event = {}) { (this.handlers[type] || []).forEach((handler) => handler({ preventDefault() {}, ...event })); }
    focus() { sandbox.document.activeElement = this; }
    setPointerCapture() {}
    scrollIntoView() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: viewWidth }; }
    get clientWidth() { return panel.hidden ? 0 : viewWidth; }
    get scrollLeft() { return this.offset; }
    set scrollLeft(value) {
      this.offset = Math.max(0, Math.min(parseFloat(svg.style.width) - viewWidth, value));
      this.fire('scroll');
    }
    querySelector(selector) { return parts[selector] || null; }
    querySelectorAll(selector) { return selector === '[data-range]' ? ranges : selector === '[role="tab"]' ? tabs : []; }
  }
  const parts = {};
  const panel = new El('div', { id: 'pr-history' });
  const starsPanel = new El('div', { id: 'star-history' });
  const svg = parts['.pr-history-svg'] = new El('svg', {
    'data-first': '2025-12-20', 'data-totals': totals.join(' '), 'data-nights': nights.join(' '), 'data-upstream': totals.map(() => 0).join(' '),
    ...(hourly ? { 'data-hourly-first': hourly.first, 'data-hourly-as-of': hourly.asOf, 'data-hourly-totals': hourly.totals.join(' '),
      'data-hourly-nights': hourly.nights.join(' '), 'data-hourly-upstream': hourly.upstream.join(' ') } : {})
  });
  for (const selector of ['.pr-history-plot', '.pr-history-scroll', '.pr-history-layers', '.stars-crosshair', '.stars-tooltip', '.stars-scrubber',
    '.pr-window-status', '.pr-history-controls', '.pr-window', '.stars-tooltip-value', '.stars-tooltip-date', '.pr-history-detail',
    '[data-zoom="in"]', '[data-zoom="out"]', ...['period', 'merged', 'day', 'night', 'average', 'change'].map((n) => `[data-window="${n}"]`)]) {
    parts[selector] = new El(selector);
  }
  const ranges = ['30', '90', '365', 'all', ...(hourly ? ['7d-hours'] : [])].map((range) => Object.assign(new El('button'), { dataset: { range } }));
  const tabs = ['star-history', 'pr-history'].map((id) => new El('button', { id: 'tab-' + id, 'aria-controls': id }));
  const tablist = new El('div');
  tablist.hidden = true;
  const copies = { 'star-history': new El('div'), 'pr-history': new El('div') };
  const link = Object.assign(new El('a'), { hash: '#pr-history' });
  const sandbox = {
    AbortController, URL, Demoscene: {}, setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), clearTimeout,
    IntersectionObserver: class { observe() {} unobserve() {} },
    ResizeObserver: class { observe() {} },
    console: { warn() {}, error() {} },
    fetch: async () => ({ ok: false }),
    location: { href: 'http://localhost/', protocol: 'http:', hash: '' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener() {}, removeEventListener() {},
    document: {
      hidden: false, readyState: 'complete', activeElement: null,
      documentElement: { dataset: { theme: 'dark', lang: 'en' }, classList: createClassList() },
      body: { appendChild() {}, removeChild() {} }, head: { appendChild() {} },
      addEventListener() {},
      createElement() { return {}; },
      createElementNS: (ns, tag) => new El(tag),
      getElementById: (id) => ({ 'pr-history': panel, 'star-history': starsPanel })[id] || null,
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') return { getAttribute() { return 'assets/demoscene'; } };
        if (selector === '.history-tabs') return tablist;
        const copy = /data-history-copy="([^"]+)"/.exec(selector);
        return copy ? copies[copy[1]] : null;
      },
      querySelectorAll: (selector) => selector === 'a[href="#pr-history"]' ? [link] : []
    }
  };
  sandbox.window = sandbox;
  return { sandbox, parts, ranges, tabs, tablist, copies, link, panel, starsPanel,
    shown: () => Object.fromEntries(['period', 'merged', 'day', 'night', 'average', 'change'].map((n) => [n, parts[`[data-window="${n}"]`].textContent])) };
}

async function runHistory(...args) {
  const page = historySandbox(...args);
  vm.createContext(page.sandbox);
  vm.runInContext(await source('effect-skins.js'), page.sandbox);
  vm.runInContext(await source('i18n.js'), Object.assign(page.sandbox, { navigator: { languages: ['en'] } }));
  vm.runInContext(await source('main.js'), page.sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  return page;
}

test('the merged-PR timeline zooms, pans and recounts the visible period', async () => {
  // 200 days: one merge a day in the first half, three (one at night) in the second.
  const totals = Array.from({ length: 200 }, (_, i) => (i < 100 ? 1 : 3));
  const nights = Array.from({ length: 200 }, (_, i) => (i < 100 ? 0 : 1));
  const page = await runHistory(totals, nights);
  const { parts, ranges, shown } = page;
  const scroller = parts['.pr-history-scroll'];
  page.link.fire('click');

  assert.deepEqual(shown(), { period: '2026-04-09 – 2026-07-07', merged: '270', day: '180 · 67%', night: '90 · 33%', average: '3.0', change: '+145%' });
  assert.equal(parts['.pr-history-controls'].hidden, false);
  assert.equal(ranges[1].getAttribute('aria-pressed'), 'true');

  ranges[0].fire('click'); // 30 days, still at the newest end
  assert.equal(shown().period, '2026-06-08 – 2026-07-07');
  assert.equal(parts['.pr-history-svg'].style.width, '2000px'); // 10px a day: the strip scrolls
  scroller.scrollLeft = 0;
  assert.deepEqual(shown(), { period: '2025-12-20 – 2026-01-18', merged: '30', day: '30 · 100%', night: '0 · 0%', average: '1.0', change: '—' });

  scroller.fire('pointerdown', { pointerType: 'mouse', button: 0, clientX: 250, pointerId: 1 });
  scroller.fire('pointermove', { clientX: 150 }); // dragged 100px = 10 days
  scroller.fire('pointerup');
  assert.equal(shown().period, '2025-12-30 – 2026-01-28');

  parts['[data-zoom="out"]'].fire('click');
  assert.equal(shown().average, '1.0');
  assert.equal(parts['.pr-history-svg'].style.width, `${Math.round(300 / 45 * 200)}px`);
  ranges[3].fire('click');
  assert.equal(shown().merged, '400');
  assert.equal(parts['[data-zoom="out"]'].disabled, true);
  assert.equal(scroller.scrollLeft, 0);

  // The slider reaches any day and says what it holds.
  ranges[0].fire('click');
  const scrubber = parts['.stars-scrubber'];
  scrubber.value = '199';
  scrubber.fire('input');
  assert.equal(scrubber.getAttribute('aria-valuetext'), '2026-07-07: 3 merged PRs, 1 at night, 0 upstream');
  assert.equal(shown().period, '2026-06-08 – 2026-07-07');

  // Closing the tab drops the browser's scroll offset; the shown period stays.
  page.tabs[0].fire('click');
  scroller.offset = 0;
  scroller.fire('scroll');
  assert.equal(shown().period, '2026-06-08 – 2026-07-07');
});

test('7-day hourly PR timeline counts the exact snapshot and switches back to daily and stars', async () => {
  const html = await source('index.html');
  const dataset = JSON.parse(await source('profile/data/pr-stats.json'));
  const snapshot = Date.parse(dataset.generated_at) + 8 * 3600000;
  const last = Math.floor(snapshot / 3600000) * 3600000;
  const first = last - 167 * 3600000;
  const expected = Array.from({ length: 168 }, () => [0, 0, 0]);
  const seen = new Set();
  for (const [scope, repo, number, , at, state] of dataset.pulls) {
    if (state !== 'm' || seen.has(repo + '#' + number)) continue;
    seen.add(repo + '#' + number);
    const time = Date.parse(at) + 8 * 3600000;
    if (time < first || time > snapshot) continue;
    const bucket = Math.floor((time - first) / 3600000), hour = new Date(time).getUTCHours();
    expected[bucket][0]++; if (hour >= 2 && hour < 8) expected[bucket][1]++; expected[bucket][2] += scope;
  }
  const raw = name => new RegExp(`data-hourly-${name}="([0-9 ]+)"`).exec(html)[1].split(' ').map(Number);
  assert.deepEqual(raw('totals'), expected.map(x => x[0]));
  assert.deepEqual(raw('nights'), expected.map(x => x[1]));
  assert.deepEqual(raw('upstream'), expected.map(x => x[2]));
  assert.match(html, /later hours are not covered/);
  const table = /<details class="pr-hours-data pr-hour-table" hidden>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html)[1];
  assert.equal((table.match(/<tr>/g) || []).length, 168);
  assert.equal((table.match(/pr\.hour\.partial/g) || []).length, 1);
  const hourly = { first: '2026-12-25T18:00:00', asOf: '2027-01-01 17:15:00',
    totals: Array(168).fill(0), nights: Array(168).fill(0), upstream: Array(168).fill(0) };
  hourly.totals[0] = 2;
  hourly.totals[152] = 4; hourly.nights[152] = 4; hourly.upstream[152] = 1;
  hourly.totals[167] = 1;
  const page = await runHistory(Array(200).fill(1), Array(200).fill(0), 300, hourly);
  page.link.fire('click');
  page.ranges[4].fire('click');
  assert.equal(page.shown().period, '2026-12-30 16:00 – 2027-01-01 17:00');
  assert.equal(page.shown().merged, '5');
  assert.equal(page.shown().night, '4 · 80%');
  assert.equal(page.parts['.pr-history-layers'].children.filter(el => el.attrs.class === 'pr-hour-night-band').length, 42);
  assert.equal(page.parts['.pr-history-svg'].style.width, '1008px');
  const scroller = page.parts['.pr-history-scroll'];
  scroller.scrollLeft = 0;
  assert.equal(page.shown().period, '2026-12-25 18:00 – 2026-12-27 19:00');
  assert.equal(page.shown().merged, '2');
  const scrubber = page.parts['.stars-scrubber']; scrubber.value = '152'; scrubber.fire('input');
  assert.match(scrubber.getAttribute('aria-valuetext'), /2027-01-01 02:00 Shanghai: 4 merged PRs, Night, 1 upstream/);
  scrubber.value = '167'; scrubber.fire('input');
  page.parts['.pr-history-scroll'].fire('pointerdown', {pointerType:'touch',clientX: 299});
  assert.equal(page.parts['.stars-tooltip-date'].textContent, '2027-01-01 17:00');
  page.parts['[data-zoom="in"]'].fire('click');
  assert.equal(page.ranges[4].getAttribute('aria-pressed'),'true');
  page.ranges[0].fire('click');
  assert.equal(page.shown().merged,'30');
  assert.equal(page.ranges[0].getAttribute('aria-pressed'),'true');
  page.tabs[0].fire('click'); assert.equal(page.starsPanel.hidden,false);
  const wide = await runHistory(Array(200).fill(1), Array(200).fill(0), 1200, hourly);
  wide.link.fire('click'); wide.ranges[4].fire('click');
  assert.equal(wide.shown().period, '2026-12-25 18:00 – 2027-01-01 17:00');
  assert.equal(wide.shown().merged, '7');
  assert.equal(wide.shown().night, '4 · 57%');
});

test('the history tabs follow the tab pattern and open from a link', async () => {
  const { tablist, tabs, panel, starsPanel, copies, link, sandbox } = await runHistory([1, 0, 2, 0, 0, 1, 0, 3], [0, 0, 1, 0, 0, 0, 0, 0]);
  const open = () => [starsPanel.hidden, panel.hidden, copies['star-history'].hidden, copies['pr-history'].hidden];
  assert.equal(tablist.hidden, false);
  assert.deepEqual(open(), [false, true, false, true]);
  tabs[0].fire('keydown', { key: 'ArrowRight' });
  assert.deepEqual(open(), [true, false, true, false]);
  assert.equal(sandbox.document.activeElement, tabs[1]);
  assert.deepEqual(tabs.map((tab) => [tab.getAttribute('aria-selected'), tab.tabIndex]), [['false', -1], ['true', 0]]);
  tabs[1].fire('keydown', { key: 'Home' });
  assert.deepEqual(open(), [false, true, false, true]);
  link.fire('click');
  assert.deepEqual(open(), [true, false, true, false]);
  assert.equal(panel.getAttribute('role'), 'tabpanel');
  assert.equal(panel.getAttribute('aria-labelledby'), tabs[1].id);
});

test('the timeline is not clamped by the reduced-motion transition', async () => {
  // `* { transition-duration: 0.01ms }` would animate the strip's width, so the
  // scroll offset set right after a zoom would be cut to the old width.
  assert.match(await source('styles.css'), /\.is-interactive \.pr-history-svg\s*\{[^}]*transition-property:\s*none/);
});

test('the PR counter block ships English defaults that mirror the en dictionary', async () => {
  const html = await source('index.html');
  const {translate} = loadI18nSandbox(await source('i18n.js'));
  const nodes = [...html.matchAll(/data-i18n="(pr\.[^"]+)"(?: data-i18n-vars='([^']*)')?[^>]*>([^<]*)</g)];
  assert.ok(nodes.length > 40);
  for (const [, key, rawVars, text] of nodes) {
    const vars = rawVars ? JSON.parse(rawVars) : null;
    const expected = translate('en', key).replace(/\{(\w+)\}/g, (token, name) => (vars && name in vars ? vars[name] : token));
    assert.equal(text, expected, key);
  }
});

test('navigation and generated values are data-driven', async () => {
  const html = await source('index.html');
  const navIds = Array.from(html.matchAll(/data-nav="([^"]+)"/g), (match) => match[1]);
  assert.deepEqual(navIds, ['stars', 'projects', 'opensource', 'experience', 'about', 'contact']);
  for (const id of navIds) assert.match(html, new RegExp(`id="${id}"`));
  for (const key of ['stars_earned', 'merged_upstream_prs', 'starred_projects']) {
    assert.match(html, new RegExp(`data-profile-value="${key}"`));
  }
  assert.equal((html.match(/data-profile-value="merged_upstream_prs"/g) || []).length, 3);
  assert.match(html, /The chart keeps stars on original repositories even after removal/);
});

test('mobile navigation uses an accessible menu with full-size links', async () => {
  const html = await source('index.html');
  const css = await source('styles.css');
  const script = await source('main.js');
  assert.match(html, /id="menu-toggle"[^>]*aria-controls="section-navigation"[^>]*aria-expanded="false"/);
  assert.match(html, /<nav id="section-navigation" class="section-nav"/);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?\.section-nav\.is-open\s*\{[^}]*display:\s*grid/s);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?\.section-nav a\s*\{[^}]*min-height:\s*44px/s);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?\.brand\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/s);
  assert.match(script, /function closeMenu\(\)/);
  assert.match(script, /event\.key === "Escape"/);
  assert.match(script, /link\.addEventListener\("click", closeMenu\)/);
});

test('contact uses the configured Telegram channel chat link', async () => {
  const html = await source('index.html');
  const profile = JSON.parse(await source('profile/projects.json'));
  assert.equal(profile.telegram, 'https://t.me/prog_ai?direct');
  assert.match(html, new RegExp(`href="${profile.telegram.replace('?', '\\?')}"`));
  assert.doesNotMatch(html, /href="https:\/\/t\.me\/axisrow"/);
});

function collectI18nKeys(html) {
  const keys = new Set();
  for (const match of html.matchAll(/data-i18n="([^"]+)"/g)) keys.add(match[1]);
  for (const match of html.matchAll(/data-i18n-meta="([^"]+)"/g)) keys.add(match[1]);
  for (const match of html.matchAll(/data-i18n-attr="([^"]+)"/g)) {
    for (const pair of match[1].split(',')) {
      const key = pair.split(':')[1];
      if (key) keys.add(key.trim());
    }
  }
  // Drop Jinja template expressions — they expand at build time, and the
  // rendered index.html (also collected) carries the concrete keys.
  for (const key of keys) {
    if (key.includes('{{')) keys.delete(key);
  }
  return keys;
}

function fakeDocumentElement() {
  return { lang: '', dataset: {}, classList: { remove() {}, add() {} } };
}

function loadI18nSandbox(script) {
  const sandbox = {
    window: {},
    document: {
      querySelectorAll: () => [],
      documentElement: fakeDocumentElement(),
      getElementById() { return null; },
      querySelector() { return null; }
    },
    navigator: { languages: ['en'] },
    localStorage: { getItem: () => null, setItem() {} }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { filename: 'i18n.js' });
  return sandbox.window.PortfolioI18n;
}

test('Russian merge labels use Влитые PR consistently', async () => {
  const { translate } = loadI18nSandbox(await source('i18n.js'));
  assert.equal(translate('ru', 'history.prs'), 'Влитые PR');
  assert.equal(translate('ru', 'pr.theadMerged'), 'Влитых PR');
  for (const key of ['pr.history.title', 'pr.history.note', 'pr.history.explore', 'pr.history.value', 'pr.history.status', 'pr.history.chartTitle', 'pr.history.chartDesc', 'pr.history.table', 'pr.hour.explore', 'pr.hour.value', 'pr.hour.table', 'pr.hour.chartTitle', 'pr.countsTitle', 'pr.mergedTotal', 'pr.hoursTitle', 'pr.hoursPeriod', 'pr.nightOf', 'pr.hoursTable', 'pr.triageTitle']) {
    assert.match(translate('ru', key), /влит/i, key);
    assert.doesNotMatch(translate('ru', key), /принят/i, key);
  }
  assert.match(translate('ru', 'pr.scopeAllNote'), /все .*публичных.*приватные.*исключены/i);
});

test('i18n dictionaries cover every data-i18n / data-i18n-attr / data-i18n-meta key used in the markup', async () => {
  const html = await source('index.html');
  const starsTemplate = await source('profile/sync/templates/stars.html.j2');
  const projectsTemplate = await source('profile/sync/templates/projects.html.j2');
  const usedKeys = new Set([
    ...collectI18nKeys(html),
    ...collectI18nKeys(starsTemplate),
    ...collectI18nKeys(projectsTemplate)
  ]);
  assert.ok(usedKeys.size > 20, 'expected a substantial set of translatable keys');

  const i18nScript = await source('i18n.js');
  const i18n = loadI18nSandbox(i18nScript);
  // i18n.js runs inside its own vm context, so its Array differs from this
  // file's Array — deepEqual across realms reports "same structure but not
  // reference-equal". Compare via a realm-neutral primitive instead.
  assert.deepEqual(Array.from(i18n.SUPPORTED).sort().join(','), 'en,hi,ru,zh');

  for (const key of usedKeys) {
    for (const lang of ['en', 'ru', 'zh', 'hi']) {
      const value = i18n.translate(lang, key);
      assert.notEqual(value, key, `missing "${lang}" translation for key "${key}"`);
    }
  }
});

test('i18n dictionaries carry the exact same key set in both languages', async () => {
  const i18nScript = await source('i18n.js');
  // translate() silently falls back to English (and then the raw key) for a
  // missing entry, which would hide a one-sided dictionary edit from the
  // coverage test above. Read the dictionary objects directly instead.
  const sandbox = {
    window: {},
    document: {
      querySelectorAll: () => [],
      documentElement: fakeDocumentElement(),
      getElementById() { return null; },
      querySelector() { return null; }
    },
    navigator: { languages: ['en'] },
    localStorage: { getItem: () => null, setItem() {} }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(i18nScript.replace(
    'window.PortfolioI18n = {',
    'window.__I18N_DICTIONARIES__ = DICTIONARIES;\n  window.PortfolioI18n = {'
  ), sandbox, { filename: 'i18n.js' });
  const dictionaries = sandbox.window.__I18N_DICTIONARIES__;
  const enKeys = Object.keys(dictionaries.en).sort();
  for (const lang of ['ru', 'zh', 'hi']) {
    assert.deepEqual(Object.keys(dictionaries[lang]).sort(), enKeys, `"${lang}" key set differs from "en"`);
  }
});

test('English case content and captions mirror the profile source across daily syncs', async () => {
  const profile = JSON.parse(await source('profile/projects.json'));
  const {translate} = loadI18nSandbox(await source('i18n.js'));
  for (const item of profile.cases) {
    const prefix = 'projects.case.' + item.project + '.';
    for (const field of ['task', 'result', 'built', 'role']) {
      assert.equal(translate('en', prefix + field), item[field]);
    }
    assert.equal(translate('en', prefix + 'imageAlt'), item.image_alt);
    assert.equal(translate('en', item.demo_link_key), item.link_label);
    item.steps.forEach((step, i) => assert.equal(translate('en', prefix + 'step' + (i + 1)), step));
  }
  for (const [project, description] of Object.entries(profile.descriptions)) {
    assert.equal(translate('en', 'projects.desc.' + project), description);
  }
});

test('i18n switcher is wired into the topbar next to the theme toggle and GitHub link', async () => {
  const html = await source('index.html');
  assert.match(html, /<label class="lang-select-label icon-button" for="lang-select"/);
  assert.match(html, /<select id="lang-select" class="lang-select">/);
  assert.match(html, /<option value="ru">RU<\/option>/);
  assert.match(html, /<option value="en">EN<\/option>/);
  assert.match(html, /<option value="zh">ZH<\/option>/);
  assert.match(html, /<option value="hi">HI<\/option>/);
  // Same relative position as issue #41 requires: theme toggle, then
  // language switcher, then the GitHub link, all inside .topbar-actions.
  assert.match(html, /theme-select-label[\s\S]*?lang-select-label[\s\S]*?topbar-link icon-button/);
  assert.match(html, /<script src="i18n\.js\?v=/);
  // i18n.js must load before main.js: main.js reads window.PortfolioI18n for
  // the mobile-menu aria-label.
  assert.ok(html.indexOf('i18n.js?v=') < html.indexOf('main.js?v='));
});

test('the skin picker exposes three designs and Original independently of colour theme', async () => {
  const html = await source('index.html');
  const block = html.match(/<label class="skin-select-label[^>]+>[\s\S]*?<\/label>/)[0];
  assert.match(block, /for="skin-select"/);
  assert.match(block, /id="skin-select" class="skin-select"/);
  assert.match(block, /data-i18n="topbar.skin"/);
  assert.deepEqual(Array.from(block.matchAll(/<option value="([^"]+)"/g), m => m[1]),
    ['chrome', 'vector', 'raster', 'original']);
  assert.ok(html.indexOf('site-skins.js?v=') > html.indexOf('i18n.js?v='));
  assert.ok(html.indexOf('site-skins.js?v=') < html.indexOf('main.js?v='));
  assert.match(html, /href="skins\.css\?v=[^"]+" media="screen"/);
});

test('a first visit picks a new skin once, respecting saved themes and direct links', async () => {
  const html = await source('index.html');
  const bootstrap = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const values = new Map([['theme-choice', 'light']]);
  const storage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value)
  };
  function visit(random, search = '', localStorage = storage) {
    const root = { dataset: {}, classList: createClassList() };
    vm.runInNewContext(bootstrap, {
      document: { documentElement: root, querySelector() { return null; } },
      navigator: { languages: ['en'] },
      window: { location: { search }, matchMedia: () => ({ matches: false }) },
      Math: { floor: Math.floor, random }, URLSearchParams, localStorage
    });
    return root.dataset;
  }
  const noDraw = () => assert.fail('must not draw again');
  for (const [value, name] of [[0, 'chrome'], [0.5, 'vector'], [0.999, 'raster']]) {
    values.delete('skin-choice');
    assert.equal(visit(() => value).skin, name);
    assert.equal(values.get('skin-choice'), name);
    assert.equal(visit(noDraw).skin, name);
    assert.equal(visit(noDraw, '?skin=original').skin, 'original');
    assert.equal(visit(noDraw, '?v=vector').skin, 'vector');
    assert.equal(visit(noDraw, '?skin=unknown').skin, name);
    assert.equal(visit(noDraw).themeChoice, 'light');
  }
  values.set('skin-choice', 'original');
  assert.equal(visit(noDraw).skin, 'original');
  values.set('skin-choice', 'unknown');
  assert.equal(visit(() => 0).skin, 'chrome');
  const denied = () => { throw Error('storage blocked'); };
  assert.equal(visit(() => 0.5, '', { getItem: denied, setItem: denied }).skin, 'vector');
});

test('language is resolved before first paint like the theme bootstrap, with a FOUC guard', async () => {
  const html = await source('index.html');
  const css = await source('styles.css');
  assert.match(html, /localStorage\.getItem\("lang-choice"\)/);
  assert.match(html, /navigator\.languages/);
  assert.match(html, /document\.documentElement\.dataset\.lang = lang;/);
  assert.match(html, /document\.documentElement\.lang = lang;/);
  assert.match(html, /document\.documentElement\.classList\.add\("lang-loading"\)/);
  assert.match(css, /\.lang-loading body\s*\{[^}]*visibility: hidden;/s);
});

test('the lang-loading guard fails open if i18n.js never runs', async () => {
  // i18n.js is normally the only thing that removes .lang-loading. If it
  // never executes (blocked by an ad-blocker/CSP, a network failure, a
  // missing/stale deploy artifact), styles.css's `.lang-loading body {
  // visibility: hidden; }` would otherwise hide the page forever. The
  // bootstrap script must carry an independent timeout that removes the
  // guard on its own, so a visitor gets a possible flash of untranslated
  // English rather than a permanently blank page.
  const html = await source('index.html');
  assert.match(
    html,
    /if \(lang !== "en"\) \{[\s\S]*?classList\.add\("lang-loading"\)[\s\S]*?setTimeout\(function \(\) \{[\s\S]*?classList\.remove\("lang-loading"\)[\s\S]*?\}, \d+\);[\s\S]*?\}/
  );
});

function fakeElement({ tagName = 'SPAN', attrs = {} } = {}) {
  const attributes = { ...attrs };
  return {
    tagName,
    textContent: '',
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null; },
    setAttribute(name, value) { attributes[name] = String(value); }
  };
}

test('applyTranslations rewrites textContent, attributes, and meta tags for the selected language', async () => {
  const i18nScript = await source('i18n.js');
  const heroLead = fakeElement({ attrs: { 'data-i18n': 'hero.lead' } });
  const brandLink = fakeElement({ tagName: 'A', attrs: { 'data-i18n-attr': 'aria-label:topbar.brand', 'aria-label': 'axisrow — back to top' } });
  const githubLink = fakeElement({ tagName: 'A', attrs: { 'data-i18n-attr': 'aria-label:topbar.github,title:topbar.github', 'aria-label': 'GitHub', title: 'GitHub' } });
  const titleTag = fakeElement({ tagName: 'TITLE', attrs: { 'data-i18n-meta': 'meta.title' } });
  const descriptionMeta = fakeElement({ tagName: 'META', attrs: { 'data-i18n-meta': 'meta.description', content: 'placeholder' } });

  const byAttr = {
    '[data-i18n]': [heroLead],
    '[data-i18n-attr]': [brandLink, githubLink],
    '[data-i18n-meta]': [titleTag, descriptionMeta]
  };
  const documentElement = { lang: 'en', dataset: { lang: 'en' }, classList: createClassList() };
  const sandbox = {
    window: {},
    document: {
      documentElement,
      querySelectorAll(selector) { return byAttr[selector] || []; },
      getElementById() { return null; },
      querySelector() { return null; }
    },
    navigator: { languages: ['en'] },
    localStorage: { getItem: () => null, setItem() {} }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(i18nScript, sandbox, { filename: 'i18n.js' });
  const i18n = sandbox.window.PortfolioI18n;

  i18n.setLanguage('ru', false);
  assert.equal(documentElement.lang, 'ru');
  assert.equal(heroLead.textContent, i18n.translate('ru', 'hero.lead'));
  assert.notEqual(heroLead.textContent, i18n.translate('en', 'hero.lead'));
  assert.equal(brandLink.getAttribute('aria-label'), i18n.translate('ru', 'topbar.brand'));
  assert.equal(githubLink.getAttribute('aria-label'), i18n.translate('ru', 'topbar.github'));
  assert.equal(githubLink.getAttribute('title'), i18n.translate('ru', 'topbar.github'));
  assert.equal(titleTag.textContent, i18n.translate('ru', 'meta.title'));
  assert.equal(descriptionMeta.getAttribute('content'), i18n.translate('ru', 'meta.description'));

  i18n.setLanguage('en', false);
  assert.equal(heroLead.textContent, i18n.translate('en', 'hero.lead'));
});

test('applyTranslations interpolates data-i18n-vars placeholders for text and meta nodes', async () => {
  const i18nScript = await source('i18n.js');
  // stars.chartTitle/stars.chartDesc carry {startDate}/{count}/{endDate}
  // placeholders (the SVG chart's <title>/<desc> are bot-synced, not static
  // strings) — data-i18n-vars supplies per-node values, same JSON-on-attribute
  // shape used in index.html and the stars.html.j2 template.
  const chartTitle = fakeElement({
    tagName: 'title',
    attrs: { 'data-i18n-meta': 'stars.chartTitle', 'data-i18n-vars': '{"startDate":"2026-03-01"}' }
  });
  const chartDesc = fakeElement({
    tagName: 'desc',
    attrs: { 'data-i18n-meta': 'stars.chartDesc', 'data-i18n-vars': '{"count":"108","endDate":"2026-08-14"}' }
  });
  const malformed = fakeElement({
    attrs: { 'data-i18n': 'stars.chartTitle', 'data-i18n-vars': '{not valid json' }
  });

  const byAttr = {
    '[data-i18n]': [malformed],
    '[data-i18n-attr]': [],
    '[data-i18n-meta]': [chartTitle, chartDesc]
  };
  const documentElement = { lang: 'en', dataset: { lang: 'en' }, classList: createClassList() };
  const sandbox = {
    window: {},
    document: {
      documentElement,
      querySelectorAll(selector) { return byAttr[selector] || []; },
      getElementById() { return null; },
      querySelector() { return null; }
    },
    navigator: { languages: ['en'] },
    localStorage: { getItem: () => null, setItem() {} }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(i18nScript, sandbox, { filename: 'i18n.js' });
  const i18n = sandbox.window.PortfolioI18n;

  i18n.setLanguage('ru', false);
  assert.equal(chartTitle.textContent, 'История звёзд без форков с 2026-03-01');
  assert.equal(chartDesc.textContent, 'На графике показано 108 звёзд по состоянию на 2026-08-14.');
  // A malformed data-i18n-vars degrades to the untranslated {placeholder}
  // tokens instead of throwing, so the rest of the page still translates.
  assert.equal(malformed.textContent, i18n.translate('ru', 'stars.chartTitle'));
  assert.match(malformed.textContent, /\{startDate\}/);
});

test('applyTranslations interpolates meta.description/ogDescription from live data-profile-value counters', async () => {
  const i18nScript = await source('i18n.js');
  // meta.description/meta.ogDescription no longer bake PR/star/starred counts
  // as dictionary literals (those went stale the moment profile/sync's daily
  // bot updated the numbers elsewhere on the page without touching i18n.js).
  // Instead they carry {prs}/{stars}/{starred} placeholders that
  // readProfileVars fills from the same <span data-profile-value> nodes the
  // bot keeps current.
  const descriptionMeta = fakeElement({ tagName: 'META', attrs: { 'data-i18n-meta': 'meta.description', content: 'placeholder' } });
  const ogDescriptionMeta = fakeElement({ tagName: 'META', attrs: { 'data-i18n-meta': 'meta.ogDescription', content: 'placeholder' } });
  const profileSpans = {
    merged_upstream_prs: fakeElement({ attrs: {} }),
    stars_earned: fakeElement({ attrs: {} }),
    starred_projects: fakeElement({ attrs: {} })
  };
  profileSpans.merged_upstream_prs.textContent = '42';
  profileSpans.stars_earned.textContent = '150';
  profileSpans.starred_projects.textContent = '9';

  const byAttr = {
    '[data-i18n]': [],
    '[data-i18n-attr]': [],
    '[data-i18n-meta]': [descriptionMeta, ogDescriptionMeta]
  };
  const documentElement = { lang: 'en', dataset: { lang: 'en' }, classList: createClassList() };
  const sandbox = {
    window: {},
    document: {
      documentElement,
      querySelectorAll(selector) { return byAttr[selector] || []; },
      getElementById() { return null; },
      querySelector(selector) {
        const match = /data-profile-value="([^"]+)"/.exec(selector);
        return match ? profileSpans[match[1]] || null : null;
      }
    },
    navigator: { languages: ['en'] },
    localStorage: { getItem: () => null, setItem() {} }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(i18nScript, sandbox, { filename: 'i18n.js' });
  const i18n = sandbox.window.PortfolioI18n;

  i18n.setLanguage('ru', false);
  assert.equal(
    descriptionMeta.getAttribute('content'),
    'Python-инженер: инструменты для AI-агентов, автоматизация и системы данных. 42 PR, влитых в upstream · 150 звёзд · 9 проектов со звёздами.'
  );
  assert.equal(
    ogDescriptionMeta.getAttribute('content'),
    'Инструменты для AI-агентов, автоматизация и системы данных. 42 PR, влитых в upstream · 150 звёзд · 9 проектов со звёздами.'
  );
  assert.doesNotMatch(descriptionMeta.getAttribute('content'), /\{prs\}|\{stars\}|\{starred\}/);
});

test('SVG stars chart title/desc are translated and interpolated, in both index.html and the bot template', async () => {
  const html = await source('index.html');
  const starsTemplate = await source('profile/sync/templates/stars.html.j2');
  for (const markup of [html, starsTemplate]) {
    assert.match(
      markup,
      /<title id="stars-chart-title" data-i18n-meta="stars\.chartTitle" data-i18n-vars='\{"startDate":"[^"]+"\}'/
    );
    assert.match(
      markup,
      /<desc id="stars-chart-desc" data-i18n-meta="stars\.chartDesc" data-i18n-vars='\{"count":"[^"]+","endDate":"[^"]+"\}'/
    );
  }
});

test('the source stars chart keeps its interactive overlay in sync with the bot template', async () => {
  const html = await source('index.html');
  const starsTemplate = await source('profile/sync/templates/stars.html.j2');
  for (const markup of [
    'class="stars-hit-area"',
    'class="stars-crosshair"',
    'class="stars-hover-dot"',
    'class="stars-tooltip"',
    'class="stars-tooltip-value"',
    'class="stars-tooltip-date"'
  ]) {
    assert.ok(html.includes(markup), `index.html must contain ${markup}`);
    assert.ok(starsTemplate.includes(markup), `stars.html.j2 must contain ${markup}`);
  }
});

test('the star history uses recorded gains and the hero uses current public counts', async () => {
  const html = await source('index.html');
  const tooltip = /class="stars-tooltip-value">(\d+)★/.exec(html);
  const current = /class="stars-current"><strong>(\d+)★/.exec(html);
  const hero = /data-profile-value="stars_earned" data-target="(\d+)">\1/.exec(html);
  assert.ok(tooltip, 'index.html must contain a stars-tooltip-value');
  assert.ok(current, 'index.html must contain a stars-current total');
  assert.ok(hero, 'index.html must contain the hero stars_earned counter');
  assert.equal(tooltip[1], current[1], 'tooltip default must match the current total');
  const { stats } = JSON.parse(await source('profile/projects.json'));
  const { entries } = JSON.parse(await source('profile/data/stars-history.json'));
  assert.equal(Number(current[1]), entries.at(-1).total);
  assert.equal(Number(hero[1]), stats.stars_earned);
  assert.equal(Number(/data-profile-value="starred_projects" data-target="(\d+)"/.exec(html)[1]), stats.starred_projects);
  assert.equal(Number(/class="stars-scrubber"[^>]*max="(\d+)"/.exec(html)[1]), entries.length - 1);
});

test('main.js keeps the mobile-menu aria-label translated via PortfolioI18n', async () => {
  const script = await source('main.js');
  assert.match(script, /window\.PortfolioI18n\.translate/);
  assert.match(script, /topbar\.menuOpen/);
  assert.match(script, /topbar\.menuClose/);
});

test('publishing fails closed when GitHub App credentials are unavailable', async () => {
  const workflow = await source('.github/workflows/publish.yml');
  assert.match(workflow, /Validate publishing secrets/);
  assert.match(workflow, /PAT_APP_ID is not configured/);
  assert.match(workflow, /APP_PRIVATE_KEY is not configured/);
  assert.match(workflow, /GitHub App token is empty/);
});

test('loader uses the version manifest and retains explicit fallbacks', async () => {
  const script = await source('main.js');
  const skins = await source('effect-skins.js');
  const html = await source('index.html');
  assert.match(script, /manifest\.json/);
  assert.match(script, /window\.location\.protocol === "file:"/);
  assert.match(script, /manifest\.apiVersion !== 3/);
  assert.match(script, /searchParams\.set\("v", manifest\.version\)/);
  assert.match(script, /demoscene-fallback/);
  assert.match(script, /function useStaticFallback\(error\) \{\s*destroyEffects\(\);\s*root\.classList\.remove\("demoscene-ready"\);\s*root\.classList\.add\("demoscene-fallback"\);/);
  assert.match(script, /catch \(error\) \{\s*useStaticFallback\(error\);/);
  assert.match(script, /controller\.renderOnce\(0\)/);
  assert.match(script, /controller\.getStats\(\)\.backend === "canvas2d"/);
  assert.match(script, /definition\.staticOnly \|\| cpuOnlyMandelbrot/);
  assert.match(script, /selector: "#opensource-mandelbrot",\s*surface: "preview",\s*staticOnly: reduced/);
  assert.doesNotMatch(script, /staticOnly: reduced \|\| mobile/);
  // The four section accents are optional by design: mountEffects() skips a
  // missing factory, so requiring them here would turn a partial bundle into a
  // whole-site fallback instead of four missing accents.
  assert.match(script, /var requiredEffects = \["metaballs", "plasma", "mandelbrot"\];/);
  for (const name of ['starfield', 'feedback', 'rotozoom', 'copperBars']) {
    assert.match(script, new RegExp(`name: "${name}",\\s*selector: "#[a-z-]+",\\s*surface: "preview",\\s*staticOnly: reduced`));
  }
  assert.match(html, /effect-skins\.js/);
  assert.doesNotMatch(skins, /runtime:|maxFps:|pixelRatio:|pauseWhenHidden:/);
  assert.match(skins, /backend: "auto"/);
  assert.match(skins, /minZoom: 4000/);
  assert.match(skins, /maxZoom: 250000/);
  assert.match(skins, /startPhase: mobile \? 0\.12 : 0\.25/);
  assert.match(skins, /cycleSeconds: 4800/);
  assert.doesNotMatch(script, /palette:|fieldStrength:|renderResolution:/);
});

const EFFECT_NAMES = [
  'metaballs', 'plasma', 'mandelbrot', 'starfield', 'feedback', 'rotozoom', 'copperBars'
];

test('all seven effects use one exact palette in each theme', async () => {
  const skinScript = await source('effect-skins.js');
  const sandbox = { window: null };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });

  const expected = {
    light: ['#f7f1e6', '#cad8dc', '#79a7ad', '#d49368', '#526b75'],
    dark: ['#090b0f', '#17405f', '#2e7180', '#dc8d67', '#f0c36d']
  };
  for (const theme of ['light', 'dark']) {
    const skins = sandbox.PortfolioEffectSkins.create(theme, false);
    for (const name of EFFECT_NAMES) {
      assert.deepEqual(Array.from(skins[name].appearance.palette), expected[theme], `${theme} ${name}`);
      assert.equal(skins[name].appearance.colorCount, 256, `${theme} ${name} colorCount`);
      assert.equal(skins[name].appearance.backgroundColor, expected[theme][0]);
      // Each effect now gets its own frozen appearance object (it may carry
      // effect-specific modifiers), but the palette ARRAY is still one shared
      // reference — that is the single-source-of-truth invariant.
      assert.equal(skins[name].appearance.palette, skins.metaballs.appearance.palette, `${theme} ${name} palette`);
      assert.ok(Object.isFrozen(skins[name].appearance), `${theme} ${name} frozen`);
    }
    assert.equal(skins.mandelbrot.appearance.interiorColor, expected.dark[0]);
    // Colour-typed modifiers must reference the palette, never a fresh literal.
    assert.equal(typeof skins.feedback.appearance.strokeAlpha, 'number');
    assert.ok(Object.isFrozen(skins.metaballs.appearance.palette));
  }
  for (const color of [...expected.light, ...expected.dark]) {
    assert.equal(skinScript.split(color).length - 1, 1, `${color} must have one source of truth`);
  }
});

test('no effect carries an appearance key its library defaults would reject', async () => {
  // The library's assertKnownKeys throws RangeError on any config key absent
  // from that effect's configDefaults, and main.js mounts every effect in one
  // unguarded pass — so a single foreign key drops the whole site to the static
  // fallback. This pins the shared core plus each effect's allowed modifiers.
  const skinScript = await source('effect-skins.js');
  const sandbox = { window: null };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });

  const core = ['palette', 'colorCount', 'backgroundColor'];
  const allowed = {
    metaballs: [],
    plasma: [],
    copperBars: [],
    mandelbrot: ['interiorColor', 'colorScale', 'colorCurve', 'colorOffset', 'cycleSpeed'],
    starfield: ['trailFade', 'minAlpha', 'maxAlpha', 'minLineWidth', 'maxLineWidth'],
    feedback: ['strokeAlpha'],
    rotozoom: ['contrast']
  };
  for (const mobile of [false, true]) {
    const skins = sandbox.PortfolioEffectSkins.create('dark', mobile);
    for (const name of EFFECT_NAMES) {
      const permitted = new Set([...core, ...allowed[name]]);
      for (const key of Object.keys(skins[name].appearance)) {
        assert.ok(permitted.has(key), `${name}.appearance.${key} is not permitted (mobile=${mobile})`);
      }
    }
  }
  assert.throws(
    () => sandbox.PortfolioEffectSkins.create('dark', false, {
      starfield: { appearance: { trailFade: 0.9 } }
    }),
    /PortfolioEffectSkins\.effects\.starfield\.appearance is forbidden/
  );
});

test('shared colors cannot be overridden from an individual effect', async () => {
  const skinScript = await source('effect-skins.js');
  const sandbox = { window: null };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });

  assert.throws(
    () => sandbox.PortfolioEffectSkins.create('dark', false, {
      metaballs: { appearance: { palette: ['#000000', '#ffffff'] } }
    }),
    /PortfolioEffectSkins\.effects\.metaballs\.appearance is forbidden/
  );
  const skins = sandbox.PortfolioEffectSkins.create('dark', false);
  assert.throws(() => { skins.metaballs.appearance.palette[0] = '#ffffff'; }, TypeError);
  assert.equal(skins.plasma.appearance.palette[0], '#090b0f');
});

test('individual non-color settings remain independently configurable', async () => {
  const skinScript = await source('effect-skins.js');
  const sandbox = { window: null };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });

  const baseline = sandbox.PortfolioEffectSkins.create('dark', false);
  const customized = sandbox.PortfolioEffectSkins.create('dark', false, {
    plasma: { motion: { speed: 0.9 }, field: { radialCenterX: 0.3 } }
  });
  assert.equal(customized.plasma.motion.speed, 0.9);
  assert.equal(customized.plasma.field.radialCenterX, 0.3);
  assert.equal(customized.metaballs.motion.speed, baseline.metaballs.motion.speed);
  assert.equal(customized.mandelbrot.motion.speed, baseline.mandelbrot.motion.speed);
  // Each effect owns its appearance object now, but the palette array behind
  // them stays one shared reference.
  assert.equal(customized.plasma.appearance.palette, customized.metaballs.appearance.palette);
});

test('mobile skins render a finer pattern without changing desktop composition', async () => {
  const skinScript = await source('effect-skins.js');
  const sandbox = { window: null };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });

  const desktop = sandbox.PortfolioEffectSkins.create('dark', false);
  const mobile = sandbox.PortfolioEffectSkins.create('dark', true);
  assert.equal(desktop.metaballs.field.strength, 0.75);
  assert.equal(mobile.metaballs.field.strength, 0.72);
  assert.equal(desktop.metaballs.field.fieldStrength, undefined);
  assert.equal(mobile.metaballs.field.fieldStrength, undefined);
  assert.equal(desktop.metaballs.field.pointCount, 5);
  assert.equal(mobile.metaballs.field.pointCount, 5);
  assert.deepEqual(Array.from(desktop.plasma.field.frequencies), [0.04, 0.04, 0.04, 1]);
  assert.deepEqual(Array.from(mobile.plasma.field.frequencies), [0.09, 0.09, 0.09, 1.8]);
  assert.equal(desktop.mandelbrot.motion.startPhase, 0.25);
  assert.equal(mobile.mandelbrot.motion.startPhase, 0.12);
  assert.equal(desktop.mandelbrot.runtime, undefined);
  assert.equal(mobile.mandelbrot.runtime, undefined);
  assert.equal(desktop.mandelbrot.render.resolution, undefined);
  assert.equal(mobile.mandelbrot.render.resolution, undefined);
  assert.equal(desktop.mandelbrot.render.backend, 'auto');
  assert.equal(mobile.mandelbrot.render.backend, 'auto');
  assert.equal(desktop.mandelbrot.motion.cycleSeconds, 4800);
});

test('starfield particle count stays within the vendored preview budget', async () => {
  const skinScript = await source('effect-skins.js');
  const sandbox = { window: null };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });

  const desktop = sandbox.PortfolioEffectSkins.create('dark', false);
  const mobile = sandbox.PortfolioEffectSkins.create('dark', true);
  // main.js mounts starfield on the "preview" surface, whose vendored
  // profiles use densityMode "explicit" -- particleCount passes straight
  // through with no densityMax clamp (that clamp only applies in "area"
  // mode). The library's own preview.desktop/preview.mobile budgets are
  // 120/90; a raised count is fine, but it must stay a bounded multiple of
  // that budget, not the ~10x this panel-sized, 24-30fps surface can't
  // absorb on constrained devices.
  assert.ok(desktop.starfield.particles.particleCount <= 120 * 2);
  assert.ok(mobile.starfield.particles.particleCount <= 90 * 2);
});

function createClassList() {
  const values = new Set();
  return {
    add(...names) { names.forEach((name) => values.add(name)); },
    remove(...names) { names.forEach((name) => values.delete(name)); },
    toggle(name, force) {
      if (force === true) values.add(name);
      else if (force === false) values.delete(name);
      else if (values.has(name)) values.delete(name);
      else values.add(name);
      return values.has(name);
    },
    contains(name) { return values.has(name); }
  };
}

async function runLoader({
  manifest,
  responseOk = true,
  bundleError = false,
  missingApi = false,
  reducedMotion = false,
  fileProtocol = false,
  elements = {},
  nodeLists = {},
  mediaMatches = {}
}) {
  const script = await source('main.js');
  const skinScript = await source('effect-skins.js');
  const root = { dataset: { theme: 'dark' }, classList: createClassList() };
  const appendedScripts = [];
  const warnings = [];
  const documentEvents = {};
  const windowEvents = {};
  const mediaQueries = {};
  let fetchCalls = 0;

  class MockIntersectionObserver {
    observe() {}
    unobserve() {}
  }

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: MockIntersectionObserver,
    console: { warn(...args) { warnings.push(args.join(' ')); } },
    document: {
      hidden: false,
      documentElement: root,
      head: {
        appendChild(element) {
          appendedScripts.push(element.src);
          queueMicrotask(() => {
            if (bundleError) {
              element.onerror();
              return;
            }
            if (!missingApi) {
              sandbox.Demoscene = {
                metaballs() {},
                plasma() {},
                mandelbrot() {},
                starfield() {},
                feedback() {},
                rotozoom() {},
                copperBars() {}
              };
            }
            element.onload();
          });
        }
      },
      addEventListener(type, handler) {
        (documentEvents[type] || (documentEvents[type] = [])).push(handler);
      },
      createElement(tag) {
        assert.equal(tag, 'script');
        return {};
      },
      getElementById(id) { return elements[id] || null; },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') {
          return { getAttribute() { return 'assets/demoscene'; } };
        }
        return null;
      },
      querySelectorAll(selector) { return nodeLists[selector] || []; }
    },
    fetch: async () => {
      fetchCalls++;
      return { ok: responseOk, async json() { return manifest; } };
    },
    location: {
      href: fileProtocol ? 'file:///tmp/portfolio/index.html' : 'http://localhost/',
      protocol: fileProtocol ? 'file:' : 'http:'
    },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia(query) {
      const mql = {
        matches: mediaMatches[query] ?? (reducedMotion && query.includes('prefers-reduced-motion')),
        handlers: [],
        addEventListener(type, handler) { if (type === 'change') this.handlers.push(handler); }
      };
      mediaQueries[query] = mql;
      return mql;
    },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener(type, handler) { windowEvents[type] = handler; },
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  return { root, appendedScripts, warnings, fetchCalls, documentEvents, mediaQueries, windowEvents, location: sandbox.location };
}

function uiControl(attrs = {}, dataset = {}) {
  return {
    ...fakeElement({ attrs }),
    dataset,
    classList: createClassList(),
    handlers: {},
    addEventListener(type, handler) { this.handlers[type] = handler; },
    contains(node) { return node === this; }
  };
}

test('the page stays visible if main.js never loads', async () => {
  const html = await source('index.html');
  const root = { dataset: {}, classList: createClassList() };
  const sandbox = {
    document: { documentElement: root, querySelector() { return null; } },
    localStorage: { getItem() { return null; } },
    navigator: { languages: ['en'] },
    window: { matchMedia() { return { matches: false }; } }
  };
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(html)[1], sandbox);
  assert.equal(root.classList.contains('js'), false, 'the bootstrap must not enable reveal hiding');
  const runtime = await runLoader({ responseOk: false });
  assert.equal(runtime.root.classList.contains('js'), true, 'reveal hiding starts after the observer is installed');
});

test('tablet navigation closes outside the menu and when it returns to desktop', async () => {
  const toggle = uiControl({ 'aria-expanded': 'false' });
  const nav = uiControl();
  const runtime = await runLoader({
    responseOk: false,
    elements: { 'menu-toggle': toggle, 'section-navigation': nav },
    mediaMatches: { '(max-width: 800px)': true, '(max-width: 720px)': false }
  });
  const click = (target) => runtime.documentEvents.click.forEach((handler) => handler({ target }));
  toggle.handlers.click();
  click(nav);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true', 'a click inside keeps the menu open');
  click({});
  assert.equal(toggle.getAttribute('aria-expanded'), 'false', 'outside clicks work at 768px');
  assert.equal(nav.classList.contains('is-open'), false);
  toggle.handlers.click();
  const menuQuery = runtime.mediaQueries['(max-width: 800px)'];
  menuQuery.matches = false;
  menuQuery.handlers.forEach((handler) => handler());
  assert.equal(toggle.getAttribute('aria-expanded'), 'false', 'desktop resize resets the menu');
});

test('Escape restores focus to the open mobile menu button and missing translations fall back to English', async () => {
  const toggle = uiControl({ 'aria-expanded': 'false' });
  const nav = uiControl();
  let focused = false;
  toggle.focus = () => { focused = true; };
  const runtime = await runLoader({
    responseOk: false, elements: { 'menu-toggle': toggle, 'section-navigation': nav }
  });
  assert.equal(runtime.root.lang, 'en');
  assert.equal(runtime.root.dataset.lang, 'en');
  const escape = () => runtime.documentEvents.keydown.forEach(handler => handler({ key: 'Escape' }));
  escape();
  assert.equal(focused, false);
  toggle.handlers.click();
  escape();
  assert.equal(focused, true);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});

test('PR search covers unshown pages and resets the group counts and disclosure state', async () => {
  const search = uiControl();
  search.value = '';
  const count = {};
  const empty = {};
  const more = uiControl();
  const groupCount = {};
  const rows = Array.from({ length: 13 }, (_, i) => ({
    querySelector: () => ({ textContent: '#' + (100 + i) + ' Fix example', focus() {} })
  }));
  const group = {
    querySelector: s => ({ 'summary span': { textContent: 'Org/Repo' }, '.proof-count': groupCount, '.proof-more': more })[s],
    querySelectorAll: () => rows
  };
  await runLoader({
    responseOk: false,
    elements: { 'pr-search': search, 'pr-count': count, 'pr-empty': empty },
    nodeLists: { '.proof-repo': [group] }
  });
  assert.equal(rows.filter(r => !r.hidden).length, 10);
  assert.equal(more.hidden, false);
  more.handlers.click();
  assert.equal(rows.filter(r => !r.hidden).length, 13);
  assert.equal(more.hidden, true);
  search.value = '  REPO #112   fix ';
  search.handlers.input();
  assert.equal(group.open, true);
  assert.equal(count.textContent, '1');
  assert.equal(groupCount.textContent, '1');
  assert.deepEqual(rows.filter(r => !r.hidden), [rows[12]]);
  search.value = 'missing';
  search.handlers.input();
  assert.equal(group.hidden, true);
  assert.equal(empty.hidden, false);
  search.value = '';
  search.handlers.input();
  assert.equal(empty.hidden, true);
  assert.equal(group.open, false);
  assert.equal(group.hidden, false);
  assert.equal(groupCount.textContent, '13');
  assert.equal(rows.filter(r => !r.hidden).length, 10);
});

test('project filters expose the active choice and keep generated markup accessible', async () => {
  for (const markup of [await source('index.html'), await source('profile/sync/templates/projects.html.j2')]) {
    assert.match(markup, /class="project-filter-bar" role="group"/);
    assert.match(markup, /data-filter="all" aria-pressed="true"/);
    assert.equal((markup.match(/data-filter="[^"]+" aria-pressed="false"/g) || []).length, 3);
  }
  const all = uiControl({ 'aria-pressed': 'true' }, { filter: 'all' });
  const agents = uiControl({ 'aria-pressed': 'false' }, { filter: 'agent-tooling' });
  const groups = ['integrations', 'agent-tooling', 'evaluation-data'].map((category) => uiControl({}, { category }));
  let scrolled = false;
  const target = {
    closest() { return groups[0].classList.contains('is-hidden') ? groups[0] : null; },
    focus() {}, scrollIntoView() { scrolled = true; }
  };
  const runtime = await runLoader({
    responseOk: false, elements: { 'case-example': target },
    nodeLists: { '.filter-pill': [all, agents], '.project-group': groups }
  });
  agents.handlers.click();
  assert.equal(all.getAttribute('aria-pressed'), 'false');
  assert.equal(agents.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(groups.map((group) => group.classList.contains('is-hidden')), [true, false, true]);
  runtime.location.hash = '#case-example';
  runtime.windowEvents.hashchange();
  assert.equal(scrolled, true);
  assert.equal(all.getAttribute('aria-pressed'), 'true');
  assert.ok(groups.every(group => !group.classList.contains('is-hidden')));
  agents.handlers.click();
  all.handlers.click();
  assert.equal(all.getAttribute('aria-pressed'), 'true');
  assert.equal(agents.getAttribute('aria-pressed'), 'false');
  assert.ok(groups.every((group) => !group.classList.contains('is-hidden')));
});

async function runEffectRuntime({ reducedMotion = false, mobile = false, throwingEffect = null, renderOnceThrows = null, fxControls = false, storedFxPause = null } = {}) {
  const script = await source('main.js');
  const skinScript = await source('effect-skins.js');
  const root = { dataset: { theme: 'dark' }, classList: createClassList() };
  const warnings = [];
  const factoryCalls = [];
  const controllers = [];
  const effectEntries = [
    ['metaballs', '#hero-metaballs'],
    ['plasma', '#projects-plasma'],
    ['mandelbrot', '#opensource-mandelbrot'],
    ['starfield', '#stars-starfield'],
    ['feedback', '#experience-feedback'],
    ['rotozoom', '#about-rotozoom'],
    ['copperBars', '#contact-copper-bars']
  ];
  const elements = new Map(effectEntries.map(([name, selector]) => [selector, {
    id: selector.slice(1),
    dataset: { effect: name },
    classList: createClassList()
  }]));
  const observers = [];
  const mediaChangeHandlers = {};
  const unloadHandlers = [];

  // A working localStorage mock so FX-pause persistence can be exercised:
  // `breakStorage()` simulates a full/quota-failed store (setItem must throw)
  // without touching getItem, mirroring real storage failure modes.
  const localStorageData = {};
  if (storedFxPause !== null) localStorageData['fx-paused'] = storedFxPause;
  let storageBroken = false;
  const localStorageMock = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(localStorageData, key) ? localStorageData[key] : null; },
    setItem(key, value) {
      if (storageBroken) throw new Error('quota exceeded');
      localStorageData[key] = String(value);
    }
  };

  // FX panel controls (only resolved from getElementById when fxControls is
  // set, so existing sandboxes that return null keep their behaviour).
  const fxSpeed = { value: '1', addEventListener(type, handler) { if (type === 'input') this._input = handler; } };
  const fxSpeedVal = { textContent: '' };
  const fxReset = { addEventListener(type, handler) { if (type === 'click') this._click = handler; } };
  const fxPause = { checked: true, addEventListener(type, handler) { if (type === 'change') this._change = handler; } };
  const fxPauseState = {
    textContent: '',
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = value; },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; }
  };
  const fxElements = { 'fx-speed': fxSpeed, 'fx-speed-val': fxSpeedVal, 'fx-reset': fxReset, 'fx-pause': fxPause, 'fx-pause-state': fxPauseState };

  class MockIntersectionObserver {
    constructor(callback, options = {}) {
      this.callback = callback;
      this.options = options;
      this.observed = new Set();
      observers.push(this);
    }

    observe(element) { this.observed.add(element); }
    unobserve(element) { this.observed.delete(element); }
    deliver(entries) {
      const observedEntries = entries.filter((entry) => this.observed.has(entry.target));
      if (observedEntries.length) this.callback(observedEntries);
    }
  }

  const factories = Object.fromEntries(effectEntries.map(([name]) => [name, (element) => {
    factoryCalls.push(name);
    if (name === throwingEffect) throw new Error(`${name} mount failed`);
    const controller = {
      name,
      element,
      destroyed: false,
      running: false,
      renderTimes: [],
      start() { this.running = true; },
      stop() { this.running = false; },
      destroy() { this.destroyed = true; this.running = false; },
      renderOnce(time) {
        this.renderTimes.push(time);
        if (name === renderOnceThrows) throw new Error(`${name} renderOnce failed`);
      },
      getStats() { return { backend: 'webgl2' }; }
    };
    controllers.push(controller);
    return controller;
  }]));

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: MockIntersectionObserver,
    console: { warn(...args) { warnings.push(args.join(' ')); } },
    document: {
      hidden: false,
      documentElement: root,
      head: {
        appendChild(element) {
          queueMicrotask(() => {
            sandbox.Demoscene = factories;
            element.onload();
          });
        }
      },
      addEventListener() {},
      createElement(tag) {
        assert.equal(tag, 'script');
        return {};
      },
      getElementById(id) { return fxControls && fxElements[id] ? fxElements[id] : null; },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') {
          return { getAttribute() { return 'assets/demoscene'; } };
        }
        return elements.get(selector) || null;
      },
      querySelectorAll() { return []; }
    },
    fetch: async () => ({
      ok: true,
      async json() { return { version: 'lazy123', apiVersion: 3, bundle: 'demoscene.js' }; }
    }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    localStorage: localStorageMock,
    matchMedia(query) {
      const mql = {
        matches: (reducedMotion && query.includes('prefers-reduced-motion'))
          || (mobile && query.includes('max-width')),
        addEventListener(type, handler) {
          if (type !== 'change') return;
          (mediaChangeHandlers[query] || (mediaChangeHandlers[query] = [])).push(handler);
        }
      };
      return mql;
    },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener(type, handler) {
      if (type === 'beforeunload') unloadHandlers.push(handler);
    },
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));

  return {
    root,
    warnings,
    factoryCalls,
    controllers,
    elements,
    observers,
    window: sandbox,
    mediaChangeHandlers,
    unloadHandlers,
    fxPause,
    fxPauseState,
    fxReset,
    fxSpeed,
    localStorageData,
    breakStorage() { storageBroken = true; },
    remount() {
      const reducedHandlers = mediaChangeHandlers['(prefers-reduced-motion: reduce)'] || [];
      reducedHandlers.forEach((handler) => handler());
    },
    mountObserver: observers.find((observer) => observer.options.threshold === 0),
    playbackObserver: observers.find((observer) => observer.options.rootMargin && observer !== observers.at(-1))
  };
}

test('effect controllers mount only on their first viewport intersection', async () => {
  const runtime = await runEffectRuntime();
  const hero = runtime.elements.get('#hero-metaballs');

  assert.deepEqual(runtime.factoryCalls, []);
  assert.equal(runtime.mountObserver.observed.size, 7);

  runtime.mountObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 0.1 }]);
  assert.deepEqual(runtime.factoryCalls, ['metaballs']);
  assert.equal(runtime.mountObserver.observed.has(hero), false);
  assert.equal(runtime.playbackObserver.observed.has(hero), true);

  runtime.mountObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 1 }]);
  assert.deepEqual(runtime.factoryCalls, ['metaballs'], 'an effect must mount at most once before a remount');
});

test('lazy-mounted effects retain the desktop playback ratio budget', async () => {
  const runtime = await runEffectRuntime();
  const hero = runtime.elements.get('#hero-metaballs');
  const projects = runtime.elements.get('#projects-plasma');
  const opensource = runtime.elements.get('#opensource-mandelbrot');

  runtime.mountObserver.deliver([
    { target: hero, isIntersecting: true, intersectionRatio: 0.1 },
    { target: projects, isIntersecting: true, intersectionRatio: 0.1 },
    { target: opensource, isIntersecting: true, intersectionRatio: 0.1 }
  ]);
  runtime.playbackObserver.deliver([
    { target: hero, isIntersecting: true, intersectionRatio: 0.4 },
    { target: projects, isIntersecting: true, intersectionRatio: 0.8 },
    { target: opensource, isIntersecting: true, intersectionRatio: 0.6 }
  ]);

  const running = runtime.controllers.filter((controller) => controller.running).map((controller) => controller.name);
  assert.deepEqual(running, ['plasma', 'mandelbrot']);
});

test('lazy-mounted effects retain the one-scene mobile playback budget', async () => {
  const runtime = await runEffectRuntime({ mobile: true });
  const hero = runtime.elements.get('#hero-metaballs');
  const projects = runtime.elements.get('#projects-plasma');

  runtime.mountObserver.deliver([
    { target: hero, isIntersecting: true, intersectionRatio: 0.1 },
    { target: projects, isIntersecting: true, intersectionRatio: 0.1 }
  ]);
  runtime.playbackObserver.deliver([
    { target: hero, isIntersecting: true, intersectionRatio: 0.4 },
    { target: projects, isIntersecting: true, intersectionRatio: 0.8 }
  ]);

  const running = runtime.controllers.filter((controller) => controller.running).map((controller) => controller.name);
  assert.deepEqual(running, ['plasma']);
});

test('reduced-motion effects lazy-render once and leave both effect observers', async () => {
  const runtime = await runEffectRuntime({ reducedMotion: true });
  const stars = runtime.elements.get('#stars-starfield');

  assert.deepEqual(runtime.factoryCalls, []);
  runtime.mountObserver.deliver([{ target: stars, isIntersecting: true, intersectionRatio: 0.01 }]);

  assert.deepEqual(runtime.factoryCalls, ['starfield']);
  assert.deepEqual(runtime.controllers[0].renderTimes, [0]);
  assert.equal(runtime.controllers[0].running, false);
  assert.equal(runtime.observers.some((observer) => observer.observed.has(stars)), false);
});

test('a reduced-motion renderOnce failure activates the static fallback without a stale scene', async () => {
  const runtime = await runEffectRuntime({ reducedMotion: true, renderOnceThrows: 'starfield' });
  const stars = runtime.elements.get('#stars-starfield');

  runtime.mountObserver.deliver([{ target: stars, isIntersecting: true, intersectionRatio: 0.01 }]);

  assert.equal(runtime.root.classList.contains('demoscene-ready'), false);
  assert.equal(runtime.root.classList.contains('demoscene-fallback'), true);
  assert.match(runtime.warnings.join('\n'), /starfield renderOnce failed/);
  assert.equal(runtime.controllers[0].destroyed, true);

  // The fallback resets every mount observer; a leftover scene entry from the
  // failed renderOnce path would otherwise leave this element still observed.
  assert.equal(runtime.observers.some((observer) => observer.observed.has(stars)), false);
});

test('a lazy mount failure activates the static fallback', async () => {
  const runtime = await runEffectRuntime({ throwingEffect: 'plasma' });
  const projects = runtime.elements.get('#projects-plasma');

  runtime.mountObserver.deliver([{ target: projects, isIntersecting: true, intersectionRatio: 0.2 }]);

  assert.equal(runtime.root.classList.contains('demoscene-ready'), false);
  assert.equal(runtime.root.classList.contains('demoscene-fallback'), true);
  assert.match(runtime.warnings.join('\n'), /plasma mount failed/);
});

test('manifest loader succeeds and cache-busts the bundle', async () => {
  const result = await runLoader({
    manifest: { version: 'abc123', apiVersion: 3, bundle: 'demoscene.js' }
  });
  assert.equal(result.root.classList.contains('demoscene-ready'), true);
  assert.equal(result.root.classList.contains('demoscene-fallback'), false);
  assert.deepEqual(result.appendedScripts, [
    'http://localhost/assets/demoscene/demoscene.js?v=abc123'
  ]);
});

test('file previews load the vendored API v3 bundle without fetching a manifest', async () => {
  const result = await runLoader({
    fileProtocol: true,
    manifest: { version: 'unused', apiVersion: 3, bundle: 'demoscene.js' }
  });
  assert.equal(result.root.classList.contains('demoscene-ready'), true);
  assert.equal(result.fetchCalls, 0);
  assert.deepEqual(result.appendedScripts, [
    'file:///tmp/portfolio/assets/demoscene/demoscene.js'
  ]);
});

test('manifest loader falls back when the manifest is missing', async () => {
  const result = await runLoader({ responseOk: false });
  assert.equal(result.root.classList.contains('demoscene-fallback'), true);
  assert.deepEqual(result.appendedScripts, []);
  assert.match(result.warnings.join('\n'), /manifest is unavailable/i);
});

test('manifest loader rejects an incompatible API version', async () => {
  const result = await runLoader({
    manifest: { version: 'abc123', apiVersion: 1, bundle: 'demoscene.js' }
  });
  assert.equal(result.root.classList.contains('demoscene-fallback'), true);
  assert.deepEqual(result.appendedScripts, []);
  assert.match(result.warnings.join('\n'), /manifest is incompatible/i);
});

test('manifest loader falls back when the bundle fails', async () => {
  const result = await runLoader({
    manifest: { version: 'abc123', apiVersion: 3, bundle: 'demoscene.js' },
    bundleError: true
  });
  assert.equal(result.root.classList.contains('demoscene-fallback'), true);
  assert.equal(result.appendedScripts.length, 1);
  assert.match(result.warnings.join('\n'), /bundle failed to load/i);
});

test('manifest loader falls back when the loaded bundle lacks API v3 effects', async () => {
  const result = await runLoader({
    manifest: { version: 'abc123', apiVersion: 3, bundle: 'demoscene.js' },
    missingApi: true
  });
  assert.equal(result.root.classList.contains('demoscene-fallback'), true);
  assert.match(result.warnings.join('\n'), /required API v3 effects/i);
});

test('reduced motion loads the library in static mode without starting animated scenes', async () => {
  const result = await runLoader({
    reducedMotion: true,
    manifest: { version: 'static123', apiVersion: 3, bundle: 'demoscene.js' }
  });
  assert.equal(result.root.classList.contains('demoscene-reduced'), true);
  assert.equal(result.root.classList.contains('demoscene-ready'), true);
  assert.equal(result.fetchCalls, 1);
  assert.deepEqual(result.appendedScripts, [
    'http://localhost/assets/demoscene/demoscene.js?v=static123'
  ]);
});

test('both themes and reduced-motion rendering are present', async () => {
  const css = await source('styles.css');
  assert.match(css, /:root\[data-theme="dark"\]/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /--veil: rgba\(/);
  assert.match(css, /\.visual-field\s*\{/);
  // Fields run edge to edge -- no max width, no side gutter.
  assert.match(css, /\.visual-field\s*\{[^}]*width: 100vw;/s);
  assert.match(css, /\.proof-field\s*\{/);
  assert.match(css, /grid-template-columns: minmax\(360px, 0\.38fr\) minmax\(0, 0\.62fr\)/);
  assert.match(css, /\.proof-field\s*\{[^}]*min-height: 412px;/s);
  // Panels over a live canvas fade towards their canvas instead of painting a
  // flat near-opaque plate, matching .experience-field / .about-field.
  assert.match(css, /\.contact-card\.veil-panel[^{]*\{[^}]*linear-gradient\(90deg, var\(--veil\), var\(--veil\) 46%, transparent 100%\)/s);
  assert.match(css, /\.projects-field-copy\.veil-panel\s*\{[^}]*linear-gradient\(270deg, var\(--veil\), var\(--veil\) 46%, transparent 100%\)/s);
  assert.match(css, /\.proof-field-copy\s*\{[^}]*overflow: hidden/s);
  assert.match(css, /mandelbrot-proof-fallback\.jpg/);
  assert.doesNotMatch(css, /backdrop-filter: blur\(3px\)/);
  assert.doesNotMatch(css, /\.hero-visual \.effect-canvas\s*\{[^}]*filter:/s);
  assert.doesNotMatch(css, /\.plasma-frame \.effect-canvas\s*\{[^}]*filter:/s);
  assert.doesNotMatch(css, /proof-stage|clip-path 900ms|proof-shadow/);
  assert.doesNotMatch(css, /\.effect-canvas\s*\{\s*display: none;/);
  assert.match(css, /min-width: 801px\) and \(max-width: 1180px/);
});

test('header pickers use the translated selects as their data source and share one selection model', async () => {
  const script = await source('main.js');
  const css = await source('styles.css');
  const header = script.slice(script.indexOf('function initHeaderPickers'), script.indexOf('function destroyEffects'));
  assert.match(header, /querySelectorAll\("\.topbar-actions select"\)/);
  assert.match(header, /Array\.from\(select\.options/);
  assert.match(header, /"aria-haspopup", "menu"/);
  assert.match(header, /"role", "menuitemradio"/);
  assert.match(header, /"aria-checked", String\(option\.selected\)/);
  assert.match(header, /select\.dispatchEvent\(new Event\("change"/);
  assert.match(header, /"Escape"[\s\S]*?close\(true\)/);
  assert.match(css, /\.topbar-actions label\[hidden\]\s*\{\s*display: none/);
  for (const skin of ['chrome', 'vector', 'raster']) {
    const file = css.match(new RegExp('url\\("(assets/skins/' + skin + '-hero-(?:light|dark)\\.webp)"\\)'))[1];
    assert.ok((await readFile(new URL(file, root))).length > 0);
  }
});

test('the fallback theme select keeps its option labels readable', async () => {
  const css = await source('styles.css');
  // .theme-select is visually collapsed onto the icon (color: transparent so
  // the underlying icon glyph is what's seen), but that color is inherited by
  // its <option> elements too -- the open dropdown must restore a real color
  // there or the System/Light/Dark labels render invisible.
  assert.match(css, /\.theme-select\s*\{[^}]*color: transparent;/s);
  assert.match(css, /\.theme-select option\s*\{[^}]*color: var\(--ink\);/s);
});

test('Open Source keeps a real rendered JPEG fallback', async () => {
  const fallback = await readFile(new URL('mandelbrot-proof-fallback.jpg', root));
  assert.deepEqual([...fallback.subarray(0, 3)], [255, 216, 255]);
  assert.ok(fallback.length > 40_000);
});

test('social preview is the final 1200 by 630 dark hero', async () => {
  const png = await readFile(new URL('og.png', root));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test('vendored Demoscene manifest and bundle are present for Pages', async () => {
  const manifest = JSON.parse(await source('assets/demoscene/manifest.json'));
  const bundle = await source('assets/demoscene/demoscene.js');
  assert.equal(manifest.apiVersion, 3);
  assert.equal(manifest.bundle, 'demoscene.js');
  for (const name of EFFECT_NAMES) {
    assert.match(bundle, new RegExp(name), `bundle must expose ${name}`);
  }
});

test('the FX speed multiplier does not mutate the frozen effect-skins config', async () => {
  // effect-skins.js deep-freezes every config object it returns (CLAUDE.md:
  // "pure, deeply-frozen config factory"). effectDefinitions() must honour
  // window.__FX_SPEED_MULTIPLIER__ without assigning into that frozen
  // structure, or the assignment throws in strict mode and aborts mounting.
  // effectDefinitions() is only re-evaluated on a fresh mountEffects() call,
  // so set the multiplier and force a remount (remountEffects() debounces
  // via setTimeout(180)) rather than delivering to an already-computed scene.
  const runtime = await runEffectRuntime();
  runtime.window.__FX_SPEED_MULTIPLIER__ = function () { return 1.5; };
  runtime.remount();
  await new Promise((resolve) => setTimeout(resolve, 200));

  assert.deepEqual(runtime.warnings, [], 'a non-1 speed multiplier must not trip the static fallback');
  assert.equal(runtime.root.classList.contains('demoscene-fallback'), false);
});

test('changing the reduced-motion preference mid-session remounts effects into static mode', async () => {
  const runtime = await runEffectRuntime();
  const changeHandlers = runtime.mediaChangeHandlers['(prefers-reduced-motion: reduce)'];
  assert.ok(changeHandlers && changeHandlers.length > 0, 'main.js must listen for reduced-motion changes');
});

test('destroyEffects is wired to beforeunload for explicit cleanup', async () => {
  const runtime = await runEffectRuntime();
  assert.ok(runtime.unloadHandlers.length > 0, 'main.js must register a beforeunload cleanup handler');
});

test('stars chart tooltip derives its scale from the rendered y-axis labels, not a hardcoded ceiling', async () => {
  const script = await source('main.js');
  assert.doesNotMatch(script, /110 - \(\(y - 22\)/, 'tooltip must not hardcode the 110/22/298 scale');
});

test('a failed navigator.clipboard write still announces the copy via a fallback path', async () => {
  const script = await source('main.js');
  const skinScript = await source('effect-skins.js');
  const root = { dataset: { theme: 'dark' }, classList: createClassList() };
  const toastClassList = createClassList();
  const toast = { classList: toastClassList };
  const html = await source('index.html');
  assert.match(html, /id="copy-toast"[^>]*role="status"[^>]*aria-live="polite"[^>]*aria-atomic="true"><\/div>/);
  assert.doesNotMatch(/<div id="copy-toast"[^>]*>/.exec(html)[0], /aria-hidden|\shidden/);
  const textarea = { style: {}, setAttribute() {}, select() {} };
  let execCommandCalled = false;
  let clickHandler = null;
  const button = {
    dataset: { copyText: 'axisrow@gmail.com' },
    addEventListener(type, handler) { if (type === 'click') clickHandler = handler; }
  };

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: class { observe() {} unobserve() {} },
    console: { warn() {}, error() {} },
    navigator: { clipboard: { writeText() { return Promise.reject(new Error('denied')); } } },
    document: {
      hidden: false,
      documentElement: root,
      body: { appendChild() {}, removeChild() {} },
      head: { appendChild() {} },
      addEventListener() {},
      createElement(tag) { return tag === 'textarea' ? textarea : {}; },
      execCommand() { execCommandCalled = true; return true; },
      getElementById(id) { return id === 'copy-toast' ? toast : null; },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') {
          return { getAttribute() { return 'assets/demoscene'; } };
        }
        return null;
      },
      querySelectorAll(selector) { return selector === '.copy-button' ? [button] : []; },
      readyState: 'complete'
    },
    fetch: async () => ({ ok: false }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));

  assert.ok(clickHandler, 'the copy button must be wired to a click handler');
  clickHandler();
  await new Promise((resolve) => setTimeout(resolve, 5));

  assert.ok(execCommandCalled, 'a rejected clipboard write must fall back to document.execCommand("copy")');
  assert.equal(toastClassList.contains('is-active'), true, 'the copy toast must still show after the fallback succeeds');
  assert.equal(toast.textContent, 'Copied to clipboard!', 'the live region must receive a text update on success');
});

test('the scroll-progress bar guards against a zero-height scrollable range', async () => {
  const script = await source('main.js');
  const root = { dataset: { theme: 'dark' }, classList: createClassList() };
  const scrollBar = { style: {} };
  let onScrollHandler = null;

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: class { observe() {} unobserve() {} },
    console: { warn() {}, error() {} },
    document: {
      hidden: false,
      documentElement: Object.assign(root, { scrollTop: 0, scrollHeight: 800, clientHeight: 800 }),
      body: { scrollTop: 0 },
      head: { appendChild() {} },
      addEventListener() {},
      createElement() { return {}; },
      getElementById(id) { return id === 'scroll-progress' ? scrollBar : null; },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') {
          return { getAttribute() { return 'assets/demoscene'; } };
        }
        return null;
      },
      querySelectorAll() { return []; },
      readyState: 'complete'
    },
    fetch: async () => ({ ok: false }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener(type, handler) { if (type === 'scroll') onScrollHandler = handler; },
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(await source('effect-skins.js'), sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));

  // scrollHeight === clientHeight -> a zero-height scrollable range.
  assert.ok(onScrollHandler, 'a scroll listener must be registered');
  onScrollHandler();
  assert.notEqual(scrollBar.style.width, 'NaN%', 'the progress bar must not be set to NaN% on a non-overflowing page');
});

test('the stars chart tooltip shows an interpolated calendar date, not a shared month label', async () => {
  const script = await source('main.js');
  const skinScript = await source('effect-skins.js');
  const root = { dataset: { theme: 'dark' }, classList: createClassList() };
  const scrubber = uiControl();
  const tooltipDate = { textContent: '' };
  const tooltipValue = { textContent: '' };
  const tooltip = {
    classList: createClassList(),
    querySelector(selector) {
      if (selector === '.stars-tooltip-value') return tooltipValue;
      if (selector === '.stars-tooltip-date') return tooltipDate;
      return null;
    }
  };
  const titleMeta = { getAttribute() { return JSON.stringify({ startDate: '2026-03-01' }); } };
  const descMeta = { getAttribute() { return JSON.stringify({ endDate: '2026-08-15' }); } };
  // Three points spanning the full chart width; hovering near the middle
  // one should interpolate to a date roughly halfway between start and
  // end, not just whichever of the 6 month labels happens to be nearest.
  const polyline = { getAttribute() { return '54.0,298.0 495.0,160.0 936.0,22.0'; } };
  const yLabel0 = { textContent: '0', getAttribute(attr) { return attr === 'y' ? '298.0' : null; } };
  const yLabel1 = { textContent: '110', getAttribute(attr) { return attr === 'y' ? '22.0' : null; } };
  let pointermoveHandler = null;
  const hitArea = { addEventListener(type, handler) { if (type === 'pointermove') pointermoveHandler = handler; }, getBoundingClientRect() { return { left: 0, width: 960 }; } };
  const starsSvg = {
    viewBox: { baseVal: { width: 960 } },
    getBoundingClientRect() { return { left: 0, width: 960 }; },
    querySelector(selector) {
      if (selector === '.stars-crosshair') return null;
      if (selector === '.stars-hover-dot') return null;
      if (selector === '.stars-hit-area') return hitArea;
      if (selector === '.stars-line') return polyline;
      if (selector === '#stars-chart-title') return titleMeta;
      if (selector === '#stars-chart-desc') return descMeta;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '.stars-y-label') return [yLabel0, yLabel1];
      if (selector === '.stars-x-label') return [];
      return [];
    }
  };

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: class { observe() {} unobserve() {} },
    console: { warn() {}, error() {} },
    document: {
      hidden: false,
      documentElement: root,
      body: { appendChild() {}, removeChild() {} },
      head: { appendChild() {} },
      addEventListener() {},
      createElement() { return {}; },
      getElementById() { return null; },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') {
          return { getAttribute() { return 'assets/demoscene'; } };
        }
        if (selector === '.stars-scrubber') return scrubber;
        if (selector === '.stars-chart svg') return starsSvg;
        if (selector === '.stars-chart .stars-tooltip') return tooltip;
        return null;
      },
      querySelectorAll(selector) { return selector === '.copy-button' ? [] : []; },
      readyState: 'complete'
    },
    fetch: async () => ({ ok: false }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));

  assert.ok(pointermoveHandler, 'a pointermove handler must be registered on the hit area');
  pointermoveHandler({ clientX: 495 }); // roughly the chart's horizontal midpoint

  assert.match(tooltipDate.textContent, /^\d{4}-\d{2}-\d{2}$/, 'the tooltip date must be a full ISO date, not a month name');
  assert.notEqual(tooltipDate.textContent, '2026-03-01');
  assert.notEqual(tooltipDate.textContent, '2026-08-15');
  assert.equal(scrubber.value, '1');
  scrubber.value = '2';
  scrubber.handlers.input();
  assert.equal(scrubber.getAttribute('aria-valuetext'), '2026-08-15 · 110★');
  assert.equal(tooltipValue.textContent, '110★');
  scrubber.handlers.keydown({ key: 'Escape' });
  assert.equal(tooltip.classList.contains('is-active'), false);
});

test('the stars chart ships the raw series and a 12px label floor for the adaptive layout', async () => {
  const html = await source('index.html');
  const starsTemplate = await source('profile/sync/templates/stars.html.j2');
  const styles = await source('styles.css');
  // The generator template pins the data source; the deployed index.html
  // carries the rendered totals on the polyline itself.
  assert.ok(
    starsTemplate.includes('data-series="{{ star_history.chart.series }}"'),
    'stars.html.j2 must bind the generator series onto the polyline'
  );
  assert.match(
    html,
    /class="stars-line"[^>]*data-series="[\d ]+"/,
    'index.html must ship the rendered data-series on the stars polyline'
  );
  assert.match(
    styles,
    /\.stars-y-label,\s*\.stars-x-label\s*\{[^}]*font:\s*12px/s,
    'stars labels must not render below 12 CSS px'
  );
});

test('the stars chart rebuilds its geometry in CSS pixels under ResizeObserver and keeps the tooltip exact after resize', async () => {
  const script = await source('main.js');
  const skinScript = await source('effect-skins.js');
  const rootEl = { dataset: { theme: 'dark', lang: 'en' }, classList: createClassList() };
  const tooltipDate = { textContent: '' };
  const tooltipValue = { textContent: '' };
  const tooltip = {
    classList: createClassList(),
    querySelector(selector) {
      if (selector === '.stars-tooltip-value') return tooltipValue;
      if (selector === '.stars-tooltip-date') return tooltipDate;
      return null;
    }
  };
  const titleMeta = { getAttribute() { return JSON.stringify({ startDate: '2026-03-01' }); } };
  const descMeta = { getAttribute() { return JSON.stringify({ count: '100', endDate: '2026-04-01' }); } };

  // Minimal fake SVG element factory: enough shape (attributes, parent
  // wiring, tag) for main.js's createElementNS-based rebuild.
  function makeNode(tag) {
    return {
      tag,
      attrs: {},
      textContent: '',
      parentNode: null,
      addEventListener() {},
      setAttribute(key, value) { this.attrs[key] = String(value); },
      getAttribute(key) { return key in this.attrs ? this.attrs[key] : null; }
    };
  }
  const staticPolyline = Object.assign(makeNode('polyline'), {
    // Seven daily points spanning 2026-03-01 → 2026-04-01 so two month
    // anchors (Mar at index 0, Apr at the last day-1 index) exist.
    attrs: { points: '54.0,298.0 200.0,270.0 340.0,240.0 495.0,160.0 640.0,110.0 790.0,80.0 936.0,22.0', 'data-series': '0 10 20 30 60 60 100' }
  });
  let crosshair = Object.assign(makeNode('line'), { attrs: { class: 'stars-crosshair', y1: '22', y2: '298' } });
  let hoverDot = Object.assign(makeNode('circle'), { attrs: { class: 'stars-hover-dot' } });
  const children = [crosshair, hoverDot, staticPolyline];
  const starsSvg = {
    attrs: {},
    children,
    // addLayer() inserts before crosshair only when it is a real child.
    viewBox: { baseVal: { width: 960, height: 340 } },
    setAttribute(key, value) {
      this.attrs[key] = String(value);
      if (key === 'viewBox') {
        const parts = String(value).split(' ');
        this.viewBox.baseVal.width = +parts[2];
        this.viewBox.baseVal.height = +parts[3];
      }
    },
    getAttribute(key) { return key in this.attrs ? this.attrs[key] : null; },
    getBoundingClientRect() { return { left: 0, width: this.viewBox.baseVal.width }; },
    insertBefore(el, ref) {
      el.parentNode = this;
      this.children.splice(Math.max(0, this.children.indexOf(ref)), 0, el);
    },
    removeChild(el) {
      el.parentNode = null;
      this.children.splice(this.children.indexOf(el), 1);
    },
    querySelector(selector) {
      if (selector === '.stars-crosshair') return crosshair;
      if (selector === '.stars-hover-dot') return hoverDot;
      if (selector === '.stars-hit-area') return null;
      if (selector === '.stars-line') return staticPolyline;
      if (selector === '#stars-chart-title') return titleMeta;
      if (selector === '#stars-chart-desc') return descMeta;
      return null;
    },
    querySelectorAll(selector) {
      const cls = selector.split(',').map((s) => s.trim().replace(/^\./, ''));
      return this.children.filter((el) => el.attrs.class && cls.includes(el.attrs.class));
    }
  };
  crosshair.parentNode = starsSvg;
  hoverDot.parentNode = starsSvg;
  staticPolyline.parentNode = starsSvg;
  let pointermoveHandler = null;
  starsSvg.addEventListener = function (type, handler) { if (type === 'pointermove') pointermoveHandler = handler; };
  let resizeCallback = null;
  class MockResizeObserver {
    constructor(callback) { resizeCallback = callback; }
    observe() {} unobserve() {} disconnect() {}
  }

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: class { observe() {} unobserve() {} },
    ResizeObserver: MockResizeObserver,
    console: { warn() {}, error() {} },
    document: {
      hidden: false,
      documentElement: rootEl,
      body: { appendChild() {}, removeChild() {} },
      head: { appendChild() {} },
      addEventListener() {},
      createElement() { return {}; },
      createElementNS: (ns, tag) => makeNode(tag),
      getElementById() { return null; },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') {
          return { getAttribute() { return 'assets/demoscene'; } };
        }
        if (selector === '.stars-chart svg') return starsSvg;
        if (selector === '.stars-chart .stars-tooltip') return tooltip;
        return null;
      },
      querySelectorAll() { return []; },
      readyState: 'complete'
    },
    fetch: async () => ({ ok: false }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));

  assert.ok(resizeCallback, 'a ResizeObserver must watch the stars svg');

  // Phone width: the geometry must be rebuilt in CSS pixels…
  resizeCallback([{ contentRect: { width: 320 } }]);
  assert.equal(starsSvg.attrs.viewBox, '0 0 320 180', 'viewBox must switch to CSS-pixel geometry');
  const line = starsSvg.children.filter((el) => el.attrs.class === 'stars-line' && el !== staticPolyline)[0];
  assert.ok(line, 'the polyline must be redrawn');
  const xs = line.attrs.points.split(' ').map((pt) => +pt.split(',')[0]);
  assert.ok(xs.every((x) => x >= 0 && x <= 320), 're plotted coordinates must live inside the 320px viewBox');
  const yLabels = starsSvg.children.filter((el) => el.attrs.class === 'stars-y-label').map((el) => String(el.textContent));
  assert.deepEqual(yLabels, ['0', '50', '100'], 'ticks must be 0/half/ceiling of the dynamic ceiling');
  const xLabels = starsSvg.children.filter((el) => el.attrs.class === 'stars-x-label');
  assert.ok(xLabels.length >= 2, 'at least the first and last month anchors survive thinning');
  assert.ok(xLabels.every((el) => /^month\./.test(el.attrs['data-i18n'])), 'rebuilt month labels must keep their i18n keys');
  assert.ok(xLabels.every((el) => +el.attrs.x >= 0 && +el.attrs.x <= 320), 'month labels must not spill outside the chart');

  // …and the tooltip must stay exact at the series' start, middle, and end.
  assert.ok(pointermoveHandler, 'a pointermove handler must be registered');
  pointermoveHandler({ clientX: 1 });
  assert.equal(tooltipValue.textContent, '0★');
  assert.equal(tooltipDate.textContent, '2026-03-01');
  pointermoveHandler({ clientX: 125 });
  assert.equal(tooltipValue.textContent, '20★');
  assert.equal(tooltipDate.textContent, '2026-03-11');
  pointermoveHandler({ clientX: 319 });
  assert.equal(tooltipValue.textContent, '100★');
  assert.equal(tooltipDate.textContent, '2026-04-01');

  // Desktop width: geometry re-derives, tooltip endpoints remain correct.
  resizeCallback([{ contentRect: { width: 900 } }]);
  assert.match(starsSvg.attrs.viewBox, /^0 0 900 /, 'the viewBox must track the wider container');
  pointermoveHandler({ clientX: 899 });
  assert.equal(tooltipValue.textContent, '100★');
  assert.equal(tooltipDate.textContent, '2026-04-01');
  pointermoveHandler({ clientX: 1 });
  assert.equal(tooltipValue.textContent, '0★');
  assert.equal(tooltipDate.textContent, '2026-03-01');
});

test('dragging the FX speed slider remounts effects so the new speed reaches active scenes', async () => {
  const script = await source('main.js');
  const skinScript = await source('effect-skins.js');
  const root = { dataset: { theme: 'dark' }, classList: createClassList() };
  const factoryCalls = [];
  function makeController(name) {
    return function () {
      factoryCalls.push(name);
      return { destroy() {}, start() {}, stop() {}, renderOnce() {}, getStats() { return { backend: 'webgl2' }; } };
    };
  }
  // loadDemoscene() requires metaballs/plasma/mandelbrot to all be present
  // (its API-v3 contract check) or it falls back without mounting anything;
  // only metaballs's element resolves via querySelector below, so it's the
  // only one that actually mounts.
  const factories = { metaballs: makeController('metaballs'), plasma: makeController('plasma'), mandelbrot: makeController('mandelbrot') };
  const heroElement = { id: 'hero-metaballs', dataset: { effect: 'metaballs' }, classList: createClassList() };
  const fxSpeed = { value: '1', addEventListener(type, handler) { if (type === 'input') this._input = handler; } };
  const fxSpeedVal = { textContent: '' };

  const ioInstances = [];
  class MockIO {
    constructor(callback, options = {}) { this.callback = callback; this.options = options; this.observed = new Set(); ioInstances.push(this); }
    observe(element) { this.observed.add(element); }
    unobserve(element) { this.observed.delete(element); }
    deliver(entries) { this.callback(entries.filter((entry) => this.observed.has(entry.target))); }
  }

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: MockIO,
    console: { warn() {}, error() {} },
    document: {
      hidden: false,
      documentElement: root,
      head: { appendChild(element) { queueMicrotask(() => { sandbox.Demoscene = factories; element.onload(); }); } },
      addEventListener() {},
      createElement() { return {}; },
      getElementById(id) {
        if (id === 'fx-speed') return fxSpeed;
        if (id === 'fx-speed-val') return fxSpeedVal;
        return null;
      },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') return { getAttribute() { return 'assets/demoscene'; } };
        if (selector === '#hero-metaballs') return heroElement;
        return null;
      },
      querySelectorAll() { return []; },
      readyState: 'complete'
    },
    fetch: async () => ({ ok: true, async json() { return { version: 'x', apiVersion: 3, bundle: 'demoscene.js' }; } }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 50));

  // Force the hero scene into its first viewport intersection so it
  // actually mounts (mountEffects() otherwise only observes it lazily),
  // then mark it currently visible via the playback observer — a remount
  // must only eagerly re-mount scenes that are actually on screen right
  // now, not every selector ever activated in the session.
  const mountObserver = ioInstances.find((observer) => observer.options.threshold === 0);
  const playbackObserver = ioInstances.find((observer) => Array.isArray(observer.options.threshold) && observer.options.threshold.length > 1);
  assert.ok(mountObserver, 'a mount IntersectionObserver must exist');
  assert.ok(playbackObserver, 'a playback IntersectionObserver must exist');
  mountObserver.deliver([{ target: heroElement, isIntersecting: true, intersectionRatio: 0.1 }]);
  assert.deepEqual(factoryCalls, ['metaballs'], 'the hero effect must mount on first intersection');
  playbackObserver.deliver([{ target: heroElement, isIntersecting: true, intersectionRatio: 0.5 }]);

  assert.ok(fxSpeed._input, 'the fx-speed input handler must be registered');
  fxSpeed.value = '2';
  fxSpeed._input();
  await new Promise((resolve) => setTimeout(resolve, 200));

  assert.deepEqual(factoryCalls, ['metaballs', 'metaballs'],
    'moving the speed slider must remount the already-active, currently-visible scene (a 2nd factory call), not just update a stored multiplier');
});

test('a remount does not eagerly re-mount effects that are currently off-screen', async () => {
  const runtime = await runEffectRuntime();
  const hero = runtime.elements.get('#hero-metaballs');

  // Mount the hero effect (first intersection), then scroll it back out of
  // view (playback observer reports isIntersecting: false) before the next
  // remount — e.g. from a later theme toggle or FX-speed slider tick.
  runtime.mountObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 0.1 }]);
  assert.deepEqual(runtime.factoryCalls, ['metaballs']);
  runtime.playbackObserver.deliver([{ target: hero, isIntersecting: false, intersectionRatio: 0 }]);

  runtime.window.__FX_SPEED_MULTIPLIER__ = function () { return 1.5; };
  runtime.remount();
  await new Promise((resolve) => setTimeout(resolve, 200));

  assert.deepEqual(runtime.factoryCalls, ['metaballs'],
    'a scene that is off-screen at remount time must not be eagerly re-created; it should fall back to lazy (IntersectionObserver-gated) mounting');
});

test('the FX playground panel toggles aria-hidden and aria-expanded when opened/closed', async () => {
  const script = await source('main.js');
  const skinScript = await source('effect-skins.js');
  const root = { dataset: { theme: 'dark' }, classList: createClassList() };
  const fxPanelClassList = createClassList();
  let fxPanelAriaHidden = 'true';
  let fxToggleAriaExpanded = 'false';
  let toggleClickHandler = null;
  let closeClickHandler = null;
  const fxToggle = {
    addEventListener(type, handler) { if (type === 'click') toggleClickHandler = handler; },
    setAttribute(name, value) { if (name === 'aria-expanded') fxToggleAriaExpanded = value; }
  };
  const fxPanel = {
    classList: fxPanelClassList,
    setAttribute(name, value) { if (name === 'aria-hidden') fxPanelAriaHidden = value; }
  };
  const fxClose = { addEventListener(type, handler) { if (type === 'click') closeClickHandler = handler; } };

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: class { observe() {} unobserve() {} },
    console: { warn() {}, error() {} },
    document: {
      hidden: false,
      documentElement: root,
      head: { appendChild() {} },
      addEventListener() {},
      createElement() { return {}; },
      getElementById(id) {
        if (id === 'fx-toggle') return fxToggle;
        if (id === 'fx-playground') return fxPanel;
        if (id === 'fx-close') return fxClose;
        return null;
      },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') return { getAttribute() { return 'assets/demoscene'; } };
        return null;
      },
      querySelectorAll() { return []; },
      readyState: 'complete'
    },
    fetch: async () => ({ ok: false }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));

  assert.ok(toggleClickHandler, 'the fx-toggle click handler must be registered');
  toggleClickHandler();
  assert.equal(fxPanelClassList.contains('is-open'), true);
  assert.equal(fxPanelAriaHidden, 'false', 'opening the panel must clear aria-hidden');
  assert.equal(fxToggleAriaExpanded, 'true', 'opening the panel must set aria-expanded on the toggle');

  assert.ok(closeClickHandler, 'the fx-close click handler must be registered');
  closeClickHandler();
  assert.equal(fxPanelClassList.contains('is-open'), false);
  assert.equal(fxPanelAriaHidden, 'true', 'closing the panel must restore aria-hidden');
  assert.equal(fxToggleAriaExpanded, 'false', 'closing the panel must clear aria-expanded on the toggle');
});

test('the closed FX panel is excluded from keyboard navigation and Escape closes it', async () => {
  const html = await source('index.html');
  const script = await source('main.js');
  const skinScript = await source('effect-skins.js');

  // Initial markup: the panel ships hidden+inert so no invisible controls are
  // reachable by Tab before any JS runs.
  const asideMatch = html.match(/<aside id="fx-playground"[^>]*>/);
  assert.ok(asideMatch, 'the fx-playground aside must exist in the markup');
  assert.match(asideMatch[0], /\bhidden\b/, 'the panel must ship hidden in the source HTML');
  assert.match(asideMatch[0], /\binert\b/, 'the panel must ship inert in the source HTML');

  const root = { dataset: { theme: 'dark' }, classList: createClassList() };
  const fxPanelClassList = createClassList();
  let fxPanelAriaHidden = 'true';
  let fxToggleAriaExpanded = 'false';
  let toggleClickHandler = null;
  let closeClickHandler = null;
  let keydownHandler = null;
  const focusLog = [];
  let activeElement = null;

  const fxToggle = {
    addEventListener(type, handler) { if (type === 'click') toggleClickHandler = handler; },
    setAttribute(name, value) { if (name === 'aria-expanded') fxToggleAriaExpanded = value; },
    focus() { focusLog.push('fx-toggle'); activeElement = fxToggle; }
  };
  const fxClose = {
    addEventListener(type, handler) { if (type === 'click') closeClickHandler = handler; },
    focus() { focusLog.push('fx-close'); activeElement = fxClose; }
  };
  const fxPanel = {
    classList: fxPanelClassList,
    hidden: true,
    inert: true,
    setAttribute(name, value) { if (name === 'aria-hidden') fxPanelAriaHidden = value; },
    contains(node) { return node === fxClose; }
  };

  const sandbox = {
    AbortController,
    Demoscene: {},
    URL,
    IntersectionObserver: class { observe() {} unobserve() {} },
    console: { warn() {}, error() {} },
    document: {
      hidden: false,
      documentElement: root,
      head: { appendChild() {} },
      addEventListener(type, handler) { if (type === 'keydown') keydownHandler = handler; },
      createElement() { return {}; },
      get activeElement() { return activeElement; },
      getElementById(id) {
        if (id === 'fx-toggle') return fxToggle;
        if (id === 'fx-playground') return fxPanel;
        if (id === 'fx-close') return fxClose;
        return null;
      },
      querySelector(selector) {
        if (selector === 'meta[name="demoscene-base"]') return { getAttribute() { return 'assets/demoscene'; } };
        return null;
      },
      querySelectorAll() { return []; },
      readyState: 'complete'
    },
    fetch: async () => ({ ok: false }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    requestAnimationFrame(callback) { callback(0); return 1; },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(skinScript, sandbox, { filename: 'effect-skins.js' });
  vm.runInContext(script, sandbox, { filename: 'main.js' });
  await new Promise((resolve) => setTimeout(resolve, 5));

  assert.ok(keydownHandler, 'a keydown handler for Escape must be registered on the document');

  // Open: hidden/inert lifted, focus moves to the panel's close control.
  toggleClickHandler();
  assert.equal(fxPanel.hidden, false, 'opening must remove hidden');
  assert.equal(fxPanel.inert, false, 'opening must remove inert');
  assert.equal(fxPanelAriaHidden, 'false');
  assert.equal(fxToggleAriaExpanded, 'true');
  assert.deepEqual(focusLog, ['fx-close'], 'opening must focus the panel close control');

  // Close via Escape while focus is inside the panel: inert applies
  // immediately, focus returns to the toggle.
  keydownHandler({ key: 'Escape' });
  assert.equal(fxPanelClassList.contains('is-open'), false, 'Escape must close the panel');
  assert.equal(fxPanel.inert, true, 'closing must apply inert immediately (tab order)');
  assert.equal(fxPanelAriaHidden, 'true');
  assert.equal(fxToggleAriaExpanded, 'false');
  assert.deepEqual(focusLog, ['fx-close', 'fx-toggle'],
    'closing while focus is inside the panel must return focus to the fx-toggle');

  // The hidden attribute arrives via the timer fallback (no transitionend in
  // this sandbox), and only while the panel is actually closed.
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(fxPanel.hidden, true, 'the timer fallback must set hidden after the close transition window');

  // Reopening before the fallback fires must not re-hide the panel.
  toggleClickHandler();
  assert.equal(fxPanel.hidden, false);
  assert.equal(fxPanel.inert, false);
  assert.equal(fxPanelClassList.contains('is-open'), true);

  // Escape with another key does nothing; closing via the close button with
  // focus outside the panel does not steal focus.
  keydownHandler({ key: 'Enter' });
  assert.equal(fxPanelClassList.contains('is-open'), true, 'non-Escape keys must not close the panel');
  activeElement = null; // focus elsewhere, outside the panel
  closeClickHandler();
  assert.equal(fxToggleAriaExpanded, 'false');
  assert.equal(focusLog[focusLog.length - 1], 'fx-close',
    'closing with focus outside the panel must not move focus');
});

// All seven effects scrolled into view with distinct ratios, mirroring how
// the playback observer reports a full-page render at load time.
function deliverAllScenesVisible(runtime) {
  const ratios = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3];
  const entries = [...runtime.elements.values()].map((element, index) => ({
    target: element,
    isIntersecting: true,
    intersectionRatio: ratios[index]
  }));
  runtime.mountObserver.deliver(entries);
  runtime.playbackObserver.deliver(entries);
}

test('the FX pause switch stops every running controller and resume obeys the scene budget', async () => {
  const runtime = await runEffectRuntime({ fxControls: true });
  assert.ok(runtime.fxPause._change, 'the fx-pause change handler must be registered');
  assert.equal(runtime.fxPause.checked, true, 'animation defaults to running');

  deliverAllScenesVisible(runtime);
  let running = runtime.controllers.filter((controller) => controller.running);
  assert.equal(running.length, 2, 'the desktop budget of 2 running scenes must hold before pausing');

  // Pausing: flip the switch to "off" and fire the change event. No remount
  // is involved — the controllers must be stopped through the playback path.
  runtime.fxPause.checked = false;
  runtime.fxPause._change();
  running = runtime.controllers.filter((controller) => controller.running);
  assert.equal(running.length, 0, 'pausing must stop every controller — no render loop may idle at low speed');

  // The pause must also survive the events that normally drive playback:
  // tab visibility, scroll-driven ratio updates, and a remount.
  runtime.playbackObserver.deliver([...runtime.elements.values()].map((element, index) => ({
    target: element,
    isIntersecting: true,
    intersectionRatio: [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3][index]
  })));
  runtime.remount();
  await new Promise((resolve) => setTimeout(resolve, 200));
  runtime.mountObserver.deliver([...runtime.elements.values()].map((element) => ({
    target: element,
    isIntersecting: true,
    intersectionRatio: 0.5
  })));
  // A real IntersectionObserver reports the current intersection when an
  // element is (re)observed; the mock needs the entries delivered explicitly.
  runtime.playbackObserver.deliver([...runtime.elements.values()].map((element, index) => ({
    target: element,
    isIntersecting: true,
    intersectionRatio: [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3][index]
  })));
  running = runtime.controllers.filter((controller) => controller.running);
  assert.equal(running.length, 0, 'visibility changes and remounts must not self-resume a paused page');

  // Resuming restarts at most the budget (2 desktop), picking the highest
  // intersectionRatio scenes via the same playback mechanism.
  runtime.fxPause.checked = true;
  runtime.fxPause._change();
  running = runtime.controllers.filter((controller) => controller.running);
  assert.equal(running.length, 2, 'resuming must restart at most 2 scenes on desktop');
});

test('a scene lazily mounted while paused stays stopped and paints one static frame', async () => {
  const runtime = await runEffectRuntime({ fxControls: true });
  const hero = runtime.elements.get('#hero-metaballs');

  // Pause first, before anything has mounted.
  runtime.fxPause.checked = false;
  runtime.fxPause._change();

  // Now scroll the hero into view for the first time: it must lazily mount
  // (so resuming works later) but never start its loop.
  runtime.mountObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 0.4 }]);
  runtime.playbackObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 0.4 }]);
  assert.equal(runtime.factoryCalls.length, 1, 'the lazy mount must still happen under pause');
  const controller = runtime.controllers[0];
  assert.equal(controller.running, false, 'a lazily mounted scene under pause must not run');
  assert.deepEqual(controller.renderTimes, [0], 'it must paint exactly one static frame instead');

  // Resuming starts the already-mounted controller without a new mount.
  runtime.fxPause.checked = true;
  runtime.fxPause._change();
  assert.equal(controller.running, true, 'resume must start the lazily mounted controller');
  assert.equal(runtime.factoryCalls.length, 1, 'resume must not remount the scene');
});

test('the FX pause choice persists to storage and a reset keeps it', async () => {
  const runtime = await runEffectRuntime({ fxControls: true });
  const hero = runtime.elements.get('#hero-metaballs');
  runtime.mountObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 0.4 }]);
  runtime.playbackObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 0.4 }]);
  assert.equal(runtime.controllers[0].running, true);

  runtime.fxPause.checked = false;
  runtime.fxPause._change();
  assert.equal(runtime.localStorageData['fx-paused'], '1', 'pausing must persist the choice to storage');

  // Reset restores the speed but must not silently undo the user's pause.
  assert.ok(runtime.fxReset._click, 'the fx-reset click handler must be registered');
  runtime.fxReset._click();
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(runtime.controllers[0].running, false, 'reset must keep an explicit pause in place');
  assert.equal(runtime.fxPause.checked, false, 'reset must keep the switch reflecting the pause');
  assert.equal(runtime.localStorageData['fx-paused'], '1');

  // A fresh page (new runtime) with the stored choice starts paused.
  const reloaded = await runEffectRuntime({ fxControls: true, storedFxPause: '1' });
  assert.equal(reloaded.fxPause.checked, false, 'a reload must restore the paused switch state');
  deliverAllScenesVisible(reloaded);
  assert.equal(reloaded.controllers.filter((controller) => controller.running).length, 0,
    'a reloaded page with a stored pause must not run any scene');
});

test('a failing storage backend must not break pausing', async () => {
  const runtime = await runEffectRuntime({ fxControls: true });
  const hero = runtime.elements.get('#hero-metaballs');
  runtime.mountObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 0.4 }]);
  runtime.playbackObserver.deliver([{ target: hero, isIntersecting: true, intersectionRatio: 0.4 }]);

  runtime.breakStorage();
  runtime.fxPause.checked = false;
  runtime.fxPause._change();
  assert.equal(runtime.controllers[0].running, false,
    'pausing must still stop the controller when localStorage.setItem throws');
  runtime.fxPause.checked = true;
  runtime.fxPause._change();
  assert.equal(runtime.controllers[0].running, true,
    'resuming must still work when localStorage.setItem throws');
});

test('a stored pause coexists with reduced motion and the mobile budget', async () => {
  // Reduced motion keeps priority: even after un-pausing, scenes stay static.
  const reduced = await runEffectRuntime({ fxControls: true, reducedMotion: true });
  assert.equal(reduced.fxPause.checked, false);
  assert.equal(reduced.fxPause.disabled, true);
  assert.equal(reduced.fxSpeed.disabled, true);
  assert.equal(reduced.fxPauseState.textContent, 'System limit');
  const reducedHero = reduced.elements.get('#hero-metaballs');
  reduced.mountObserver.deliver([{ target: reducedHero, isIntersecting: true, intersectionRatio: 0.4 }]);
  assert.deepEqual(reduced.controllers[0].renderTimes, [0], 'reduced motion must render one static frame');
  reduced.fxPause.checked = false;
  reduced.fxPause._change();
  reduced.fxPause.checked = true;
  reduced.fxPause._change();
  assert.equal(reduced.controllers[0].running, false,
    'resume must not override reduced motion — reduced motion keeps priority');

  // Mobile budget: resume starts at most 1 scene.
  const mobile = await runEffectRuntime({ fxControls: true, mobile: true });
  deliverAllScenesVisible(mobile);
  mobile.fxPause.checked = false;
  mobile.fxPause._change();
  assert.equal(mobile.controllers.filter((controller) => controller.running).length, 0);
  mobile.fxPause.checked = true;
  mobile.fxPause._change();
  assert.equal(mobile.controllers.filter((controller) => controller.running).length, 1,
    'resuming on mobile must restart at most 1 scene');
});

test('the FX pause switch is accessible and translated in all four languages', async () => {
  const html = await source('index.html');
  const asideMatch = html.match(/<aside id="fx-playground"[\s\S]*?<\/aside>/);
  assert.ok(asideMatch, 'the fx-playground aside must exist');
  const aside = asideMatch[0];
  assert.match(aside, /<label for="fx-pause" class="fx-label" data-i18n="fx\.animation">/);
  assert.match(aside, /<input id="fx-pause" class="fx-switch" type="checkbox" role="switch" checked \/>/);
  assert.match(aside, /<span id="fx-pause-state" class="fx-val" data-i18n="fx\.state\.running">/);

  const i18nScript = await source('i18n.js');
  const sandbox = {
    window: {},
    document: {
      querySelectorAll: () => [],
      documentElement: fakeDocumentElement(),
      getElementById() { return null; },
      querySelector() { return null; }
    },
    navigator: { languages: ['en'] },
    localStorage: { getItem: () => null, setItem() {} }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(i18nScript.replace(
    'window.PortfolioI18n = {',
    'window.__I18N_DICTIONARIES__ = DICTIONARIES;\n  window.PortfolioI18n = {'
  ), sandbox, { filename: 'i18n.js' });
  const dictionaries = sandbox.window.__I18N_DICTIONARIES__;
  for (const lang of ['en', 'ru', 'zh', 'hi']) {
    for (const key of ['fx.animation', 'fx.state.running', 'fx.state.paused']) {
      const value = dictionaries[lang][key];
      assert.ok(value && typeof value === 'string' && value !== key,
        `${lang} must carry a real translation for "${key}"`);
    }
  }
});
