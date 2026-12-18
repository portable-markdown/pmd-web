// What a reader does with the viewer, and what the viewer has to show for it.
//
// These functions run inside a page that has a pmd-view with the article of
// the samples in it, and a button with `data-sample` for each sample. The runner sends each one to the
// browser as text, so a function uses nothing outside its own body, and it
// answers with text.

/** Waits for the first sample and says which browser this is. */
export async function ready() {
  const view = document.querySelector('pmd-view');
  if (!view.info) await new Promise((resolve) => view.addEventListener('pmd-open', resolve, { once: true }));
  await document.fonts.ready;
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const agent = navigator.userAgent;
  const found = agent.match(/(Firefox|Chrome)\/[\d.]+/) ?? agent.match(/Version\/([\d.]+) (Safari)/);
  // A WebKit view that is not Safari says only which WebKit it is.
  if (!found) return agent.match(/AppleWebKit\/[\d.]+/)?.[0] ?? agent;
  return found[2] ? `${found[2]}/${found[1]}` : found[0];
}

/** Where a drag over the first three lines of the first page starts and stops. */
export function ends() {
  const root = document.querySelector('pmd-view').shadowRoot;
  root.host.scrollIntoView({ block: 'start', behavior: 'instant' });
  root.querySelector('.pages').scrollTop = 0;
  const lines = root.querySelectorAll('.layer .line');
  const first = lines[0].getBoundingClientRect();
  const last = lines[2].getBoundingClientRect();
  return JSON.stringify({
    from: [first.left + 1, first.top + first.height / 2],
    to: [last.right - 1, last.top + last.height / 2],
  });
}

/** The text that is selected, which it then lets go of. */
export function selected() {
  const root = document.querySelector('pmd-view').shadowRoot;
  const selection = getSelection();
  let text = selection.toString();
  // Safari says where a selection inside a shadow tree is, and not what it holds.
  if (!text && selection.getComposedRanges) {
    const [found] = selection.getComposedRanges({ shadowRoots: [root] });
    if (found) {
      const range = new Range();
      range.setStart(found.startContainer, found.startOffset);
      range.setEnd(found.endContainer, found.endOffset);
      text = range.toString();
    }
  }
  selection.removeAllRanges();
  return text;
}

