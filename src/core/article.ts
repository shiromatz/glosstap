import { pick, wordAt, type SelectionResult } from './text.ts';

const headings = 'h1,h2,h3,h4,h5,h6,[role=heading]';
const blocks = 'p,li,blockquote,figcaption,dt,dd,' + headings;
const interactive = [
  'a', 'button', 'input', 'select', 'option', 'textarea', 'label', 'form', 'summary', 'dialog',
  '[contenteditable]:not([contenteditable=false])', '[role=button]', '[role=link]', '[role=textbox]',
  '[role=menuitem]', '[role=checkbox]', '[role=tab]', '[role=switch]', '[role=option]', '[role=combobox]',
  '[draggable=true]', '[onclick]', 'pre', 'code', 'kbd', 'samp', 'svg', 'math', 'canvas', 'audio', 'video',
  'iframe', 'object', 'embed', 'nav', 'aside', 'footer', '[role=navigation]', '[role=menu]', '[role=toolbar]',
].join(',');
const excluded = '[hidden],[inert],[aria-hidden=true],script,style,noscript,template,rt,rp';
const boundaries = 'article,main,section,[role=article],[role=main],[role=feed]';
const articles = 'article,[role=article],main,[role=main]';

function englishOrUnmarked(element: Element) {
  const tag = element.closest('[lang]')?.getAttribute('lang')?.trim();
  return !tag || /^(en|und)(-|$)/i.test(tag);
}

export function eligible(element: EventTarget | null): element is HTMLElement {
  return element instanceof HTMLElement && !element.isContentEditable && englishOrUnmarked(element) &&
    !element.closest(interactive + ',' + excluded) && !!element.closest(blocks);
}

function visible(element: Element) {
  if (element.closest(excluded)) return false;
  const style = getComputedStyle(element);
  if (style.clip !== 'auto' || style.clipPath !== 'none' || style.visibility !== 'visible') return false;
  if (style.display === 'contents') return true;
  return element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, contentVisibilityAuto: true });
}

function character(x: number, y: number) {
  const hit = document.caretPositionFromPoint(x, y);
  if (!hit || !(hit.offsetNode instanceof Text)) return;
  const node = hit.offsetNode;
  if (!eligible(node.parentElement) || !visible(node.parentElement)) return;
  const range = new Range();
  for (const index of [hit.offset, hit.offset - 1]) {
    if (index < 0 || index >= node.length) continue;
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    const rect = range.getBoundingClientRect();
    if (rect.width > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      return { node, index, range };
    }
  }
}

type TextRun = { node: Text; source: number; start: number; end: number };

// Track visible non-space runs in the same UTF-16 coordinates used by pick().
// A hard boundary excludes unrelated markup on either side of the clicked run.
function readBlock(block: Element, hit?: { node: Text; index: number }) {
  const runs: TextRun[] = [];
  let value = '';
  let offset = -1;
  let interrupted = false;
  let done = false;
  function boundary() {
    interrupted = true;
    if (offset !== -1) done = true;
    else {
      value = '';
      runs.length = 0;
    }
  }
  function walk(parent: Element) {
    for (const node of parent.childNodes) {
      if (done) return;
      if (node instanceof Text) {
        const raw = node.data;
        if (raw.trim() && !nodeHasBox(node)) { boundary(); continue; }
        for (const { 0: part, index } of raw.matchAll(/\s+|\S+/g)) {
          const start = value.length;
          const space = /\s/.test(part[0]);
          if (hit?.node === node && hit.index >= index && hit.index < index + part.length) {
            offset = space ? -1 : start + hit.index - index;
          }
          if (space) {
            if (!value.endsWith(' ')) value += ' ';
          } else {
            value += part;
            if (hit) runs.push({ node, source: index, start, end: value.length });
          }
        }
      } else if (node instanceof Element) {
        if (node.matches('br,hr,' + blocks + ',' + boundaries) || !visible(node) || !englishOrUnmarked(node) ||
            (node.matches(interactive) && !node.matches('a'))) {
          boundary();
        } else walk(node);
      }
    }
  }
  walk(block);
  return { value, offset, interrupted, runs };
}

function sourceRange(runs: TextRun[], start: number, expected: string) {
  const end = start + expected.length;
  const first = runs.find(run => start >= run.start && start < run.end);
  const last = runs.find(run => end > run.start && end <= run.end);
  if (!first || !last) return;
  const range = new Range();
  range.setStart(first.node, first.source + start - first.start);
  range.setEnd(last.node, last.source + end - last.start);
  return range.toString().replace(/\s+/g, ' ') === expected ? range : undefined;
}

function nodeHasBox(node: Text) {
  const range = new Range();
  range.selectNodeContents(node);
  return Array.from(range.getClientRects()).some(rect =>
    rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.left < innerWidth);
}

function* preceding(block: Element) {
  if (!block.matches('p') || !block.closest('article,main,section,[role=article],[role=main]')) return;
  for (let prev = block.previousSibling; prev; prev = prev.previousSibling) {
    if (prev instanceof Comment || (prev instanceof Text && !prev.data.trim())) continue;
    if (!(prev instanceof HTMLElement) || !prev.matches('p') || !eligible(prev) || !visible(prev)) break;
    const content = readBlock(prev);
    if (content.interrupted || !content.value.trim()) break;
    yield content.value;
  }
}

export type ArticleSelection = {
  range: Range;
  result: SelectionResult;
  highlight?: Range;
  sentenceRange?: Range;
};

export function selectAt(x: number, y: number, sentenceOnly: boolean): ArticleSelection | undefined {
  const hit = character(x, y);
  if (!hit || /\s/.test(hit.node.data[hit.index])) return;
  const block = hit.node.parentElement!.closest(blocks)!;
  if (!englishOrUnmarked(block)) return;
  const { value, offset, interrupted, runs } = readBlock(block, hit);
  const result: SelectionResult = offset < 0 ? 'position' : pick(value, offset, sentenceOnly, interrupted ? [] : preceding(block));
  const selection: ArticleSelection = { range: hit.range, result };
  if (typeof result !== 'string') {
    const word = wordAt(value, offset);
    if (word && word.value === result.sentence.slice(result.start, result.end)) {
      selection.highlight = sourceRange(runs, word.start, word.value);
      // Both offsets use the same normalized UTF-16 text. Never search for the first matching sentence.
      const start = word.start - result.start;
      if (start >= 0 && value.startsWith(result.sentence, start)) {
        selection.sentenceRange = sourceRange(runs, start, result.sentence);
      }
    }
  }
  return selection;
}

export function articleGuard() {
  const locationKey = () => location.origin + location.pathname + location.search;
  const path = locationKey();
  const roots = new Set(document.querySelectorAll(articles));
  let selected: Element | null = null;
  const heading = document.querySelector('article h1,main h1,h1');
  const title = heading?.textContent;
  return (target?: Element) => {
    if (locationKey() !== path || (heading && (!heading.isConnected || heading.textContent !== title))) return false;
    if (selected && !selected.isConnected) return false;
    if (!selected) {
      for (const root of roots) if (!root.isConnected) return false;
    }
    if (!target) return true;
    const owner = target.closest(articles);
    if (owner && !roots.has(owner)) return false;
    if (selected && selected !== owner) return false;
    selected = owner;
    return true;
  };
}
