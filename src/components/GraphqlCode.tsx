import { Fragment, useMemo } from 'react';
import tokens from '@contentful/f36-tokens';
import { type TokenKind, tokenizeGraphql } from '../lib/tokenizeGraphql';

const TOKEN_COLORS: Record<TokenKind, string | undefined> = {
  keyword: tokens.purple600,
  type: tokens.colorWarning,
  variable: tokens.red600,
  number: tokens.green600,
  punctuation: tokens.gray500,
  meta: tokens.gray500,
  field: tokens.blue700,
  text: undefined,
};

export function GraphqlCode({ code }: { code: string }) {
  const highlighted = useMemo(() => tokenizeGraphql(code), [code]);

  return (
    <code>
      {highlighted.map((token, index) =>
        TOKEN_COLORS[token.kind] ? (
          <span key={index} style={{ color: TOKEN_COLORS[token.kind] }}>
            {token.value}
          </span>
        ) : (
          <Fragment key={index}>{token.value}</Fragment>
        ),
      )}
    </code>
  );
}
