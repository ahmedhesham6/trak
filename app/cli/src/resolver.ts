export function resolveType(path: string, mappings: Record<string, string>): string {
  const normalizedPath = path.replace(/\/+$/, "");
  const pathSegments = normalizedPath.split("/");

  let bestMatch: string | null = null;
  let bestSpecificity = -1;

  for (const [pattern, type] of Object.entries(mappings)) {
    const patternSegments = pattern.replace(/\/+$/, "").split("/");

    if (patternSegments.length !== pathSegments.length) continue;

    let matches = true;
    let specificity = 0;

    for (let i = 0; i < patternSegments.length; i++) {
      if (patternSegments[i] === "*") {
        // wildcard matches any single segment
      } else if (patternSegments[i] === pathSegments[i]) {
        specificity++;
      } else {
        matches = false;
        break;
      }
    }

    if (matches && specificity > bestSpecificity) {
      bestMatch = type;
      bestSpecificity = specificity;
    }
  }

  if (!bestMatch) {
    throw new Error(`No type mapping found for path: ${path}`);
  }

  return bestMatch;
}
