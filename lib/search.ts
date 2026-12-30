export const MAX_SEARCH_LENGTH = 100;

/** The search term from the URL, made safe to place in a filter. */
export function parseSearch(value: string | string[] | undefined): string {
  const raw = (Array.isArray(value) ? value[0] : value) ?? "";
  return (
    raw
      // Quotes and backslashes would end the quoted value; * and % are wildcards.
      .replace(/["\\*%]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_SEARCH_LENGTH)
  );
}

/** PostgREST `or` filter matching the client or company name. */
export function searchFilter(term: string): string {
  return `client_name.ilike."*${term}*",company_name.ilike."*${term}*"`;
}
