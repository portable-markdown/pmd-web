# Test documents for the accessibility proposals

Each document here goes with one accessibility proposal for the [specification](https://github.com/portable-markdown/spec), and holds the cases of that proposal, so that a viewer or another implementation can be tried on them.

Every document is valid PMD 0.1 as the reference implementation reads it today, with two exceptions. The two documents for direction have Hebrew and Arabic text, which the implementation does not lay out yet. They have no pages yet.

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

## Building the documents

The documents are built from the sources in `src`, so that they share their fonts and their style:

```
bun proposals/build.js
```

This writes each `.pmd` file and says how many pages the module gives it. `bun proposals/build.js assets` makes the three PNG images of `src/assets` again first. The fonts are those of the report sample of the specification.
