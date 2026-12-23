import type { Bookmark } from '../core/bookmarks.ts';
import { access } from './database.ts';

export async function addBookmark(item: Bookmark) {
  await access('bookmarks', 'readwrite', store => store.add(item, item.id));
}

export async function allBookmarks(): Promise<Bookmark[]> {
  const items: Bookmark[] = await access('bookmarks', 'readonly', store => store.getAll());
  return items.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteBookmark(id: string) {
  await access('bookmarks', 'readwrite', store => store.delete(id));
}
