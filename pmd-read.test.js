// Checks what the viewer gives a reader who cannot see the pages: the rules
// of `pmd-read.js`, on the samples of the specification and on the documents
// of the `proposals` directory.
//
//   bun run build && bun test

import { beforeAll, describe, expect, test } from 'bun:test';
import { compile, open } from './pmd.js';
import { caption, countOff, grid, headers, named, read, records, text, warnings } from './pmd-read.js';

const here = import.meta.dir;
let module;

beforeAll(async () => {
  module = await compile(await Bun.file(`${here}/pmd.wasm`).bytes());
});

/** Opens a file of this repository and reads it. */
async function study(path) {
  const source = await Bun.file(`${here}/${path}`).text();
  const file = await open(source, module);
  return { source, file, reading: read(file, source) };
}

/** Opens a document from the lines of its body, with no style. */
async function body(lines, meta = ['title: Test', 'lang: en']) {
  const source = ['%PMD-0.1', '%PMD:meta', ...meta, '%PMD:body', ...lines, '%PMD:end', ''].join('\n');
  const file = await open(source, module);
  return { source, file, doc: file.json(), reading: read(file, source) };
}

/** Every element of a tree that `fits`, in order. */
function all(node, fits, found = []) {
  if (typeof node === 'string') return found;
  if (fits(node)) found.push(node);
  for (const child of node.children) all(child, fits, found);
  return found;
}
const tagged = (tree, tag) => all(tree, (node) => node.tag === tag);
/** The text of an element, as a reader gets it. */
const said = (node) => (typeof node === 'string' ? node : node.children.map(said).join(''));
/** The text of the header cells that a cell names, in the order it names them. */
function heard(tree, cell) {
  const ids = (cell.attrs.headers ?? '').split(' ').filter(Boolean);
  return ids.map((id) => said(all(tree, (node) => node.attrs.id === id)[0]));
}

describe('warnings', () => {
  test('a file with a title, a language, named links and headings in order has none', async () => {
    const { doc } = await body(['# One', '', '## Two', '', 'A [link](https://example.org/).']);
    expect(warnings(doc)).toEqual([]);
  });

  test('a file with no title and no language has two', async () => {
    const { doc } = await body(['Text.'], ['date: 2026-12-11']);
    expect(warnings(doc, 2).map(({ code, line }) => [code, line])).toEqual([['no-title', 2], ['no-lang', 2]]);
  });

  test('a link is named by text, by code, by the alternative text of an image and by a page reference', async () => {
    const { doc } = await body([
      '# Top {#top}',
      '',
      '[](https://example.org/1) [ ](https://example.org/2) [![](https://example.org/i.png)](https://example.org/3)',
      '',
      '[`x`](https://example.org/4) [![Logo](https://example.org/i.png)](https://example.org/5) [:page{of=top}](#top) [**b**](#top)',
    ]);
    const found = warnings(doc);
    expect(found.map(({ code }) => code)).toEqual(['empty-link', 'empty-link', 'empty-link']);
    // The line of a warning is a line of the file: the body marker is on line 5.
    expect(found.every(({ line }) => line === 8)).toBe(true);
  });

  test('the first heading is of level 1', async () => {
    const codes = async (lines) => warnings((await body(lines)).doc).map(({ code, line, message }) => [code, line, message]);
    expect(await codes(['A paragraph.', '', '> ## Two, in a quote', '', '### Three'])).toEqual([['first-heading', 8, 'the first heading has level 2, not 1']]);
    expect(await codes(['# One', '', '## Two'])).toEqual([]);
    expect(await codes(['No heading at all.'])).toEqual([]);
  });

  test('a heading may be any number of levels above the one before it, and one below', async () => {
    const { doc } = await body(['### Three', '', '# One', '', '### Three again', '', '#### Four', '', '> ###### Six, in a quote', '', '## Two']);
    expect(warnings(doc).map(({ code, message }) => [code, message])).toEqual([
      ['first-heading', 'the first heading has level 3, not 1'],
      ['heading-gap', 'a heading of level 3 follows a heading of level 1'],
      ['heading-gap', 'a heading of level 6 follows a heading of level 4'],
    ]);
  });
});

