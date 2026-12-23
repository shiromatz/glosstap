import { articleGuard, eligible, selectAt, type ArticleSelection } from '../core/article.ts';
import type { Kind } from '../core/text.ts';
import type { Messages } from '../i18n/messages.ts';
import type { Locale } from '../i18n/languages.ts';
import type { Result } from '../core/reading.ts';
import type { SaveResult, Snapshot } from '../core/bookmarks.ts';
import { holdHint, Panel } from '../ui/panel.ts';

const world = globalThis as typeof globalThis & { glossTapInstalled?: boolean };
if (!world.glossTapInstalled) {
  world.glossTapInstalled = true;
  install();
}

const holdAfter = 600;
const showAfter = 300;
const showLoadingAfter = 500;

type WordLookup = { id: number; selection: ArticleSelection; reply: Promise<Result> };

type Press = {
  event: PointerEvent;
  target: HTMLElement;
  selection?: ArticleSelection;
  mouse?: MouseEvent;
  timer?: number;
  released?: number;
  hold?: { hint: (label?: string) => void; reply?: Result };
};

function modified(event: MouseEvent | KeyboardEvent) {
  return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

function moved(start: PointerEvent, event: MouseEvent) {
  return Math.hypot(start.clientX - event.clientX, start.clientY - event.clientY) > 3;
}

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
  let tabEntered = false;
  let requestId = 0;
  let timer: number | undefined;
  let wordClick: { at: number; lookup: WordLookup } | undefined;
  // Only a dismissed double-click can pass its result to the next word lookup.
  let reusable: WordLookup | undefined;
  let down: Press | undefined;
  let pendingDetail: number | undefined;
  let english = false;
  let source: ArticleSelection | undefined;
  let owner: HTMLElement | undefined;

  function close() {
    clearTimeout(timer);
    timer = undefined;
    if (pendingDetail !== undefined && chrome.runtime?.id) {
      void chrome.runtime.sendMessage({ type: 'cancelDetail', token, requestId: pendingDetail }).catch(() => {});
    }
    pendingDetail = undefined;
    requestId++;
    wordClick = undefined;
    clearTimeout(down?.timer);
    down?.hold?.hint();
    down = undefined;
    owner = undefined;
    source = undefined;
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

  function unchanged(selection: ArticleSelection) {
    if (typeof selection.result === 'string') return true;
    const { range } = selection;
    if (range.collapsed || !range.startContainer.isConnected) return false;
    const rect = range.getBoundingClientRect();
    return sameWord(selection, selectAt(rect.x + rect.width / 2, rect.y + rect.height / 2, true));
  }

  function ready(id: number) {
    return requestId === id && !!panel?.visible() && !!owner?.isConnected && eligible(owner) && check(owner) &&
      document.visibilityState === 'visible' && cleanSelection() && !!source && unchanged(source);
  }

  function confirm(id: number) {
    if (pendingDetail === id && down?.hold && !validHold(down)) return false;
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
    return unchanged(selection);
  }

  function pointer(event: PointerEvent) {
    if (!event.isTrusted || event.composedPath().includes(panel?.host as Node)) return;
    cancelPress();
    const primary = event.button === 0 && event.buttons === 1 && event.pointerType === 'mouse' && !modified(event);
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
      const press: Press = { event, target: event.target };
      down = press;
      if (!cleanSelection()) return;
      press.selection = selectAt(event.clientX, event.clientY, true);
      if (!press.selection || typeof press.selection.result === 'string') return;
      press.timer = window.setTimeout(() => {
        if (down !== press || press.released !== undefined) return;
        if (!validHold(press)) { cancelPress(); return; }
        press.hold = { hint: holdHint(event.clientX, event.clientY, locale) };
        lookup(press.target, press.selection!, 'sentence');
      }, Math.ceil(event.timeStamp + holdAfter - performance.now()));
    }
  }

  function validHold(press: Press) {
    const { event, target, mouse, selection } = press;
    return !!selection && !event.defaultPrevented && !mouse?.defaultPrevented && mouse?.detail === 1 &&
      document.visibilityState === 'visible' && cleanSelection() && target.isConnected && eligible(target) &&
      check(target) && document.elementFromPoint(event.clientX, event.clientY) === target &&
      sameWord(selection, selectAt(event.clientX, event.clientY, true));
  }

  function cancelPress() {
    if (down?.hold) { close(); return; }
    clearTimeout(down?.timer);
    down = undefined;
  }

  function release(event: PointerEvent) {
    const press = down;
    if (!press || !event.isTrusted || press.event.pointerId !== event.pointerId) return;
    clearTimeout(press.timer);
    if (event.button !== 0 || modified(event) || press.target !== event.target || moved(press.event, event)) {
      cancelPress();
      return;
    }
    press.released = event.timeStamp;
    if (!press.hold) return;
    if (!validHold(press) || !ready(requestId)) { close(); return; }
    // Consume the gesture before the browser delivers the trailing click.
    down = undefined;
    press.hold.hint();
    panel!.render('sentence', press.hold.reply);
  }

  function click(event: MouseEvent) {
    if (!event.isTrusted || event.composedPath().includes(panel?.host as Node)) return;
    const press = down;
    if (!press || press.hold || press.released === undefined) return;
    down = undefined;
    if (event.detail !== 1 || event.button !== 0 || modified(event) || press.target !== event.target ||
        moved(press.event, event) || !eligible(event.target) || !check(event.target)) return;
    // A busy page can delay the timer beyond pointerup. Use the actual release time.
    const held = press.released - press.event.timeStamp >= holdAfter;
    const selection = selectAt(event.clientX, event.clientY, held);
    if (!selection) return;
    if (held && typeof selection.result !== 'string' && !validHold(press)) return;
    lookup(event.target, selection, held ? 'sentence' : 'word', event);
  }

  function lookup(target: HTMLElement, selection: ArticleSelection, kind: Kind, event?: MouseEvent) {
    const { result } = selection;
    if (result === 'ignore') return;
    owner = target;
    source = selection;
    const settings = (library = false) => {
      if (check(owner)) void chrome.runtime.sendMessage({ type: 'options', token, library }).catch(stop);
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
        const hold = down?.hold;
        if (hold && reply) {
          hold.reply = reply;
          hold.hint('answer' in reply ? '✓ ' + (english ? t.releaseResult : t.releaseTranslation) : '⚠ ' + t.releaseResult);
          return;
        }
        panel!.render(action, reply);
      };

      // Schedule only the UI. The worker can start and confirm the request immediately.
      const initialWord = action === 'word' && clickedAt !== undefined;
      const reuse = initialWord && reusable && sameWord(reusable.selection, selection) ? reusable : undefined;
      if (action === 'word') reusable = undefined;
      if (action !== 'word' && typeof result !== 'string') pendingDetail = id;
      down?.hold?.hint(english ? t.rephrasing : t.translating);
      const response = reuse?.reply ?? (typeof result === 'string'
        ? Promise.resolve<Result>({ error: result }) : send(action, id));
      if (initialWord) {
        wordClick = { at: clickedAt, lookup: reuse ?? { id, selection, reply: response } };
        timer = window.setTimeout(() => render(), Math.ceil(clickedAt + showLoadingAfter - performance.now()));
      } else if (!down?.hold) {
        panel!.render(action);
      }

      const reply = await response;
      if (pendingDetail === id) pendingDetail = undefined;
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
    const bookmark = async (snapshot: Snapshot): Promise<SaveResult | false> => {
      if (typeof result === 'string' || !check(owner) || !unchanged(selection)) return false;
      const reply = await chrome.runtime.sendMessage({
        type: 'bookmark', token, target: { ...result, previous: [] }, snapshot,
      });
      return typeof reply?.saved === 'boolean' && Number.isInteger(reply.count) ? reply : false;
    };
    tabEntered = false;
    panel = new Panel(t, locale, selection, ask, settings, close, bookmark);
    if (!event) { void ask(kind); return; }
    // Let the browser finish updating its selection before deciding whether to look up the word.
    timer = window.setTimeout(() => {
      if (event.defaultPrevented || !cleanSelection()) { close(); return; }
      void ask(kind, event.timeStamp);
    }, 0);
  }

  function start(next: string, language: Locale, labels: Messages, inEnglish: boolean) {
    stop();
    if (document.contentType !== 'text/html' && document.contentType !== 'application/xhtml+xml') return false;
    locale = language;
    t = labels;
    english = inEnglish;
    token = next;
    current = articleGuard();
    active = new AbortController();
    const options = { signal: active.signal, capture: true };
    window.addEventListener('pointerdown', pointer, options);
    window.addEventListener('mousedown', event => {
      if (!down || !event.isTrusted) return;
      if (event.button !== 0 || event.buttons !== 1) cancelPress();
      else down.mouse = event;
    }, options);
    window.addEventListener('pointerup', release, options);
    window.addEventListener('pointermove', event => {
      if (down && event.isTrusted && (modified(event) || event.buttons !== 1 || moved(down.event, event))) cancelPress();
    }, options);
    window.addEventListener('pointerout', event => {
      if (event.isTrusted && !event.relatedTarget) cancelPress();
    }, options);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelPress(); }, options);
    window.addEventListener('pointercancel', cancelPress, options);
    window.addEventListener('dragstart', cancelPress, options);
    window.addEventListener('scroll', event => {
      if (down && (event.target === document ||
          (event.target instanceof Element && event.target.contains(down.target)))) cancelPress();
    }, options);
    // Clicking article text can blur a form field without leaving the window.
    window.addEventListener('blur', event => { if (event.target === window) cancelPress(); }, options);
    window.addEventListener('click', click, options);
    window.addEventListener('keydown', event => {
      if (!event.isTrusted) return;
      if (event.key === 'Escape') close();
      else if (modified(event)) cancelPress();
      if (event.key === 'Tab' && !tabEntered && panel?.host.isConnected && !panel.host.matches(':focus-within')) {
        tabEntered = true;
        event.preventDefault();
        panel.focus();
      }
    }, options);
    window.addEventListener('pagehide', leave, options);
    window.addEventListener('pageshow', event => { if (event.persisted) leave(); }, options);
    document.addEventListener('selectionchange', () => {
      if (!cleanSelection() && !panel?.host.matches(':focus-within')) {
        cancelPress();
        if (panel && !panel.host.contains(document.getSelection()?.anchorNode ?? null)) close();
      }
    }, options);
    let frame = 0;
    const changed = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (check(owner)) panel?.reposition();
      });
    };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener('navigatesuccess', changed, options);
    const observer = new MutationObserver(changed);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    options.signal.addEventListener('abort', () => { cancelAnimationFrame(frame); observer.disconnect(); });
    return true;
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || sender.tab) return;
    if (message.type === 'start') return reply(start(message.token, message.locale, message.labels, message.english));
    if (!token || token !== message.token) return reply(false);
    switch (message.type) {
      case 'stop': stop(); return reply(true);
      case 'reset': reset(); token = message.next; english = message.english; return reply(true);
      case 'current': return reply(check(owner));
      case 'confirm': return reply(confirm(message.requestId));
      default: return reply(false);
    }
  });
}
