import type { Kind } from '../core/text.ts';
import type { ArticleSelection } from '../core/article.ts';
import type { Messages } from '../i18n/messages.ts';
import { direction, isEnglish, type Locale } from '../i18n/languages.ts';
import type { Answer, Result } from '../core/reading.ts';
import { hardLimit, softLimit, type SaveResult, type Snapshot } from '../core/bookmarks.ts';

const style = `
:host { color-scheme: light; }
* { box-sizing: border-box; }
section { display: flex; flex-direction: column; font: 15px/1.55 system-ui, sans-serif; color: #183932; background: white; border: 1px solid #c9dad4; border-radius: 15px; box-shadow: 0 5px 28px #12372e24, 0 2px 6px #12372e0e; overflow: hidden; }
header, footer, .brand { display: flex; align-items: center; gap: 7px; }
header { flex: none; padding-block: 8px; padding-inline: 16px 11px; background: #eff7f3; color: #165749; }
.commands { display: flex; gap: 2px; min-width: 0; flex-wrap: wrap; justify-content: flex-end; align-items: center; }
.brand { font-weight: 730; letter-spacing: -.4px; font-size: 14px; margin-inline-end: auto; }
.brand::before { content: ''; width: 14px; height: 14px; background: linear-gradient(90deg,#116451 45%,transparent 45% 55%,#38ac86 55%); clip-path: polygon(0 5%,50% 25%,100% 5%,100% 85%,50% 100%,0 85%); }
main {
  position: relative;
  min-height: 0; padding: 14px 17px 16px; overflow: auto; overscroll-behavior: contain; overflow-wrap: anywhere;
  background:
    linear-gradient(white 45%, transparent) top / 100% 28px no-repeat local,
    linear-gradient(transparent, white 55%) bottom / 100% 28px no-repeat local,
    linear-gradient(#12463e24, transparent) top / 100% 11px no-repeat scroll,
    linear-gradient(transparent, #12463e24) bottom / 100% 11px no-repeat scroll;
}
main:focus-visible { outline: 2px solid #117860; outline-offset: -3px; }
main.columns { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 5fr); gap: 20px; }
.columns .notes { border-inline-start: 1px solid #e1e9e5; padding-inline-start: 20px; }
.columns .rule { border: none; padding: 0; margin: 0; }
footer { flex-wrap: wrap; margin-top: 14px; }
footer:empty { display: none; }
button { font: 600 13px/1.5 system-ui,sans-serif; border: none; background: #e6f4ee; color: #105d4d; padding: 7px 12px; border-radius: 8px; cursor: pointer; }
header button { padding: 4px 7px; background: transparent; }
header span, button { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
header > button:last-child { flex: none; font-size: 22px; line-height: 1; }
header .brand { flex: none; }
button:hover { background: #d1e9de; }
button:disabled { cursor: default; color: #526961; background: transparent; }
button:focus-visible { outline: 2px solid #117860; }
p { margin: 0; white-space: pre-wrap; }
p + p { margin-top: 7px; }
.label { font-size: 12px; color: #566e68; font-weight: 600; }
.source, .phrase, .excerpt { font: 600 16px/1.35 Georgia,serif; color: #126452; }
.original { font: 500 19px/1.4 Georgia,serif; color: #125e50; }
.original + p { margin-top: 8px; }
.definition { font-size: 22px; font-weight: 700; line-height: 1.4; margin-top: 2px; }
.answer { font-size: 17px; font-weight: 600; line-height: 1.5; }
.answer:lang(ja), .explanation:lang(ja) { word-break: auto-phrase; }
.explanation { line-height: 1.6; }
.phrase, .rule { border-top: 1px solid #e1e9e5; margin-top: 10px; padding-top: 9px; }
.phrase + p { margin-top: 3px; }
.loading { color: #456860; }
.loading::before { content: ''; display: inline-block; width: 9px; height: 9px; margin-inline-end: 9px; border-radius: 50%; background: #259369; }
.spinner::before { width: 12px; height: 12px; vertical-align: -2px; background: none; border: 2px solid #b8dfd1; border-top-color: #126452; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) { .spinner::before { animation: none; } }
.warning { color: #905218; font-size: 14px; }
.limit { padding: 10px; background: #fff6e7; border-radius: 8px; margin-bottom: 10px; }
.limit button { margin-top: 6px; }
`;

