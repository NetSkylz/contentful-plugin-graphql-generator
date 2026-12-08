import { describe, expect, it } from 'vitest';
import { type ContentfulContentType, generateQuery, toGraphqlFieldName, toGraphqlTypeName, toRootFieldName } from './queryGenerator';

const contentTypes: ContentfulContentType[] = [
  {
    sys: { id: 'blogPost' },
    name: 'Blog Post',
    fields: [
      { id: 'title', name: 'Title', type: 'Symbol' },
      { id: 'body', name: 'Body', type: 'RichText', validations: [{ linkContentType: ['author', 'heroBanner'] }] },
      { id: 'heroImage', name: 'Hero image', type: 'Link', linkType: 'Asset' },
      { id: 'author', name: 'Author', type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['author'] }] },
      {
        id: 'blocks',
        name: 'Blocks',
        type: 'Array',
        items: { type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['heroBanner', 'quoteBlock'] }] },
      },
    ],
  },
  {
    sys: { id: 'author' },
    name: 'Author',
    fields: [
      { id: 'name', name: 'Name', type: 'Symbol' },
      { id: 'avatar', name: 'Avatar', type: 'Link', linkType: 'Asset' },
      { id: 'favoritePost', name: 'Favorite post', type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['blogPost'] }] },
    ],
  },
  {
    sys: { id: 'heroBanner' },
    name: 'Hero Banner',
    fields: [
      { id: 'headline', name: 'Headline', type: 'Symbol' },
      { id: 'image', name: 'Image', type: 'Link', linkType: 'Asset' },
    ],
  },
  {
    sys: { id: 'quoteBlock' },
    name: 'Quote Block',
    fields: [
      { id: 'quote', name: 'Quote', type: 'Text' },
      { id: 'authorName', name: 'Author name', type: 'Symbol' },
    ],
  },
];

describe('generateQuery', () => {
  it('generates collection queries with depth-1 entry fallbacks', () => {
    const result = generateQuery(contentTypes, {
      contentTypeId: 'blogPost',
      queryMode: 'collection',
      outputMode: 'full',
      depth: 1,
      includeEntryMetadata: true,
      includeAdditionalSystemFields: false,
    });

    expect(result.query).toContain('query GetBlogPostCollection');
    expect(result.query).toContain('blogPostCollection');
    expect(result.query).toContain('title');
    expect(result.query).toContain('author {\n        sys {\n          id\n        }\n        __typename\n      }');
    expect(result.query).toContain('heroImage {\n        sys {\n          id\n        }\n        url');
  });

  it('expands linked entries when depth allows it', () => {
    const result = generateQuery(contentTypes, {
      contentTypeId: 'blogPost',
      queryMode: 'single',
      outputMode: 'full',
      depth: 2,
      includeEntryMetadata: true,
      includeAdditionalSystemFields: false,
    });

    expect(result.query).toContain('query GetBlogPostById($id: String!)');
    expect(result.query).toContain('author {\n      sys {\n        id\n      }\n      __typename\n      name');
    expect(result.query).toContain('favoritePost {\n        sys {\n          id\n        }\n        __typename\n      }');
  });

  it('generates body-only output without an operation wrapper', () => {
    const result = generateQuery(contentTypes, {
      contentTypeId: 'quoteBlock',
      queryMode: 'single',
      outputMode: 'body',
      depth: 1,
      includeEntryMetadata: false,
      includeAdditionalSystemFields: false,
    });

    expect(result.query).toBe(['quote', 'authorName'].join('\n'));
  });

  it('generates inline fragments for polymorphic reference arrays', () => {
    const result = generateQuery(contentTypes, {
      contentTypeId: 'blogPost',
      queryMode: 'collection',
      outputMode: 'body',
      depth: 2,
      includeEntryMetadata: true,
      includeAdditionalSystemFields: false,
    });

    expect(result.query).toContain('blocksCollection');
    expect(result.query).toContain('__typename');
    expect(result.query).toContain('... on HeroBanner');
    expect(result.query).toContain('... on QuoteBlock');
  });

  it('includes Rich Text json and links buckets', () => {
    const result = generateQuery(contentTypes, {
      contentTypeId: 'blogPost',
      queryMode: 'single',
      outputMode: 'body',
      depth: 1,
      includeEntryMetadata: true,
      includeAdditionalSystemFields: false,
    });

    expect(result.query).toContain('body {\n  json\n  links');
    expect(result.query).toContain('assets {\n      block');
    expect(result.query).toContain('entries {\n      block');
  });

  it('warns about recursive structures', () => {
    const result = generateQuery(contentTypes, {
      contentTypeId: 'blogPost',
      queryMode: 'single',
      outputMode: 'body',
      depth: 3,
      includeEntryMetadata: true,
      includeAdditionalSystemFields: false,
    });

    expect(result.warnings.some((warning) => warning.includes('BlogPost -> Author -> BlogPost'))).toBe(true);
  });

  it('adds all configured sys fields when additional system fields are enabled', () => {
    const result = generateQuery(contentTypes, {
      contentTypeId: 'quoteBlock',
      queryMode: 'single',
      outputMode: 'body',
      depth: 1,
      includeEntryMetadata: true,
      includeAdditionalSystemFields: true,
    });

    expect(result.query).toContain('sys {\n  id\n  publishedAt\n  firstPublishedAt\n  publishedVersion\n}');
    expect(result.query).toContain('__typename');
  });
});

describe('Contentful naming rules', () => {
  it.each([
    ['blogPost', 'BlogPost', 'blogPost'],
    ['friendly-user', 'FriendlyUser', 'friendlyUser'],
    ['my-2content-type', 'My2ContentType', 'my2ContentType'],
    ['page_v2', 'PageV2', 'pageV2'],
    ['location', 'ContentTypeLocation', 'contentTypeLocation'],
    ['asset', 'ContentTypeAsset', 'contentTypeAsset'],
    ['5TbTQ4S6xqSeAU6WGQmQ2e', 'ContentType5TbTQ4S6xqSeAU6WGQmQ2e', 'contentType5TbTQ4S6xqSeAU6WGQmQ2e'],
  ])('content type %s -> type %s, root field %s', (id, typeName, rootField) => {
    expect(toGraphqlTypeName(id)).toBe(typeName);
    expect(toRootFieldName(id)).toBe(rootField);
  });

  it.each([
    ['title', 'title'],
    ['heroImage', 'heroImage'],
    ['my-field8-name', 'myField8Name'],
    ['url_slug', 'urlSlug'],
  ])('field %s -> %s', (id, fieldName) => {
    expect(toGraphqlFieldName(id)).toBe(fieldName);
  });
});
