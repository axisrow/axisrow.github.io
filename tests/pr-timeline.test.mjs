import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = (filename) => readFile(new URL('../' + filename, import.meta.url), 'utf8');
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

// The dataset counted once more, day by day, independently of the generator.
// Asia/Shanghai is UTC+8 all year; the night interval is 02:00–08:00 there.
async function recount() {
  const dataset = JSON.parse(await source('profile/data/pr-stats.json'));
  const allowed = [dataset.scope.own, dataset.scope.upstream];
  const seen = new Set();
  const merges = [];
  for (const [scope, repo, number, , at, state] of dataset.pulls) {
    const key = dataset.repos[repo].toLowerCase() + '#' + number;
    if (state !== 'm' || !allowed[scope].includes(repo) || seen.has(key)) continue;
    seen.add(key);
    const local = new Date(Date.parse(at) + 8 * 3600000);
    merges.push({ day: iso(local), night: local.getUTCHours() >= 2 && local.getUTCHours() < 8, up: scope === 1 });
  }
  const start = merges.map((merge) => merge.day).sort()[0];
  const end = iso(Date.parse(dataset.generated_at) + 8 * 3600000);
  const days = (Date.parse(end) - Date.parse(start)) / DAY + 1;
  const dates = Array.from({ length: days }, (_, index) => iso(Date.parse(start) + index * DAY));
  const series = (keep) => dates.map((day) => merges.filter((merge) => merge.day === day && keep(merge)).length);
  const total = series(() => true), night = series((merge) => merge.night), up = series((merge) => merge.up);
  // What the page has to say about the days `first`..`first + length - 1`.
  function span(first, length) {
    const sum = (values) => values.slice(first, first + length).reduce((a, b) => a + b, 0);
    const merged = sum(total), nights = sum(night);
    return {
      dates: dates[first] + ' – ' + dates[first + length - 1],
      merged, up: sum(up), quiet: total.slice(first, first + length).filter((value) => !value).length,
      day: merged - nights, night: nights
    };
  }
  return { dates, days, total, night, up, span };
}

async function starsSection() {
  const html = await source('index.html');
  const start = html.indexOf('<section id="stars"');
  return html.slice(start, html.indexOf('</section>', start) + '</section>'.length);
}

// ---- Just enough of a DOM to run main.js and i18n.js on the section that ships ----

