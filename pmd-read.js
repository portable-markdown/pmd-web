// What a PMD file says to a reader who cannot see its pages: the body with
// its structure, and what each word, link and form field of a page is.
//
//   import { read } from './pmd-read.js';
//   const reading = read(file, source);
//   reading.warnings;   // what the file lacks for some readers
//   reading.tree();     // the body as a tree of HTML elements, as objects
//   reading.page(0);    // the part of the body of every word of a page
//
// Nothing here needs a browser, so all of it is tested without one. The
// viewer makes real elements of the tree, and puts what `page` says on the
// text that lies over the picture of a page.
//
// The text, its order and its structure come from the body, as a program
// reads it. The layout says only where each part of the body is on the
// pages. It never says what the document says.

const OBJECT = '￼';
const SHY = '­';
const FIELDS = new Set(['field', 'check', 'choice']);

const blank = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r';
const squeeze = (text) => text.replace(/[ \t\r\n]+/g, ' ').trim();
/** Text without what is in no word: spaces, tabs, line ends and soft hyphens. */
const bare = (text) => text.replace(/[ \t\r\n­]/g, '');
const tag = (value) => (/^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/.test(value ?? '') ? value : null);
const way = (value) => (value === 'ltr' || value === 'rtl' ? value : null);

/** A link may lead to the web or to a mail address, and nowhere else. */
export function safe(target) {
  try {
    const url = new URL(target);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The characters of inlines, in order and without markup. `give` says what
 * stands for an image, a form field and a page reference: without it, each
 * is one object replacement character.
 */
function flat(inlines, give = {}) {
  let out = '';
  for (const node of inlines) {
    if (node.type === 'text' || node.type === 'code') out += node.text;
    else if (node.type === 'softbreak') out += ' ';
    else if (node.type === 'hardbreak') out += '\n';
    else if (node.type === 'image') out += give.image ? give.image(node) : OBJECT;
    else if (node.type === 'directive' && FIELDS.has(node.name)) out += give.field ? give.field(node) : OBJECT;
    else if (node.type === 'directive' && node.name === 'page') out += give.page ? give.page(node) : OBJECT;
    else out += flat(node.content ?? [], give);
  }
  return out;
}

/** The text of a heading, a paragraph or a cell, as a comment quotes it. */
export function text(inlines) {
  return flat(inlines).replace(/[ \t\r]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
}

/**
 * What inlines say when they name something, such as a form field or a
 * link: their text, with an image as its alternative text. `label` gives
 * what a page reference shows.
 */
export function named(inlines, label = () => '') {
  return squeeze(flat(inlines, { image: (node) => node.alt, field: () => '', page: label }));
}

/** Whether inlines hold an image, at any depth. */
function pictured(inlines) {
  return inlines.some((node) => node.type === 'image' || pictured(node.content ?? []));
}

/**
 * Which block of a figure is its caption, counted from 0, or -1. It is the
 * last block if that is a paragraph with no image in it, and otherwise the
 * first block if that is one. A figure of one block has no caption.
 */
export function caption(children) {
  if (children.length < 2) return -1;
  const fits = (block) => block.type === 'paragraph' && !pictured(block.content);
  if (fits(children.at(-1))) return children.length - 1;
  return fits(children[0]) ? 0 : -1;
}

/** The lists of blocks that a block holds. */
function held(block) {
  if (block.type === 'quote' || block.type === 'directive') return [block.children];
  return block.type === 'list' ? block.items : [];
}

/**
 * The inlines of every heading, paragraph and cell of blocks, in the order
 * of the body, each with the block and the row it is in.
 */
function* runs(blocks) {
  for (const block of blocks) {
    if (block.type === 'heading' || block.type === 'paragraph') yield { inlines: block.content, block, line: block.line };
    if (block.type === 'table') {
      for (const row of [...block.head, ...block.rows]) {
        for (const cell of row.cells) if (Array.isArray(cell)) yield { inlines: cell, block, line: row.line };
      }
    }
    for (const list of held(block)) yield* runs(list);
  }
}

/** Every inline of inlines, at any depth, in order. */
function* each(inlines) {
  for (const node of inlines) {
    yield node;
    if (node.content) yield* each(node.content);
  }
}

/**
 * What a valid file lacks for some readers. A warning is `{ code, line,
 * message }`, and the line is a line of the file. `doc` is the structure of
 * the document, as `PmdFile.json` gives it.
 *
 * - `no-title`: the meta section has no `title`.
 * - `no-lang`: the meta section has no `lang`.
 * - `empty-link`: a link has nothing that names it.
 * - `heading-gap`: a heading is more than one level below the one before it.
 * - `first-heading`: the first heading is not of level 1.
 */
export function warnings(doc, meta = 1) {
  const out = [];
  for (const key of ['title', 'lang']) {
    if (!doc.meta.some(([name]) => name === key)) {
      out.push({ code: `no-${key}`, line: meta, message: `the meta section has no \`${key}\`` });
    }
  }
  // A page reference shows a label, so it names a link. A form field names nothing.
  const names = (content) => /[^ \t\r\n]/.test(flat(content, { image: (node) => node.alt, field: () => '', page: () => '1' }));
  for (const { inlines, line } of [...runs(doc.body), ...runs(doc.comments ?? [])]) {
    for (const node of each(inlines)) {
      if (node.type === 'link' && !names(node.content)) {
        out.push({ code: 'empty-link', line, message: 'a link has nothing that names it' });
      }
    }
  }
  let before = null;
  for (const { block } of runs(doc.body)) {
    if (block.type !== 'heading') continue;
    if (before === null && block.level !== 1) {
      out.push({ code: 'first-heading', line: block.line, message: `the first heading has level ${block.level}, not 1` });
    } else if (before !== null && block.level > before + 1) {
      const message = `a heading of level ${block.level} follows a heading of level ${before}`;
      out.push({ code: 'heading-gap', line: block.line, message });
    }
    before = block.level;
  }
  return out.sort((a, b) => a.line - b.line);
}

/**
 * The cells of a table, each with the places it takes. `joined` says that
 * `<` and `^` join cells, as they do in a `table` directive, and
 * `headerColumns` is how many columns hold the headers of their rows.
 *
 * A cell is `{ row, col, rowspan, colspan, kind, content, at }`: its kind is
 * `column` for a cell of a header row, `row` for a header cell below the
 * header rows, and null for any other cell, and `at` is its number in the
 * row as it is written. `rows[r]` is the cells that start in a row, and
 * `place[r][c]` is the cell that takes a place.
 */
export function grid(table, { headerColumns = 0, joined = false } = {}) {
  const written = [...table.head, ...table.rows];
  const place = written.map(() => []);
  const rows = written.map((source, row) => ({ source, head: row < table.head.length, cells: [] }));
  const cells = [];
  written.forEach((source, row) => {
    source.cells.forEach((found, col) => {
      const join = Array.isArray(found) ? null : found.join;
      if (joined && join === 'before' && place[row][col - 1]) {
        const cell = (place[row][col] = place[row][col - 1]);
        if (cell.row === row) cell.colspan = Math.max(cell.colspan, col - cell.col + 1);
        return;
      }
      if (joined && join === 'above' && place[row - 1]?.[col]) {
        const cell = (place[row][col] = place[row - 1][col]);
        cell.rowspan = Math.max(cell.rowspan, row - cell.row + 1);
        return;
      }
      // Outside a table directive, a cell that holds `<` or `^` holds that text.
      const content = join ? [{ type: 'text', text: join === 'before' ? '<' : '^' }] : found;
      const kind = rows[row].head ? 'column' : col < headerColumns ? 'row' : null;
      const cell = { row, col, rowspan: 1, colspan: 1, kind, content, at: col };
      place[row][col] = cell;
      rows[row].cells.push(cell);
      cells.push(cell);
    });
  });
  return { rows, cells, place, headRows: table.head.length, headerColumns };
}

/**
 * The header cells of a cell, in the order in which they are said: its row
 * headers first, row by row from its first row and in each row from the
 * first column, and then its column headers, column by column from its
 * first column and in each column from the top down. A header comes once,
 * and a header with no text says nothing.
 */
export function headers({ place, headRows }, cell) {
  const found = [];
  const add = (header) => {
    if (header && header !== cell && !found.includes(header) && text(header.content) !== '') found.push(header);
  };
  for (let row = cell.row; row < cell.row + cell.rowspan; row++) {
    for (let col = 0; col < cell.col; col++) if (place[row][col]?.kind === 'row') add(place[row][col]);
  }
  for (let col = cell.col; col < cell.col + cell.colspan; col++) {
    for (let row = 0; row < Math.min(cell.row, headRows); row++) add(place[row][col]);
  }
  return found;
}

/**
 * What the body holds, found in one pass in the order of the body: its
 * parts, as the layout knows them, its headings, its links, counted from 0,
 * and its form fields with their labels.
 *
 * A part is known by a key: the line of the body that a heading, a
 * paragraph or a code block starts on, `<line>/<cell>` for a cell of the
 * table row on that line, and `m<line>` for the marker of a list item.
 */
function survey(doc, bodyLine) {
  const parts = new Map();
  const headings = [];
  const links = [];
  const fields = new Map();
  const labels = [];
  const part = (key, about) => {
    if (!parts.has(key)) parts.set(key, { key, order: parts.size, ...about });
  };
  const inline = (nodes, key) => {
    for (const node of nodes) {
      const attrs = node.attrs ?? {};
      if (node.type === 'link') {
        links.push({ n: links.length, target: node.target, content: node.content, part: key });
      } else if (node.type === 'directive' && node.name === 'page') {
        links.push({ n: links.length, target: `#${attrs.of ?? ''}`, content: [node], part: key });
      } else if (node.type === 'directive' && FIELDS.has(node.name) && attrs.name) {
        if (!fields.has(attrs.name)) {
          fields.set(attrs.name, { name: attrs.name, kind: node.name, options: [], label: null, labels: new Map() });
        }
        if (node.name === 'choice') fields.get(attrs.name).options.push(attrs.value ?? '');
      } else if (node.type === 'directive' && node.name === 'label') {
        labels.push(node);
      }
      if (node.content) inline(node.content, key);
    }
  };
  const block = (b, lang, dir) => {
    const line = b.line - bodyLine;
    lang = tag(b.attrs?.lang) ?? lang;
    dir = way(b.attrs?.dir) ?? dir;
    if (b.type === 'heading' || b.type === 'paragraph') {
      part(String(line), { kind: b.type, level: b.level, inlines: b.content, lang, dir });
      if (b.type === 'heading') headings.push(b);
      inline(b.content, String(line));
    } else if (b.type === 'code') {
      part(String(line), { kind: 'code', code: b.text, lang, dir: 'ltr' });
    } else if (b.type === 'table') {
      for (const row of [...b.head, ...b.rows]) {
        const about = { kind: 'cell', lang: tag(row.attrs?.lang) ?? lang, dir: way(row.attrs?.dir) ?? dir };
        row.cells.forEach((cell, at) => {
          if (!Array.isArray(cell)) return;
          const key = `${row.line - bodyLine}/${at}`;
          part(key, { ...about, inlines: cell });
          inline(cell, key);
        });
      }
    } else if (b.type === 'list') {
      for (const item of b.items) {
        if (item.length) part(`m${item[0].line - bodyLine}`, { kind: 'marker', lang, dir });
        for (const child of item) block(child, lang, dir);
      }
    } else {
      for (const list of held(b)) for (const child of list) block(child, lang, dir);
    }
  };
  const meta = new Map(doc.meta.map(([key, value]) => [key, value]).reverse());
  for (const b of doc.body) block(b, tag(meta.get('lang')), way(meta.get('dir')) ?? 'ltr');

  // A label is tied to its field by `for`. The first label of a field, of a
  // group or of a choice is its label.
  const honoured = new Set();
  for (const node of labels) {
    const { for: name, value } = node.attrs ?? {};
    const field = fields.get(name);
    if (!field || !named(node.content)) continue;
    if (value === undefined && !field.label) {
      field.label = node;
      honoured.add(node);
    } else if (value !== undefined && field.kind === 'choice' && field.options.includes(value) && !field.labels.has(value)) {
      field.labels.set(value, node);
      honoured.add(node);
    }
  }
  return { parts, headings, links, fields, honoured };
}

/**
 * Where the choices of a group can have one element around them, with the
 * label of the group as its name: a run of blocks that holds every choice
 * of the group and its label, and no other form field. Gives the runs of
 * each list of blocks, and the names of the groups that have one.
 */
function groups(body, { fields, honoured }) {
  const found = new Map();
  const wrapped = new Set();
  const named = [...fields.values()].filter((field) => field.kind === 'choice' && field.label);
  if (!named.length) return { found, wrapped };
  const about = (block) => {
    const names = new Set();
    const tally = new Map();
    const count = (name) => tally.set(name, (tally.get(name) ?? 0) + 1);
    for (const { inlines } of runs([block])) {
      for (const node of each(inlines)) {
        if (node.type !== 'directive') continue;
        if (FIELDS.has(node.name) && node.attrs?.name) {
          names.add(node.attrs.name);
          if (node.name === 'choice') count(node.attrs.name);
        } else if (honoured.has(node) && node.attrs.value === undefined) {
          count(node.attrs.for);
        }
      }
    }
    return { names, tally };
  };
  const visit = (list) => {
    for (const block of list) for (const inner of held(block)) visit(inner);
    const blocks = list.map(about);
    for (const { name, options } of named) {
      if (wrapped.has(name)) continue;
      const at = blocks.flatMap(({ tally }, index) => (tally.get(name) ? [index] : []));
      const all = at.reduce((sum, index) => sum + blocks[index].tally.get(name), 0);
      if (all !== options.length + 1) continue;
      const [lo, hi] = [at[0], at.at(-1)];
      if (blocks.slice(lo, hi + 1).some(({ names }) => [...names].some((other) => other !== name))) continue;
      found.set(list, [...(found.get(list) ?? []), { lo, hi, name }]);
      wrapped.add(name);
    }
  };
  visit(body);
  return { found, wrapped };
}

const unword = (word) => word.replace(/\\(.)/g, (_, c) => (c === 's' ? ' ' : c));

/**
 * The pages of a layout section, from its records. Lengths are in the units
 * of the layout: a thousandth of a point.
 *
 * A page is `{ label, parts, words, links, fields }`. `parts` is the keys of
 * the parts of the body that its `block` and `marker` records name, each
 * once, in the order of the records. A word is `{ x, baseline, size, text,
 * part, lang }`, a link `{ x, y, w, h, n, target, part }` and a field `{ x,
 * y, w, h, name, part }`. The part of a word of no part is the empty key.
 * The `n` of a link is its number in the body, if the record has one.
 */
export function records(record) {
  const pages = [];
  let page = null;
  let part = '';
  let lang = null;
  let size = 0;
  for (const line of record.split('\n')) {
    const words = line.split(' ');
    const numbers = words.slice(1, 5).map(Number);
    if (words[0] === 'page') {
      page = { label: unword(words.slice(3).join(' ')), parts: [], words: [], links: [], fields: [] };
      pages.push(page);
      part = '';
      lang = null;
    } else if (!page) {
      continue;
    } else if (words[0] === 'block' || words[0] === 'marker') {
      if (words[0] === 'marker') part = `m${words[1]}`;
      else if (words[1] === '0') part = '';
      else part = words.length > 2 ? `${words[1]}/${words[2]}` : words[1];
      if (part && !page.parts.includes(part)) page.parts.push(part);
    } else if (words[0] === 'lang') {
      lang = words[1] ?? null;
    } else if (words[0] === 'font') {
      size = numbers[1];
    } else if (words[0] === 'text') {
      for (let at = 2; at + 1 < words.length; at += 2) {
        page.words.push({ x: Number(words[at]), baseline: numbers[0], size, text: unword(words[at + 1]), part, lang });
      }
    } else if (words[0] === 'link') {
      const [x, y, w, h] = numbers;
      // A record with a number has one more word: the number stands before the target.
      const counted = words.length > 6;
      page.links.push({ x, y, w, h, n: counted ? Number(words[5]) : null, target: unword(words[counted ? 6 : 5]), part });
    } else if (words[0] === 'field') {
      const [x, y, w, h] = numbers;
      page.fields.push({ x, y, w, h, name: words[5], part, after: page.words.length });
    }
  }
  return pages;
}

/**
 * Counts words off against the text that they spell. The words of a part,
 * one after another, give its text once spaces, tabs and line ends are
 * taken out of both, so the text says where a space is between two words.
 *
 * Gives for each word `{ gap, at }`: whether the text has a space before
 * the word, and how many characters of the text, without spaces and soft
 * hyphens, come before it. Gives null if the words do not spell the text.
 */
export function countOff(words, spelled) {
  const chars = [...spelled];
  const out = [];
  let i = 0;
  let count = 0;
  for (const word of words) {
    const letters = [...word].filter((c) => !blank(c));
    let gap = false;
    const at = count;
    for (const [index, c] of letters.entries()) {
      for (;;) {
        if (i >= chars.length) return null;
        const t = chars[i];
        if (blank(t)) {
          if (index === 0) gap = true;
          i += 1;
        } else if (t === SHY) {
          // A soft hyphen is in no word. Where a line breaks at one, the
          // hyphen that layout adds, a word of its own, stands for it.
          i += 1;
          let next = i;
          while (next < chars.length && (blank(chars[next]) || chars[next] === SHY)) next += 1;
          if (c === '-' && letters.length === 1 && chars[next] !== '-') break;
        } else if (t === c) {
          i += 1;
          count += 1;
          break;
        } else {
          return null;
        }
      }
    }
    out.push({ gap, at });
  }
  for (; i < chars.length; i++) if (!blank(chars[i]) && chars[i] !== SHY) return null;
  return out;
}

const h = (tag, attrs = {}, ...children) => ({ tag, attrs, children: children.flat(Infinity) });

/** What a file says to a reader who cannot see its pages. See `read`. */
export class Reading {
  #doc;
  #source;
  #bodyLine;
  #found;
  #groups;
  #pages = [];
  #info;
  #form;
  #marks = { first: [], before: new Map(), inside: new Map(), after: new Map() };

  /** The title of the document, or null. */
  title;
  /** The language of the body, as a language tag, or null. */
  lang;
  /** The direction of the body: `ltr` or `rtl`. */
  dir;
  /** The warnings of the file, as `warnings` gives them. */
  warnings;
  /**
   * The headings of the body, in its order: `{ level, text, id }`, with the
   * id of the heading's element in the tree.
   */
  outline;
  /** The links of the body, counted from 0: `{ n, target, name, part }`. */
  links;

  constructor(doc, source, info, record) {
    const lines = source.split('\n');
    this.#doc = doc;
    this.#source = lines;
    this.#info = info;
    this.#bodyLine = lines.indexOf('%PMD:body') + 1;
    this.#form = new Map(doc.form ?? []);
    const meta = new Map(doc.meta.map(([key, value]) => [key, value]).reverse());
    this.title = meta.get('title') ?? null;
    this.lang = tag(meta.get('lang'));
    this.dir = way(meta.get('dir')) ?? 'ltr';

    const found = (this.#found = survey(doc, this.#bodyLine));
    this.#groups = groups(doc.body, found);
    this.outline = found.headings.map((b) => ({ level: b.level, text: named(b.content, this.#label), id: this.#heading(b) }));
    this.links = found.links.map(({ n, target, content, part }) => ({ n, target, name: named(content, this.#label), part }));

    // A warning that the checker gives itself is not given twice.
    const given = new Set((info.problems ?? []).map((problem) => problem.code));
    this.warnings = warnings(doc, Math.max(1, lines.indexOf('%PMD:meta') + 1)).filter(({ code }) => !given.has(code));

    if (record) {
      this.#pages = records(record);
      this.#spell();
      this.#number();
      this.#starts();
    }
  }

  /** The label of the page that the element with an id is on, if there are pages. */
  #label = (node) => {
    const place = this.#info.anchors?.[typeof node === 'string' ? node : node.attrs?.of];
    return place ? (this.#info.labels[place[0]] ?? String(place[0] + 1)) : '';
  };

  #heading(block) {
    return block.id ? `r-${block.id}` : `r-h${block.line - this.#bodyLine}`;
  }

  /** The text that the words of a part spell, as layout shows it. */
  #spelled(part) {
    if (part.kind === 'code') return part.code;
    return flat(part.inlines, {
      image: () => '',
      field: (node) => (node.name === 'field' ? (this.#form.get(node.attrs?.name) ?? '') : ''),
      page: this.#label,
    });
  }

  /** Counts the words of every part off against its text. */
  #spell() {
    const words = new Map();
    for (const page of this.#pages) {
      for (const word of page.words) {
        if (!word.part) continue;
        if (!words.has(word.part)) words.set(word.part, []);
        words.get(word.part).push(word);
      }
    }
    for (const [key, list] of words) {
      const part = this.#found.parts.get(key);
      if (!part || part.kind === 'marker') continue;
      const counted = countOff(list.map((word) => word.text), this.#spelled(part));
      counted?.forEach((found, index) => Object.assign(list[index], found));
    }
  }

  /**
   * Gives each box of a link the number of its link in the body, where the
   * record has none: the boxes of a part are those of its links, in order,
   * and the words in the boxes of a link spell its text.
   */
  #number() {
    const boxes = new Map();
    for (const page of this.#pages) {
      for (const link of page.links) {
        link.words = page.words.flatMap((word, index) => {
          const over = word.part === link.part && word.x >= link.x && word.x < link.x + link.w;
          return over && word.baseline > link.y && word.baseline <= link.y + link.h ? [index] : [];
        });
        link.said = bare(link.words.map((index) => page.words[index].text).join(''));
        if (!boxes.has(link.part)) boxes.set(link.part, []);
        boxes.get(link.part).push(link);
      }
    }
    for (const [key, list] of boxes) {
      if (list.every((link) => link.n !== null)) continue;
      const links = this.#found.links
        .filter((link) => link.part === key)
        .map(({ n, target, content }) => ({ n, target, said: bare(flat(content, { image: () => '', field: () => '', page: this.#label })) }));
      let at = 0;
      let so = '';
      for (const box of list) {
        const fits = (index) => {
          const link = links[index];
          return link.target === box.target && link.said.startsWith((index === at ? so : '') + box.said);
        };
        let index = at;
        while (index < links.length && !fits(index)) index += 1;
        if (index === links.length) continue;
        if (index !== at) so = '';
        at = index;
        box.n = links[at].n;
        so += box.said;
        if (so === links[at].said) {
          at += 1;
          so = '';
        }
      }
    }
    for (const page of this.#pages) {
      const seen = new Set();
      for (const link of page.links) {
        link.first = link.n === null || !seen.has(link.n);
        seen.add(link.n);
      }
    }
  }

  /**
   * Finds where each page starts in the body: at the first part, in the
   * order of the body, that its records name. If the page before names
   * that part too, the page starts inside it, at the first of its words
   * that is on the page.
   */
  #starts() {
    const { parts } = this.#found;
    const marks = this.#marks;
    const put = (map, key, mark) => map.set(key, [...(map.get(key) ?? []), mark]);
    let last = null;
    this.#pages.forEach((page, index) => {
      const mark = { label: page.label, index };
      const known = page.parts.map((key) => parts.get(key)).filter(Boolean);
      const first = known.reduce((a, b) => (!a || b.order < a.order ? b : a), null);
      if (!first) {
        if (last) put(marks.after, last.key, mark);
        else marks.first.push(mark);
        return;
      }
      const word = page.words.find((word) => word.part === first.key);
      if (index > 0 && this.#pages[index - 1].parts.includes(first.key)) {
        put(marks.inside, first.key, { ...mark, at: word?.at ?? 0 });
      } else {
        put(marks.before, first.key, mark);
      }
      last = known.reduce((a, b) => (b.order > a.order ? b : a), last ?? first);
    });
  }

  /**
   * What the layout says of a page, for the text that lies over its
   * picture. Gives null if the file has no pages.
   *
   * `words` has for each word of the page, in the order of its records, `{
   * part, kind, level, order, lang, gap, link, value }`: the key of its
   * part, what the part is, the level of a heading, the place of the part
   * in the order of the body, the language of the word, whether the body
   * has a space before it (undefined if its words do not spell its part),
   * the number of the link box that it lies in, and whether it shows the
   * value of a form field. `links` has for each link box `{ n, first, name,
   * words }`: the number of its link in the body, whether it is the first
   * box of that link on the page, the text that names the link, and the
   * words that lie in it.
   */
  page(index) {
    const page = this.#pages[index];
    if (!page) return null;
    const { parts } = this.#found;
    const words = page.words.map((word) => {
      const part = parts.get(word.part);
      const lang = word.lang ?? part?.lang ?? null;
      return { part: word.part, kind: part?.kind ?? null, level: part?.level, order: part?.order ?? Infinity, lang, gap: word.gap };
    });
    const links = page.links.map((link, at) => {
      for (const word of link.words) words[word].link ??= at;
      return { n: link.n, first: link.first, name: (link.n !== null && this.links[link.n]?.name) || null, words: link.words };
    });
    for (const field of page.fields) {
      page.words.forEach((word, at) => {
        const inside = at >= field.after && word.x >= field.x && word.x < field.x + field.w;
        if (inside && word.baseline > field.y && word.baseline <= field.y + field.h) words[at].value = true;
      });
    }
    return { words, links };
  }

  /**
   * What names a form field: `{ name, group }`. The name is the text of the
   * field's label, or of the label of the one choice with that value. The
   * group is the text of the label of a group of choices. Each is null
   * where the body has no such label.
   */
  field(name, option = null) {
    const field = this.#found.fields.get(name);
    if (!field) return { name: null, group: null };
    const say = (node) => (node ? named(node.content) : null);
    if (field.kind !== 'choice') return { name: say(field.label), group: null };
    return { name: say(field.labels.get(option)), group: say(field.label) };
  }

  /**
   * An asset of the file: `{ type, bytes }`, or null. The bytes of an asset
   * are read from the text of the file.
   */
  asset(id) {
    const asset = (this.#doc.assets ?? []).find((asset) => asset.id === id);
    if (!asset) return null;
    const lines = [];
    for (let at = asset.line; at < this.#source.length && !this.#source[at].startsWith('%PMD:'); at++) lines.push(this.#source[at]);
    try {
      if (asset.encoding === 'utf8') return { type: asset.mediaType, bytes: new TextEncoder().encode(lines.join('\n')) };
      return { type: asset.mediaType, bytes: Uint8Array.from(atob(lines.join('')), (c) => c.charCodeAt(0)) };
    } catch {
      return null;
    }
  }

  /**
   * The document as a tree of HTML elements, each `{ tag, attrs, children
   * }`, where a child is an element or a string. Three kinds of element
   * need more than their attributes, and say so:
   *
   * - `field`: `{ name, kind, option, value }` on the control of a form field.
   * - `go`: on a link to a place of the body, the id of its element in the tree.
   * - `asset`: on an image, the id of its asset.
   *
   * The tree is the body in the order of the body, with the role that each
   * element has: headings with their levels, lists, tables whose header
   * cells are tied to their cells, figures with their captions, notes, a
   * table of contents, labelled form fields and comments. Where the file
   * has pages, the tree says where each page starts.
   */
  tree() {
    const bodyLine = this.#bodyLine;
    const { fields, honoured } = this.#found;
    const { found: grouped, wrapped } = this.#groups;
    const marks = this.#marks;
    const label = this.#label;

    const common = (node) => {
      const attrs = {};
      if (node.id) attrs.id = `r-${node.id}`;
      if (tag(node.attrs?.lang)) attrs.lang = node.attrs.lang;
      if (way(node.attrs?.dir)) attrs.dir = node.attrs.dir;
      return attrs;
    };

    // The start of a page is said in the words of the viewer, which are English.
    const mark = ({ label, index }, inline) => {
      const attrs = { class: 'pagemark', role: 'doc-pagebreak', id: `r-page-${index}`, lang: 'en', 'aria-label': `Page ${label}` };
      return h(inline ? 'span' : 'div', attrs, `Page ${label}`);
    };
    const before = (key, inline) => (marks.before.get(key) ?? []).map((found) => mark(found, inline));
    const after = (key) => (marks.after.get(key) ?? []).map((found) => mark(found, false));
    /** What counts the characters of a part, to put a page start inside it. */
    const counter = (key) => ({ count: 0, pending: [...(marks.inside.get(key) ?? [])] });
    const due = (state) => {
      const out = [];
      while (state?.pending.length && state.pending[0].at <= state.count) out.push(mark(state.pending.shift(), true));
      return out;
    };
    const rest = (state) => (state ? state.pending.splice(0).map((found) => mark(found, true)) : []);
    const cut = (string, state) => {
      if (!state?.pending.length) {
        if (state) state.count += [...bare(string)].length;
        return [string];
      }
      const out = [];
      let from = 0;
      let at = 0;
      for (const c of string) {
        if (!blank(c) && c !== SHY) {
          const marks = due(state);
          if (marks.length) {
            if (at > from) out.push(string.slice(from, at));
            out.push(...marks);
            from = at;
          }
          state.count += 1;
        }
        at += c.length;
      }
      if (from < string.length) out.push(string.slice(from));
      return out;
    };
    const skip = (string, state) => {
      if (state) state.count += [...bare(string)].length;
    };

    const control = (node, state) => {
      const { name, value: option = null } = node.attrs ?? {};
      const field = fields.get(name);
      if (!field) return [];
      const at = field.options.indexOf(option);
      const id = node.name === 'choice' ? `rf-${name}-${at}` : `rf-${name}`;
      const attrs = { id, type: { field: 'text', check: 'checkbox', choice: 'radio' }[node.name] };
      const value = this.#form.get(name) ?? null;
      if (node.name === 'field') skip(value ?? '', state);
      if (node.name !== 'choice') {
        if (!field.label) attrs['aria-label'] = name.replaceAll('-', ' ');
      } else {
        // The label of the group is said with a choice that no element groups.
        const own = field.labels.has(option);
        const loose = field.label && !wrapped.has(name);
        if (!own) attrs['aria-label'] = option;
        if (loose) attrs['aria-labelledby'] = `rl-${name} ${own ? `rl-${name}-${at}` : id}`;
      }
      return [{ tag: 'input', attrs, children: [], field: { name, kind: node.name, option, value } }];
    };

    const directive = (node, state, plain) => {
      const attrs = node.attrs ?? {};
      const inside = () => inlines(node.content ?? [], state, plain);
      if (node.name === 'page') {
        const shown = label(node);
        skip(shown, state);
        const said = shown ? { lang: 'en', 'aria-label': `page ${shown}` } : { lang: 'en', 'aria-label': `Go to ${attrs.of}` };
        return [{ ...h('a', { href: `#r-${attrs.of}`, class: 'pageref', ...said }, shown || '→'), go: `r-${attrs.of}` }];
      }
      if (FIELDS.has(node.name)) return plain ? [] : control(node, state);
      if (node.name === 'label' && honoured.has(node) && !plain) {
        const field = fields.get(attrs.for);
        if (attrs.value !== undefined) {
          const at = field.options.indexOf(attrs.value);
          return [h('label', { for: `rf-${attrs.for}-${at}`, id: `rl-${attrs.for}-${at}` }, inside())];
        }
        if (field.kind === 'choice') return [h('span', { id: `rl-${attrs.for}` }, inside())];
        return [h('label', { for: `rf-${attrs.for}`, id: `rl-${attrs.for}` }, inside())];
      }
      if (node.name === 'mark') return [h('mark', common(node), inside())];
      // Any other inline directive is read as its content.
      const said = common(node);
      return Object.keys(said).length ? [h('span', said, inside())] : inside();
    };

    const link = (node, state, plain) => {
      const children = inlines(node.content, state, plain);
      let attrs;
      let go;
      if (node.target.startsWith('#')) {
        go = `r-${node.target.slice(1)}`;
        attrs = { href: `#${go}` };
      } else {
        const href = safe(node.target);
        if (!href) return children;
        attrs = { href, target: '_blank', rel: 'noopener noreferrer' };
      }
      // A link with nothing that names it is named by where it leads.
      if (!named(node.content, label)) attrs['aria-label'] = go ? `Go to ${node.target.slice(1)}` : attrs.href;
      return [{ ...h('a', attrs, children), ...(go ? { go } : {}) }];
    };

    const image = (node) => {
      // An image whose alternative text is empty is decoration.
      const alt = node.alt.trim() === '' ? '' : node.alt;
      if (node.target.startsWith('asset:')) return [{ ...h('img', { alt }), asset: node.target.slice(6) }];
      // Nothing comes from outside the file.
      return alt ? [h('span', { role: 'img', 'aria-label': alt }, alt)] : [];
    };

    const inline = (node, state, plain) => {
      switch (node.type) {
        case 'text':
          return cut(node.text, state);
        case 'code':
          return [h('code', {}, cut(node.text, state))];
        case 'emph':
          return [h('em', {}, inlines(node.content, state, plain))];
        case 'strong':
          return [h('strong', {}, inlines(node.content, state, plain))];
        case 'softbreak':
          return [' '];
        case 'hardbreak':
          return [h('br')];
        case 'image':
          return image(node);
        case 'link':
          return link(node, state, plain);
        case 'directive':
          return directive(node, state, plain);
        default:
          return [];
      }
    };
    const inlines = (nodes, state, plain) => nodes.flatMap((node) => inline(node, state, plain));

    // Comments: a reply stands in the comment that it answers.
    const comments = this.#doc.comments ?? [];
    const replies = (id) => (id ? comments.filter((c) => c.attrs?.re === id) : []);
    const placed = new Set();
    const comment = (c, reply) => {
      placed.add(c);
      const { by = '', date, quote } = c.attrs ?? {};
      const kind = reply ? 'Reply' : c.children.length ? 'Comment' : 'Highlight';
      const head = h('p', { class: 'by' }, h('b', {}, by), date ? [', ', h('time', { datetime: date }, date)] : [], quote ? [', on ', h('q', {}, quote)] : []);
      const attrs = { class: 'comment', role: 'group', 'aria-label': `${kind} by ${by}` };
      if (c.id) attrs.id = `rc-${c.id}`;
      return h('div', attrs, head, blocks(c.children, true), replies(c.id).map((r) => comment(r, true)));
    };
    const about = (line) => {
      const here = comments.filter((c) => !placed.has(c) && !c.attrs?.re && Number(c.attrs?.at) === line);
      return here.map((c) => comment(c, false));
    };

    const table = (b, around, plain) => {
      const columns = Number(around?.attrs?.['header-columns'] ?? 0) || 0;
      const g = grid(b, { headerColumns: columns, joined: Boolean(around) });
      // The headers of a cell are named where its row and its column do not say them all.
      const complex = g.headRows > 1 || columns > 1 || g.cells.some((cell) => cell.colspan > 1 || cell.rowspan > 1);
      const id = (cell) => `rh-${b.line}-${cell.row}-${cell.col}`;
      const cellOf = (row) => (cell) => {
        const key = `${row.source.line - bodyLine}/${cell.at}`;
        const state = plain ? null : counter(key);
        const attrs = {};
        if (cell.kind) attrs.scope = cell.kind === 'column' ? 'col' : 'row';
        if (cell.colspan > 1) attrs.colspan = String(cell.colspan);
        if (cell.rowspan > 1) attrs.rowspan = String(cell.rowspan);
        if (complex) {
          if (cell.kind) attrs.id = id(cell);
          const above = headers(g, cell);
          if (above.length) attrs.headers = above.map(id).join(' ');
        }
        const align = b.align[cell.col];
        if (align && align !== 'none') attrs.class = align;
        const starts = plain ? [] : before(key, true);
        // A page that starts in a header cell is not part of what the cell
        // says to the cells under it or beside it.
        if (cell.kind && (starts.length || state?.pending.length)) attrs['aria-label'] = named(cell.content, label);
        return h(cell.kind ? 'th' : 'td', attrs, starts, inlines(cell.content, state, plain), rest(state));
      };
      const row = (row) => h('tr', common(row.source), row.cells.map(cellOf(row)));
      const head = g.rows.filter((row) => row.head);
      const below = g.rows.filter((row) => !row.head);
      return h('table', around ? common(around) : {}, head.length ? h('thead', {}, head.map(row)) : [], below.length ? h('tbody', {}, below.map(row)) : []);
    };

    // A comment is about the block that starts on its line: the innermost
    // of them, which is made first.
    const block = (b, plain) => {
      const made = shaped(b, plain);
      return plain ? made : [...made, ...about(b.line - bodyLine)];
    };

    const shaped = (b, plain) => {
      const key = String(b.line - bodyLine);
      const state = plain ? null : counter(key);
      const start = plain ? [] : before(key, false);
      const end = () => (plain ? [] : after(key));
      switch (b.type) {
        case 'heading': {
          const attrs = plain ? {} : { ...common(b), id: this.#heading(b), tabindex: '-1' };
          return [...start, h(`h${b.level}`, attrs, inlines(b.content, state, plain), rest(state)), ...end()];
        }
        case 'paragraph':
          return [...start, h('p', {}, inlines(b.content, state, plain), rest(state)), ...end()];
        case 'code': {
          const code = h('code', b.info ? { 'data-info': b.info } : {}, cut(b.text, state), rest(state));
          return [...start, h('pre', { dir: 'ltr' }, code), ...end()];
        }
        case 'quote':
          return [h('blockquote', {}, blocks(b.children, plain))];
        case 'list': {
          const items = b.items.map((item) => {
            const marker = item.length && !plain ? before(`m${item[0].line - bodyLine}`, false) : [];
            return h('li', {}, marker, blocks(item, plain));
          });
          return [h(b.ordered ? 'ol' : 'ul', b.ordered && b.start !== 1 ? { start: String(b.start) } : {}, items)];
        }
        case 'table':
          return [h('div', { class: 'wide' }, table(b, null, plain))];
        case 'rule':
          return [h('hr')];
        case 'directive':
          return section(b, plain);
        default:
          return [];
      }
    };

    const section = (b, plain) => {
      if (b.name === 'page-break') return [];
      if (b.name === 'table') {
        const inner = b.children.find((child) => child.type === 'table');
        if (!inner) return [];
        const made = table(inner, b, plain);
        const at = b.children.findIndex((child) => child.type === 'paragraph');
        if (at >= 0) {
          const text = b.children[at];
          const key = String(text.line - bodyLine);
          const state = plain ? null : counter(key);
          const below = at > b.children.indexOf(inner);
          const attrs = below ? { class: 'below' } : {};
          made.children.unshift(h('caption', attrs, plain ? [] : before(key, true), inlines(text.content, state, plain), rest(state)));
        }
        // What is said about the table or its caption comes after the table.
        const lines = plain ? [] : [inner.line, ...(at >= 0 ? [b.children[at].line] : [])];
        return [h('div', { class: 'wide' }, made), ...lines.flatMap((line) => about(line - bodyLine))];
      }
      if (b.name === 'figure') {
        const at = caption(b.children);
        return [h('figure', common(b), blocks(b.children, plain, (made) => {
          for (const node of made[at] ?? []) if (node.tag === 'p') node.tag = 'figcaption';
        }))];
      }
      if (b.name === 'note') return [h('div', { ...common(b), role: 'note', class: 'note' }, blocks(b.children, plain))];
      if (b.name === 'contents') {
        // A table of contents is named by its heading, if it starts with one.
        const first = b.children[0];
        const name = first?.type === 'heading' && !plain ? { 'aria-labelledby': this.#heading(first) } : { 'aria-label': 'Contents' };
        return [h('nav', { ...common(b), ...name }, blocks(b.children, plain))];
      }
      // Any other directive is a group of blocks with no role of its own.
      if (!b.children.length && !b.id) return [];
      return [h('div', common(b), blocks(b.children, plain))];
    };

    const blocks = (list, plain, change) => {
      const made = list.map((b) => block(b, plain));
      change?.(made);
      for (const { lo, hi, name } of plain ? [] : (grouped.get(list) ?? [])) {
        const group = h('div', { role: 'radiogroup', 'aria-labelledby': `rl-${name}` }, made.slice(lo, hi + 1));
        for (let at = lo; at <= hi; at++) made[at] = at === lo ? [group] : [];
      }
      return made.flat();
    };

    // The keys are words of the format, and the values are in the language of the document.
    const meta = this.#doc.meta.map(([key, value]) => [h('dt', {}, key), h('dd', { lang: this.lang ?? '' }, value)]);
    const about_ = meta.length ? [h('details', { class: 'about', lang: 'en' }, h('summary', {}, 'About this document'), h('dl', {}, meta))] : [];
    const body = [...marks.first.map((found) => mark(found, false)), ...blocks(this.#doc.body, false)];
    // A comment about the whole document comes after the body, and so does
    // one whose block the body no longer has.
    const others = comments.filter((c) => !placed.has(c) && !c.attrs?.re).map((c) => comment(c, false));
    const last = others.length ? [h('div', { class: 'comments', role: 'group', lang: 'en', 'aria-label': 'Comments on the document' }, others)] : [];
    return h('article', { class: 'read', lang: this.lang ?? '', dir: this.dir }, about_, body, last);
  }
}

/**
 * Reads what a file says to a reader who cannot see its pages. `file` is an
 * open `PmdFile` and `source` is its text. Gives null for a text that does
 * not parse. A file that parses and is not valid has no pages, and still
 * has its body.
 */
export function read(file, source) {
  let doc;
  try {
    doc = file.json();
  } catch {
    return null;
  }
  let record = null;
  if (file.info.valid) {
    try {
      record = file.record();
    } catch {
      // A file with no layout is read without its pages.
    }
  }
  return new Reading(doc, source, file.info, record);
}
