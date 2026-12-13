// <pmd-view>: shows a PMD file on a web page, as its pages, as text to read
// and as the text of the file.
//
//   <script type="module" src="pmd-view.js"></script>
//   <pmd-view src="report.pmd"></pmd-view>
//
// Attributes:
//   src       where the file is. Or call `load(text, name)` with its text.
//   panes     what is shown: "pages" (the default), "reading" and "source",
//             one of them or several, as in "source pages".
//   editable  the text of the file can be changed, and the pages follow it.
//
// The pages are as wide as their pane at most. The control for their size
// in the bar shows them at their size on paper, or up to four times as
// large, for a reader who needs large text, and the pane then scrolls.
//
// The fields of a form can be filled in on its pages. What is typed goes
// into the form section of the file, and nowhere else.
//
// `source` is the text of the file, with what was changed in it: set it to
// change the text from outside. `reveal(section)` brings a section of the
// text into view. `pmd-open` tells of a file that was opened and `pmd-edit`
// of a change to its text.
//
// Each page is an SVG picture that the reference implementation draws, in an
// <img>, so nothing in a file runs as part of the page that shows it. Over
// the picture is the text of the page, set in the fonts of the file but not
// painted, so that it can be selected, searched and read aloud, and the
// links of the page. That text is in the order of the body, with the
// headings as headings and with each link and form field named as the body
// names it: see `pmd-read.js`. An image in a page is one still picture,
// though its asset is an animation: see `pmd-still.js`.
//
// The reading pane shows the body in one column, as wide as the pane, in
// the text size, the spacing and the colours that the reader chooses. It is
// made of the elements that a web page has for such text, so a program that
// reads the screen aloud gives its structure. It shows where each page
// starts, and a file with no pages can still be read there. The reader
// chooses its font, its text size, how far apart its lines, letters and
// words are, how wide its column is and its colours, and the browser keeps
// the choice.
//
// `warnings` is what a valid file lacks for some readers, such as a title.

import { open } from './pmd.js';
import { read, safe } from './pmd-read.js';
import { still, stillPage, svgSize } from './pmd-still.js';

let serial = 0;

