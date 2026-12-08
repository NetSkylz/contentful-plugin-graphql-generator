export type TokenKind = 'keyword' | 'type' | 'variable' | 'number' | 'punctuation' | 'meta' | 'field' | 'text';

const TOKEN_PATTERN = /(\s+)|(\.\.\.)|(\$[A-Za-z_]\w*)|(-?\d+(?:\.\d+)?)|([{}()[\]:!,=])|([A-Za-z_]\w*)|(.)/g;
const KEYWORDS = new Set(['query', 'on', 'fragment', 'mutation', 'subscription']);

export interface Token {
  kind: TokenKind;
  value: string;
}

/** Splits GraphQL text into tokens for display. Good enough for generated queries; not a parser. */
export function tokenizeGraphql(source: string): Token[] {
  const result: Token[] = [];
  let previousWord = '';

  for (const match of source.matchAll(TOKEN_PATTERN)) {
    const [value, whitespace, spread, variable, number, punctuation, word] = match;

    if (whitespace) {
      result.push({ kind: 'text', value });
    } else if (spread) {
      result.push({ kind: 'keyword', value });
    } else if (variable) {
      result.push({ kind: 'variable', value });
    } else if (number) {
      result.push({ kind: 'number', value });
    } else if (punctuation) {
      result.push({ kind: 'punctuation', value });
    } else if (word) {
      const kind: TokenKind = KEYWORDS.has(word)
        ? 'keyword'
        : previousWord === 'on' || previousWord === 'query' || /^[A-Z]/.test(word)
          ? 'type'
          : word.startsWith('__')
            ? 'meta'
            : 'field';
      result.push({ kind, value });
      previousWord = word;
    } else {
      result.push({ kind: 'text', value });
    }
  }

  return result;
}
