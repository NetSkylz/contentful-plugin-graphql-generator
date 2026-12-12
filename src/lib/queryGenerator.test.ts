import { describe, expect, it } from 'vitest';
import {
  type ContentfulContentType,
  generateQuery,
  QUERY_COMPLEXITY_LIMIT,
  toGraphqlFieldName,
  toGraphqlTypeName,
  toRootFieldName,
} from './queryGenerator';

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
      {
        id: 'favoritePost',
        name: 'Favorite post',
        type: 'Link',
        linkType: 'Entry',
        validations: [{ linkContentType: ['blogPost'] }],
      },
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
    expect(result.query).toContain(
      'favoritePost {\n        sys {\n          id\n        }\n        __typename\n      }',
    );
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

  it('warns about a loop only once the depth makes the query select it again', () => {
    const generate = (depth: number) =>
      generateQuery(contentTypes, {
        contentTypeId: 'blogPost',
        queryMode: 'single',
        outputMode: 'body',
        depth,
        includeEntryMetadata: false,
        includeAdditionalSystemFields: false,
      });
    const recursiveWarnings = (depth: number) =>
      generate(depth).warnings.filter((warning) => warning.startsWith('Recursive'));

    // Depth 1: references stop at sys and __typename. Depth 2: Author is expanded,
    // its favoritePost stops at sys and __typename. Nothing loops yet.
    expect(generate(1).referenceCycles).toEqual([]);
    expect(recursiveWarnings(1)).toEqual([]);
    expect(generate(2).referenceCycles).toEqual([]);
    expect(recursiveWarnings(2)).toEqual([]);

    // Depth 3: BlogPost is selected again inside Author.favoritePost.
    expect(generate(3).referenceCycles).toEqual([['BlogPost', 'Author', 'BlogPost']]);
    expect(recursiveWarnings(3)).toEqual([
      'Recursive references: the query selects a content type again inside its own references (1 loop (BlogPost -> Author -> BlogPost)). Like every reference, they stop at sys and __typename at depth 3.',
    ]);
  });

  it('sums up the expanded loops in a single warning, each loop listed once', () => {
    const model: ContentfulContentType[] = [
      {
        sys: { id: 'page' },
        name: 'Page',
        fields: [
          {
            id: 'parent',
            name: 'Parent',
            type: 'Link',
            linkType: 'Entry',
            validations: [{ linkContentType: ['page'] }],
          },
          { id: 'cta', name: 'CTA', type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['cta'] }] },
        ],
      },
      {
        sys: { id: 'cta' },
        name: 'CTA',
        fields: [
          {
            id: 'target',
            name: 'Target',
            type: 'Link',
            linkType: 'Entry',
            validations: [{ linkContentType: ['page'] }],
          },
        ],
      },
    ];
    const generate = (depth: number) =>
      generateQuery(model, {
        contentTypeId: 'page',
        queryMode: 'single',
        outputMode: 'body',
        depth,
        includeEntryMetadata: false,
        includeAdditionalSystemFields: false,
      });

    expect(generate(1).referenceCycles).toEqual([]);
    expect(generate(2).referenceCycles).toEqual([['Page', 'Page']]);

    const atDepth3 = generate(3);
    expect(atDepth3.referenceCycles).toHaveLength(2);
    expect(atDepth3.referenceCycles).toContainEqual(['Page', 'Page']);
    expect(atDepth3.referenceCycles).toContainEqual(['Page', 'Cta', 'Page']);
    expect(atDepth3.warnings.filter((warning) => warning.startsWith('Recursive'))).toEqual([
      'Recursive references: the query selects a content type again inside its own references (2 loops). Like every reference, they stop at sys and __typename at depth 3.',
    ]);
  });

  it('always adds __typename to unexpanded links', () => {
    const result = generateQuery(contentTypes, {
      contentTypeId: 'blogPost',
      queryMode: 'single',
      outputMode: 'body',
      depth: 1,
      includeEntryMetadata: false,
      includeAdditionalSystemFields: false,
    });

    expect(result.query).toContain('author {\n  sys {\n    id\n  }\n  __typename\n}');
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

describe('Contentful limits', () => {
  const lessons: ContentfulContentType[] = [
    {
      sys: { id: 'lesson' },
      name: 'Lesson',
      fields: [
        { id: 'title', name: 'Title', type: 'Symbol' },
        { id: 'images', name: 'Images', type: 'Array', items: { type: 'Link', linkType: 'Asset' } },
      ],
    },
  ];

  const base = {
    contentTypeId: 'lesson',
    queryMode: 'collection' as const,
    outputMode: 'full' as const,
    depth: 1,
    includeEntryMetadata: false,
    includeAdditionalSystemFields: false,
  };

  it('computes complexity like Contentful: 20 lessons + 20 x 10 images = 220', () => {
    const result = generateQuery(lessons, { ...base, rootCollectionLimit: 20, nestedCollectionLimit: 10 });

    expect(result.query).toContain('lessonCollection(limit: 20)');
    expect(result.query).toContain('imagesCollection(limit: 10)');
    expect(result.metrics.complexity).toBe(220);
  });

  it('counts a single entry query as 1 at the root', () => {
    const result = generateQuery(lessons, { ...base, queryMode: 'single', nestedCollectionLimit: 10 });

    expect(result.metrics.complexity).toBe(11);
  });

  describe('Rich Text links complexity', () => {
    const withRichText = (validations?: unknown[]): ContentfulContentType[] => [
      { sys: { id: 'page' }, name: 'Page', fields: [{ id: 'body', name: 'Body', type: 'RichText', validations }] },
    ];
    const single = { ...base, contentTypeId: 'page', queryMode: 'single' as const };
    const complexity = (validations?: unknown[]) => generateQuery(withRichText(validations), single).metrics.complexity;
    const allLimits = {
      'entry-hyperlink': [{ size: { max: 2 } }],
      'asset-hyperlink': [{ size: { max: 1 } }],
      'embedded-entry-block': [{ linkContentType: ['page'] }, { size: { max: 5 } }],
      'embedded-entry-inline': [{ size: { max: 4 } }],
      'embedded-asset-block': [{ size: { max: 3 } }],
    };

    it('counts 1000 when no limit is set', () => {
      expect(complexity()).toBe(1001);
    });

    it('sums the limit of every link node type', () => {
      expect(complexity([{ nodes: allLimits }])).toBe(1 + 15);
    });

    it('counts 1000 when an enabled link node type has no limit', () => {
      const withoutInline = Object.fromEntries(
        Object.entries(allLimits).filter(([nodeType]) => nodeType !== 'embedded-entry-inline'),
      );
      expect(complexity([{ nodes: withoutInline }])).toBe(1001);
    });

    it('ignores link node types disabled by enabledNodeTypes', () => {
      expect(
        complexity([
          { enabledNodeTypes: ['paragraph', 'embedded-entry-block', 'embedded-asset-block'] },
          { nodes: { 'embedded-entry-block': [{ size: { max: 5 } }], 'embedded-asset-block': [{ size: { max: 3 } }] } },
        ]),
      ).toBe(1 + 8);
    });

    it('counts 0 links when no link node type is enabled', () => {
      expect(complexity([{ enabledNodeTypes: ['paragraph', 'hyperlink'] }])).toBe(1);
    });
  });

  describe('Rich Text links selection by node type', () => {
    const model = (validations: unknown[]): ContentfulContentType[] => [
      {
        sys: { id: 'page' },
        name: 'Page',
        fields: [
          { id: 'title', name: 'Title', type: 'Symbol' },
          { id: 'body', name: 'Body', type: 'RichText', validations },
        ],
      },
      { sys: { id: 'cta' }, name: 'CTA', fields: [{ id: 'label', name: 'Label', type: 'Symbol' }] },
      { sys: { id: 'quote' }, name: 'Quote', fields: [{ id: 'author', name: 'Author', type: 'Symbol' }] },
    ];
    const render = (validations: unknown[]) =>
      generateQuery(model(validations), {
        contentTypeId: 'page',
        queryMode: 'single',
        outputMode: 'body',
        depth: 2,
        includeEntryMetadata: false,
        includeAdditionalSystemFields: false,
      }).query;
    const bucket = (query: string, name: string) => {
      const start = query.indexOf(`      ${name} {`, query.indexOf('entries {'));
      return start === -1 ? '' : query.slice(start, query.indexOf('\n      }', start));
    };

    it('expands in each bucket only the content types its node type allows', () => {
      const query = render([
        {
          nodes: {
            'embedded-entry-block': [{ linkContentType: ['quote'] }],
            'embedded-entry-inline': [{ linkContentType: ['cta'] }],
            'entry-hyperlink': [{ linkContentType: ['page'] }],
          },
        },
      ]);

      expect(bucket(query, 'block')).toContain('... on Quote');
      expect(bucket(query, 'block')).not.toContain('... on Cta');
      expect(bucket(query, 'inline')).toContain('... on Cta');
      expect(bucket(query, 'inline')).not.toContain('... on Quote');
      expect(bucket(query, 'hyperlink')).toContain('... on Page');
      expect(bucket(query, 'hyperlink')).not.toContain('... on Cta');
    });

    it('falls back to the field-level linkContentType for a node type without its own', () => {
      const query = render([
        { linkContentType: ['quote'] },
        { nodes: { 'embedded-entry-inline': [{ linkContentType: ['cta'] }] } },
      ]);

      expect(bucket(query, 'block')).toContain('... on Quote');
      expect(bucket(query, 'inline')).toContain('... on Cta');
      expect(bucket(query, 'inline')).not.toContain('... on Quote');
    });

    it('omits the buckets of node types disabled with enabledNodeTypes', () => {
      const query = render([
        { enabledNodeTypes: ['paragraph', 'embedded-entry-inline', 'embedded-asset-block'] },
        { nodes: { 'embedded-entry-inline': [{ linkContentType: ['cta'] }] } },
      ]);

      expect(query).toContain('assets {\n      block {');
      expect(query).not.toMatch(/assets \{[\s\S]*hyperlink \{[\s\S]*entries \{/);
      expect(bucket(query, 'inline')).toContain('... on Cta');
      expect(bucket(query, 'block')).toBe('');
      expect(bucket(query, 'hyperlink')).toBe('');
    });

    it('reports the link limits of each selected Rich Text field, read from the model', () => {
      const result = generateQuery(
        model([
          { enabledNodeTypes: ['paragraph', 'embedded-entry-block', 'embedded-entry-inline', 'entry-hyperlink'] },
          {
            nodes: {
              'embedded-entry-block': [{ linkContentType: ['quote'] }, { size: { max: 5 } }],
              'embedded-entry-inline': [{ size: { max: 3 } }],
            },
          },
        ]),
        {
          contentTypeId: 'page',
          queryMode: 'single',
          outputMode: 'body',
          depth: 1,
          includeEntryMetadata: false,
          includeAdditionalSystemFields: false,
        },
      );

      expect(result.richTextFields).toEqual([
        {
          contentTypeId: 'page',
          contentTypeName: 'Page',
          fieldId: 'body',
          fieldName: 'Body',
          limits: {
            'entry-hyperlink': null,
            'asset-hyperlink': 'disabled',
            'embedded-entry-block': 5,
            'embedded-entry-inline': 3,
            'embedded-asset-block': 'disabled',
          },
          countedLinks: 1000,
        },
      ]);
    });

    it('selects only json when no link node type is enabled', () => {
      const query = render([{ enabledNodeTypes: ['paragraph', 'hyperlink'] }]);

      expect(query).toContain('body {\n  json\n}');
      expect(query).not.toContain('links');
    });
  });

  it('warns when complexity exceeds the Contentful limit', () => {
    const result = generateQuery(lessons, { ...base, rootCollectionLimit: 1000, nestedCollectionLimit: 100 });

    expect(result.metrics.complexity).toBeGreaterThan(QUERY_COMPLEXITY_LIMIT);
    expect(result.warnings.some((warning) => warning.includes('TOO_COMPLEX_QUERY'))).toBe(true);
  });

  it('returns a minified query and its size', () => {
    const result = generateQuery(lessons, base);

    expect(result.minifiedQuery).toBe(
      'query GetLessonCollection{lessonCollection(limit:10){items{title imagesCollection(limit:10){items{sys{id}url title description width height contentType fileName size}}}}}',
    );
    expect(result.metrics.minifiedByteSize).toBe(result.minifiedQuery.length);
    expect(result.metrics.byteSize).toBeGreaterThan(result.metrics.minifiedByteSize);
  });
});

describe('unconstrained references', () => {
  const model: ContentfulContentType[] = [
    {
      sys: { id: 'page' },
      name: 'Page',
      fields: [
        { id: 'anything', name: 'Anything', type: 'Link', linkType: 'Entry' },
        { id: 'body', name: 'Body', type: 'RichText' },
      ],
    },
    { sys: { id: 'other' }, name: 'Other', fields: [{ id: 'title', name: 'Title', type: 'Symbol' }] },
  ];

  it('are not expanded, even with depth left, and say why', () => {
    const result = generateQuery(model, {
      contentTypeId: 'page',
      queryMode: 'single',
      outputMode: 'body',
      depth: 4,
      includeEntryMetadata: false,
      includeAdditionalSystemFields: false,
    });

    expect(result.query).toContain('anything {\n  sys {\n    id\n  }\n  __typename\n}');
    expect(result.query).not.toContain('... on Other');
    expect(result.warnings.some((warning) => warning.includes('"Anything" accepts any content type'))).toBe(true);
  });
});
