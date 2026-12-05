export function normalizeTeamName(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\b(CD|CB|AD|C|CLUB)\b/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

/**
 * Returns the club/family name behind a FAB team variant.
 * Example: LA SALLE MONTEMOLIN 1/2/3/4 or A/B/C/D -> LA SALLE MONTEMOLIN.
 * Only a final single squad suffix is treated as a team variant.
 */
const LASALLE_TEAM_ROOTS = ['LA SALLE MONTEMOLIN', 'LA SALLE MONTEMOLIIN'];
const LASALLE_TEAM_SUFFIX = /^(?:\d+|[A-D]|F|V)$/;

/** True only for La Salle Montemolín, FAB's known spelling variant, and squad suffixes. */
export function isLaSalleMontemolinTeam(name) {
  const normalized = normalizeTeamName(name);
  return LASALLE_TEAM_ROOTS.some(root => {
    if (normalized === root) return true;
    return normalized.startsWith(`${root} `) && LASALLE_TEAM_SUFFIX.test(normalized.slice(root.length).trim());
  });
}

export function isLaSalleMontemolinMatch(match) {
  return isLaSalleMontemolinTeam(match?.homeTeam) || isLaSalleMontemolinTeam(match?.awayTeam);
}

export function filterLaSalleMontemolinMatches(matches) {
  return (Array.isArray(matches) ? matches : []).filter(isLaSalleMontemolinMatch);
}

export function normalizeTeamFamily(name) {
  return normalizeTeamName(name).replace(/\s+[ABCD]$/, '').trim();
}

export function sameTeam(a, b) {
  return normalizeTeamName(a) === normalizeTeamName(b);
}

export function sameTeamFamily(a, b) {
  return normalizeTeamFamily(a) === normalizeTeamFamily(b);
}

export function matchBelongsToTeam(match, aliases) {
  const allowed = aliases.map(normalizeTeamName);
  return allowed.includes(normalizeTeamName(match.homeTeam)) || allowed.includes(normalizeTeamName(match.awayTeam));
}

export function matchBelongsToTeamFamily(match, family) {
  const normalizedFamily = normalizeTeamFamily(family);
  return normalizeTeamFamily(match.homeTeam) === normalizedFamily ||
    normalizeTeamFamily(match.awayTeam) === normalizedFamily;
}