/** How the reading pane looks until the reader chooses otherwise. */
const LOOK = {
  font: 'sans',
  size: '1',
  lines: '1.5',
  letters: '0',
  measure: '42em',
  align: 'start',
  colours: 'system',
  text: '#1b1b1b',
  paper: '#ffffff',
  marks: true,
  notes: true,
  about: true,
};
const FONTS = {
  sans: 'ui-sans-serif, system-ui, sans-serif',
  serif: 'ui-serif, Georgia, "Times New Roman", serif',
  // Faces with open, distinct letters, where the reader has one of them.
  wide: '"Atkinson Hyperlegible Next", "Atkinson Hyperlegible", Lexend, OpenDyslexic, Verdana, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};
/** How far apart paragraphs are, for each distance between lines. */
const GAPS = { 1.3: '0.8em', 1.5: '1em', 1.8: '1.5em', 2.2: '2em' };
/** Where a browser keeps the choices of the reader, for every viewer of a site. */
const KEPT = 'pmd-view-reading';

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
.panes.both.even { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.panes.three { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) minmax(0, 3fr); }
@container (max-width: 720px) {
  .panes.both { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 2fr) minmax(0, 3fr); }
  .panes.both.even { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) minmax(0, 1fr); }
  .panes.three { grid-template-columns: minmax(0, 1fr); grid-template-rows: repeat(3, minmax(0, 1fr)); }
}
.source {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--ink);
  border-top: 1px solid rgb(255 255 255 / 0.18);
}
.sections {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem 1rem;
  padding: 0.45rem 1rem;
  border-bottom: 1px solid rgb(255 255 255 / 0.18);
  font-size: 13px;
}
.sections button {
  padding: 0;
  border: 0;
  border-radius: 0;
  color: var(--pale);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.sections button:hover { color: #fff; }
.text {
  flex: 1;
  min-height: 0;
  padding: 1rem;
  overflow: auto;
  color: #dce7f5;
  font: 13px/1.55 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  tab-size: 4;
}
/* The text is in a text area that paints nothing but its caret. Under it is
   the same text with its markers coloured, which also gives it its height. */
.chunk {
  display: grid;
  margin-left: -0.75rem;
  padding-left: calc(0.75rem - 3px);
  border-left: 3px solid transparent;
}
.chunk:has(textarea:focus-visible) { border-left-color: var(--mark); }
.chunk pre, .chunk textarea {
  grid-area: 1 / 1;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  font: inherit;
  letter-spacing: 0;
  tab-size: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.chunk textarea {
  width: 100%;
  resize: none;
  overflow: hidden;
  outline: 0;
  background: none;
  color: transparent;
  caret-color: #fff;
}
.chunk textarea::selection { background: rgb(255 229 107 / 0.35); color: transparent; }
.source .head { color: var(--mark); }
.source .cut { color: var(--pale); font-style: italic; }
.fault {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 1rem;
  padding: 0.5rem 0.75rem;
  background: #b3261e;
  color: #fff;
}
.fault.sums, .warn { background: var(--mark); color: var(--ink); }
.warn { padding: 0.4rem 0.75rem; }
.warn summary { cursor: pointer; }
.warn ul { margin: 0.3rem 0 0; padding-left: 1.1rem; }
.warn code { font: 13px ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.fault.sums button { background: var(--ink); border-color: var(--ink); color: #fff; }
.fault div { flex: 1 1 24rem; }
.fault p, .fault ul { margin: 0; }
.fault ul { padding-left: 1.1rem; }
.fault button, .note button { background: #fff; border-color: #fff; color: var(--ink); font-weight: 600; }
.note button { border-color: var(--ink); margin-top: 0.75rem; }
.pages.stale .sheet { opacity: 0.5; }
.pages {
  position: relative;
  overflow: auto;
  padding: 1.25rem;
  background: var(--field);
  display: flex;
  flex-direction: column;
  align-items: center;
  /* A sheet that is wider than the pane starts at its left edge, where it
     can be reached. A browser that does not know the word keeps the line above. */
  align-items: safe center;
  gap: 1.25rem;
}
.sheet {
  position: relative;
  flex: none;
  width: var(--wide, min(100%, var(--natural)));
  background: #fff;
  overflow: hidden;
}
/* The height of a sheet comes from its width. Safari gives a flex item with
   an aspect-ratio and a width of min() the wrong height. */
.sheet::before { content: ''; display: block; padding-top: var(--tall); }
.sheet img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.layer { position: absolute; left: 0; top: 0; transform-origin: 0 0; transform: scale(var(--k, 1)); }
.line { position: absolute; white-space: pre; line-height: 1; color: transparent; }
.line span { display: inline-block; }
.line ::selection, .line::selection { background: rgb(27 79 143 / 0.3); color: transparent; }
.fields {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  transform: scale(var(--k, 1));
  pointer-events: none;
}
/* A field paints nothing of its own: the page shows what it holds. Only
   the one that is being typed into shows its text itself. */
.fields input {
  position: absolute;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  appearance: none;
  background: none;
  color: transparent;
  caret-color: var(--ink);
  pointer-events: auto;
}
.fields input:hover { background: rgb(27 79 143 / 0.1); }
.fields input[type="text"]:focus { background: #fff; color: var(--ink); }
.fields input:focus-visible { outline: 1.5px solid var(--field); outline-offset: 1px; }
.fields input:not([type="text"]) { cursor: pointer; }
.layer a { border-radius: 2px; color: inherit; text-decoration: none; }
.layer a.box { position: absolute; }
.layer a:focus-visible { outline: 2px solid var(--field); outline-offset: 1px; }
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

/* The reading pane. Its look is the one that the reader chooses. */
.reading {
  --paper: #fff;
  --text: #1b1b1b;
  --link: #0b4f9e;
  --soft: #595959;
  --rule: #8a8a8a;
  --tint: #f0f3f7;
  --light: #ffe56b;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--paper);
  color: var(--text);
  color-scheme: light;
  border-top: 1px solid rgb(255 255 255 / 0.18);
}
.reading.sepia { --paper: #f6f0e0; --text: #2b2416; --link: #0a4a94; --soft: #574d3c; --rule: #8a7d62; --tint: #ebe2cb; }
.reading.grey {
  --paper: #3b3f45; --text: #f0f0f0; --link: #b8d6ff; --soft: #d6d6d6; --rule: #a9afb8; --tint: #474c53; --light: #6a5800;
  color-scheme: dark;
}
.reading.dark {
  --paper: #16181b; --text: #e9e9e9; --link: #9cc7ff; --soft: #b4b4b4; --rule: #7d838c; --tint: #24282e; --light: #6a5800;
  color-scheme: dark;
}
.reading.black {
  --paper: #000; --text: #fff; --link: #ffe56b; --soft: #fff; --rule: #fff; --tint: #1c1c1c; --light: #5c4d00;
  color-scheme: dark;
}
@media (prefers-color-scheme: dark) {
  .reading.system {
    --paper: #16181b; --text: #e9e9e9; --link: #9cc7ff; --soft: #b4b4b4; --rule: #7d838c; --tint: #24282e; --light: #6a5800;
    color-scheme: dark;
  }
}
/* The reader's own two colours: every other colour is made of them. */
.reading.own {
  --paper: var(--own-paper);
  --text: var(--own-text);
  --link: var(--own-text);
  --soft: var(--own-text);
  --rule: var(--own-text);
  --tint: color-mix(in srgb, var(--own-text) 10%, var(--own-paper));
  --light: color-mix(in srgb, var(--own-text) 25%, var(--own-paper));
  color-scheme: normal;
}
.reading :focus-visible { outline-color: var(--link); }
.tools { border-bottom: 1px solid var(--rule); font-size: 13px; }
.tools summary { padding: 0.4rem 1rem; cursor: pointer; }
.tools summary:focus-visible { outline-offset: -3px; }
.looks { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; padding: 0.2rem 1rem 0.6rem; }
.looks label { display: inline-flex; align-items: center; gap: 0.35rem; }
.looks select, .looks button { color: var(--text); background: var(--paper); border-color: var(--soft); padding: 0.1rem 0.4rem; }
.looks select option { color: inherit; }
.looks input[type="checkbox"] { margin: 0; accent-color: var(--link); }
.looks input[type="color"] { width: 2rem; height: 1.5rem; padding: 0; border: 1px solid var(--soft); background: none; }
.scroll { flex: 1; min-height: 0; overflow: auto; padding: 1.25rem 1.5rem 3rem; }
.scroll.stale { opacity: 0.5; }
.read {
  max-width: var(--measure, 42em);
  margin: 0 auto;
  font: calc(1rem * var(--scale, 1)) / var(--lines, 1.5) var(--family, ui-sans-serif, system-ui, sans-serif);
  letter-spacing: var(--letters, 0);
  word-spacing: var(--words, 0);
  text-align: var(--align, start);
  overflow-wrap: break-word;
}
.read h1, .read h2, .read h3, .read h4, .read h5, .read h6 { margin: 1.4em 0 0.5em; line-height: 1.25; }
.read h1 { font-size: 1.8em; }
.read h2 { font-size: 1.4em; }
.read h3 { font-size: 1.2em; }
.read h4, .read h5, .read h6 { font-size: 1em; }
.read p { margin: 0 0 var(--gap, 1em); }
.read li > p { margin-bottom: 0.3em; }
.read a { color: var(--link); text-underline-offset: 0.15em; }
.read code { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 0.92em; letter-spacing: 0; }
.read pre { margin: 0 0 1em; padding: 0.6em 0.8em; background: var(--tint); white-space: pre-wrap; overflow-wrap: anywhere; text-align: start; }
.read pre code { font-size: 0.9em; }
.read blockquote { margin: 0 0 1em; padding-inline-start: 1em; border-inline-start: 3px solid var(--rule); }
.read hr { margin: 1.5em 0; border: 0; border-top: 1px solid var(--rule); }
.read img { max-width: 100%; height: auto; vertical-align: middle; }
.read figure { margin: 1em 0; }
.read figcaption { color: var(--soft); }
.read .note { margin: 0 0 1em; padding: 0.6em 0.9em; background: var(--tint); border-inline-start: 3px solid var(--link); }
.read .note > :last-child, .read .comment > :last-child { margin-bottom: 0; }
.read mark { background: var(--light); color: inherit; }
.read nav { margin: 0 0 1em; }
.wide { margin: 0 0 1em; overflow-x: auto; }
.read table { border-collapse: collapse; }
.read table { text-align: start; }
.read th, .read td { padding: 0.3em 0.6em; border: 1px solid var(--rule); vertical-align: top; }
.read th { background: var(--tint); }
.read .left { text-align: left; }
.read .center { text-align: center; }
.read .right { text-align: right; }
.read caption { padding: 0.3em 0; color: var(--soft); text-align: start; }
.read caption.below { caption-side: bottom; }
.read input[type="text"] {
  box-sizing: border-box;
  width: 16em;
  max-width: 100%;
  padding: 0.2em 0.4em;
  border: 1px solid var(--soft);
  border-radius: 3px;
  background: var(--paper);
  color: var(--text);
  font: inherit;
}
.read input[type="checkbox"], .read input[type="radio"] { width: 1.15em; height: 1.15em; margin: 0 0.2em; accent-color: var(--link); vertical-align: -0.15em; }
.read label { cursor: pointer; }
.pagemark {
  display: block;
  margin: 1.5em 0 1em;
  border-top: 1px dashed var(--rule);
  color: var(--soft);
  font: 400 12px/1.8 ui-sans-serif, system-ui, sans-serif;
  letter-spacing: 0;
  word-spacing: 0;
  text-align: end;
}
span.pagemark { display: inline; margin: 0 0.3em; padding: 0 0.35em; border: 1px dashed var(--rule); border-radius: 3px; white-space: nowrap; }
.plain .pagemark, .quiet .comment, .quiet .comments, .bare .about { display: none; }
.comment { margin: 0 0 1em; padding: 0.5em 0.8em; background: var(--tint); border-inline-start: 3px solid var(--light); font-size: 0.92em; }
.comment .comment { margin: 0.5em 0 0; }
.comment p { margin: 0 0 0.4em; }
.comment .by { color: var(--soft); }
.about { margin: 0 0 1em; color: var(--soft); font-size: 0.9em; }
.about summary { cursor: pointer; }
.about dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.1em 1em; margin: 0.5em 0 0; }
.about dd { margin: 0; }
`;

const html = `
<div class="frame" lang="en">
<div class="bar">
  <span class="name"></span>
  <span class="state" role="status"></span>
  <select class="outline" aria-label="Go to a heading" hidden></select>
  <select class="zoom" aria-label="Size of the pages">
    <option value="">Fit</option>
    <option value="1">100%</option>
    <option value="1.5">150%</option>
    <option value="2">200%</option>
    <option value="3">300%</option>
    <option value="4">400%</option>
  </select>
  <button class="toggle" type="button" data-pane="source">Source</button>
  <button class="toggle" type="button" data-pane="reading">Reading</button>
  <button class="toggle" type="button" data-pane="pages">Pages</button>
  <button class="save" type="button" hidden>Download .pmd</button>
  <button class="pdf" type="button" disabled>Download PDF</button>
</div>
<div class="fault" role="status" hidden></div>
<details class="warn" hidden><summary></summary><ul></ul></details>
<div class="panes">
  <div class="source" role="group" aria-label="The text of the file">
    <nav class="sections" aria-label="Sections of the file"></nav>
    <div class="text"></div>
  </div>
  <div class="reading system" role="group" aria-label="The document as text to read">
    <details class="tools">
      <summary>How the text looks</summary>
      <div class="looks" role="group" aria-label="How the text looks">
        <label>Font
          <select data-look="font">
            <option value="sans">Sans serif</option>
            <option value="serif">Serif</option>
            <option value="wide">Wide letters</option>
            <option value="mono">Monospace</option>
          </select>
        </label>
        <label>Text size
          <select data-look="size">
            <option value="0.85">85%</option>
            <option value="1">100%</option>
            <option value="1.15">115%</option>
            <option value="1.3">130%</option>
            <option value="1.5">150%</option>
            <option value="1.75">175%</option>
            <option value="2">200%</option>
            <option value="2.5">250%</option>
            <option value="3">300%</option>
    <option value="4">400%</option>
          </select>
        </label>
        <label>Lines
          <select data-look="lines">
            <option value="1.3">Close</option>
            <option value="1.5">Normal</option>
            <option value="1.8">Apart</option>
            <option value="2.2">Far apart</option>
          </select>
        </label>
        <label>Letters and words
          <select data-look="letters">
            <option value="0">Normal</option>
            <option value="0.06">Apart</option>
            <option value="0.12">Far apart</option>
          </select>
        </label>
        <label>Column
          <select data-look="measure">
            <option value="30em">Narrow</option>
            <option value="42em">Medium</option>
            <option value="60em">Wide</option>
            <option value="none">As wide as the pane</option>
          </select>
        </label>
        <label>Line ends
          <select data-look="align">
            <option value="start">Ragged</option>
            <option value="justify">Even</option>
          </select>
        </label>
        <label>Colours
          <select data-look="colours">
            <option value="system">As the system</option>
            <option value="light">Light</option>
            <option value="sepia">Sepia</option>
            <option value="grey">Grey</option>
            <option value="dark">Dark</option>
            <option value="black">Black</option>
            <option value="own">My own</option>
          </select>
        </label>
        <label class="own" hidden>Text <input data-look="text" type="color"></label>
        <label class="own" hidden>Background <input data-look="paper" type="color"></label>
        <label><input data-look="marks" type="checkbox"> Page starts</label>
        <label><input data-look="notes" type="checkbox"> Comments</label>
        <label><input data-look="about" type="checkbox"> About the document</label>
        <button class="reset" type="button">Reset</button>
      </div>
    </details>
    <div class="scroll" tabindex="0" role="region" aria-label="The text of the document"></div>
  </div>
  <div class="pages" tabindex="0" role="region" aria-label="The pages of the document"></div>
</div>
</div>
`;

const marker = (line) => line.startsWith('%PMD:') || line.startsWith('%PMD-');

/**
 * The text of a file in parts, which give the file again when a line end
 * joins them. A part with a `note` is bulk that is not written to be read,
 * which is the base64 of an asset and most of a recorded layout: the note
 * is shown in its place.
 */
function parts(source) {
  const out = [];
  let lines = [];
  let cut = false;
  let base64 = false;
  let kept = 0;
  let section = '';
  const flush = () => {
    if (!lines.length) return;
    const text = lines.join('\n');
    if (!cut) out.push({ text });
    else if (!base64) out.push({ text, note: `… ${lines.length} more lines` });
    else {
      const size = Math.ceil((text.length + 1) / 1024);
      out.push({ text, note: `… ${lines.length} lines of base64, ${size} kB` });
    }
    lines = [];
  };
  for (const line of source.split('\n')) {
    let hide = false;
    if (marker(line)) {
      const words = line.split(' ');
      section = words[0] === '%PMD:asset' && words[3] === 'base64' ? 'base64' : words[0];
      kept = 0;
    } else if (section === 'base64' || (section === '%PMD:layout' && kept >= 12)) {
      hide = true;
    } else {
      kept += 1;
    }
    if (hide !== cut) {
      flush();
      cut = hide;
      base64 = section === 'base64';
    }
    lines.push(line);
  }
  flush();
  return out;
}

class PmdView extends HTMLElement {
  static observedAttributes = ['src', 'panes', 'editable'];

  #root = this.attachShadow({ mode: 'open' });
  #id = ++serial;
  #file = null;
  /** What the open file says to a reader who cannot see its pages. */
  #reading = null;
  /** What the reading pane shows. It follows the text, also when the pages cannot. */
  #shown = null;
  #shownKey = '';
  /** The images of the reading pane, by the id of their asset. */
  #pictures = new Map();
  /** How the reader wants the reading pane to look. */
  #look = { ...LOOK };
  #name = '';
  /** What is being opened: a later call makes an earlier one give up. */
  #turn = 0;
  /** The text of the file, and the parts of it that the source pane shows. */
  #text = '';
  #chunks = [];
  /** The text as it was opened. */
  #opened = '';
  /** A value typed into a form field that is not in the text yet. */
  #typed = null;
  #typing;
  /** The changes to the text that a tool makes, one after another. */
  #changes = Promise.resolve();
  /** Runs when the text has not been changed for a moment. */
  #timer;
  /** The fonts of the open file, their bytes, and how high and deep each is. */
  #faces = [];
  #bytes = [];
  #metrics = [];
  #round = 0;
  #urls = new Map();
  /** Measures words, to tell where two of them have a space between them. */
  #pen = document.createElement('canvas').getContext('2d');
  #near;
  #resized;
  #widened;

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
    this.#part('.save').addEventListener('click', () => this.#save());
    this.#part('.outline').addEventListener('change', (event) => {
      this.#heading(Number(event.target.value));
      event.target.selectedIndex = 0;
    });
    this.#part('.zoom').addEventListener('change', (event) => this.#zoom(event.target.value));
    // What the reader chooses for the reading pane holds for every file,
    // and is there again on the next visit.
    const scroll = this.#part('.scroll');
    try {
      const kept = JSON.parse(localStorage.getItem(KEPT) ?? '{}');
      for (const key of Object.keys(LOOK)) if (typeof kept[key] === typeof LOOK[key]) this.#look[key] = kept[key];
    } catch {
      // A page that may keep nothing shows the pane as it is at first.
    }
    this.#part('.looks').addEventListener('change', (event) => {
      const key = event.target.dataset.look;
      if (!key) return;
      this.#look[key] = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
      this.#dress(true);
    });
    this.#part('.reset').addEventListener('click', () => {
      this.#look = { ...LOOK };
      this.#dress(true);
    });
    this.#dress(false);
    scroll.addEventListener('scroll', () => this.#where(), { passive: true });
    this.#widened = new ResizeObserver(() => this.#wide());
    this.#widened.observe(scroll);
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
    if (name === 'editable') {
      for (const { area } of this.#chunks) if (area) area.readOnly = value === null;
    }
    if (name === 'src' && value !== null && value !== before) this.#fetch(value);
  }

  disconnectedCallback() {
    this.#clear();
  }

  /** What the open file says of itself: see `PmdFile.info` in `pmd.js`. */
  get info() {
    return this.#file?.info ?? null;
  }

  /**
   * What a valid file lacks for some readers, such as a title, and what
   * layout warns of: `[{ code, line, message }]`, by the lines of the file.
   */
  get warnings() {
    const said = ({ code, line, message }) => ({ code, line, message });
    const layout = (this.#file?.info.problems ?? []).filter((problem) => problem.warning).map(said);
    return [...layout, ...(this.#reading?.warnings ?? [])].sort((a, b) => a.line - b.line);
  }

  /** The text of the file, with what was changed in it. */
  get source() {
    return this.#text;
  }

  /** Changes the text of the open file, as typing in the source pane does. */
  set source(text) {
    this.#rewrite(String(text));
  }

  /**
   * Brings a section of the text into view in the source pane: `meta`,
   * `body`, `style`, `form`, `comments` or `layout`. With `end`, it is the
   * end of the section that is brought into view.
   */
  reveal(section, { end = false } = {}) {
    const pane = this.#part('.text');
    if (this.#part('.source').hidden) this.#toggle('source');
    const heads = [...pane.querySelectorAll('.head')];
    const at = heads.findIndex((head) => head.textContent === `%PMD:${section}`);
    if (at < 0) return;
    const top = (node) => node.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    const to = end && heads[at + 1] ? top(heads[at + 1]) - pane.clientHeight + 24 : top(heads[at]) - 8;
    pane.scrollTop += to;
  }

  /** Which panes are shown, from the `panes` attribute. */
  #panes() {
    const asked = (this.getAttribute('panes') ?? 'pages').split(/\s+/);
    const panes = ['source', 'reading', 'pages'].filter((pane) => asked.includes(pane));
    return panes.length ? panes : ['pages'];
  }

  #show() {
    const panes = this.#panes();
    for (const pane of ['source', 'reading', 'pages']) {
      this.#part(`.${pane}`).hidden = !panes.includes(pane);
      const pressed = String(panes.includes(pane));
      this.#part(`[data-pane="${pane}"]`).setAttribute('aria-pressed', pressed);
    }
    const holder = this.#part('.panes');
    holder.classList.toggle('both', panes.length === 2);
    holder.classList.toggle('even', panes.length === 2 && !panes.includes('source'));
    holder.classList.toggle('three', panes.length === 3);
    this.#part('.zoom').hidden = !panes.includes('pages');
    this.#warn();
    this.#fit();
    this.#wide();
    this.#where();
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
    this.#opened = source;
    const info = file.info;
    this.#part('.name').textContent = info.title ?? name;
    this.#source(source);
    this.#study(file, source);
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
    clearTimeout(this.#timer);
    clearTimeout(this.#typing);
    this.#typed = null;
    this.#near.disconnect();
    for (const url of this.#urls.values()) URL.revokeObjectURL(url);
    this.#urls.clear();
    for (const face of this.#faces) if (face) document.fonts.delete(face);
    this.#faces = [];
    this.#bytes = [];
    this.#metrics = [];
    this.#file = null;
    this.#reading = null;
    this.#shown = null;
    this.#shownKey = '';
    for (const { url } of this.#pictures.values()) URL.revokeObjectURL(url);
    this.#pictures.clear();
    this.#part('.scroll').replaceChildren();
    this.#part('.scroll').classList.remove('stale');
    this.#part('.warn').hidden = true;
    this.#chunks = [];
    this.#part('.pages').replaceChildren();
    this.#part('.pages').classList.remove('stale');
    this.#part('.text').replaceChildren();
    this.#part('.sections').replaceChildren();
    delete this.#part('.sections').dataset.found;
    this.#part('.fault').hidden = true;
    this.#part('.outline').hidden = true;
    this.#part('.pdf').disabled = true;
    this.#part('.save').hidden = true;
  }

  #say(state) {
    this.#part('.state').textContent = state;
  }

  #fail(message) {
    this.#clear();
    this.#say('Not opened');
    const note = document.createElement('div');
    note.className = 'note';
    note.lang = 'en';
    note.append(Object.assign(document.createElement('p'), { textContent: message }));
    this.#part('.pages').append(note);
  }

  #problems(problems) {
    this.#say('Not valid PMD');
    const note = document.createElement('div');
    note.className = 'note';
    note.lang = 'en';
    const lead = document.createElement('p');
    lead.textContent = 'This file is not valid PMD, so it has no pages.';
    const list = document.createElement('ol');
    for (const problem of problems) {
      const item = document.createElement('li');
      const code = Object.assign(document.createElement('code'), { textContent: problem.code });
      item.append(`Line ${problem.line}: ${problem.message.replaceAll('`', '')} `, code);
      list.append(item);
    }
    note.append(lead, list);
    if (problems.some((problem) => problem.code === 'wrong-value')) note.append(this.#settle());
    if (this.#shown) {
      // A text that has no pages can still be read.
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Read its text';
      button.addEventListener('click', () => {
        if (!this.#panes().includes('reading')) this.#toggle('reading');
        this.#part('.scroll').focus();
      });
      note.append(button);
    }
    this.#part('.pages').replaceChildren(note);
  }

  /** A button that works the tables of the text out again. */
  #settle() {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Recalculate';
    button.addEventListener('click', () => this.#change((file) => file.recalculate()));
    return button;
  }

  #source(source) {
    this.#text = source;
    const fixed = !this.hasAttribute('editable');
    this.#chunks = parts(source).map(({ text, note }) => {
      const node = document.createElement('div');
      if (note) {
        node.className = 'cut';
        node.textContent = note;
        return { text, node };
      }
      node.className = 'chunk';
      const shown = document.createElement('pre');
      shown.setAttribute('aria-hidden', 'true');
      const area = document.createElement('textarea');
      Object.assign(area, { value: text, readOnly: fixed, spellcheck: false, rows: 1 });
      area.setAttribute('aria-label', 'The text of the file');
      area.setAttribute('autocapitalize', 'off');
      area.setAttribute('autocomplete', 'off');
      area.setAttribute('autocorrect', 'off');
      area.addEventListener('input', () => {
        this.#mirror(shown, area.value);
        this.#sections();
        clearTimeout(this.#timer);
        this.#timer = setTimeout(() => this.#edited(), 150);
      });
      this.#mirror(shown, text);
      node.append(shown, area);
      return { area, node };
    });
    this.#part('.text').replaceChildren(...this.#chunks.map((chunk) => chunk.node));
    this.#sections();
  }

  /** Lists the sections of the text, each as a way to it. */
  #sections() {
    const names = { meta: 'Meta', body: 'Body', style: 'Style', layout: 'Layout', form: 'Form', comments: 'Comments' };
    const heads = [...this.#part('.text').querySelectorAll('.head')];
    const found = heads.map((head) => head.textContent.slice(5)).filter((name) => names[name]);
    const nav = this.#part('.sections');
    if (found.join() === nav.dataset.found) return;
    nav.dataset.found = found.join();
    const buttons = found.map((name) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = names[name];
      button.addEventListener('click', () => this.reveal(name));
      return button;
    });
    nav.replaceChildren(...buttons);
  }

  /** Shows under a text area the text that it holds, markers coloured. */
  #mirror(shown, text) {
    const nodes = [];
    let plain = '';
    for (const line of text.split('\n')) {
      if (marker(line)) {
        const head = Object.assign(document.createElement('span'), { className: 'head' });
        head.textContent = line;
        nodes.push(plain, head);
        plain = '\n';
      } else {
        plain += `${line}\n`;
      }
    }
    // The space keeps a last line that is empty as high as a line.
    nodes.push(`${plain.slice(0, -1)} `);
    shown.replaceChildren(...nodes);
  }

  /** Reads the text of the source pane after a change typed into it. */
  #edited() {
    return this.#read(this.#chunks.map((chunk) => chunk.area?.value ?? chunk.text).join('\n'));
  }

  /** Puts a new text in the source pane, and reads it. */
  #rewrite(source) {
    const pane = this.#part('.text');
    const top = pane.scrollTop;
    clearTimeout(this.#timer);
    this.#source(source);
    pane.scrollTop = top;
    return this.#read(source);
  }

  /**
   * Changes the text as a tool does: `make` gets the text as an open file
   * and gives the new text. A change waits for the one before it, so that
   * each one is made to the text that the last one left.
   */
  #change(make) {
    this.#changes = this.#changes.then(async () => {
      try {
        await this.#rewrite(make(await open(this.#text)));
      } catch (error) {
        this.#stale([{ message: error.message }]);
      }
    });
    return this.#changes;
  }

  /** Reads the text again after a change to it, and shows its pages. */
  async #read(source) {
    const turn = ++this.#turn;
    this.#text = source;
    this.#part('.save').hidden = source === this.#opened;
    let file;
    try {
      file = await open(source);
    } catch (error) {
      if (turn === this.#turn) this.#stale([{ message: error.message }]);
      return;
    }
    if (turn !== this.#turn) return;
    const info = file.info;
    if (info.valid) {
      await this.#fonts(file, turn);
      if (turn !== this.#turn) return;
      this.#file = file;
      this.#study(file, source);
      this.#part('.name').textContent = info.title ?? this.#name;
      this.#part('.fault').hidden = true;
      this.#part('.pdf').disabled = false;
      this.#sheets();
    } else if (this.#part('.sheet')) {
      // The pages stay as they were. The reading pane follows the text.
      this.#prose(read(file, source));
      this.#stale(info.problems);
    } else {
      this.#file = file;
      this.#study(file, source);
      this.#problems(info.problems);
    }
    this.dispatchEvent(new CustomEvent('pmd-edit', { detail: info }));
  }

  /** Says why the text has no pages, and keeps the pages it had. */
  #stale(problems) {
    const kept = this.#part('.sheet') ? ' The pages show the text as it was before.' : '';
    const sums = problems.every((problem) => problem.code === 'wrong-value');
    const lead = document.createElement('p');
    lead.textContent = sums
      ? `A number no longer agrees with its formula.${kept}`
      : `This text is not valid PMD.${kept}`;
    const list = document.createElement('ul');
    for (const { line, message } of problems.slice(0, 5)) {
      const item = document.createElement('li');
      // The marks around a name or a number are for a terminal.
      const said = message.replaceAll('`', '');
      item.textContent = line ? `Line ${line}: ${said}` : said;
      list.append(item);
    }
    if (problems.length > 5) {
      const more = document.createElement('li');
      more.textContent = `and ${problems.length - 5} more`;
      list.append(more);
    }
    const said = document.createElement('div');
    said.append(lead, list);
    const fault = this.#part('.fault');
    fault.replaceChildren(said);
    fault.classList.toggle('sums', sums);
    if (problems.some((problem) => problem.code === 'wrong-value')) fault.append(this.#settle());
    fault.hidden = false;
    this.#part('.pages').classList.add('stale');
  }

  /**
   * Gives the page the fonts of the file, for the text over the pictures.
   * A font that the file had before a change to its text is kept.
   */
  async #fonts(file, turn) {
    const round = ++this.#round;
    const same = (a, b) => a?.length === b.length && a.every((byte, at) => byte === b[at]);
    const bytes = Array.from({ length: file.info.faces }, (_, index) => file.face(index));
    const loading = bytes.map(async (data, index) => {
      if (same(this.#bytes[index], data)) return this.#faces[index];
      try {
        const face = new FontFace(`pmd-${this.#id}-${round}-${index}`, data);
        await face.load();
        return face;
      } catch {
        // A font that the browser refuses: the text falls back to a serif.
        return null;
      }
    });
    const faces = await Promise.all(loading);
    if (turn !== this.#turn) return;
    const metrics = faces.map((face, index) => {
      if (!face) return [0.8, 0.2];
      if (face === this.#faces[index]) return this.#metrics[index];
      document.fonts.add(face);
      this.#pen.font = `100px "${face.family}"`;
      const measured = this.#pen.measureText('Hg');
      return [measured.fontBoundingBoxAscent / 100, measured.fontBoundingBoxDescent / 100];
    });
    this.#faces.forEach((face, index) => {
      if (face && face !== faces[index]) document.fonts.delete(face);
    });
    this.#faces = faces;
    this.#bytes = bytes;
    this.#metrics = metrics;
  }

  /**
   * Makes a sheet for every page. A sheet is drawn when it comes near. The
   * sheets of the pages that the text had before a change are kept, and
   * those that are drawn are drawn again.
   */
  #sheets() {
    const { pages, width, height, labels } = this.#file.info;
    const holder = this.#part('.pages');
    holder.classList.remove('stale');
    holder.style.setProperty('--natural', `${(width * 96) / 72}px`);
    const sheets = [...holder.querySelectorAll('.sheet')];
    const fresh = !sheets.length;
    if (fresh) holder.replaceChildren();
    for (const sheet of sheets.splice(pages)) {
      this.#near.unobserve(sheet);
      this.#drop(sheet);
      sheet.remove();
    }
    while (sheets.length < pages) {
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.dataset.page = sheets.length;
      sheet.setAttribute('role', 'group');
      holder.append(sheet);
      sheets.push(sheet);
      this.#near.observe(sheet);
    }
    sheets.forEach((sheet, index) => {
      sheet.style.setProperty('--tall', `${(100 * height) / width}%`);
      sheet.setAttribute('aria-label', `Page ${labels[index] ?? index + 1}`);
      if (sheet.firstChild) this.#redraw(sheet);
    });
    if (fresh) holder.scrollTop = 0;
    this.#fit();
    this.#where();
  }

  /** Lists the headings of the body, each as a way to it. */
  #contents() {
    const outline = this.#shown?.outline ?? [];
    const select = this.#part('.outline');
    const first = new Option('Contents', '', true, true);
    first.disabled = true;
    const entries = outline.map(({ level, text }, index) => new Option(`${'  '.repeat(level - 1)}${text}`, index));
    select.replaceChildren(first, ...entries);
    select.hidden = outline.length < 2;
  }

  /** Goes to a heading, counted from 0, in the panes that are shown. */
  #heading(index) {
    const panes = this.#panes();
    const reading = panes.includes('reading');
    const place = this.#shown === this.#reading ? this.#file?.info.outline?.[index] : null;
    if (place && (panes.includes('pages') || !reading)) this.#go(place[2], place[3]);
    const entry = this.#shown?.outline[index];
    // With no pages beside it, the reading pane takes the reader to the heading.
    if (reading && entry) this.#visit(entry.id, !panes.includes('pages'));
  }

  /**
   * Gives the reading pane the look that the reader chose, and shows the
   * choice in the controls. With `keep`, the browser keeps the choice.
   */
  #dress(keep) {
    const look = this.#look;
    const pane = this.#part('.reading');
    const scroll = this.#part('.scroll');
    for (const control of pane.querySelectorAll('[data-look]')) {
      if (control.type === 'checkbox') control.checked = look[control.dataset.look];
      else control.value = look[control.dataset.look];
      // A value that is no longer offered gives way to the first one.
      if (control.tagName === 'SELECT' && control.selectedIndex < 0) look[control.dataset.look] = LOOK[control.dataset.look];
    }
    const letters = Number(look.letters) || 0;
    const set = {
      '--family': FONTS[look.font] ?? FONTS.sans,
      '--scale': String(Number(look.size) || 1),
      '--lines': String(Number(look.lines) || 1.5),
      '--gap': GAPS[look.lines] ?? '1em',
      '--letters': `${letters}em`,
      '--words': `${letters * 1.4}em`,
      '--measure': look.measure,
      '--align': look.align === 'justify' ? 'justify' : 'start',
      '--own-text': /^#[0-9a-f]{6}$/i.test(look.text) ? look.text : LOOK.text,
      '--own-paper': /^#[0-9a-f]{6}$/i.test(look.paper) ? look.paper : LOOK.paper,
    };
    for (const [name, value] of Object.entries(set)) pane.style.setProperty(name, value);
    pane.classList.remove('system', 'light', 'sepia', 'grey', 'dark', 'black', 'own');
    pane.classList.add(['light', 'sepia', 'grey', 'dark', 'black', 'own'].includes(look.colours) ? look.colours : 'system');
    for (const own of pane.querySelectorAll('.own')) own.hidden = look.colours !== 'own';
    scroll.classList.toggle('plain', !look.marks);
    scroll.classList.toggle('quiet', !look.notes);
    scroll.classList.toggle('bare', !look.about);
    if (keep) {
      try {
        localStorage.setItem(KEPT, JSON.stringify(look));
      } catch {
        // The choice then holds for this visit only.
      }
    }
    this.#wide();
    this.#where();
  }

  /** Shows the pages at their size on paper, or larger, or as wide as the pane. */
  #zoom(value) {
    const holder = this.#part('.pages');
    if (value) holder.style.setProperty('--wide', `calc(var(--natural) * ${Number(value)})`);
    else holder.style.removeProperty('--wide');
    this.#fit();
    this.#where();
  }

  /**
   * Reads what a file says to a reader who cannot see its pages, for the
   * reading pane and for the text that lies over the pages.
   */
  #study(file, source) {
    this.#reading = read(file, source);
    this.#prose(this.#reading);
    // Without a language of its own, the text is in no stated language.
    this.#part('.pages').lang = this.#reading?.lang ?? '';
    this.#warn();
  }

  /** Lists the warnings, for whoever writes the file: beside its source. */
  #warn() {
    const box = this.#part('.warn');
    const found = this.warnings;
    box.hidden = !found.length || !this.#panes().includes('source');
    const count = found.length === 1 ? '1 warning' : `${found.length} warnings`;
    box.querySelector('summary').textContent = `${count}: the file is valid, and some readers need more than it gives`;
    const items = found.map(({ code, line, message }) => {
      const item = document.createElement('li');
      item.append(`Line ${line}: ${message.replaceAll('`', '')} `, Object.assign(document.createElement('code'), { textContent: code }));
      return item;
    });
    box.querySelector('ul').replaceChildren(...items);
  }

  /**
   * Shows the body in the reading pane. With no body to show, what is
   * there stays, and looks out of date.
   */
  #prose(reading) {
    const holder = this.#part('.scroll');
    holder.classList.toggle('stale', !reading);
    if (!reading) return;
    this.#shown = reading;
    const tree = reading.tree();
    const key = JSON.stringify(tree, (name, value) => (name === 'value' ? undefined : value));
    const active = this.#root.activeElement;
    if (key === this.#shownKey) {
      // Only the form was filled in. Each field shows its value, and the
      // one that is being typed into stays as it is.
      const fields = new Map();
      const find = (node) => {
        if (typeof node === 'string') return;
        if (node.field) fields.set(node.attrs.id, node.field);
        node.children.forEach(find);
      };
      find(tree);
      for (const input of holder.querySelectorAll('input[id]')) {
        const field = fields.get(input.id);
        if (field && input !== active) this.#hold(input, [null, field.kind, field.option, field.value]);
      }
      return;
    }
    this.#shownKey = key;
    const held = holder.contains(active) ? active.id : '';
    for (const { url } of this.#pictures.values()) URL.revokeObjectURL(url);
    this.#pictures.clear();
    holder.replaceChildren(this.#element(tree, reading));
    if (held) holder.querySelector(`#${CSS.escape(held)}`)?.focus({ preventScroll: true });
    this.#contents();
    this.#wide();
  }

  /**
   * An element of the reading pane, from the tree that `pmd-read.js` gives.
   * The names of the elements and of their attributes are those of that
   * file, and never text of the document.
   */
  #element(node, reading) {
    if (typeof node === 'string') return document.createTextNode(node);
    const element = document.createElement(node.tag);
    for (const [name, value] of Object.entries(node.attrs)) element.setAttribute(name, value);
    if (node.field) this.#control(element, node.field);
    if (node.go) {
      element.addEventListener('click', (event) => {
        event.preventDefault();
        this.#visit(node.go);
      });
    }
    if (node.asset) {
      const picture = this.#picture(node.asset, reading);
      if (picture) element.src = picture.url;
      // An image is as large as layout takes it to be, where the pane has the room.
      if (picture?.size) [element.width, element.height] = picture.size;
    }
    element.append(...node.children.map((child) => this.#element(child, reading)));
    return element;
  }

  /** Makes a control of the reading pane fill in its form field. */
  #control(input, field) {
    const { name, kind, option } = field;
    if (kind === 'field') {
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.addEventListener('input', () => this.#fill(name, input.value, 300));
      input.addEventListener('change', () => this.#fill(name, input.value, 0));
    } else if (kind === 'check') {
      input.addEventListener('change', () => this.#fill(name, input.checked ? 'yes' : 'no', 0));
    } else {
      input.name = `pmd-${this.#id}-read-${name}`;
      input.addEventListener('change', () => this.#fill(name, option, 0));
    }
    this.#hold(input, [null, kind, option, field.value]);
  }

  /** An image asset as a still picture, for the reading pane. */
  #picture(id, reading) {
    if (this.#pictures.has(id)) return this.#pictures.get(id);
    const asset = reading.asset(id);
    if (!asset || !['image/png', 'image/jpeg', 'image/svg+xml'].includes(asset.type)) return null;
    const bytes = still(asset.type, asset.bytes);
    const picture = {
      url: URL.createObjectURL(new Blob([bytes], { type: asset.type })),
      size: asset.type === 'image/svg+xml' ? svgSize(new TextDecoder().decode(bytes)) : null,
    };
    this.#pictures.set(id, picture);
    return picture;
  }

  /**
   * Brings an element of the reading pane into view. With `focus`, a
   * program that reads the screen aloud goes on from there.
   */
  #visit(id, focus = true) {
    const holder = this.#part('.scroll');
    const target = holder.querySelector(`#${CSS.escape(id)}`);
    if (!target) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = target.getBoundingClientRect().top - holder.getBoundingClientRect().top + holder.scrollTop - 12;
    holder.scrollTo({ top, behavior: calm ? 'auto' : 'smooth' });
    if (!focus) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  /**
   * A table that is wider than the reading pane scrolls by itself. The
   * keyboard reaches it then, and it has a name.
   */
  #wide() {
    for (const box of this.#part('.scroll').querySelectorAll('.wide')) {
      const over = box.scrollWidth > box.clientWidth;
      if (over === box.hasAttribute('tabindex')) continue;
      if (over) {
        box.setAttribute('tabindex', '0');
        box.setAttribute('role', 'region');
        box.setAttribute('aria-label', box.querySelector('caption')?.textContent || 'Table');
      } else {
        for (const name of ['tabindex', 'role', 'aria-label']) box.removeAttribute(name);
      }
    }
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
    const panes = this.#panes();
    let index;
    if (panes.includes('reading') && !panes.includes('pages')) {
      // In the reading pane, the page in view is the one whose start was passed last.
      const scroll = this.#part('.scroll');
      const marks = this.#look.marks ? [...scroll.querySelectorAll('.pagemark')] : [];
      if (!marks.length) {
        this.#say(info.pages === 1 ? '1 page' : `${info.pages} pages`);
        return;
      }
      const middle = scroll.getBoundingClientRect().top + scroll.clientHeight / 2;
      const passed = marks.findLast((mark) => mark.getBoundingClientRect().top <= middle);
      index = passed ? Number(passed.id.slice('r-page-'.length)) : 0;
    } else {
      const holder = this.#part('.pages');
      const middle = holder.scrollTop + holder.clientHeight / 2;
      const sheets = [...holder.children];
      const at = sheets.findIndex((sheet) => sheet.offsetTop + sheet.offsetHeight >= middle);
      index = at < 0 ? sheets.length - 1 : at;
    }
    // A page may have a label that is not its number, such as "iv".
    const label = info.labels[index] ?? String(index + 1);
    const counted = `${index + 1} of ${info.pages}`;
    this.#say(label === String(index + 1) ? `Page ${counted}` : `Page ${label} (${counted})`);
  }

  #draw(sheet) {
    if (sheet.firstChild || !this.#file) return;
    const index = Number(sheet.dataset.page);
    const picture = new Blob([stillPage(this.#file.page(index))], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(picture);
    this.#urls.set(index, url);
    const image = Object.assign(new Image(), { src: url, alt: '', draggable: false });
    const text = this.#file.text(index);
    sheet.append(image, this.#layer(text, index), this.#fields(text.fields));
  }

  /** Draws a sheet again, and shows the new picture once it is ready. */
  async #redraw(sheet) {
    const file = this.#file;
    const index = Number(sheet.dataset.page);
    const picture = new Blob([stillPage(file.page(index))], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(picture);
    const image = Object.assign(new Image(), { src: url, alt: '', draggable: false });
    await image.decode().catch(() => {});
    if (file !== this.#file || !sheet.firstChild || !sheet.isConnected) {
      URL.revokeObjectURL(url);
      return;
    }
    URL.revokeObjectURL(this.#urls.get(index));
    this.#urls.set(index, url);
    const text = file.text(index);
    sheet.querySelector('img').replaceWith(image);
    sheet.querySelector('.layer').replaceWith(this.#layer(text, index));
    // Fields that are where they were stay, and so does the one typed into.
    const fields = sheet.querySelector('.fields');
    if (fields.dataset.key !== this.#key(text.fields)) {
      fields.replaceWith(this.#fields(text.fields));
      return;
    }
    fields.querySelectorAll('input').forEach((input, at) => {
      if (input !== this.#root.activeElement) this.#hold(input, text.fields[at]);
    });
  }

  #drop(sheet) {
    const index = Number(sheet.dataset.page);
    const url = this.#urls.get(index);
    if (url) URL.revokeObjectURL(url);
    this.#urls.delete(index);
    sheet.replaceChildren();
  }

  /** What says whether the fields of a page are where they were, with the names they had. */
  #key(fields) {
    return JSON.stringify(fields.map((field) => [field.toSpliced(3, 1), this.#reading?.field(field[0], field[2])]));
  }

  /** Makes a field show the value that the form section gives it. */
  #hold(input, [, kind, option, value]) {
    if (kind === 'field') input.value = value ?? '';
    else input.checked = kind === 'check' ? value === 'yes' : value === option;
  }

  /**
   * The form fields of a page, to lie over its picture. What is typed into
   * one goes into the form section of the text, and the page paints it.
   *
   * A field is named by the text of its label in the body. The choices of
   * one group are in one element, which the label of the group names, if
   * they follow one another on the page. If another field stands between
   * them, each choice says the label of the group before its own. A field
   * with no label is named by its own name.
   */
  #fields(fields) {
    const { width, height } = this.#file.info;
    const box = document.createElement('div');
    box.className = 'fields';
    box.dataset.key = this.#key(fields);
    box.style.width = `${width}px`;
    box.style.height = `${height}px`;
    // How many runs the choices of each group make on this page.
    const runs = new Map();
    fields.forEach(([name, kind], index) => {
      if (kind === 'choice' && !(fields[index - 1]?.[1] === 'choice' && fields[index - 1][0] === name)) {
        runs.set(name, (runs.get(name) ?? 0) + 1);
      }
    });
    let group = null;
    for (const field of fields) {
      const [name, kind, option, , x, y, w, h, face, size] = field;
      const input = document.createElement('input');
      input.type = { field: 'text', check: 'checkbox', choice: 'radio' }[kind];
      const said = name.replaceAll('-', ' ');
      const label = this.#reading?.field(name, option) ?? { name: null, group: null };
      if (kind !== 'choice') {
        input.setAttribute('aria-label', label.name ?? said);
        group = null;
      } else if (label.group && runs.get(name) > 1) {
        input.setAttribute('aria-label', `${label.group} ${label.name ?? option}`);
        group = null;
      } else if (label.group) {
        input.setAttribute('aria-label', label.name ?? option);
        if (group?.dataset.name !== name) {
          group = document.createElement('div');
          group.dataset.name = name;
          group.setAttribute('role', 'radiogroup');
          group.setAttribute('aria-label', label.group);
          box.append(group);
        }
      } else {
        input.setAttribute('aria-label', label.name ?? `${said}: ${option}`);
        group = null;
      }
      Object.assign(input.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${w}px`,
        height: `${h}px`,
      });
      if (kind === 'field') {
        input.style.font = `${size}px ${this.#family(face)}`;
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.addEventListener('input', () => this.#fill(name, input.value, 300));
        input.addEventListener('change', () => this.#fill(name, input.value, 0));
      } else if (kind === 'check') {
        input.addEventListener('change', () => this.#fill(name, input.checked ? 'yes' : 'no', 0));
      } else {
        input.name = `pmd-${this.#id}-${name}`;
        input.addEventListener('change', () => this.#fill(name, option, 0));
      }
      this.#hold(input, field);
      (group ?? box).append(input);
    }
    return box;
  }

  /**
   * Gives a form field a value, after `wait` milliseconds without another
   * one for the same field. A value that waits is written before the value
   * of another field is taken.
   */
  #fill(name, value, wait) {
    if (this.#typed && this.#typed.name !== name) this.#filled();
    clearTimeout(this.#typing);
    this.#typed = { name, value };
    if (wait) this.#typing = setTimeout(() => this.#filled(), wait);
    else this.#filled();
  }

  #filled() {
    clearTimeout(this.#typing);
    const typed = this.#typed;
    this.#typed = null;
    if (!typed) return;
    this.#change((file) => file.fill(typed.name, typed.value)).then(() => {
      if (!this.#part('.source').hidden) this.reveal('form', { end: true });
    });
  }

  /**
   * The text and the links of a page, to lie over its picture.
   *
   * Where the layout says which part of the body each word is of, the text
   * is given as the body has it. The lines of a part are together, and the
   * parts are in the order of the body, whatever the order in which they
   * are painted. A heading is a heading, with its level. What is of no part
   * of the body, such as a page number in the margin, is not read aloud.
   * The body says where a space is between two words, and a word says its
   * language if it is not that of the document. A link holds its words and
   * is named by them, and a link on several lines is one link.
   */
  #layer({ words, links }, index) {
    const { width, height } = this.#file.info;
    const layer = document.createElement('div');
    layer.className = 'layer';
    layer.style.width = `${width}px`;
    layer.style.height = `${height}px`;
    const said = this.#reading?.page(index);
    const known = said?.words.length === words.length && said.links.length === links.length;
    const notes = known ? said.words : [];
    const lang = this.#reading?.lang ?? null;

    // The words on one baseline, from left to right, that are of one part
    // are one line of text. The marker of a list item is on the line of
    // its item. Each word is as wide as the way to the next one, so every
    // word starts where the page has it, whatever the browser makes of the
    // font.
    let line = [];
    const lines = [line];
    words.forEach((word, at) => {
      const note = notes[at];
      const last = line.at(-1);
      const other = last && last.note?.kind !== 'marker' && last.note?.part !== note?.part;
      if (last && (last.word[2] !== word[2] || word[1] < last.word[1] || other)) lines.push((line = []));
      line.push({ word, note, at });
    });
    const parts = new Map();
    const spans = [];
    const rows = [];
    for (const line of lines.filter((line) => line.length)) {
      const tallest = line.reduce((a, b) => (b.word[3] > a.word[3] ? b : a)).word;
      const [face, , baseline, size] = tallest;
      const [ascent, descent] = this.#metrics[face] ?? [0.8, 0.2];
      const row = document.createElement('div');
      row.className = 'line';
      const left = line[0].word[1];
      // With a line as high as its text is large, this is where its baseline is.
      const top = baseline - (size * (1 + ascent - descent)) / 2;
      row.style.left = `${left}px`;
      row.style.top = `${top}px`;
      row.style.font = `${size}px/1 ${this.#family(face)}`;
      line.forEach(({ word: [face, x, , size, text], note, at }, place) => {
        const span = document.createElement('span');
        span.style.font = `${size}px/1 ${this.#family(face)}`;
        const next = line[place + 1];
        let apart = false;
        if (next) {
          span.style.width = `${next.word[1] - x}px`;
          // The body says whether a space is before the next word. Where
          // the words do not spell the body, a gap says so: what follows
          // without one, as a full stop does, is the same word.
          apart = note?.kind === 'marker' ? true : next.note?.gap;
          if (apart === undefined) {
            this.#pen.font = span.style.font;
            apart = next.word[1] - x - this.#pen.measureText(text).width > size / 10;
          }
        }
        span.textContent = apart ? `${text} ` : text;
        if (note?.lang && note.lang !== lang) span.lang = note.lang;
        // The control over a form field says its value.
        if (note?.value) span.setAttribute('aria-hidden', 'true');
        spans[at] = span;
        rows[at] = { row, left, top };
        row.append(span);
      });
      const { note } = line.find(({ note }) => note?.kind !== 'marker') ?? line[0];
      const key = note?.part ?? '';
      if (!parts.has(key)) {
        const part = document.createElement('div');
        part.className = 'part';
        if (note?.kind === 'heading') {
          part.setAttribute('role', 'heading');
          part.setAttribute('aria-level', note.level);
        }
        if (known && !key) part.setAttribute('aria-hidden', 'true');
        parts.set(key, { part, order: note?.order ?? Infinity });
      }
      parts.get(key).part.append(row);
    }
    const ordered = [...parts.values()].sort((a, b) => (a.order === b.order ? 0 : a.order < b.order ? -1 : 1));
    layer.append(...ordered.map(({ part }) => part));

    links.forEach(([target, x, y, w, h], at) => {
      const link = document.createElement('a');
      link.draggable = false;
      const place = target.startsWith('#') ? this.#file.info.anchors[target.slice(1)] : null;
      const address = place ? null : safe(target);
      if (place) {
        link.href = target;
        link.addEventListener('click', (event) => {
          event.preventDefault();
          this.#go(...place);
        });
      } else if (address) {
        link.href = address;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      } else {
        return;
      }
      const about = known ? said.links[at] : null;
      const under = (about?.words ?? []).filter((word) => rows[word].row === rows[about.words[0]].row);
      const inside = under.length && spans[under[0]].parentElement.className === 'line';
      if (inside) {
        // The link holds its words, so they are its text.
        spans[under[0]].before(link);
        link.append(...under.map((word) => spans[word]));
      } else {
        link.className = 'box';
        Object.assign(link.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
        layer.append(link);
      }
      // The first box of a link says all of it. Its other boxes are for the
      // mouse only.
      const name = about?.name ?? (inside ? null : place ? `Go to ${target.slice(1)}` : address);
      if (about && !about.first) {
        link.tabIndex = -1;
        link.setAttribute('aria-hidden', 'true');
      } else if (name && name !== link.textContent.trim()) {
        link.setAttribute('aria-label', name);
      }
    });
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

  /** Gives the text of the file, with what was changed in it, as a file. */
  #save() {
    const url = URL.createObjectURL(new Blob([this.#text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = this.#name.endsWith('.pmd') ? this.#name : `${this.#name}.pmd`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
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