describe('text', () => {
  test('the name that inlines give has no markup, and an image gives its alternative text', async () => {
    const { doc } = await body(['Date of **arrival**', '(see the [calendar](https://example.org/)) ![in the hall](https://example.org/i.png) `now`']);
    expect(named(doc.body[0].content)).toBe('Date of arrival (see the calendar) in the hall now');
    expect(text(doc.body[0].content)).toBe('Date of arrival (see the calendar) ￼ now');
  });

  test('the caption of a figure is its last paragraph without an image, or else its first', () => {
    const image = { type: 'paragraph', content: [{ type: 'emph', content: [{ type: 'image', target: 'asset:a', alt: '' }] }] };
    const words = { type: 'paragraph', content: [{ type: 'text', text: 'Words.' }] };
    const table = { type: 'table', align: [], head: [], rows: [] };
    expect(caption([image, words])).toBe(1);
    expect(caption([words, table])).toBe(0);
    expect(caption([words, image, words])).toBe(2);
    expect(caption([image, table])).toBe(-1);
    expect(caption([words])).toBe(-1);
  });
});

describe('words', () => {
  test('the body says where a space is between two words', () => {
    const found = countOff(['un', 'believ', 'able,', 'he', 'said.'], 'unbelievable, he\nsaid.');
    expect(found.map(({ gap }) => gap)).toEqual([false, false, false, true, true]);
    expect(found.map(({ at }) => at)).toEqual([0, 2, 8, 13, 15]);
  });

  test('a word may hold a space, and the spaces of code are in its words', () => {
    expect(countOff(['1 /', '2'], '1 / 2').map(({ gap }) => gap)).toEqual([false, true]);
    expect(countOff(['if', '(x)', '{', '    y;', '}'], 'if (x) {\n    y;\n}')).not.toBeNull();
  });

  test('a soft hyphen is in no word, and the hyphen at a line end stands for it', () => {
    expect(countOff(['inter', 'nation', 'al'], 'inter­nation­al').map(({ gap }) => gap)).toEqual([false, false, false]);
    const broken = countOff(['inter', '-', 'nation', 'al.'], 'inter­nation­al.');
    expect(broken.map(({ at }) => at)).toEqual([0, 5, 5, 11]);
    // A hyphen of the body is a character like any other.
    expect(countOff(['well', '-', 'known'], 'well-known').map(({ at }) => at)).toEqual([0, 4, 5]);
  });

  test('words that do not spell the text are not counted off', () => {
    expect(countOff(['5.400,00'], '5400.00')).toBeNull();
    expect(countOff(['one'], 'one two')).toBeNull();
    expect(countOff(['one', 'two'], 'one')).toBeNull();
  });

  test('a link record is read with the number of its link and without it', () => {
    const [page] = records(
      ['version 1', 'face f', 'page 100 200 iv', 'block 3', 'link 1 2 3 4 #end', 'link 5 6 7 8 2 https://example.org/a\\sb', 'font 0 10000 000000', 'text 50 10 a\\sb 20 c\\\\', 'marker 5', 'block 5', 'block 7 2', 'block 0', 'text 60 10 foot'].join('\n'),
    );
    expect(page.label).toBe('iv');
    expect(page.links.map(({ n, target, part }) => [n, target, part])).toEqual([[null, '#end', '3'], [2, 'https://example.org/a b', '3']]);
    expect(page.words.map(({ text, part, size }) => [text, part, size])).toEqual([['a b', '3', 10000], ['c\\', '3', 10000], ['foot', '', 10000]]);
    expect(page.parts).toEqual(['3', 'm5', '5', '7/2']);
  });
});

