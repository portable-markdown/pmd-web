// <pmd-view>: shows a PMD file on a web page, as its pages and as its text.
//
//   <script type="module" src="pmd-view.js"></script>
//   <pmd-view src="report.pmd"></pmd-view>
//
// Attributes:
//   src    where the file is. Or call `load(text, name)` with its text.
//   panes  what is shown: "pages" (the default), "source", or "source pages".
//
// Each page is an SVG picture that the reference implementation draws, in an
// <img>, so nothing in a file runs as part of the page that shows it. Over
// the picture is the text of the page, set in the fonts of the file but not
// painted, so that it can be selected, searched and read aloud, and the
// links of the page.

import { open } from './pmd.js';

let serial = 0;

const css = `
:host {
  --field: var(--pmd-field, #1b4f8f);
  --ink: var(--pmd-ink, #0e2a4d);
  --mark: var(--pmd-mark, #ffe56b);
  --pale: var(--pmd-pale, #c9daf0);
  display: block;
  height: 36rem;
  container-type: inline-size;
  color: #fff;
  font: 15px/1.4 ui-sans-serif, system-ui, sans-serif;
}
[hidden] { display: none !important; }
.frame { display: flex; flex-direction: column; height: 100%; }
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.5rem 0.75rem;
  background: var(--ink);
}
.name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.state { color: var(--pale); margin-right: auto; white-space: nowrap; }
button, select {
  font: inherit;
  color: #fff;
  background: transparent;
  border: 1px solid var(--pale);
  border-radius: 3px;
  padding: 0.2rem 0.6rem;
  cursor: pointer;
}
select { max-width: 14rem; }
select option { color: #000; }
button[aria-pressed="true"] { background: #fff; border-color: #fff; color: var(--ink); }
button.pdf { background: var(--mark); border-color: var(--mark); color: var(--ink); font-weight: 600; }
button:disabled { opacity: 0.45; cursor: default; }
:focus-visible { outline: 3px solid var(--mark); outline-offset: 2px; }
.panes {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
}
.panes.both { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
@container (max-width: 720px) {
  .panes.both { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 2fr) minmax(0, 3fr); }
}
.source {
  margin: 0;
  padding: 1rem;
  overflow: auto;
  background: var(--ink);
  border-top: 1px solid rgb(255 255 255 / 0.18);
  color: #dce7f5;
  font: 13px/1.55 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  tab-size: 4;
}
.source .head { color: var(--mark); }
.source .cut { color: var(--pale); font-style: italic; }
.pages {
  position: relative;
  overflow: auto;
  padding: 1.25rem;
  background: var(--field);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.25rem;
}
.sheet {
  position: relative;
  flex: none;
  width: min(100%, var(--natural));
  background: #fff;
  overflow: hidden;
}
.sheet img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.layer { position: absolute; left: 0; top: 0; transform-origin: 0 0; transform: scale(var(--k, 1)); }
.line { position: absolute; white-space: pre; line-height: 1; color: transparent; }
.line span { display: inline-block; }
.line ::selection, .line::selection { background: rgb(27 79 143 / 0.3); color: transparent; }
.layer a { position: absolute; border-radius: 2px; }
.layer a:hover { background: rgb(255 229 107 / 0.35); }
.note {
  align-self: stretch;
  background: #fff;
  color: var(--ink);
  padding: 1.25rem 1.5rem;
  font-size: 16px;
}
.note p { margin: 0 0 0.75rem; }
.note ol { margin: 0; padding-left: 1.25rem; }
.note li { margin-bottom: 0.4rem; }
.note code { font: 13px ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: #b3261e; }
`;

const html = `
<div class="frame">
<div class="bar">
  <span class="name"></span>
  <span class="state" role="status"></span>
  <select class="outline" aria-label="Go to a heading" hidden></select>
  <button class="toggle" type="button" data-pane="source">Source</button>
  <button class="toggle" type="button" data-pane="pages">Pages</button>
  <button class="pdf" type="button" disabled>Download PDF</button>
</div>
<div class="panes">
  <pre class="source" tabindex="0" aria-label="The text of the file"></pre>
  <div class="pages" tabindex="0" aria-label="The pages of the file"></div>
</div>
</div>
`;

