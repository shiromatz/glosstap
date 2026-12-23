import { languageTag } from '../i18n/languages.ts';
import { parseAnswer, type Answer } from './reading.ts';
import { record, validTarget, type Kind } from './text.ts';

export const batchSize = 100;
export const softLimit = 1000;
export const hardLimit = 2000;
export type SaveResult = { saved: boolean; count: number };

export type Bookmark = {
  id: string;
  savedAt: string;
  language: string;
  kind: Kind;
  sentence: string;
  word: string;
  phrase: string;
  meaning: string;
  answer: string;
  grammar: string;
  uncertain: boolean;
};

export type Snapshot = { kind: Kind; answer: Answer; language: string; translation?: Answer };

// Only copy validated, displayed text. Neither context nor page metadata is stored.
export function bookmarkFrom(target: unknown, snapshot: unknown, language: string | null): Bookmark | null {
  if (!language || !record(snapshot) || languageTag(snapshot.language) !== language ||
      !record(snapshot.answer) || !validTarget(target, snapshot.kind)) return null;
  const kind = snapshot.kind as Kind;
  const { text, uncertain, phrase = null, meaning = null } = snapshot.answer;
  const data = kind === 'word' ? { text, uncertain, phrase, meaning } : { text, uncertain };
  const answer = parseAnswer(JSON.stringify(data), target, kind);
  if (!answer) return null;
  const translation = kind === 'grammar'
    ? parseAnswer(JSON.stringify(snapshot.translation), target, 'sentence') : answer;
  if (!translation) return null;
  return {
    id: crypto.randomUUID(), savedAt: new Date().toISOString(), language, kind,
    sentence: target.sentence, word: kind === 'word' ? target.sentence.slice(target.start, target.end) : '',
    phrase: answer.phrase ?? '', meaning: answer.meaning ?? '', answer: translation.text,
    grammar: kind === 'grammar' ? answer.text : '', uncertain: answer.uncertain || translation.uncertain,
  };
}

function csv(value: string) {
  // Quoting alone does not prevent spreadsheet formula evaluation.
  const safe = /^[\t\r\n]|^\s*[=+@\-＝＋－＠]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

const columns = ['savedAt', 'language', 'kind', 'sentence', 'word', 'phrase', 'meaning', 'answer', 'grammar', 'uncertain'] as const;

export function exportBookmarks(items: Bookmark[], format: 'csv' | 'md') {
  if (format === 'csv') {
    const lines = items.map(item => columns.map(key => csv(String(item[key]))).join(','));
    return '\uFEFF' + [columns.join(','), ...lines].join('\r\n') + '\r\n';
  }
  const labels = { word: 'Word', sentence: 'Sentence', grammar: 'Grammar' };
  const entries = items.map((item, index) => {
    const lines = [
      '## ' + (index + 1) + '. ' + labels[item.kind],
      item.savedAt + ' · ' + item.language,
    ];
    function field(label: string, value: string) {
      // Keep all page and model text literal, including embedded HTML.
      if (value) lines.push('**' + label + '**', '    ' + value.replace(/\r\n?|\n/g, '\n    '));
    }
    field('Word', item.word);
    field('Original sentence', item.sentence);
    field(item.word ? 'Meaning' : 'Translation or paraphrase', item.answer);
    field('Phrase', item.phrase);
    field('Phrase meaning', item.meaning);
    field('Grammar', item.grammar);
    if (item.uncertain) lines.push('_Other interpretations are possible._');
    return lines.join('\n\n');
  });
  return '# GlossTap\n\n' + entries.join('\n\n') + '\n';
}