describe('tables', () => {
  const cell = (words) => [{ type: 'text', text: words }];
  const join = (how) => ({ join: how });
  // The example of joined cells in section 3.5 of the specification.
  const example = {
    align: ['left', 'right', 'right', 'right', 'right'],
    head: [
      { line: 1, cells: [cell('Region'), cell('2025'), join('before'), cell('2026'), join('before')] },
      { line: 2, cells: [join('above'), cell('Net'), cell('VAT'), cell('Net'), cell('VAT')] },
    ],
    rows: [
      { line: 4, cells: [cell('North'), cell('120'), cell('26'), cell('140'), cell('31')] },
      { line: 5, cells: [cell('South'), cell('80'), cell('18'), cell('no figures'), join('before')] },
    ],
  };
  const names = (found) => found.map((header) => header.content[0].text);

  test('a cell takes the places that join it', () => {
    const { place, rows } = grid(example, { headerColumns: 1, joined: true });
    expect([place[0][0].rowspan, place[0][1].colspan, place[3][3].colspan]).toEqual([2, 2, 2]);
    expect(place[1][0]).toBe(place[0][0]);
    expect(rows.map((row) => row.cells.length)).toEqual([3, 4, 5, 4]);
    expect([place[0][0].kind, place[1][2].kind, place[2][0].kind, place[2][1].kind]).toEqual(['column', 'column', 'row', null]);
  });

  test('the row headers of a cell come first, then its column headers, each once', () => {
    const table = grid(example, { headerColumns: 1, joined: true });
    const at = (row, col) => names(headers(table, table.place[row][col]));
    expect(at(2, 4)).toEqual(['North', '2026', 'VAT']);
    expect(at(3, 3)).toEqual(['South', '2026', 'Net', 'VAT']);
    expect(at(1, 3)).toEqual(['2026']);
    expect(at(2, 0)).toEqual(['Region']);
    // A cell of a header row that is in a header column is a column header only.
    expect(at(0, 1)).toEqual([]);
  });

  test('outside a table directive, `<` and `^` are text, and no column holds headers', () => {
    const table = grid(example);
    expect(table.cells.length).toBe(20);
    expect(table.place[0][2].content[0].text).toBe('<');
    expect(names(headers(table, table.place[2][4]))).toEqual(['<', 'VAT']);
  });
});

