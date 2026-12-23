import { articleGuard, eligible, selectAt, type ArticleSelection } from '../core/article.ts';
import type { Kind } from '../core/text.ts';
import type { Messages } from '../i18n/messages.ts';
import type { Locale } from '../i18n/languages.ts';
import type { Result } from '../core/reading.ts';
import type { Snapshot } from '../core/bookmarks.ts';
import { Panel } from '../ui/panel.ts';

const world = globalThis as typeof globalThis & { glossTapInstalled?: boolean };
if (!world.glossTapInstalled) {
  world.glossTapInstalled = true;
  install();
}

const showAfter = 300;
const showLoadingAfter = 500;

type WordLookup = { id: number; selection: ArticleSelection; reply: Promise<Result> };

function sameWord(a: ArticleSelection, b: ArticleSelection | undefined) {
  const x = a.highlight;
  const y = b?.highlight;
  const left = a.result;
  const right = b?.result;
  return !!x && !!y && !x.collapsed && x.startContainer === y.startContainer && x.startOffset === y.startOffset &&
    x.endContainer === y.endContainer && x.endOffset === y.endOffset &&
    typeof left === 'object' && typeof right === 'object' &&
    left.sentence === right.sentence && left.start === right.start && left.end === right.end &&
    left.previous.length === right.previous.length && left.previous.every((s, i) => s === right.previous[i]);
}

