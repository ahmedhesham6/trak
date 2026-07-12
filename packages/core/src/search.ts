export const SNIPPET_WINDOW = 60;

/**
 * Find the first occurrence of `lowerQuery` in `content` (already lowercased)
 * and return a window of ~`window` chars on each side. Returns `null` if no match.
 * `query` is the original-case query, used only to compute the window length.
 */
export function extractSnippet(
  content: string,
  query: string,
  lowerQuery: string,
  window: number = SNIPPET_WINDOW,
): string | null {
  const idx = content.toLowerCase().indexOf(lowerQuery);
  if (idx === -1) return null;
  const start = Math.max(0, idx - window);
  const end = Math.min(content.length, idx + query.length + window);
  return content.slice(start, end);
}