describe('the samples of the specification', () => {
  test.each(['article', 'report', 'form'])('every word of %s is counted off against the body', async (name) => {
    const { file, reading } = await study(`pmd-rs/spec/samples/${name}.pmd`);
    for (let index = 0; index < file.info.pages; index++) {
      const { words, links } = reading.page(index);
      const found = file.text(index);
      expect(words.length).toBe(found.words.length);
      expect(links.length).toBe(found.links.length);
      for (const word of words) if (word.part && word.kind !== 'marker') expect(word.gap).toBeDefined();
    }
  });

  test('in the invoice, only the numbers that the style gives marks are not counted off', async () => {
    const { file, reading } = await study('pmd-rs/spec/samples/invoice.pmd');
    const missed = reading.page(0).words.flatMap((word, at) => (word.part && word.gap === undefined ? [file.text(0).words[at][4]] : []));
    expect(missed).toEqual(['1.200', '4,50', '5.400,00', '61,90', '1.238,00', '0,12', '42,00', '-18,00', '-18,00', '6.662,00', '1.465,64', '8.127,64']);
  });

  test('the text of a page is in the order of the body, with what is of no part last', async () => {
    const { file, reading } = await study('pmd-rs/spec/samples/invoice.pmd');
    const { words } = reading.page(0);
    // A cell of two rows is painted after the rest of its first row.
    const painted = words.map((word) => word.order).filter((order) => order !== Infinity);
    expect(painted.some((order, at) => at > 0 && order < painted[at - 1])).toBe(true);
    const margin = words.flatMap((word, at) => (word.part ? [] : [file.text(0).words[at][4]]));
    expect(margin).toEqual(['1 /', '1']);
    expect(words.filter((word) => word.kind === 'heading').map((word) => word.level)).toContain(2);
  });

  test('a link of a page is named by the body', async () => {
    const { reading } = await study('pmd-rs/spec/samples/article.pmd');
    expect(reading.page(0).links.slice(0, 2)).toEqual([
      { n: 0, first: true, name: 'Why fixed layout', words: [27, 28, 29] },
      { n: 1, first: true, name: '1', words: [30] },
    ]);
    expect(reading.outline.length).toBe(21);
    expect(reading.outline[2]).toEqual({ level: 2, text: 'Why fixed layout', id: 'r-why' });
  });

  test('the reading view of the report has its structure, its comments and its page starts', async () => {
    const { reading } = await study('pmd-rs/spec/samples/report.pmd');
    const tree = reading.tree();
    expect([tree.tag, tree.attrs.lang, tree.attrs.dir]).toEqual(['article', 'en', 'ltr']);
    expect(tagged(tree, 'h2').map(said)).toEqual(['Results', 'Appendix']);
    expect(tagged(tree, 'th').every((cell) => cell.attrs.scope === 'col')).toBe(true);
    expect(tagged(tree, 'figcaption').map(said)).toEqual(['Q3 revenue by region, in millions of euros.']);
    expect(tagged(tree, 'img').map((image) => [image.attrs.alt, image.asset])).toEqual([['Bar chart of Q3 revenue by region', 'revenue-chart'], ['Company logo', 'logo']]);
    expect(all(tree, (node) => node.attrs.role === 'note').length).toBe(1);
    expect(tagged(tree, 'mark').map(said)).toEqual(['unaudited']);
    expect(tagged(tree, 'pre')[0].attrs.dir).toBe('ltr');
    expect(all(tree, (node) => node.attrs.class === 'pagemark').map((mark) => mark.attrs['aria-label'])).toEqual(['Page 1', 'Page 2']);
    // The second page starts at the heading that a page break stands before.
    const blocks = tree.children.map((child) => child.attrs?.id);
    expect(blocks.indexOf('r-page-1')).toBe(blocks.indexOf('r-appendix') - 1);
    const comments = all(tree, (node) => node.attrs.class === 'comment');
    expect(comments.map((comment) => comment.attrs['aria-label'])).toEqual(['Comment by Sam Lee', 'Reply by Jane Doe', 'Highlight by Sam Lee', 'Comment by Jane Doe']);
    // A comment comes after the block that it is about, and a reply is in its comment.
    expect(tree.children[tree.children.indexOf(comments[0]) - 1].tag).toBe('p');
    expect(comments[0].children).toContain(comments[1]);
    expect(reading.asset('logo').type).toBe('image/png');
    expect([...reading.asset('logo').bytes.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    expect(new TextDecoder().decode(reading.asset('revenue-chart').bytes)).toStartWith('<svg ');
  });

  test('a file with no pages is still read', async () => {
    const { file, reading } = await study('pmd-rs/spec/samples/minimal.pmd');
    expect(file.info.valid).toBe(false);
    expect(tagged(reading.tree(), 'h1').map(said)).toEqual(['Hello']);
    expect(reading.page(0)).toBeNull();
    expect(reading.warnings.map(({ code }) => code)).toEqual(['no-lang']);
    expect(read(await open('%PMD-0.1\n%PMD:body\nText.\n', module), '')).toBeNull();
  });
});

describe('the documents of the proposals', () => {
  const documents = {
    '01-field-labels': [2, []],
    '02-words-and-text': [5, []],
    '03-structure': [3, []],
    '04-directive-meaning': [3, []],
    '05-images': [2, []],
    '06-link-numbers': [2, ['empty-link']],
    '07-reading-view': [3, []],
    '08-warnings': [1, ['no-title', 'no-lang', 'first-heading', 'heading-gap', 'empty-link', 'empty-link', 'empty-link', 'heading-gap']],
    '09-direction': [undefined, []],
    '09-direction-rtl': [undefined, []],
    '10-check-and-choice': [1, []],
    '11-table-headers': [2, []],
  };

  test.each(Object.entries(documents))('%s opens, and has the warnings that it is written to have', async (name, [pages, codes]) => {
    const { file, reading } = await study(`proposals/${name}.pmd`);
    expect(file.info.pages).toBe(pages);
    expect(file.info.problems.filter((problem) => !problem.warning).map((problem) => problem.code)).toEqual(pages ? [] : [name.endsWith('rtl') ? 'unsupported-script' : 'not-implemented']);
    expect(reading.warnings.map(({ code }) => code)).toEqual(codes);
    expect(tagged(reading.tree(), 'h1').length + tagged(reading.tree(), 'h2').length).toBeGreaterThan(0);
  });

  test('1: a form field is named by its label', async () => {
    const { file, reading } = await study('proposals/01-field-labels.pmd');
    const names = {};
    for (let index = 0; index < file.info.pages; index++) {
      for (const [name, , option] of file.text(index).fields) names[option ? `${name}=${option}` : name] = reading.field(name, option);
    }
    expect(names).toEqual({
      'full-name': { name: 'Full name', group: null },
      email: { name: 'Email address', group: null },
      newsletter: { name: 'Send me the newsletter', group: null },
      'answer=email': { name: 'By email', group: 'How should we answer you?' },
      'answer=phone': { name: 'By telephone', group: 'How should we answer you?' },
      'answer=post': { name: 'By post', group: 'How should we answer you?' },
      member: { name: 'Membership number', group: null },
      arrival: { name: 'Date of arrival (see the calendar) in the hall', group: null },
      'lunch=standard': { name: 'Standard', group: 'Lunch' },
      remark: { name: null, group: null },
      'lunch=vegetarian': { name: 'Vegetarian', group: 'Lunch' },
      'lunch=none': { name: null, group: 'Lunch' },
      'voucher-code': { name: null, group: null },
    });

    const tree = reading.tree();
    const inputs = Object.fromEntries(tagged(tree, 'input').map((input) => [input.attrs.id, input]));
    const labels = tagged(tree, 'label').map((label) => [label.attrs.for, said(label)]);
    expect(labels).toContainEqual(['rf-full-name', 'Full name']);
    expect(labels).toContainEqual(['rf-answer-1', 'By telephone']);
    expect(inputs['rf-full-name'].field).toEqual({ name: 'full-name', kind: 'field', option: null, value: 'Ada Lovelace' });
    expect(inputs['rf-newsletter'].attrs.type).toBe('checkbox');
    // One element holds the group whose choices follow its label.
    const [group] = all(tree, (node) => node.attrs.role === 'radiogroup');
    expect(group.attrs['aria-labelledby']).toBe('rl-answer');
    expect(tagged(group, 'input').map((input) => input.field.option)).toEqual(['email', 'phone', 'post']);
    expect(said(all(tree, (node) => node.attrs.id === 'rl-answer')[0])).toBe('How should we answer you?');
    expect(inputs['rf-answer-0'].attrs['aria-labelledby']).toBeUndefined();
    // No element can hold a group with another field between its choices.
    expect(inputs['rf-lunch-0'].attrs['aria-labelledby']).toBe('rl-lunch rl-lunch-0');
    expect([inputs['rf-lunch-2'].attrs['aria-label'], inputs['rf-lunch-2'].attrs['aria-labelledby']]).toEqual(['none', 'rl-lunch rf-lunch-2']);
    expect(inputs['rf-voucher-code'].attrs['aria-label']).toBe('voucher code');
  });

  test('2: the words of every part spell its text, and a page may start inside a paragraph', async () => {
    const { file, reading } = await study('proposals/02-words-and-text.pmd');
    const missed = [];
    const hyphens = [];
    for (let index = 0; index < file.info.pages; index++) {
      const found = file.text(index).words;
      reading.page(index).words.forEach((word, at) => {
        if (word.part && word.kind !== 'marker' && word.gap === undefined) missed.push(found[at][4]);
        if (found[at][4] === '-' && word.kind === 'paragraph') hyphens.push(word.gap);
      });
    }
    expect(missed).toEqual(['5.400,00', '-18,00']);
    // The hyphen that layout adds at a line end has no space before it.
    expect(hyphens.length).toBeGreaterThan(2);
    expect(hyphens.every((gap) => gap === false)).toBe(true);
    const value = reading.page(1).words.flatMap((word, at) => (word.value ? [file.text(1).words[at][4]] : []));
    expect(value).toEqual(['New', 'York']);

    const tree = reading.tree();
    const marks = all(tree, (node) => node.attrs.class === 'pagemark');
    expect(marks.map((mark) => mark.attrs['aria-label'])).toEqual(['Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5']);
    const long = tagged(tree, 'p').find((p) => p.children.includes(marks[4]));
    const at = long.children.indexOf(marks[4]);
    const first = file.text(4).words[reading.page(4).words.findIndex((word) => word.kind === 'paragraph')][4];
    expect(long.children[at + 1]).toStartWith(first);
    expect(said(long).replace('Page 5', '')).toBe(said(long).replace('Page 5', '').replace(/\s+/g, ' '));
  });

  test('3: a header row that is painted again is of no part, and the table is one table', async () => {
    const { file, reading } = await study('proposals/03-structure.pmd');
    const again = reading.page(2).words.flatMap((word, at) => (word.part ? [] : [file.text(2).words[at][4]]));
    expect(again.slice(0, 5)).toEqual(['Depot', 'In', 'stock', 'On', 'order']);
    const tree = reading.tree();
    expect(tagged(tree, 'table').length).toBe(1);
    expect(tagged(tagged(tree, 'table')[0], 'tr').length).toBe(31);
    // Page 3 starts in a header cell, which still says its own text only to its row.
    const [starts] = tagged(tree, 'th').filter((cell) => all(cell, (node) => node.attrs.role === 'doc-pagebreak').length);
    expect(said(starts)).toBe('Page 3Oxford');
    expect(starts.attrs['aria-label']).toBe('Oxford');
    expect(tagged(tree, 'th').filter((cell) => cell.attrs['aria-label']).length).toBe(1);
    expect([1, 2, 3, 4, 5, 6].map((level) => tagged(tree, `h${level}`).length > 0)).toEqual([true, true, true, true, true, true]);
    expect(all(tree, (node) => node.attrs.lang === 'fr').map(said)).toEqual(['liberté, égalité, fraternité']);
    const french = reading.page(0).words.flatMap((word, at) => (word.lang === 'fr' ? [file.text(0).words[at][4]] : []));
    expect(french).toEqual(['liberté,', 'égalité,', 'fraternité']);
  });

  test('4: a figure has its caption, and a name in the other form means nothing', async () => {
    const tree = (await study('proposals/04-directive-meaning.pmd')).reading.tree();
    const figures = tagged(tree, 'figure');
    expect(figures.map((figure) => figure.children.findIndex((child) => child.tag === 'figcaption'))).toEqual([1, 0, -1, 1]);
    const [nav] = tagged(tree, 'nav');
    expect(nav.attrs['aria-labelledby']).toBe('r-contents');
    expect(all(tree, (node) => node.attrs.role === 'note').length).toBe(1);
    expect(tagged(tree, 'mark').map(said)).toEqual(['not yet audited']);
  });

  test('5: an image with no alternative text is decoration', async () => {
    const tree = (await study('proposals/05-images.pmd')).reading.tree();
    const alts = tagged(tree, 'img').map((image) => image.attrs.alt);
    expect(alts.slice(0, 4)).toEqual(['A bar chart: Europe 4.8, Americas 6.9, Asia 2.4', '', '', 'The signed contract, page 2, with the stamp']);
    const [link] = tagged(tree, 'a').filter((a) => tagged(a, 'img').length);
    expect([link.attrs['aria-label'], tagged(link, 'img')[0].attrs.alt]).toEqual([undefined, 'The home page of the example']);
  });

  test('6: the boxes of a link have its number, and a link with no box is counted', async () => {
    const { reading } = await study('proposals/06-link-numbers.pmd');
    const boxes = reading.page(0).links;
    const long = boxes.filter((box) => box.n === 2);
    expect(long.map((box) => box.first)).toEqual([true, false]);
    expect(long[0].name).toBe('the long name of a place that is far away from the start of this document and takes two lines');
    expect(boxes.filter((box) => [3, 4, 5].includes(box.n)).map((box) => box.name)).toEqual(['First', 'second', 'third']);
    expect(boxes.find((box) => box.n === 7)).toMatchObject({ name: 'The specification', words: [] });
    expect(boxes.some((box) => box.n === 8)).toBe(false);
    expect(reading.links[8]).toMatchObject({ target: '#top', name: '' });
    expect(boxes.find((box) => box.n === 9).name).toBe('this one');
    expect(boxes.every((box) => box.n !== null)).toBe(true);
  });

  test('7: the pages have their labels in the reading view', async () => {
    const { reading } = await study('proposals/07-reading-view.pmd');
    const tree = reading.tree();
    expect(all(tree, (node) => node.attrs.class === 'pagemark').map((mark) => said(mark))).toEqual(['Page i', 'Page 1', 'Page 2']);
    expect(all(tree, (node) => node.attrs.class === 'pageref').map((link) => [said(link), link.go])).toContainEqual(['i', 'r-top']);
  });

  test('9: a file with no pages has the direction of its text', async () => {
    const mixed = (await study('proposals/09-direction.pmd')).reading.tree();
    expect(mixed.attrs.dir).toBe('ltr');
    expect(all(mixed, (node) => node.attrs.dir === 'rtl').map((node) => [node.tag, node.attrs.lang])).toEqual([['div', 'he'], ['span', 'he'], ['tr', 'he'], ['div', 'he']]);
    expect(tagged(mixed, 'pre').map((pre) => pre.attrs.dir)).toEqual(['ltr']);
    expect(all(mixed, (node) => node.attrs.class === 'pagemark')).toEqual([]);
    const whole = (await study('proposals/09-direction-rtl.pmd')).reading;
    expect([whole.lang, whole.dir, whole.tree().attrs.dir]).toEqual(['ar', 'rtl', 'rtl']);
  });

  test('11: a cell names its headers in the order of the rule', async () => {
    const tree = (await study('proposals/11-table-headers.pmd')).reading.tree();
    const tables = tagged(tree, 'table');
    const cell = (table, words) => all(tables[table], (node) => (node.tag === 'td' || node.tag === 'th') && said(node) === words);
    // A table that its rows and columns describe needs no more than scopes.
    expect(all(tables[1], (node) => node.attrs.headers).length).toBe(0);
    expect(cell(1, 'North')[0].attrs.scope).toBe('row');
    expect(cell(0, 'North')[0].tag).toBe('td');
    expect(heard(tree, cell(2, '31')[0])).toEqual(['North', '2026', 'VAT']);
    expect(heard(tree, cell(2, 'no figures')[0])).toEqual(['South', '2026', 'Net', 'VAT']);
    expect(cell(2, 'Region')[0].attrs).toMatchObject({ scope: 'col', rowspan: '2' });
    expect(heard(tree, cell(3, '3')[0])).toEqual(['Leeds', '48', 'Received']);
    expect(heard(tree, cell(3, '48')[0])).toEqual(['Leeds', 'Week']);
    expect(tagged(tables[1], 'caption').map(said)).toEqual(['Sales by region, in thousands of euros.']);
  });
});