class Element {
  constructor(tagName, attrs = {}) {
    Object.assign(this, { tagName, attrs, children: [], parentNode: null, handlers: {}, style: {}, left: 0 });
  }
  getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  get hidden() { return 'hidden' in this.attrs; }
  set hidden(on) { if (on) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get tabIndex() { return Number(this.attrs.tabindex ?? 0); }
  set tabIndex(value) { this.attrs.tabindex = String(value); }
  get value() { return this.attrs.value; }
  set value(value) { this.attrs.value = String(value); }
  get dataset() {
    return Object.fromEntries(Object.entries(this.attrs).filter(([name]) => name.startsWith('data-'))
      .map(([name, value]) => [name.slice(5).replace(/-(\w)/g, (_, letter) => letter.toUpperCase()), value]));
  }
  get classList() {
    const names = () => new Set((this.attrs.class || '').split(/\s+/).filter(Boolean));
    const toggle = (name, on = !names().has(name)) => {
      const next = names();
      if (on) next.add(name); else next.delete(name);
      this.attrs.class = [...next].join(' ');
    };
    return { contains: (name) => names().has(name), add: (name) => toggle(name, true), remove: (name) => toggle(name, false), toggle };
  }
  get textContent() { return this.children.map((child) => (typeof child === 'string' ? child : child.textContent)).join(''); }
  set textContent(text) { this.children = [String(text)]; }
  get lastChild() { return this.children[this.children.length - 1]; }
  insertBefore(element, reference) {
    element.parentNode = this;
    this.children.splice(this.children.indexOf(reference), 0, element);
  }
  removeChild(element) { this.children.splice(this.children.indexOf(element), 1); element.parentNode = null; }
  matches(compound) {
    return [...compound.matchAll(/([a-z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)].every(([, tag, id, name, attr, value]) => (
      tag ? this.tagName === tag : id ? this.attrs.id === id : name ? this.classList.contains(name)
        : attr in this.attrs && (value === undefined || this.attrs[attr] === value)));
  }
  querySelectorAll(selector) {
    const chains = selector.split(',').map((part) => part.trim().split(/\s+/));
    const found = [];
    (function walk(element) {
      for (const child of element.children) {
        if (typeof child === 'string') continue;
        if (chains.some((chain) => {
          const rest = chain.slice(0, -1);
          for (let up = child.parentNode; up && rest.length; up = up.parentNode) if (up.matches(rest[rest.length - 1])) rest.pop();
          return child.matches(chain[chain.length - 1]) && !rest.length;
        })) found.push(child);
        walk(child);
      }
    })(this);
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(type, handler) { (this.handlers[type] ||= []).push(handler); }
  fire(type, details = {}) {
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...details };
    for (let element = this; element; element = element.parentNode) (element.handlers[type] || []).forEach((handler) => handler(event));
    return event;
  }
  focus() {
    const before = Element.document.activeElement;
    if (before === this) return;
    Element.document.activeElement = this;
    if (before) (before.handlers.blur || []).forEach((handler) => handler({}));
    (this.handlers.focus || []).forEach((handler) => handler({}));
  }
  setPointerCapture() {}
  scrollIntoView() { Element.document.shown = this.attrs.id; }
  // Layout: one width for everything on screen, nothing in a hidden tab. The
  // scroller scrolls over the length main.js gives its track.
  get clientWidth() {
    for (let element = this; element; element = element.parentNode) if (element.hidden) return 0;
    return Element.document.width;
  }
  get scrollWidth() { return Math.max(this.clientWidth, Math.round(parseFloat(this.querySelector('.pr-track')?.style.width) || 0)); }
  get scrollLeft() { return this.left; }
  set scrollLeft(value) { this.left = Math.max(0, Math.min(this.scrollWidth - this.clientWidth, value)); }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth }; }
  get viewBox() { return { baseVal: { width: Number(this.attrs.viewBox.split(' ')[2]) } }; }
}

function parse(markup) {
  const root = new Element('body');
  let open = root;
  for (const [, closing, tag, attrs, alone, text] of markup.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:\s+[\w-]+(?:=(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|([^<]+)/gi)) {
    if (text !== undefined) { open.children.push(text); continue; }
    if (closing) { assert.equal(open.tagName, tag, 'the section must be well-formed'); open = open.parentNode; continue; }
    const element = new Element(tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)(?:="([^"]*)"|='([^']*)')?/g)].map(([, name, a, b]) => [name, a ?? b ?? ''])));
    element.parentNode = open;
    open.children.push(element);
    if (!alone) open = element;
  }
  assert.equal(open, root, 'the section must be well-formed');
  return root;
}

// The page around the section, with the timeline tab open unless told otherwise.
async function openTimeline({ width = 351, translations = true, resizeObserver = true, hash = '', tab = 'pr-timeline-tab' } = {}) {
  const body = parse(await starsSection());
  const root = Object.assign(new Element('html', { 'data-theme': 'dark' }), { scrollTop: 0, scrollHeight: 800, clientHeight: 800 });
  // main.js and i18n.js keep the theme and the language here, as plain values.
  Object.defineProperty(root, 'dataset', { value: { theme: 'dark', lang: 'en' } });
  const pageEvents = {};
  let resting = null; // the debounced screen-reader status
  const document = {
    width, hidden: false, activeElement: null, documentElement: root, body, head: { appendChild() {} }, readyState: 'complete',
    addEventListener() {},
    createElement: (tag) => new Element(tag),
    createElementNS: (namespace, tag) => new Element(tag),
    getElementById: (id) => body.querySelector('#' + id),
    querySelector: (selector) => (selector.startsWith('meta') ? null : body.querySelector(selector)),
    querySelectorAll: (selector) => body.querySelectorAll(selector)
  };
  Element.document = document;
  const sandbox = {
    AbortController, URL, Demoscene: {}, document,
    IntersectionObserver: class { observe() {} unobserve() {} },
    console: { warn() {}, error() {} },
    fetch: async () => ({ ok: false }),
    location: { href: 'http://localhost/', protocol: 'http:', hash },
    localStorage: { getItem: () => null, setItem() {} },
    navigator: { languages: ['en'] },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame(callback) { callback(0); return 1; },
    scrollBy() {},
    addEventListener(type, handler) { (pageEvents[type] ||= []).push(handler); },
    removeEventListener() {},
    setTimeout: (callback, delay) => (delay === 500 ? (resting = callback) : setTimeout(callback, delay)),
    clearTimeout: (timer) => (timer === resting ? (resting = null) : clearTimeout(timer))
  };
  if (resizeObserver) sandbox.ResizeObserver = class { constructor(callback) { this.callback = callback; } observe(element) { element.resized = this.callback; } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of ['effect-skins.js', ...(translations ? ['i18n.js'] : []), 'main.js']) vm.runInContext(await source(file), sandbox, { filename: file });
  await new Promise((resolve) => setTimeout(resolve, 5));

  const $ = (selector) => body.querySelector(selector);
  const vars = (selector) => JSON.parse($(selector).getAttribute('data-i18n-vars'));
  if (tab) $('#' + tab).fire('click');
  const page = {
    $, vars, document, sandbox,
    all: (selector) => body.querySelectorAll(selector),
    scroller: $('.pr-scroll'),
    scrubber: $('.pr-scrubber'),
    preset: (index) => body.querySelectorAll('.pr-range [data-days]')[index],
    zoom: (factor) => $('[data-zoom="' + factor + '"]'),
    // Where the plot is, read from the drawing: the left margin grows with the
    // digits of the busiest day, and the daily sync may bring a busier one.
    plot() {
      const area = $('.pr-stage .stars-hit-area');
      const left = Number(area.getAttribute('x')), width = Number(area.getAttribute('width'));
      assert.equal(left + width, document.width - 10, 'the plot ends 10px before the right edge');
      return { left, width };
    },
    // What the readouts say, from the same attributes a translation reads.
    said() {
      const { merged, up, quiet } = vars('.pr-window span');
      const numbers = { merged, up, quiet, day: vars('.pr-legend .pr-tone-day span').n, night: vars('.pr-legend .pr-tone-night span').n };
      return { dates: $('.pr-window strong').textContent, ...Object.fromEntries(Object.entries(numbers).map(([name, value]) => [name, Number(value)])) };
    },
    swipeTo(left) { page.scroller.scrollLeft = left; page.scroller.fire('scroll'); },
    rest() { if (resting) resting(); return $('#pr-timeline [role="status"]').textContent; },
    navigate(to) { sandbox.location.hash = to; pageEvents.hashchange.forEach((handler) => handler({})); }
  };
  return page;
}

test('the daily timeline counts every public merge once, on its UTC+8 date, with zeros for quiet days', async () => {
  const facts = await recount();
  const page = parse(await starsSection());
  const read = (name) => page.querySelector('.pr-scroll').getAttribute('data-' + name);
  assert.equal(read('start'), facts.dates[0]);
  assert.deepEqual(read('total').split(' ').map(Number), facts.total);
  assert.deepEqual(read('night').split(' ').map(Number), facts.night);
  assert.deepEqual(read('upstream').split(' ').map(Number), facts.up);
  assert.ok(facts.total.includes(0), 'the committed year has quiet days, and they are part of the series');

  // Beside the chart: the total with its own/upstream split, and the early days against the recent ones.
  const everything = facts.span(0, facts.days);
  const copy = page.querySelector('#pr-timeline-copy');
  assert.equal(copy.querySelector('.stars-current strong').textContent, String(everything.merged));
  assert.deepEqual(JSON.parse(copy.querySelector('[data-i18n="pr.split"]').getAttribute('data-i18n-vars')),
    { own: String(everything.merged - everything.up), up: String(everything.up) });
  assert.deepEqual(copy.querySelectorAll('.pr-edges dd').map((value) => Number(value.textContent)),
    [facts.span(0, 90).merged, facts.span(facts.days - 90, 90).merged]);

  // The table behind the chart: one row per calendar month, then the same total.
  const rows = page.querySelectorAll('#pr-timeline tbody tr').map((row) => ({
    month: row.querySelector('th').textContent, cells: row.querySelectorAll('td').map((cell) => Number(cell.textContent))
  }));
  const cells = ({ merged, night, up, quiet }) => [merged, night, up, quiet];
  const months = [...new Set(facts.dates.map((date) => date.slice(0, 7)))];
  assert.deepEqual(rows.slice(0, -1), months.map((month) => ({
    month, cells: cells(facts.span(facts.dates.findIndex((date) => date.startsWith(month)), facts.dates.filter((date) => date.startsWith(month)).length))
  })));
  assert.deepEqual(rows[rows.length - 1].cells, cells(everything));
});

test('without JavaScript both charts are readable and no dead control shows', async () => {
  const page = parse(await starsSection());
  for (const id of ['stars-copy', 'pr-timeline-copy', 'stars-view', 'pr-timeline']) assert.equal(page.querySelector('#' + id).hidden, false, id);
  for (const control of ['.chart-tabs', '.pr-range', '.pr-zoom', '.pr-scrubber']) assert.equal(page.querySelector(control).hidden, true, control);
  assert.equal(page.querySelectorAll('.pr-stage .pr-bars').length, 2, 'the generator draws day and night');

  // Names and relations assistive technology depends on.
  for (const tab of page.querySelectorAll('[role="tab"]')) {
    const [view, copy] = tab.getAttribute('aria-controls').split(' ').map((id) => page.querySelector('#' + id));
    assert.equal(view.getAttribute('role'), 'tabpanel');
    assert.equal(view.getAttribute('aria-labelledby'), tab.getAttribute('id'));
    assert.ok(copy, 'the copy beside the chart changes with it');
  }
  const scroller = page.querySelector('.pr-scroll');
  assert.deepEqual([scroller.getAttribute('tabindex'), scroller.getAttribute('role')], ['0', 'group'], 'the scroll area is reachable from the keyboard');
  for (const control of [scroller, ...page.querySelectorAll('[data-zoom]'), page.querySelector('.pr-scrubber'), page.querySelector('.pr-range')]) {
    assert.match(control.getAttribute('data-i18n-attr'), /^aria-label:/, 'every control has a translated name');
  }
  // A 0.01ms transition of the reduced-motion rule would hide the new track length from the scroll that follows it.
  assert.match(await source('styles.css'), /\.pr-track,\s*\.pr-stage\s*\{[^}]*transition-property:\s*none/);
});

test('periods, sideways scrolling and zoom show exactly the days they stand for', async () => {
  const facts = await recount();
  for (const width of [351, 681]) {
    const page = await openTimeline({ width });
    const plot = page.plot().width;
    assert.deepEqual(page.said(), facts.span(0, facts.days));
    assert.equal(page.scroller.scrollWidth, width, 'the whole series needs no scrolling');

    for (const [index, first, length] of [[1, 0, 90], [2, facts.days - 90, 90], [3, facts.days - 30, 30], [0, 0, facts.days]]) {
      page.preset(index).fire('click');
      assert.deepEqual(page.said(), facts.span(first, length));
      assert.deepEqual(page.all('.pr-range [aria-pressed="true"]'), [page.preset(index)]);
      // The scroll position is the first day of the window: the scrollbar tells the truth.
      assert.ok(Math.abs(page.scroller.scrollLeft - first * plot / length) <= 0.5);
    }

    // Scrolling 100 days back from the latest 30, then to both ends.
    page.preset(3).fire('click');
    const perDay = plot / 30;
    page.swipeTo((facts.days - 130) * perDay);
    assert.deepEqual(page.said(), facts.span(facts.days - 130, 30));
    assert.equal(page.all('.pr-range [aria-pressed="true"]').length, 0, 'no preset claims a scrolled window');
    page.zoom('0.5').fire('click'); // the middle of the window stays in the middle
    assert.deepEqual(page.said(), facts.span(facts.days - 123, 15));
    page.zoom('2').fire('click');
    assert.deepEqual(page.said(), facts.span(facts.days - 130, 30));
    page.swipeTo(0);
    assert.deepEqual(page.said(), facts.span(0, 30));
    page.swipeTo(Infinity);
    assert.deepEqual(page.said(), facts.span(facts.days - 30, 30));

    // 14 days are the closest look, the whole series is the widest.
    page.zoom('2').fire('click');
    assert.deepEqual(page.said(), facts.span(facts.days - 60, 60));
    for (let i = 0; i < 4; i += 1) page.zoom('0.5').fire('click');
    assert.equal((Date.parse(page.said().dates.slice(13)) - Date.parse(page.said().dates.slice(0, 10))) / DAY + 1, 14);
    assert.deepEqual([page.zoom('0.5'), page.zoom('2')].map((button) => button.getAttribute('aria-disabled')), ['true', 'false']);
    for (let i = 0; i < 6; i += 1) page.zoom('2').fire('click');
    assert.deepEqual(page.said(), facts.span(0, facts.days));
    assert.equal(page.zoom('2').getAttribute('aria-disabled'), 'true');
  }
});

test('the drawn window has one column per merge day, inside the plot, with readable labels', async () => {
  const facts = await recount();
  const page = await openTimeline();
  const { left, width } = page.plot();
  for (const [index, first, length] of [[0, 0, facts.days], [1, 0, 90], [2, facts.days - 90, 90], [3, facts.days - 30, 30]]) {
    page.preset(index).fire('click');
    const days = facts.dates.map((_, day) => day).slice(first, first + length);
    const columns = (tone) => (page.$('.pr-stage .pr-bars.pr-tone-' + tone)?.getAttribute('d') || '').split('Z').filter(Boolean);
    assert.equal(columns('night').length, days.filter((day) => facts.night[day]).length);
    assert.equal(columns('day').length, days.filter((day) => facts.total[day] > facts.night[day]).length);
    for (const column of [...columns('night'), ...columns('day')]) {
      const x = Number(/^M([\d.]+) /.exec(column)[1]);
      assert.ok(x >= left && x <= left + width, 'a column must stay between the axis and the right margin');
      assert.doesNotMatch(column, /NaN|--/);
    }
    const labels = page.all('.pr-stage .stars-x-label');
    assert.ok(labels.length >= 3);
    assert.ok(labels.every((label) => Number(label.getAttribute('x')) >= left && Number(label.getAttribute('x')) < left + width));
    assert.equal(page.$('.pr-stage svg').getAttribute('viewBox'), '0 0 351 180', 'the chart keeps its size at every zoom');
  }
});

test('the wheel zooms with Ctrl only, two fingers zoom, and one finger is left to the browser', async () => {
  const facts = await recount();
  const page = await openTimeline();
  page.preset(3).fire('click');
  assert.equal(page.scroller.fire('wheel', { deltaY: 100, clientX: 180 }).defaultPrevented, false);
  assert.deepEqual(page.said(), facts.span(facts.days - 30, 30));
  assert.equal(page.scroller.fire('wheel', { deltaY: 30, clientX: 180, ctrlKey: true }).defaultPrevented, true);
  assert.notEqual(page.said().dates, facts.span(facts.days - 30, 30).dates);

  page.preset(3).fire('click');
  const touches = (...xs) => xs.map((clientX) => ({ clientX, clientY: 60 }));
  page.scroller.fire('touchstart', { touches: touches(180) });
  assert.equal(page.scroller.fire('touchmove', { touches: touches(120), cancelable: true }).defaultPrevented, false);
  assert.deepEqual(page.said(), facts.span(facts.days - 30, 30));
  // Fingers from 240px to 120px apart around the middle: twice the days.
  page.scroller.fire('touchstart', { touches: touches(63, 303) });
  assert.equal(page.scroller.fire('touchmove', { touches: touches(123, 243), cancelable: true }).defaultPrevented, true);
  page.scroller.fire('touchend', { touches: [] });
  assert.deepEqual(page.said(), facts.span(facts.days - 60, 60));

  // The end of the scroll range is the last day at every zoom: browsers round
  // that range to whole pixels, and far out a pixel is more than a day.
  page.preset(0).fire('click');
  page.scroller.fire('wheel', { deltaY: -30, clientX: 25, ctrlKey: true });
  for (let i = 0; i < 150; i += 1) {
    page.scroller.fire('wheel', { deltaY: 0.2, clientX: 25, ctrlKey: true });
    page.swipeTo(0);
    page.swipeTo(Infinity);
    assert.equal(page.said().dates.slice(13), facts.dates[facts.days - 1]);
  }
});

test('the keyboard moves the window, and the scrubber reads single days', async () => {
  const facts = await recount();
  const page = await openTimeline();
  const { scroller, scrubber } = page;
  page.preset(3).fire('click');
  for (const [key, first, length] of [['Home', 0, 30], ['End', facts.days - 30, 30], ['-', facts.days - 60, 60], ['Home', 0, 60]]) {
    assert.equal(scroller.fire('keydown', { key }).defaultPrevented, true, key);
    assert.deepEqual(page.said(), facts.span(first, length), key);
  }
  assert.equal(scroller.fire('keydown', { key: 'ArrowRight' }).defaultPrevented, false, 'arrows scroll natively');
  assert.equal(scroller.fire('keydown', { key: '-', ctrlKey: true }).defaultPrevented, false, 'browser zoom stays the browser’s');

  // Focus reads a day that is on screen; the next day outside the window comes in.
  assert.equal(scrubber.getAttribute('max'), String(facts.days - 1));
  const spoken = (day) => facts.dates[day] + ' · ' + facts.total[day] + ' · day ' + (facts.total[day] - facts.night[day]) +
    ' · night ' + facts.night[day] + ' · upstream ' + facts.up[day];
  const tooltip = page.$('.pr-plot .stars-tooltip');
  scrubber.focus();
  assert.equal(scrubber.value, '59');
  assert.deepEqual(page.said(), facts.span(0, 60));
  scrubber.value = '60';
  scrubber.fire('input');
  assert.deepEqual(page.said(), facts.span(1, 60));
  const busiest = facts.total.indexOf(Math.max(...facts.total));
  for (const day of [facts.total.indexOf(0), busiest, facts.days - 1]) { // a quiet day is read too, as 0
    scrubber.value = String(day);
    scrubber.fire('input');
    assert.equal(scrubber.getAttribute('aria-valuetext'), spoken(day));
    assert.equal(tooltip.querySelector('.stars-tooltip-value').textContent, String(facts.total[day]));
    assert.equal(tooltip.querySelector('.stars-tooltip-date').textContent, facts.dates[day]);
    assert.equal(tooltip.classList.contains('is-active'), true);
  }
  scrubber.fire('keydown', { key: 'Escape' });
  assert.equal(tooltip.classList.contains('is-active'), false);
});

test('a hovered or tapped day is the day under the pointer', async () => {
  const facts = await recount();
  const page = await openTimeline();
  page.preset(1).fire('click');
  const stage = page.$('.pr-stage');
  const date = () => page.$('.pr-plot .stars-tooltip-date').textContent;
  const { left, width } = page.plot();
  const over = (day) => left + (day + 0.5) * width / 90; // the middle of a day in this period
  for (const day of [0, 12, 89]) {
    stage.fire('pointermove', { pointerType: 'mouse', clientX: over(day) });
    assert.equal(date(), facts.dates[day]);
  }
  assert.equal(page.$('.pr-plot .stars-tooltip').classList.contains('is-left'), true, 'the box is on the side away from the day');
  stage.fire('pointerleave', { pointerType: 'mouse' });
  assert.equal(page.$('.pr-plot .stars-tooltip').classList.contains('is-active'), false);
  stage.fire('click', { clientX: over(3) });
  stage.fire('pointerleave', { pointerType: 'touch' });
  assert.equal(date(), facts.dates[3]);
  assert.equal(page.$('.pr-plot .stars-tooltip').classList.contains('is-active'), true, 'a tapped day stays');

  // A mouse drags the days along: to the right means earlier days.
  page.preset(2).fire('click');
  const position = page.scroller.scrollLeft;
  stage.fire('pointerdown', { pointerType: 'mouse', button: 0, clientX: 100, pointerId: 1 });
  stage.fire('pointermove', { pointerType: 'mouse', clientX: 190 });
  assert.equal(page.scroller.scrollLeft, position - 90);
  page.scroller.fire('scroll');
  assert.ok(page.said().dates < facts.span(facts.days - 90, 90).dates);
  stage.fire('pointerup', { pointerType: 'mouse' });
});

test('the tabs share the card: one chart with its own copy, from the mouse, the keyboard and a link', async () => {
  const facts = await recount();
  const page = await openTimeline({ tab: null });
  const [stars, prs] = page.all('[role="tab"]');
  const state = () => [stars, prs].map((tab) => [tab.getAttribute('aria-selected'), tab.tabIndex,
    ...tab.getAttribute('aria-controls').split(' ').map((id) => !page.$('#' + id).hidden)]);
  const open = ['true', 0, true, true], closed = ['false', -1, false, false];
  assert.equal(page.$('.chart-tabs').hidden, false);
  assert.deepEqual(state(), [open, closed], 'the star history comes first');

  prs.fire('click');
  assert.deepEqual(state(), [closed, open]);
  for (const control of ['.pr-range', '.pr-zoom', '.pr-scrubber']) assert.equal(page.$(control).hidden, false, control);
  page.preset(3).fire('click');
  prs.fire('keydown', { key: 'ArrowRight' }); // wraps around
  assert.deepEqual(state(), [open, closed]);
  assert.equal(page.document.activeElement, stars);
  stars.fire('keydown', { key: 'End' });
  assert.deepEqual(state(), [closed, open]);
  assert.deepEqual(page.said(), facts.span(facts.days - 30, 30), 'the window survives a visit to the other tab');

  page.navigate('#stars-view');
  assert.deepEqual(state(), [open, closed]);
  page.navigate('#pr-timeline');
  assert.deepEqual(state(), [closed, open]);
  assert.equal(page.document.shown, 'pr-timeline');
  assert.match(await source('index.html'), /<a class="pr-link" href="#pr-timeline"/, 'the counter links to the timeline');
  const linked = await openTimeline({ tab: null, hash: '#pr-timeline' });
  assert.equal(linked.$('#pr-timeline').hidden, false);
});

test('readouts are translated with the numbers of the window, and announced once it rests', async () => {
  const facts = await recount();
  const page = await openTimeline();
  const plain = await openTimeline({ translations: false }); // the English literals main.js falls back to
  for (const current of [page, plain]) {
    Element.document = current.document;
    current.preset(3).fire('click');
    current.scrubber.focus();
  }
  const texts = ({ all }) => all('.pr-window span, .pr-legend span, .pr-tooltip-split').map((element) => element.textContent);
  assert.deepEqual(texts(page), texts(plain), 'the fallback literals equal the English dictionary');

  const recent = facts.span(facts.days - 30, 30);
  Element.document = page.document;
  assert.equal(page.rest(), recent.dates + ' · ' + page.$('.pr-window span').textContent);
  const { translate, setLanguage } = page.sandbox.PortfolioI18n;
  for (const language of ['ru', 'zh', 'hi', 'en']) {
    setLanguage(language, false);
    // A line that starts with "216 · days without merges" would read as 216 days: numbers and dots stay with what they follow.
    for (const key of ['pr.windowTotals', 'pr.split']) assert.doesNotMatch(translate(language, key), / [{·]/, language + ' ' + key);
    const expected = translate(language, 'pr.windowTotals').replace('{merged}', recent.merged).replace('{up}', recent.up).replace('{quiet}', recent.quiet);
    assert.equal(page.$('.pr-window span').textContent, expected);
    assert.deepEqual(page.said(), recent, 'a language switch never moves the window');
    page.preset(0).fire('click');
    assert.ok(page.$('.pr-window span').textContent.includes(String(facts.span(0, facts.days).merged)));
    page.preset(3).fire('click');
    assert.equal(page.$('.pr-window span').textContent, expected);
  }
});

test('a browser without ResizeObserver keeps the drawn timeline and the tabs', async () => {
  const page = await openTimeline({ resizeObserver: false });
  assert.equal(page.$('#pr-timeline').hidden, false);
  assert.equal(page.$('#stars-view').hidden, true);
  for (const control of ['.pr-range', '.pr-zoom', '.pr-scrubber']) assert.equal(page.$(control).hidden, true, control);
  assert.equal(page.$('.pr-stage svg').getAttribute('viewBox'), '0 0 960 340');
  assert.equal(page.all('.pr-stage .pr-bars').length, 2);
});
