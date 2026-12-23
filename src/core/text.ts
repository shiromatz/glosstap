export type Kind = 'word' | 'sentence' | 'grammar';
export type Target = {
  sentence: string;
  previous: string[];
  start: number;
  end: number;
};
export type SelectionResult = Target | 'tooLong' | 'position' | 'ignore';

const utf8 = new TextEncoder();
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
const basic = new Set('the a an i me my you your he him his she her it its we us our they them their be am are is was were been being or and but'.split(' '));
const word = /[a-zA-ZÀ-ÖØ-öø-ÿ]+(?:[-'’‐‑][a-zA-ZÀ-ÖØ-öø-ÿ]+)*/g;
const title = /\b(?:Dr|Mr|Mrs|Ms|Prof|Rev|Gen|Capt|Lt|Col|Sr|Jr|St|Mt|e\.g|i\.e)\.$/i;
export const bytes = (value: string) => utf8.encode(value).length;

function* sentences(text: string) {
  let start = 0;
  for (const { index, segment } of segmenter.segment(text)) {
    const end = index + segment.length;
    if (end < text.length && title.test(segment.trimEnd())) continue;
    const raw = text.slice(start, end);
    const value = raw.trim();
    if (value) yield { value, offset: start + raw.length - raw.trimStart().length };
    start = end;
  }
}

export function wordAt(text: string, offset: number) {
  for (const match of text.matchAll(word)) {
    const start = match.index;
    if (start > offset) break;
    const end = start + match[0].length;
    if (offset < end) return { start, end, value: match[0] };
  }
}

// Offsets are UTF-16 positions in the exact string passed to the worker.
export function pick(text: string, offset: number, sentenceOnly: boolean, older: Iterable<string> = []): SelectionResult {
  const recent: string[] = [];
  for (const part of sentences(text)) {
    if (part.offset > offset) break;
    if (part.offset + part.value.length <= offset) {
      recent.push(part.value);
      if (recent.length > 2) recent.shift();
      continue;
    }
    const sentence = part.value;
    const found = wordAt(sentence, offset - part.offset);
    if (!found) return 'ignore';
    if (!sentenceOnly && basic.has(found.value.toLowerCase())) return 'ignore';
    const size = bytes(sentence);
    if (size > 16384) return 'tooLong';
    for (const block of older) {
      if (recent.length >= 2) break;
      const earlier = Array.from(sentences(block), item => item.value);
      recent.unshift(...earlier.slice(recent.length - 2));
    }
    while (recent.length && bytes(recent.join('\n')) > Math.min(4096, 16384 - size)) recent.shift();
    return { sentence, previous: recent, start: found.start, end: found.end };
  }
  return 'position';
}

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function single(text: unknown): text is string {
  return typeof text === 'string' && !!text && text.length <= 16384 && text.trim() === text &&
    !text.includes('\0') && Array.from(sentences(text)).length === 1;
}

export function validTarget(target: unknown, kind: unknown): target is Target {
  if (!record(target) || Object.keys(target).length !== 4 ||
      (kind !== 'word' && kind !== 'sentence' && kind !== 'grammar')) return false;
  const { sentence, previous, start, end } = target;
  if (!single(sentence) || !Array.isArray(previous) || previous.length > 2 || !previous.every(single) ||
      typeof start !== 'number' || !Number.isInteger(start) || start < 0 || typeof end !== 'number' || end > sentence.length) return false;
  const prior = bytes(previous.join('\n'));
  if (prior > 4096 || prior + bytes(sentence) > 16384) return false;
  const found = wordAt(sentence, start);
  return !!found && found.start === start && found.end === end && (kind !== 'word' || !basic.has(found.value.toLowerCase()));
}