/** Goes through the viewer. Gives `[{ name, ok, said }]` as JSON. */
export async function checks() {
  const results = [];
  const errors = [];
  addEventListener('error', (event) => errors.push(event.message));
  addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));

  const view = document.querySelector('pmd-view');
  const root = view.shadowRoot;
  const one = (selector) => root.querySelector(selector);
  const all = (selector) => [...root.querySelectorAll(selector)];
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const expect = (holds, said) => {
    if (!holds) throw new Error(said);
  };
  const same = (found, wanted, what) => expect(found === wanted, `${what} is ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
  /** Waits for an event of the viewer, and then for the pages to be drawn. */
  const next = (name, settle = 500) =>
    new Promise((resolve, reject) => {
      const late = setTimeout(() => reject(new Error(`the viewer sent no ${name}`)), 8000);
      view.addEventListener(name, () => (clearTimeout(late), setTimeout(resolve, settle)), { once: true });
    });
  /** Changes the text of the file as typing would. */
  const type = async (from, to) => {
    const area = one('textarea');
    expect(area.value.includes(from), `the text has no ${JSON.stringify(from)}`);
    area.focus();
    area.value = area.value.replace(from, to);
    area.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await next('pmd-edit');
  };
  const choose = async (sample) => {
    document.querySelector(`[data-sample="${sample}"]`).click();
    await next('pmd-open', 700);
  };
  const drawn = async (pictures) => {
    await Promise.all(pictures.map((picture) => picture.decode().catch(() => {})));
    expect(pictures.length > 0 && pictures.every((picture) => picture.naturalWidth > 0), 'a picture is not drawn');
  };
  const painted = () => all('.line').map((line) => line.textContent);
  const state = () => one('.state').textContent;
  const step = async (name, run) => {
    try {
      results.push({ name, ok: true, said: (await run()) ?? '' });
    } catch (error) {
      results.push({ name, ok: false, said: error.message });
    }
  };

  await step('the article has its pages', async () => {
    same(view.info.pages, 4, 'the number of pages');
    same(state(), 'Page i (1 of 4)', 'the page shown');
    await drawn(all('.sheet img'));
    expect(all('.layer a').length > 0, 'the page has no links');
    expect([...document.fonts].every((font) => font.status === 'loaded'), 'a font of the file is not loaded');
    same(all('.sections button').map((button) => button.textContent).join(' '), 'Meta Body Style', 'the list of sections');
    expect(one('.pages').clientHeight < innerHeight, 'the viewer is as high as its pages, so nothing scrolls inside it');
  });

  await step('a sheet has the shape of its page', () => {
    const wanted = view.info.width / view.info.height;
    for (const sheet of all('.sheet')) {
      const { width, height } = sheet.getBoundingClientRect();
      expect(Math.abs(width / height - wanted) < 0.002, `a sheet is ${width} by ${height}, and its page ${view.info.width} by ${view.info.height}`);
    }
    const line = getComputedStyle(one('.line'));
    same(line.lineHeight, line.fontSize, 'the height of a line of the text layer');
  });

  await step('the pages can be made larger than their pane', async () => {
    const zoom = one('.zoom');
    const pages = one('.pages');
    const wide = () => one('.sheet').getBoundingClientRect().width;
    const choose = async (value) => {
      zoom.value = value;
      zoom.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(300);
    };
    const fitted = wide();
    expect(fitted <= pages.clientWidth, 'a page is wider than its pane before it is made larger');
    same([...zoom.options].at(-1).textContent, '400%', 'the largest size');
    await choose('1');
    const paper = wide();
    // A point of the page is 1/72 of an inch, and a pixel of CSS 1/96.
    expect(Math.abs(paper - (view.info.width * 96) / 72) < 1, `a page is ${paper} wide at 100%, and its paper ${view.info.width} points`);
    await choose('4');
    expect(Math.abs(wide() - 4 * paper) < 1, `a page is ${wide()} wide at 400%, not 4 times ${paper}`);
    expect(pages.scrollWidth > pages.clientWidth, 'the pane does not scroll to the side');
    const { width, height } = one('.sheet').getBoundingClientRect();
    expect(Math.abs(width / height - view.info.width / view.info.height) < 0.002, 'a larger sheet has another shape');
    const line = one('.layer .line').getBoundingClientRect();
    expect(line.height > 0 && line.left >= one('.sheet').getBoundingClientRect().left, 'the text does not lie on the larger page');
    await choose('');
    same(wide(), fitted, 'the width of a page that fits again');
    pages.scrollTop = 0;
    pages.scrollLeft = 0;
    await wait(200);
  });

  await step('the text to edit lies on its coloured copy', () => {
    const area = one('textarea');
    same(area.scrollHeight, area.clientHeight, 'the height of the text');
    same(area.previousSibling.clientHeight, area.clientHeight, 'the height of the coloured copy');
  });

  await step('a change of the text changes the pages', async () => {
    await type('# A page that does not move {#top', '# A page that moves {#top');
    same(painted()[0], 'A page that moves', 'the heading on the page');
  });

  await step('text that is not valid is said to be so', async () => {
    await type('%PMD:body', '%PMD:bodyx');
    expect(!one('.fault').hidden, 'no problem is shown');
    expect(one('.pages').classList.contains('stale'), 'the pages do not look out of date');
    expect(one('.fault').textContent.includes('Line 5'), `the problem names no line: ${one('.fault').textContent}`);
    await type('%PMD:bodyx', '%PMD:body');
    expect(one('.fault').hidden, 'the problem stays after the text is valid again');
  });

  await step('a rule of style lays the pages out again', async () => {
    const rule = '@page { size: A5; margin: 14mm; }\n';
    await type('%PMD:style\n', `%PMD:style\n${rule}`);
    expect(Math.abs(view.info.width - 419.53) < 0.01, `an A5 page is ${view.info.width} points wide`);
    expect(view.info.pages > 4, 'smaller pages are no more pages');
    await type(rule, '');
    same(view.info.pages, 4, 'the number of pages as written');
  });

  await step('a link in the page goes to its target', async () => {
    const pages = one('.pages');
    pages.scrollTop = 0;
    one('.layer a').click();
    await wait(1200);
    expect(pages.scrollTop > 0, 'the pages did not move');
    same(state(), 'Page 1 (2 of 4)', 'the page shown');
  });

  await step('the contents menu goes to a heading', async () => {
    const menu = one('.outline');
    menu.value = String(menu.options.length - 2);
    menu.dispatchEvent(new Event('change'));
    await wait(1200);
    same(state(), 'Page 3 (4 of 4)', 'the page shown');
    await drawn(all('.sheet img'));
  });

  await step('the source can be put away', async () => {
    one('[data-pane="source"]').click();
    await wait(100);
    same(view.getAttribute('panes'), 'pages', 'the panes');
    expect(one('.source').hidden, 'the source is still shown');
    one('[data-pane="source"]').click();
    await wait(300);
    same(view.getAttribute('panes'), 'pages source', 'the panes');
  });

  await step('the invoice is worked out again', async () => {
    await choose('invoice');
    await type('|   20 |      61.90 |', '|   21 |      61.90 |');
    const fault = one('.fault');
    expect(!fault.hidden && fault.textContent.includes('no longer agrees'), 'a wrong sum is not reported');
    fault.querySelector('button').click();
    await next('pmd-edit');
    expect(fault.hidden, 'the report stays after the sums are right');
    const total = view.source.split('\n').find((line) => line.startsWith('| Total due'));
    expect(total.includes('8203.16'), `the total in the text is ${total}`);
    expect(painted().some((line) => line.includes('8.203,16')), 'the total on the page is not 8.203,16');
  });

  await step('the form is filled in on its pages', async () => {
    await choose('form');
    const fields = () => all('.fields input');
    const text = () => view.source;
    const body = text().slice(0, text().indexOf('%PMD:form'));
    const kinds = fields().map((field) => (field.type === 'text' ? 't' : field.type[0] + (field.checked ? 1 : 0)));
    same(kinds.join(''), 'tttc1c0r0r1r0t', 'the fields and their state');

    const organisation = fields()[2];
    organisation.focus();
    organisation.value = 'Analytical Engines';
    organisation.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await next('pmd-edit');
    expect(root.activeElement === organisation && fields()[2] === organisation, 'the field lost the cursor');
    fields().find((field) => field.type === 'checkbox' && !field.checked).click();
    await next('pmd-edit');
    fields().find((field) => field.type === 'radio').click();
    await next('pmd-edit');

    const form = text().slice(text().indexOf('%PMD:form'), text().indexOf('%PMD:end'));
    same(
      form.trim().split('\n').slice(1).join(' | '),
      'full-name: Ada Lovelace | email: ada@example.org | day-1: yes | day-2: yes | lunch: standard | organisation: Analytical Engines',
      'the form section',
    );
    same(text().slice(0, text().indexOf('%PMD:form')), body, 'the text before the form section');
    expect(painted().some((line) => line.includes('Analytical Engines')), 'the value is not on the page');
    expect(!one('.save').hidden, 'the changed file cannot be downloaded');
  });

  await step('recorded pages that are not the pages of the document are said to be so', async () => {
    await choose('form');
    const { open } = await import(new URL('pmd.js', document.baseURI).href);
    const recorded = (await open(view.source)).recorded();
    const load = async (text) => {
      const opened = next('pmd-open', 700);
      await view.load(text, 'form.pmd');
      await opened;
    };
    await load(recorded);
    expect(view.info.recorded && !view.info.stale, 'the recorded file is not shown as its own pages');
    expect(one('.fault').hidden && !one('.pdf').disabled, 'a file with its own layout has a warning or no PDF');

    // An answer is changed by hand, and the layout section is left as it was.
    await load(recorded.replace('\nfull-name: Ada Lovelace\n', '\nfull-name: Grace Hopper\n'));
    expect(view.info.valid && view.info.stale, 'the file is not said to be stale');
    expect(!one('.fault').hidden, 'nothing says that the pages are not those of the document');
    expect(one('.fault').textContent.includes('not the pages of its document'), one('.fault').textContent);
    expect(one('.pages').classList.contains('stale'), 'the pages are not dimmed');
    expect(one('.pdf').disabled, 'a PDF can be made of the stale pages');
    expect(painted().some((line) => line.includes('Ada Lovelace')), 'the pages are not those of the section');

    const again = all('.fault button').find((button) => button.textContent === 'Record again');
    expect(again, 'there is no button to record the layout again');
    again.click();
    await next('pmd-edit');
    expect(!view.info.stale && one('.fault').hidden, 'the layout is still stale');
    expect(!one('.pages').classList.contains('stale') && !one('.pdf').disabled, 'the pages are still held back');
    expect(painted().some((line) => line.includes('Grace Hopper')), 'the pages do not show the new answer');
    expect(!painted().some((line) => line.includes('Ada Lovelace')), 'the pages still show the old answer');

    // Typing into the text of a recorded file leaves its layout behind as well.
    const area = all('textarea').find((area) => area.value.includes('full-name: Grace Hopper'));
    expect(area, 'no part of the text has the answer');
    area.focus();
    area.value = area.value.replace('full-name: Grace Hopper', 'full-name: Mary Somerville');
    area.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await next('pmd-edit');
    expect(view.info.stale && !one('.fault').hidden && one('.pdf').disabled, 'the typed change is not said to be stale');
    expect(painted().some((line) => line.includes('Grace Hopper')), 'the pages are not those of the section');
    all('.fault button').find((button) => button.textContent === 'Record again').click();
    await next('pmd-edit');
    expect(!view.info.stale && one('.fault').hidden, 'the layout is still stale after the typed change');
    expect(painted().some((line) => line.includes('Mary Somerville')), 'the pages do not show what was typed');
  });

  await step('a file that is not valid has no pages', async () => {
    await view.load('%PMD-0.1\n%PMD:body\nText.\n', 'bad.pmd');
    same(state(), 'Not valid PMD', 'the state');
    expect(one('.note')?.textContent.includes('Line 3'), 'the problem names no line');
  });

  await step('no script failed', async () => {
    await choose('report');
    expect(errors.length === 0, errors.join('; '));
  });

  return JSON.stringify(results);
}
