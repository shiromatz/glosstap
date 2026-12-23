import { articleGuard, eligible, selectAt } from '../core/article.ts';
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

function install() {
  let t: Messages;
  let locale: Locale;
  let token = '';
  let active: AbortController | undefined;
  let current = (_target?: Element) => false;
  let panel: Panel | undefined;
  let requestId = 0;
  let timer: number | undefined;
  let down: { x: number; y: number; time: number; target: HTMLElement } | undefined;
  let owner: HTMLElement | undefined;

  function close() {
    clearTimeout(timer);
    timer = undefined;
    requestId++;
    down = undefined;
    owner = undefined;
    panel?.close();
    panel = undefined;
  }

  function stop() {
    close();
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

  function pointer(event: PointerEvent) {
    if (!event.isTrusted || event.composedPath().includes(panel?.host as Node)) return;
    down = undefined;
    if (panel) { close(); return; }
    if (event.button === 0 && event.pointerType === 'mouse' && !event.ctrlKey && !event.metaKey &&
        !event.altKey && !event.shiftKey && cleanSelection() && eligible(event.target) && check(event.target)) {
      down = { x: event.clientX, y: event.clientY, time: event.timeStamp, target: event.target };
    }
  }

  function click(event: MouseEvent) {
    if (!event.isTrusted || event.composedPath().includes(panel?.host as Node)) return;
    const start = down;
    down = undefined;
    if (!start || event.detail !== 1 || event.button !== 0 || event.altKey || event.metaKey || event.ctrlKey ||
        event.shiftKey || start.target !== event.target || Math.hypot(start.x - event.clientX, start.y - event.clientY) > 3 ||
        !cleanSelection() || !eligible(event.target) || !check(event.target)) return;
    const held = event.timeStamp - start.time >= 600;
    const selection = selectAt(event.clientX, event.clientY, held);
    if (!selection || selection.result === 'ignore') return;
    const { result } = selection;
    owner = event.target;
    const kind = held ? 'sentence' : 'word';
    const settings = () => {
      if (check(owner)) void chrome.runtime.sendMessage({ type: 'options', token }).catch(stop);
    };
    const ask = async (action: Kind) => {
      const id = ++requestId;
      if (!ready(id)) { close(); return; }
      panel!.render(action);
      const fail: Result = { error: 'unknown' };
      timer = window.setTimeout(() => {
        if (requestId !== id) return;
        requestId++;
        panel?.render(action, fail);
      }, 28500);
      let reply: Result;
      try {
        reply = await chrome.runtime.sendMessage({ type: 'lookup', token, requestId: id, kind: action, target: result });
      } catch { reply = fail; }
      if (requestId !== id || !check(owner)) return;
      clearTimeout(timer);
      timer = undefined;
      if (reply && 'error' in reply && reply.error === 'stopped') { stop(); return; }
      panel?.render(action, reply || fail);
    };
    const bookmark = async (snapshot: Snapshot) => {
      if (typeof result === 'string' || !check(owner)) return false;
      return await chrome.runtime.sendMessage({
        type: 'bookmark', token, target: { ...result, previous: [] }, snapshot,
      }) === true;
    };
    panel = new Panel(t, locale, selection, ask, settings, close, bookmark);
    if (typeof result === 'string') {
      panel.render(kind, { error: result });
    } else {
      panel.render(kind);
      timer = window.setTimeout(() => {
        if (event.defaultPrevented || !cleanSelection()) { close(); return; }
        void ask(kind);
      }, held ? 0 : 510);
    }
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
        if (timer && !panel?.host.contains(document.getSelection()?.anchorNode ?? null)) close();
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
      case 'reset': close(); token = message.next; return reply(true);
      case 'current': return reply(check(owner));
      case 'confirm': return reply(ready(message.requestId));
      default: return reply(false);
    }
  });
}
