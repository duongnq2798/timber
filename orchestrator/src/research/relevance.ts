/**
 * Accent-insensitive relevance check shared by Wikipedia and Commons discovery.
 */

/**
 * Fold text for relevance matching: NFD, strip combining marks, map đ to d, lowercase,
 * collapse whitespace.
 *
 * @param text - Raw text.
 * @returns Folded text.
 */
export function foldForRelevance(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Check whether a text mentions at least one relevance term (accent-insensitive).
 *
 * @param text - Article text.
 * @param terms - Required terms; an empty list accepts every text.
 * @returns True when the text is relevant.
 */
export function mentionsAnyTerm(text: string, terms: readonly string[]): boolean {
  const folded = terms.map(foldForRelevance).filter((term) => term.length > 0);
  if (folded.length === 0) return true;
  const haystack = foldForRelevance(text);
  return folded.some((term) => haystack.includes(term));
}
