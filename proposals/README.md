# Test documents for the accessibility proposals

Each document here goes with one proposal for the [specification](https://github.com/portable-markdown/spec), and shows what the viewer of this repository does with it. `index.html` shows them in the viewer, with what to check in each: run `bun run serve` and open `/proposals/`.

Every document is valid PMD 0.1 as the reference implementation reads it today, with two exceptions. The two documents for direction have Hebrew and Arabic text, which the implementation does not lay out yet. They have no pages, and the viewer shows their text in its reading view.

| Document | Proposal | What it shows |
|:--|:--|:--|
| `01-field-labels` | [Issue 1](https://github.com/portable-markdown/spec/issues/1), [pull request 14](https://github.com/portable-markdown/spec/pull/14) | A label for a field, for a box to tick and for each choice of a group. A label for the group. A label that holds a link and an image. A field with no label. A group whose choices are apart. |
| `02-words-and-text` | [Issue 2](https://github.com/portable-markdown/spec/issues/2), [pull request 21](https://github.com/portable-markdown/spec/pull/21) | Words that the markup splits, a word that holds a space, soft hyphens, the text that layout makes (a list marker, a page reference, a margin box, the value of a field), code, and a paragraph that runs over two pages. |
| `03-structure` | [Issue 3](https://github.com/portable-markdown/spec/issues/3), [pull request 16](https://github.com/portable-markdown/spec/pull/16) | Every element that a viewer gives a role to: headings of six levels, blocks of text, lists, a table that runs over two pages, an image and a figure, a form, a page reference, a passage in another language and comments. |
| `04-directive-meaning` | [Issue 4](https://github.com/portable-markdown/spec/issues/4), [pull request 15](https://github.com/portable-markdown/spec/pull/15) | Four figures and their captions, a note, a table of contents, a highlighted passage, and a directive with a name that the format does not know. |
| `05-images` | [Issue 5](https://github.com/portable-markdown/spec/issues/5), [pull request 17](https://github.com/portable-markdown/spec/pull/17) | Alternative text, with and without markup. Two images that are decoration. An image that is a link. An animated PNG, and an SVG image with an animation element, an animation in its style and a script. |
| `06-link-numbers` | [Issue 6](https://github.com/portable-markdown/spec/issues/6), [pull request 13](https://github.com/portable-markdown/spec/pull/13) | A link on two lines, links side by side that lead to one place, links that are named by the body, a link with no content, page references, and links in a heading, a list and a table. |
| `07-reading-view` | [Issue 7](https://github.com/portable-markdown/spec/issues/7), [pull request 18](https://github.com/portable-markdown/spec/pull/18) | Page labels that are not page numbers, a page that starts inside a paragraph, a table that is wider than a narrow window, a form and a comment. |
| `08-warnings` | [Issue 8](https://github.com/portable-markdown/spec/issues/8), [pull request 12](https://github.com/portable-markdown/spec/pull/12) | A valid file with eight warnings: no title, no language, a first heading that is not of level 1, two headings that skip a level and three links with no name. |
| `09-direction` | [Issue 9](https://github.com/portable-markdown/spec/issues/9), [pull request 20](https://github.com/portable-markdown/spec/pull/20) | Passages that read from right to left in a body that reads from left to right: a block, a passage inside a line, a row of a table, and code, which always reads from left to right. |
| `09-direction-rtl` | The same | A body that reads from right to left, with a list, a table and passages that read from left to right. |
| `10-check-and-choice` | [Issue 10](https://github.com/portable-markdown/spec/issues/10) | Boxes to tick and the choices of one group, which the default style paints as the same square. |
| `11-table-headers` | [Issue 11](https://github.com/portable-markdown/spec/issues/11), [pull request 19](https://github.com/portable-markdown/spec/pull/19) | Tables with one header row, with a header column, with joined header cells, with two header columns, and with a header that has no text. Under each table is what a reader hears in a cell. |

A document says in its own text what to look for, case by case, so it can be read without this page.

## What the viewer does for each proposal

The viewer does what the proposals ask of a viewer, with files as they are today. Where a proposal adds something to the format, the viewer reads it if a file has it, and works it out from the body if not.

- **Labels (1).** A control on a page and in the reading view is named by the text of its label. The choices of a group are in one element that the label of the group names.
- **Words and text (2).** The viewer counts the words of each block off against the text of the body. So the text layer of a page has the spaces of the body, and the viewer knows the word at which a page starts.
- **Structure (3).** In the text layer of a page, the lines of a block are together and in the order of the body, a heading has its level, a passage in another language says so, and text that is of no block is hidden from a program that reads aloud. The reading view has the whole structure: lists, tables, quotes, figures and notes.
- **Directives (4).** A figure has its caption, a note is a note, a table of contents is a landmark, and a highlighted passage is marked text.
- **Images (5).** An image has its alternative text without markup, and an image with none is decoration. An image is one still picture, on a page and in the reading view.
- **Links (6).** The boxes of one link are one link, which a reader reaches once and which is named by its text in the body.
- **Reading view (7).** The `Reading` button shows the body as one column of text. The reader chooses its font, its size, its spacing, its width and its colours, and the viewer keeps the choices.
- **Warnings (8).** With the source open, the viewer lists what a valid file does not give to some readers. The `warnings` property of the element has the same list.
- **Direction (9).** The reading view reads the `dir` key of the meta section and the `dir` attribute, and code always reads from left to right.
- **Boxes and choices (10).** A box to tick is a checkbox and a choice is a radio button, though their pictures are the same.
- **Table headers (11).** In the reading view, a cell names its header cells: those of its row first, then those of its column.

## What it does not do

- On a page, the fields of a form come after the text of the page, and a table has no rows and cells. The reading view has both in their places.
- An SVG image is made still by taking out the elements and rules that are known to move it. This is not a proof that nothing moves.
- The words that the viewer itself says, such as "Page 3" and "Comment by", are English.
- Nobody has gone through these documents with a screen reader yet. The checks in `pmd-read.test.js` and in `browsers/checks.js` say what the viewer gives to one, and not what one makes of it.

## Building the documents

The documents are built from the sources in `src`, so that they share their fonts and their style:

```
bun proposals/build.js
```

This writes each `.pmd` file and says how many pages the module gives it. `bun proposals/build.js assets` makes the three PNG images of `src/assets` again first. The fonts are those of the report sample of the specification.
