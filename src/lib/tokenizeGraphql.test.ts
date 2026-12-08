import { describe, expect, it } from 'vitest';
import { tokenizeGraphql } from './tokenizeGraphql';

describe('tokenizeGraphql', () => {
  it('classifies the tokens of a generated query and keeps the text intact', () => {
    const source =
      'query GetPageById($id: String!) {\n  page(id: $id) {\n    __typename\n    ... on Hero {\n      title\n    }\n    itemsCollection(limit: 10)\n  }\n}';
    const tokens = tokenizeGraphql(source);
    const kindOf = (value: string) => tokens.find((token) => token.value === value)?.kind;

    expect(tokens.map((token) => token.value).join('')).toBe(source);
    expect(kindOf('query')).toBe('keyword');
    expect(kindOf('GetPageById')).toBe('type');
    expect(kindOf('$id')).toBe('variable');
    expect(kindOf('String')).toBe('type');
    expect(kindOf('page')).toBe('field');
    expect(kindOf('__typename')).toBe('meta');
    expect(kindOf('...')).toBe('keyword');
    expect(kindOf('Hero')).toBe('type');
    expect(kindOf('10')).toBe('number');
  });
});
