import { exportBookmarks, type Bookmark } from '../core/bookmarks.ts';
import type { Messages } from '../i18n/messages.ts';
import { languageName } from '../i18n/languages.ts';

export function showItems(root: HTMLElement, items: Bookmark[], t: Messages, remove: (id: string) => void) {
  root.replaceChildren();
  if (!items.length) root.textContent = t.empty;
  for (const item of items) {
    const section = document.createElement('section');
    const detail = document.createElement('details');
    const summary = document.createElement('summary');
    const badge = document.createElement('span');
    badge.lang = document.documentElement.lang;
    badge.textContent = item.kind === 'sentence' ? t.translated : t[item.kind];
    const source = document.createElement('bdi');
    source.lang = 'en';
    source.dir = 'ltr';
    source.textContent = item.word || item.sentence;
    summary.append(badge, source);
    detail.append(summary);
    const info = document.createElement('small');
    info.lang = document.documentElement.lang;
    const date = document.createElement('bdi');
    date.textContent = new Date(item.savedAt).toLocaleString(info.lang);
    const language = document.createElement('bdi');
    language.lang = item.language;
    language.textContent = languageName(item.language);
    info.append(date, ' · ', language);
    summary.append(info);
    const line = (value: string, language: string, className = '') => {
      if (!value) return;
      const p = document.createElement('p');
      p.lang = language;
      p.dir = 'auto';
      p.className = className;
      p.textContent = value;
      detail.append(p);
    };
    if (item.word) line(item.sentence, 'en', 'original');
    line(item.answer, item.language, item.word ? 'definition' : 'answer');
    line(item.phrase, 'en', 'phrase');
    line(item.meaning, item.language);
    line(item.grammar, item.language);
    if (item.uncertain) line(t.uncertain, document.documentElement.lang);
    const button = document.createElement('button');
    button.textContent = t.remove;
    button.className = 'danger';
    button.onclick = () => { if (confirm(t.deleteBookmark)) remove(item.id); };
    detail.append(button);
    section.append(detail);
    root.append(section);
  }
}

export function download(items: Bookmark[], format: 'csv' | 'md') {
  const type = format === 'csv' ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8';
  const url = URL.createObjectURL(new Blob([exportBookmarks(items, format)], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'glosstap-bookmarks-' + new Date().toISOString().slice(0, 10) + '.' + format;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
