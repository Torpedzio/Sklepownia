import type { TreeCategory } from './types';

/** The category's ancestors' names and its own: "Dom › Kuchnia". */
export function categoryPath(categories: TreeCategory[], id: string): string {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const names: string[] = [];
  // Counted, so even a broken tree ends.
  for (let at = byId.get(id); at && names.length < categories.length; at = at.parent ? byId.get(at.parent) : undefined) {
    names.unshift(at.name);
  }
  return names.join(' › ');
}

/** How many categories it's inside. */
export function categoryDepth(categories: TreeCategory[], id: string): number {
  const parents = new Map(categories.map((category) => [category.id, category.parent]));
  let depth = 0;
  for (let at = parents.get(id); at && depth < categories.length; at = parents.get(at)) depth += 1;
  return depth;
}

/** Ids of the category and everything inside it, where it can't be moved. */
export function categoryBranch(categories: TreeCategory[], id: string): Set<string> {
  const branch = new Set([id]);
  // Depth first: a parent always comes before its subcategories.
  for (const category of categories) {
    if (category.parent && branch.has(category.parent)) branch.add(category.id);
  }
  return branch;
}