function node<K extends keyof HTMLElementTagNameMap>(tag: K, value = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  return element;
}

function line(text: string, style: string, language?: string) {
  const p = node('p', text, style);
  if (language) { p.lang = language; p.dir = 'auto'; }
  return p;
}

function highlightWord(range: Range, signal: AbortSignal) {
  const name = 'glosstap-' + Math.random().toString(36).slice(2);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    ::highlight(${name}) { background-color: #49c89740; text-decoration: underline #198363; }
    @media (forced-colors: active) {
      ::highlight(${name}) { background-color: Highlight; color: HighlightText; }
    }
  `);
  document.adoptedStyleSheets.push(sheet);
  CSS.highlights.set(name, new Highlight(range));
  signal.addEventListener('abort', () => {
    CSS.highlights.delete(name);
    const index = document.adoptedStyleSheets.indexOf(sheet);
    if (index !== -1) document.adoptedStyleSheets.splice(index, 1);
  });
}

function explanation(text: string, language: string) {
  const p = node('p', '', 'explanation');
  p.lang = language;
  p.dir = 'auto';
  if (!/^(ja|zh|ko)(-|$)/i.test(language)) {
    p.textContent = text;
    return p;
  }
  // Preserve the model's plain text, including punctuation and line breaks.
  let from = 0;
  for (const match of text.matchAll(/[A-Za-z]+(?:(?:[-'’]| +| +\.{3} +)[A-Za-z]+)*/g)) {
    const span = node('span', match[0], 'excerpt');
    span.lang = 'en';
    p.append(text.slice(from, match.index), span);
    from = match.index + match[0].length;
  }
  p.append(text.slice(from));
  return p;
}

// This separate, non-interactive host must never become the release target.
export function holdHint(x: number, y: number, locale: Locale) {
  const host = node('div');
  host.lang = locale;
  host.dir = direction(locale);
  host.style.cssText = 'all:initial!important; position:fixed!important; inset:auto!important; z-index:2147483647!important; pointer-events:none!important; user-select:none!important; width:max-content!important; max-width:calc(100vw - 24px)!important;';
  const label = node('div');
  label.setAttribute('role', 'status');
  label.dir = host.dir;
  label.style.cssText = 'font:600 13px/1.45 system-ui,sans-serif; color:white; background:#145746; border-radius:8px; padding:5px 10px; box-shadow:0 2px 9px #12372e33; overflow-wrap:anywhere;';
  host.attachShadow({ mode: 'closed' }).append(label);
  return (text?: string) => {
    if (!text) { host.remove(); return; }
    if (!host.isConnected) document.documentElement.append(host);
    label.textContent = text;
    const { width, height } = host.getBoundingClientRect();
    const viewport = document.documentElement;
    const left = Math.max(8, Math.min(x + 12, viewport.clientWidth - width - 8));
    const top = y + 20 + height <= viewport.clientHeight - 8 ? y + 20 : Math.max(8, y - height - 12);
    host.style.setProperty('left', left + 'px', 'important');
    host.style.setProperty('top', top + 'px', 'important');
  };
}

export class Panel {
  host = node('div');
  private body = node('main');
  private section = node('section');
  private title = node('span', 'GlossTap · AI', 'brand');
  private settings: (library?: boolean) => void;
  private previousFocus = document.activeElement;
  private saveSlot = node('span');
  private bookmark: (snapshot: Snapshot) => Promise<SaveResult | false>;
  private t: Messages;
  private selection: ArticleSelection;
  private mode: Kind = 'word';
  private ask: (kind: Kind) => void;
  private translation?: { answer: Answer; language: string };
  private abort = new AbortController();
  private frame = 0;
  private mounted = false;
  private dismiss: () => void;

  constructor(t: Messages, locale: Locale, selection: ArticleSelection,
    ask: (kind: Kind) => void, settings: (library?: boolean) => void, close: () => void,
    bookmark: (snapshot: Snapshot) => Promise<SaveResult | false>) {
    this.t = t;
    this.selection = selection;
    this.ask = ask;
    this.bookmark = bookmark;
    this.settings = settings;
    this.dismiss = close;
    const host = this.host;
    host.lang = locale;
    host.dir = direction(locale);
    host.style.cssText = 'all:initial!important; position:fixed!important; inset:auto!important; margin:0!important; padding:0!important; background:transparent!important; border:0!important; overflow:visible!important; z-index:2147483647!important; direction:' + host.dir + '!important;';
    const shadow = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(style);
    shadow.adoptedStyleSheets = [sheet];
    this.section.lang = locale;
    this.section.dir = direction(locale);
    const header = node('header');
    const dismiss = this.button('×', close);
    dismiss.setAttribute('aria-label', t.close);
    this.saveSlot.setAttribute('aria-live', 'polite');
    const commands = node('div', '', 'commands');
    commands.append(this.saveSlot, this.button(t.settings, settings));
    header.append(this.title, commands, dismiss);
    this.section.setAttribute('role', 'dialog');
    this.section.setAttribute('aria-label', 'GlossTap');
    this.body.setAttribute('aria-live', 'polite');
    this.body.tabIndex = 0;
    this.section.append(header, this.body);
    shadow.append(this.section);
  }

  focus() { this.body.focus({ preventScroll: true }); }

  private mount() {
    this.mounted = true;
    document.documentElement.append(this.host);
    const signal = this.abort.signal;
    const { selection } = this;
    if (selection.highlight) highlightWord(selection.highlight, signal);
    window.addEventListener('scroll', this.reposition, { capture: true, passive: true, signal });
    window.addEventListener('resize', this.reposition, { signal });
    const observer = new ResizeObserver(this.reposition);
    observer.observe(document.documentElement);
    const parent = selection.range.startContainer.parentElement;
    if (parent) observer.observe(parent);
    signal.addEventListener('abort', () => observer.disconnect());
  }

  visible() {
    const { range } = this.selection;
    if ((this.mounted && !this.host.isConnected) || !range.startContainer.isConnected) return false;
    const rect = range.getBoundingClientRect();
    return rect.width > 0 && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  }

  reposition = () => {
    if (!this.mounted || this.frame || this.abort.signal.aborted) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.visible()) this.move();
      else this.dismiss();
    });
  };

  private move() {
    const { range, sentenceRange } = this.selection;
    const click = range.getBoundingClientRect();
    const sentenceMode = this.mode !== 'word';
    const rect = sentenceMode && sentenceRange && !sentenceRange.collapsed
      ? sentenceRange.getBoundingClientRect() : click;
    const viewport = document.compatMode === 'BackCompat' ? document.body : document.documentElement;
    const margin = 12;
    const gap = 9;
    const right = viewport.clientWidth - margin;
    const bottom = viewport.clientHeight - margin;
    const readingWidth = Math.min(980, Math.max(760, Math.round(viewport.clientWidth * 0.65)));
    const height = sentenceMode ? bottom - margin : 440;
    const space = (box: DOMRect) => Math.max(box.top - margin, bottom - box.bottom) - gap;
    const leftSpace = rect.left - gap - margin;
    const rightSpace = right - rect.right - gap;

    // Keep the panel in a free column if the sentence occupies most of the page height.
    if (sentenceMode && space(rect) < 200 && Math.max(leftSpace, rightSpace) >= 300) {
      this.body.classList.remove('columns');
      const sideWidth = Math.min(readingWidth, Math.max(leftSpace, rightSpace));
      const x = rightSpace >= leftSpace ? rect.right + gap : rect.left - gap - sideWidth;
      this.place(x, margin, sideWidth, height);
      return;
    }

    // If the sentence fills the viewport, keep at least the clicked line clear.
    const box = space(rect) >= 140 ? rect : click;
    const above = box.top - gap - margin;
    const below = bottom - box.bottom - gap;
    const columns = this.mode === 'grammar' && viewport.clientWidth >= 1024 && space(box) < 400;
    this.body.classList.toggle('columns', columns);
    const wide = Math.min(1280, Math.round(viewport.clientWidth * 0.94));
    const width = Math.min(columns ? wide : sentenceMode ? readingWidth : 366, right - margin);
    const align = sentenceMode ? (rect.left + rect.right - width) / 2 : click.left - 26;
    const x = Math.max(margin, Math.min(right - width, align));
    const down = below >= height || below >= above;
    const y = down ? box.bottom + gap : viewport.clientHeight - box.top + gap;
    this.place(x, y, width, Math.min(height, down ? below : above), !down);
  }

  private place(x: number, y: number, width: number, height: number, fromBottom = false) {
    this.section.style.maxHeight = Math.max(0, height) + 'px';
    const { style } = this.host;
    style.setProperty('width', width + 'px', 'important');
    style.setProperty('left', x + 'px', 'important');
    style.setProperty('top', fromBottom ? 'auto' : y + 'px', 'important');
    style.setProperty('bottom', fromBottom ? y + 'px' : 'auto', 'important');
  }

  private button(title: string, action: () => void) {
    const button = node('button', title);
    button.type = 'button';
    button.addEventListener('click', event => {
      if (!event.isTrusted || event.detail > 1 || event.button !== 0 || !this.host.isConnected) return;
      event.stopPropagation();
      action();
    });
    return button;
  }

  private answer(container: HTMLElement, answer: Answer, language: string, kind: Kind) {
    if (kind === 'grammar') container.append(explanation(answer.text, language));
    else container.append(line(answer.text, kind === 'word' ? 'definition' : 'answer', language));
    if (answer.phrase && answer.meaning) {
      container.append(line(answer.phrase, 'phrase', 'en'), line(answer.meaning, '', language));
    }
    if (answer.uncertain) container.append(line(this.t.uncertain, 'warning'));
  }

  render(kind: Kind, result?: Result) {
    if (!this.mounted) this.mount();
    const t = this.t;
    const target = this.selection.result;
    this.mode = kind;
    this.move();
    this.saveSlot.replaceChildren();
    const reading = node('div');
    this.body.replaceChildren(reading);
    const actions = node('footer');
    if (typeof target !== 'string') {
      if (kind === 'word') reading.append(line(target.sentence.slice(target.start, target.end), 'source', 'en'));
      else reading.append(line(target.sentence, 'original', 'en'));
    }
    let output = reading;
    if (kind === 'grammar' && this.translation) {
      this.answer(reading, this.translation.answer, this.translation.language, 'sentence');
      output = node('div', '', 'notes');
      output.append(line(t.grammar, 'rule label'));
      this.body.append(output);
    }
    if (!result) output.append(line(t.loading, kind === 'grammar' ? 'loading' : 'loading spinner'));
    else if ('error' in result) {
      output.append(line(t[result.error], 'warning'));
      if (['busy', 'unknown', 'invalid', 'rate', 'timeout', 'offline'].includes(result.error)) {
        actions.append(this.button(t.retry, () => this.ask(kind)));
      }
    } else {
      this.answer(output, result.answer, result.language, kind);
      const snapshot = { ...result, kind, translation: kind === 'grammar' ? this.translation?.answer : undefined };
      const save = this.button(t.bookmark, async () => {
        save.disabled = true;
        const result = await this.bookmark(snapshot).catch(() => undefined);
        save.textContent = result && result.saved ? t.bookmarked : t.saveFailed;
        save.disabled = !!result && result.saved;
        if (result) output.querySelector('.limit')?.remove();
        if (result && result.count > softLimit) {
          const notice = line((result.saved ? '' : t.notSaved + ' ') +
            (result.count >= hardLimit ? t.full : t.nearLimit), 'warning');
          notice.setAttribute('role', 'status');
          const group = node('div', '', 'limit');
          group.append(notice, this.button(t.showBookmarks, () => this.settings(true)));
          output.prepend(group);
          this.body.scrollTop = Math.max(0, output.offsetTop - 14);
        }
      });
      this.saveSlot.append(save);
      if (kind === 'word') {
        actions.append(this.button(isEnglish(result.language) ? t.paraphrase : t.sentence, () => this.ask('sentence')));
      } else if (kind === 'sentence') {
        this.translation = result;
        actions.append(this.button(t.explain, () => this.ask('grammar')));
      }
    }
    output.append(actions);
    // Reveal the new section without scrolling the underlying article.
    this.body.scrollTop = kind === 'grammar' ? Math.max(0, output.offsetTop - 14) : 0;
  }

  close() {
    cancelAnimationFrame(this.frame);
    this.abort.abort();
    const restore = this.host.matches(':focus-within');
    this.host.remove();
    if (restore && this.previousFocus instanceof HTMLElement && this.previousFocus.isConnected) {
      this.previousFocus.focus({ preventScroll: true });
    }
  }
}