/** A link may lead to the web or to a mail address, and nowhere else. */
function safe(target) {
  try {
    const url = new URL(target);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The lines of a file as a reader wants them: everything but the bulk that
 * is not written to be read, which is the base64 of an asset and most of a
 * recorded layout.
 */
function readable(source) {
  const lines = [];
  let cut = null;
  let kept = 0;
  let section = '';
  const flush = () => {
    if (!cut) return;
    const text = cut.base64
      ? `… ${cut.lines} lines of base64, ${Math.ceil(cut.bytes / 1024)} kB`
      : `… ${cut.lines} more lines`;
    lines.push({ kind: 'cut', text });
    cut = null;
  };
  for (const line of source.split('\n')) {
    if (line.startsWith('%PMD:') || line.startsWith('%PMD-')) {
      flush();
      const words = line.split(' ');
      section = words[0] === '%PMD:asset' && words[3] === 'base64' ? 'base64' : words[0];
      kept = 0;
      lines.push({ kind: 'head', text: line });
    } else if (section === 'base64' || (section === '%PMD:layout' && kept >= 12)) {
      cut ??= { lines: 0, bytes: 0, base64: section === 'base64' };
      cut.lines += 1;
      cut.bytes += line.length + 1;
    } else {
      kept += 1;
      lines.push({ kind: 'text', text: line });
    }
  }
  flush();
  return lines;
}

class PmdView extends HTMLElement {
  static observedAttributes = ['src', 'panes'];

  #root = this.attachShadow({ mode: 'open' });
  #id = ++serial;
  #file = null;
  #name = '';
  /** What is being opened: a later call makes an earlier one give up. */
  #turn = 0;
  /** The fonts of the open file, and how high and deep each one is. */
  #faces = [];
  #metrics = [];
  #urls = new Map();
  /** Measures words, to tell where two of them have a space between them. */
  #pen = document.createElement('canvas').getContext('2d');
  #near;
  #resized;

  constructor() {
    super();
    const sheet = document.createElement('style');
    sheet.textContent = css;
    const template = document.createElement('template');
    template.innerHTML = html;
    this.#root.append(sheet, template.content);
    for (const button of this.#root.querySelectorAll('.toggle')) {
      button.addEventListener('click', () => this.#toggle(button.dataset.pane));
    }
    this.#part('.pdf').addEventListener('click', () => this.#download());
    this.#part('.outline').addEventListener('change', (event) => {
      const [, , page, y] = this.#file.info.outline[Number(event.target.value)];
      this.#go(page, y);
      event.target.selectedIndex = 0;
    });
    const pages = this.#part('.pages');
    pages.addEventListener('scroll', () => this.#where(), { passive: true });
    // A page is drawn when it comes near, and dropped when it is far.
    this.#near = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) this.#draw(entry.target);
          else this.#drop(entry.target);
        }
      },
      { root: pages, rootMargin: '150% 0px' },
    );
    this.#resized = new ResizeObserver(() => this.#fit());
    this.#resized.observe(pages);
    this.#show();
  }

  #part(selector) {
    return this.#root.querySelector(selector);
  }

  attributeChangedCallback(name, before, value) {
    if (name === 'panes') this.#show();
    if (name === 'src' && value !== null && value !== before) this.#fetch(value);
  }

  disconnectedCallback() {
    this.#clear();
  }

  /** What the open file says of itself: see `PmdFile.info` in `pmd.js`. */
  get info() {
    return this.#file?.info ?? null;
  }

  /** Which panes are shown, from the `panes` attribute. */
  #panes() {
    const asked = (this.getAttribute('panes') ?? 'pages').split(/\s+/);
    const panes = ['source', 'pages'].filter((pane) => asked.includes(pane));
    return panes.length ? panes : ['pages'];
  }

  #show() {
    const panes = this.#panes();
    for (const pane of ['source', 'pages']) {
      this.#part(`.${pane}`).hidden = !panes.includes(pane);
      const pressed = String(panes.includes(pane));
      this.#part(`[data-pane="${pane}"]`).setAttribute('aria-pressed', pressed);
    }
    this.#part('.panes').classList.toggle('both', panes.length === 2);
    this.#fit();
  }

  /** Shows or hides a pane. One pane is always shown. */
  #toggle(pane) {
    const panes = this.#panes();
    const next = panes.includes(pane) ? panes.filter((p) => p !== pane) : [...panes, pane];
    if (next.length) this.setAttribute('panes', next.join(' '));
  }

  async #fetch(src) {
    const turn = ++this.#turn;
    this.#say('Opening…');
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error(`The server answered ${response.status}.`);
      const text = await response.text();
      if (turn === this.#turn) await this.load(text, src.split('/').pop());
    } catch (error) {
      if (turn === this.#turn) this.#fail(`The file could not be fetched. ${error.message}`);
    }
  }

  /**
   * Opens a file from its text.
   * @param {string} source
   * @param {string} [name] the name of the file, for the bar and for downloads
   */
  async load(source, name = 'document.pmd') {
    const turn = ++this.#turn;
    this.#say('Opening…');
    let file;
    try {
      file = await open(source);
    } catch (error) {
      if (turn === this.#turn) this.#fail(`The file could not be opened. ${error.message}`);
      return;
    }
    if (turn !== this.#turn) return;
    this.#clear();
    this.#file = file;
    this.#name = name;
    const info = file.info;
    this.#part('.name').textContent = info.title ?? name;
    this.#source(source);
    if (info.valid) {
      await this.#fonts(file, turn);
      if (turn !== this.#turn) return;
      this.#sheets();
    } else {
      this.#problems(info.problems);
    }
    this.#part('.pdf').disabled = !info.valid;
    this.dispatchEvent(new CustomEvent('pmd-open', { detail: info }));
  }

  /** Forgets the open file and what was made to show it. */
  #clear() {
    this.#near.disconnect();
    for (const url of this.#urls.values()) URL.revokeObjectURL(url);
    this.#urls.clear();
    for (const face of this.#faces) if (face) document.fonts.delete(face);
    this.#faces = [];
    this.#metrics = [];
    this.#file = null;
    this.#part('.pages').replaceChildren();
    this.#part('.source').replaceChildren();
    this.#part('.outline').hidden = true;
    this.#part('.pdf').disabled = true;
  }

  #say(state) {
    this.#part('.state').textContent = state;
  }

  #fail(message) {
    this.#clear();
    this.#say('Not opened');
    const note = document.createElement('div');
    note.className = 'note';
    note.append(Object.assign(document.createElement('p'), { textContent: message }));
    this.#part('.pages').append(note);
  }

  #problems(problems) {
    this.#say('Not valid PMD');
    const note = document.createElement('div');
    note.className = 'note';
    const lead = document.createElement('p');
    lead.textContent = 'This file is not valid PMD, so it has no pages.';
    const list = document.createElement('ol');
    for (const problem of problems) {
      const item = document.createElement('li');
      const code = Object.assign(document.createElement('code'), { textContent: problem.code });
      item.append(`Line ${problem.line}: ${problem.message} `, code);
      list.append(item);
    }
    note.append(lead, list);
    this.#part('.pages').append(note);
  }

  #source(source) {
    const nodes = readable(source).map(({ kind, text }) => {
      if (kind === 'text') return `${text}\n`;
      return Object.assign(document.createElement('span'), {
        className: kind,
        textContent: `${text}\n`,
      });
    });
    this.#part('.source').replaceChildren(...nodes);
  }

  /** Gives the page the fonts of the file, for the text over the pictures. */
  async #fonts(file, turn) {
    const loading = Array.from({ length: file.info.faces }, async (_, index) => {
      try {
        const face = new FontFace(`pmd-${this.#id}-${index}`, file.face(index));
        await face.load();
        return face;
      } catch {
        // A font that the browser refuses: the text falls back to a serif.
        return null;
      }
    });
    const faces = await Promise.all(loading);
    if (turn !== this.#turn) return;
    this.#faces = faces;
    this.#metrics = faces.map((face) => {
      if (!face) return [0.8, 0.2];
      document.fonts.add(face);
      this.#pen.font = `100px "${face.family}"`;
      const measured = this.#pen.measureText('Hg');
      return [measured.fontBoundingBoxAscent / 100, measured.fontBoundingBoxDescent / 100];
    });
  }

  /** Makes a sheet for every page. A sheet is drawn when it comes near. */
  #sheets() {
    const { pages, width, height, labels, outline } = this.#file.info;
    const holder = this.#part('.pages');
    holder.style.setProperty('--natural', `${(width * 96) / 72}px`);
    const sheets = Array.from({ length: pages }, (_, index) => {
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.style.aspectRatio = `${width} / ${height}`;
      sheet.dataset.page = index;
      sheet.setAttribute('role', 'group');
      sheet.setAttribute('aria-label', `Page ${labels[index] ?? index + 1}`);
      return sheet;
    });
    holder.replaceChildren(...sheets);
    holder.scrollTop = 0;
    for (const sheet of sheets) this.#near.observe(sheet);

    const select = this.#part('.outline');
    const first = new Option('Contents', '', true, true);
    first.disabled = true;
    const entries = outline.map(([level, text], index) => {
      return new Option(`${'  '.repeat(level - 1)}${text}`, index);
    });
    select.replaceChildren(first, ...entries);
    select.hidden = outline.length < 2;
    this.#fit();
    this.#where();
  }

  /** Sets how much the text over a picture is scaled to lie on it. */
  #fit() {
    const sheet = this.#part('.sheet');
    if (!sheet || !this.#file) return;
    const k = sheet.clientWidth / this.#file.info.width;
    if (k > 0) this.#part('.pages').style.setProperty('--k', k);
  }

  /** Says which page is in view. */
  #where() {
    const info = this.#file?.info;
    if (!info?.valid) return;
    const holder = this.#part('.pages');
    const middle = holder.scrollTop + holder.clientHeight / 2;
    const sheets = [...holder.children];
    const at = sheets.findIndex((sheet) => sheet.offsetTop + sheet.offsetHeight >= middle);
    const index = at < 0 ? sheets.length - 1 : at;
    // A page may have a label that is not its number, such as "iv".
    const label = info.labels[index] ?? String(index + 1);
    const counted = `${index + 1} of ${info.pages}`;
    this.#say(label === String(index + 1) ? `Page ${counted}` : `Page ${label} (${counted})`);
  }

  #draw(sheet) {
    if (sheet.firstChild || !this.#file) return;
    const index = Number(sheet.dataset.page);
    const picture = new Blob([this.#file.page(index)], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(picture);
    this.#urls.set(index, url);
    const image = Object.assign(new Image(), { src: url, alt: '', draggable: false });
    sheet.append(image, this.#layer(index));
  }

  #drop(sheet) {
    const index = Number(sheet.dataset.page);
    const url = this.#urls.get(index);
    if (url) URL.revokeObjectURL(url);
    this.#urls.delete(index);
    sheet.replaceChildren();
  }

  /** The text and the links of a page, to lie over its picture. */
  #layer(index) {
    const { width, height } = this.#file.info;
    const { words, links } = this.#file.text(index);
    const layer = document.createElement('div');
    layer.className = 'layer';
    layer.style.width = `${width}px`;
    layer.style.height = `${height}px`;

    // The words on one baseline, from left to right, are one line of text.
    // Each word is as wide as the way to the next one, so every word starts
    // where the page has it, whatever the browser makes of the font.
    let line = [];
    const lines = [line];
    for (const word of words) {
      const last = line.at(-1);
      if (last && (last[2] !== word[2] || word[1] < last[1])) lines.push((line = []));
      line.push(word);
    }
    for (const line of lines.filter((line) => line.length)) {
      const tallest = line.reduce((a, b) => (b[3] > a[3] ? b : a));
      const [face, , baseline, size] = tallest;
      const [ascent, descent] = this.#metrics[face] ?? [0.8, 0.2];
      const row = document.createElement('div');
      row.className = 'line';
      row.style.left = `${line[0][1]}px`;
      // With a line as high as its text is large, this is where its baseline is.
      row.style.top = `${baseline - (size * (1 + ascent - descent)) / 2}px`;
      row.style.font = `${size}px ${this.#family(face)}`;
      line.forEach(([face, x, , size, text], at) => {
        const span = document.createElement('span');
        span.style.font = `${size}px ${this.#family(face)}`;
        const next = line[at + 1];
        let apart = false;
        if (next) {
          span.style.width = `${next[1] - x}px`;
          // What follows without a gap, as a full stop does, is the same word.
          this.#pen.font = span.style.font;
          apart = next[1] - x - this.#pen.measureText(text).width > size / 10;
        }
        span.textContent = apart ? `${text} ` : text;
        row.append(span);
      });
      layer.append(row);
    }

    for (const [target, x, y, w, h] of links) {
      const link = document.createElement('a');
      Object.assign(link.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${w}px`,
        height: `${h}px`,
      });
      const place = target.startsWith('#') ? this.#file.info.anchors[target.slice(1)] : null;
      const address = place ? null : safe(target);
      if (place) {
        link.href = target;
        link.setAttribute('aria-label', `Go to ${target.slice(1)}`);
        link.addEventListener('click', (event) => {
          event.preventDefault();
          this.#go(...place);
        });
      } else if (address) {
        link.href = address;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', address);
      } else {
        continue;
      }
      layer.append(link);
    }
    return layer;
  }

  #family(face) {
    return this.#faces[face] ? `"${this.#faces[face].family}", serif` : 'serif';
  }

  /** Brings a place of a page into view: `y` is in points from its top. */
  #go(page, y) {
    const holder = this.#part('.pages');
    const sheet = holder.children[page];
    if (!sheet) return;
    if (holder.hidden) this.#toggle('pages');
    const k = sheet.clientWidth / this.#file.info.width;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    holder.scrollTo({ top: sheet.offsetTop + y * k - 16, behavior: calm ? 'auto' : 'smooth' });
  }

  #download() {
    if (!this.#file) return;
    let url;
    try {
      url = URL.createObjectURL(new Blob([this.#file.pdf()], { type: 'application/pdf' }));
    } catch (error) {
      this.#say(`No PDF: ${error.message}`);
      return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.#name.replace(/\.pmd$/, '')}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

customElements.define('pmd-view', PmdView);