function install() {
  let t: Messages;
  let locale: Locale;
  let token = '';
  let active: AbortController | undefined;
  let current = (_target?: Element) => false;
  let panel: Panel | undefined;
  let requestId = 0;
  let timer: number | undefined;
  let wordClick: { at: number; lookup: WordLookup } | undefined;
  // Only a dismissed double-click can pass its result to the next word lookup.
  let reusable: WordLookup | undefined;
  let down: { x: number; y: number; time: number; target: HTMLElement } | undefined;
  let owner: HTMLElement | undefined;

  function close() {
    clearTimeout(timer);
    timer = undefined;
    requestId++;
    wordClick = undefined;
    down = undefined;
    owner = undefined;
    panel?.close();
    panel = undefined;
  }

  function reset() {
    close();
    reusable = undefined;
  }

  function stop() {
    reset();
    token = '';
    active?.abort();
    active = undefined;
    current = () => false;
  }

  function leave() {
    const old = token;
    stop();
    if (old && chrome.runtime?.id) {
      void chrome.runtime.sendMessage({ type: 'leave', token: old }).catch(() => {});
    }
  }

  function check(target?: Element) {
    if (!chrome.runtime?.id) { stop(); return false; }
    if (!current(target)) { leave(); return false; }
    return true;
  }

  function cleanSelection() {
    return document.getSelection()?.isCollapsed !== false;
  }

  function ready(id: number) {
    return requestId === id && !!panel?.visible() && !!owner?.isConnected && eligible(owner) && check(owner) &&
      document.visibilityState === 'visible' && cleanSelection();
  }

  function confirm(id: number) {
    // A second view of the same in-flight request has a new display ID.
    if (wordClick?.lookup.id === id) return ready(requestId);
    if (reusable?.id !== id) return ready(id);

    // The worker can reach its final preflight after a native double-click.
    // Only the retained word may proceed without a panel, never a new selection.
    const { selection } = reusable;
    const { range, highlight } = selection;
    const element = range.startContainer.parentElement;
    if (!element?.isConnected || !eligible(element) || !check(element) ||
        document.visibilityState !== 'visible' || !highlight || range.collapsed) return false;
    const selected = document.getSelection();
    if (selected && !selected.isCollapsed &&
        (selected.toString().trim() !== highlight.toString() ||
         !selected.getRangeAt(0).isPointInRange(range.startContainer, range.startOffset))) return false;
    const rect = range.getBoundingClientRect();
    return sameWord(selection, selectAt(rect.x + rect.width / 2, rect.y + rect.height / 2, false));
  }

  function pointer(event: PointerEvent) {
    if (!event.isTrusted || event.composedPath().includes(panel?.host as Node)) return;
    down = undefined;
    const primary = event.button === 0 && event.pointerType === 'mouse' && !event.ctrlKey && !event.metaKey &&
      !event.altKey && !event.shiftKey;
    if (panel) {
      const shown = panel.host.isConnected;
      const repeat = primary && wordClick && event.timeStamp - wordClick.at <= showLoadingAfter
        ? wordClick.lookup : undefined;
      if (repeat && sameWord(repeat.selection, selectAt(event.clientX, event.clientY, false))) {
        reusable = repeat;
        close();
        return;
      }
      close();
      // Only a visible panel consumes an outside click. A new word can replace an unseen lookup.
      if (shown) return;
    }
    if (primary && eligible(event.target) && check(event.target)) {
      // Chrome may keep the native double-click selection through the next click event.
      if (!cleanSelection() && (!reusable || !sameWord(reusable.selection, selectAt(event.clientX, event.clientY, false)))) return;
      down = { x: event.clientX, y: event.clientY, time: event.timeStamp, target: event.target };
    }
  }

  function click(event: MouseEvent) {
    if (!event.isTrusted || event.composedPath().includes(panel?.host as Node)) return;
    const start = down;
    down = undefined;
    if (!start || event.detail !== 1 || event.button !== 0 || event.altKey || event.metaKey || event.ctrlKey ||
        event.shiftKey || start.target !== event.target || Math.hypot(start.x - event.clientX, start.y - event.clientY) > 3 ||
        !eligible(event.target) || !check(event.target)) return;
    const held = event.timeStamp - start.time >= 600;
    const selection = selectAt(event.clientX, event.clientY, held);
    if (!selection || selection.result === 'ignore') return;
    const { result } = selection;
    owner = event.target;
    const kind = held ? 'sentence' : 'word';
    const settings = () => {
      if (check(owner)) void chrome.runtime.sendMessage({ type: 'options', token }).catch(stop);
    };
    const send = async (action: Kind, id: number): Promise<Result> => {
      const fail: Result = { error: 'unknown' };
      let timeout: number | undefined;
      try {
        const reply = await Promise.race([
          chrome.runtime.sendMessage({ type: 'lookup', token, requestId: id, kind: action, target: result }),
          new Promise<Result>(resolve => { timeout = window.setTimeout(() => resolve(fail), 28500); }),
        ]);
        return reply && typeof reply === 'object' && ('answer' in reply || 'error' in reply) ? reply : fail;
      } catch { return fail; }
      finally { clearTimeout(timeout); }
    };
    const ask = async (action: Kind, clickedAt?: number) => {
      const id = ++requestId;
      wordClick = undefined;
      if (!ready(id)) { close(); return; }
      const render = (reply?: Result) => {
        if (id !== requestId) return;
        if (!ready(id)) { close(); return; }
        panel!.render(action, reply);
      };

      // Schedule only the UI. The worker can start and confirm the request immediately.
      const initialWord = action === 'word' && clickedAt !== undefined;
      const reuse = initialWord && reusable && sameWord(reusable.selection, selection) ? reusable : undefined;
      if (action === 'word') reusable = undefined;
      const response = reuse?.reply ?? (typeof result === 'string'
        ? Promise.resolve<Result>({ error: result }) : send(action, id));
      if (initialWord) {
        wordClick = { at: clickedAt, lookup: reuse ?? { id, selection, reply: response } };
        timer = window.setTimeout(() => render(), Math.ceil(clickedAt + showLoadingAfter - performance.now()));
      } else {
        panel!.render(action);
      }

      const reply = await response;
      if ('error' in reply) {
        if (reusable?.reply === response) reusable = undefined;
        if (wordClick?.lookup.reply === response) wordClick = undefined;
      }
      if (id !== requestId) return;
      clearTimeout(timer);
      timer = undefined;
      if ('error' in reply && reply.error === 'stopped') { stop(); return; }
      const delay = initialWord ? Math.ceil(clickedAt + showAfter - performance.now()) : 0;
      if (delay > 0) timer = window.setTimeout(() => render(reply), delay);
      else render(reply);
    };
    const bookmark = async (snapshot: Snapshot) => {
      if (typeof result === 'string' || !check(owner)) return false;
      return await chrome.runtime.sendMessage({
        type: 'bookmark', token, target: { ...result, previous: [] }, snapshot,
      }) === true;
    };
    panel = new Panel(t, locale, selection, ask, settings, close, bookmark);
    // Let the browser finish updating its selection before deciding whether to look up the word.
    timer = window.setTimeout(() => {
      if (event.defaultPrevented || !cleanSelection()) { close(); return; }
      void ask(kind, event.timeStamp);
    }, 0);
  }

  function start(next: string, language: Locale, labels: Messages) {
    stop();
    if (document.contentType !== 'text/html' && document.contentType !== 'application/xhtml+xml') return false;
    locale = language;
    t = labels;
    token = next;
    current = articleGuard();
    active = new AbortController();
    const options = { signal: active.signal, capture: true };
    window.addEventListener('pointerdown', pointer, options);
    window.addEventListener('pointermove', event => {
      if (down && event.isTrusted && Math.hypot(down.x - event.clientX, down.y - event.clientY) > 3) down = undefined;
    }, options);
    const cancelPress = () => { down = undefined; };
    window.addEventListener('pointercancel', cancelPress, options);
    window.addEventListener('dragstart', cancelPress, options);
    window.addEventListener('scroll', cancelPress, options);
    window.addEventListener('blur', cancelPress, options);
    window.addEventListener('click', click, options);
    window.addEventListener('keydown', event => {
      if (event.isTrusted && event.key === 'Escape') close();
    }, options);
    window.addEventListener('pagehide', leave, options);
    window.addEventListener('pageshow', event => { if (event.persisted) leave(); }, options);
    document.addEventListener('selectionchange', () => {
      if (!cleanSelection() && !panel?.host.matches(':focus-within')) {
        down = undefined;
        if (panel && !panel.host.contains(document.getSelection()?.anchorNode ?? null)) close();
      }
    }, options);
    const changed = () => { if (check(owner)) panel?.reposition(); };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener('navigatesuccess', changed, options);
    const observer = new MutationObserver(changed);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    options.signal.addEventListener('abort', () => observer.disconnect());
    return true;
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || sender.tab) return;
    if (message.type === 'start') return reply(start(message.token, message.locale, message.labels));
    if (!token || token !== message.token) return reply(false);
    switch (message.type) {
      case 'stop': stop(); return reply(true);
      case 'reset': reset(); token = message.next; return reply(true);
      case 'current': return reply(check(owner));
      case 'confirm': return reply(confirm(message.requestId));
      default: return reply(false);
    }
  });
}
