import { buildSchema, parse, validate } from 'graphql';
import { describe, expect, it } from 'vitest';
import { type ContentfulContentType, generateQuery } from './queryGenerator';

/**
 * Content model covering every field type and every kind of reference position,
 * plus content type IDs that exercise Contentful's naming rules.
 */
const contentTypes: ContentfulContentType[] = [
  {
    sys: { id: 'blog-post' },
    name: 'Blog Post',
    fields: [
      { id: 'title', name: 'Title', type: 'Symbol' },
      { id: 'url_slug', name: 'Slug', type: 'Symbol' },
      { id: 'excerpt', name: 'Excerpt', type: 'Text' },
      { id: 'views', name: 'Views', type: 'Integer' },
      { id: 'rating', name: 'Rating', type: 'Number' },
      { id: 'featured', name: 'Featured', type: 'Boolean' },
      { id: 'publishedAt', name: 'Published at', type: 'Date' },
      { id: 'geo', name: 'Geo', type: 'Location' },
      { id: 'meta', name: 'Meta', type: 'Object' },
      { id: 'tags', name: 'Tags', type: 'Array', items: { type: 'Symbol' } },
      { id: 'heroImage', name: 'Hero image', type: 'Link', linkType: 'Asset' },
      { id: 'gallery', name: 'Gallery', type: 'Array', items: { type: 'Link', linkType: 'Asset' } },
      { id: 'author', name: 'Author', type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['author'] }] },
      {
        id: 'mainBlock',
        name: 'Main block',
        type: 'Link',
        linkType: 'Entry',
        validations: [{ linkContentType: ['heroBanner', 'quoteBlock'] }],
      },
      { id: 'related', name: 'Related', type: 'Link', linkType: 'Entry' },
      { id: 'store', name: 'Store', type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['location'] }] },
      {
        id: 'blocks',
        name: 'Blocks',
        type: 'Array',
        items: { type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['heroBanner', 'quoteBlock'] }] },
      },
      {
        id: 'authors',
        name: 'Authors',
        type: 'Array',
        items: { type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['author'] }] },
      },
      {
        id: 'content',
        name: 'Content',
        type: 'RichText',
        validations: [{ nodes: { 'embedded-entry-block': [{ linkContentType: ['author'] }] } }],
      },
      { id: 'summary', name: 'Summary', type: 'RichText' },
      { id: 'legacy', name: 'Legacy', type: 'Symbol', omitted: true },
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
        validations: [{ linkContentType: ['blog-post'] }],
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
    fields: [{ id: 'quote', name: 'Quote', type: 'Text' }],
  },
  {
    sys: { id: 'location' },
    name: 'Location',
    fields: [
      { id: 'city', name: 'City', type: 'Symbol' },
      { id: 'position', name: 'Position', type: 'Location' },
    ],
  },
  {
    sys: { id: '3d-model' },
    name: '3D model',
    fields: [{ id: 'file', name: 'File', type: 'Link', linkType: 'Asset' }],
  },
];

/**
 * Hand-written schema mirroring what Contentful generates for the model above
 * (https://www.contentful.com/developers/docs/references/graphql/). Written by
 * hand on purpose, so it does not share the generator's assumptions.
 */
const schema = buildSchema(/* GraphQL */ `
  scalar DateTime
  scalar JSON

  type Sys {
    id: String!
    spaceId: String!
    environmentId: String!
    publishedAt: DateTime
    firstPublishedAt: DateTime
    publishedVersion: Int
  }

  interface Entry {
    sys: Sys!
  }

  type Location {
    lat: Float
    lon: Float
  }

  type Asset {
    sys: Sys!
    title: String
    description: String
    contentType: String
    fileName: String
    size: Int
    url: String
    width: Int
    height: Int
  }

  type AssetCollection {
    items: [Asset]!
  }

  type BlogPost implements Entry {
    sys: Sys!
    title: String
    urlSlug: String
    excerpt: String
    views: Int
    rating: Float
    featured: Boolean
    publishedAt: DateTime
    geo: Location
    meta: JSON
    tags: [String]
    heroImage: Asset
    galleryCollection(limit: Int): AssetCollection
    author: Author
    mainBlock: BlogPostMainBlock
    related: Entry
    store: ContentTypeLocation
    blocksCollection(limit: Int): BlogPostBlocksCollection
    authorsCollection(limit: Int): BlogPostAuthorsCollection
    content: BlogPostContent
    summary: BlogPostSummary
  }

  union BlogPostMainBlock = HeroBanner | QuoteBlock
  union BlogPostBlocksItem = HeroBanner | QuoteBlock

  type BlogPostBlocksCollection {
    items: [BlogPostBlocksItem]!
  }

  type BlogPostAuthorsCollection {
    items: [Author]!
  }

  type BlogPostCollection {
    items: [BlogPost]!
  }

  type RichTextEntries {
    inline: [Entry]!
    block: [Entry]!
    hyperlink: [Entry]!
  }

  type RichTextAssets {
    hyperlink: [Asset]!
    block: [Asset]!
  }

  type RichTextLinks {
    entries: RichTextEntries!
    assets: RichTextAssets!
  }

  type BlogPostContent {
    json: JSON!
    links: RichTextLinks!
  }

  type BlogPostSummary {
    json: JSON!
    links: RichTextLinks!
  }

  type Author implements Entry {
    sys: Sys!
    name: String
    avatar: Asset
    favoritePost: BlogPost
  }

  type AuthorCollection {
    items: [Author]!
  }

  type HeroBanner implements Entry {
    sys: Sys!
    headline: String
    image: Asset
  }

  type HeroBannerCollection {
    items: [HeroBanner]!
  }

  type QuoteBlock implements Entry {
    sys: Sys!
    quote: String
  }

  type QuoteBlockCollection {
    items: [QuoteBlock]!
  }

  type ContentTypeLocation implements Entry {
    sys: Sys!
    city: String
    position: Location
  }

  type ContentTypeLocationCollection {
    items: [ContentTypeLocation]!
  }

  type ContentType3DModel implements Entry {
    sys: Sys!
    file: Asset
  }

  type ContentType3DModelCollection {
    items: [ContentType3DModel]!
  }

  type Query {
    blogPost(id: String!): BlogPost
    blogPostCollection(limit: Int): BlogPostCollection
    author(id: String!): Author
    authorCollection(limit: Int): AuthorCollection
    heroBanner(id: String!): HeroBanner
    heroBannerCollection(limit: Int): HeroBannerCollection
    quoteBlock(id: String!): QuoteBlock
    quoteBlockCollection(limit: Int): QuoteBlockCollection
    contentTypeLocation(id: String!): ContentTypeLocation
    contentTypeLocationCollection(limit: Int): ContentTypeLocationCollection
    contentType3DModel(id: String!): ContentType3DModel
    contentType3DModelCollection(limit: Int): ContentType3DModelCollection
  }
`);

const cases = contentTypes.flatMap((contentType) =>
  [1, 2, 3, 4].flatMap((depth) =>
    (['collection', 'single'] as const).flatMap((queryMode) =>
      [
        { includeEntryMetadata: true, includeAdditionalSystemFields: false },
        { includeEntryMetadata: false, includeAdditionalSystemFields: false },
        { includeEntryMetadata: true, includeAdditionalSystemFields: true },
      ].map((flags) => ({ contentTypeId: contentType.sys.id, depth, queryMode, ...flags })),
    ),
  ),
);

describe('generated queries are valid against a Contentful-like schema', () => {
  it.each(cases)(
    '$contentTypeId, depth $depth, $queryMode, metadata=$includeEntryMetadata, sys=$includeAdditionalSystemFields',
    (options) => {
      const result = generateQuery(contentTypes, { ...options, outputMode: 'full' });
      const errors = validate(schema, parse(result.query)).map((error) => error.message);

      expect(errors).toEqual([]);
    },
  );
});

describe('field rendering', () => {
  const body = (depth: number) =>
    generateQuery(contentTypes, {
      contentTypeId: 'blog-post',
      queryMode: 'single',
      outputMode: 'body',
      depth,
      includeEntryMetadata: false,
      includeAdditionalSystemFields: false,
    }).query;

  it('renders Location fields as { lat lon }', () => {
    expect(body(1)).toContain('geo {\n  lat\n  lon\n}');
  });

  it('uses inline fragments in Rich Text links even with a single allowed content type', () => {
    expect(body(2)).toContain('block {\n        __typename\n        ... on Author {\n          name');
  });

  it('selects sys through ... on Entry when a union reference is not expanded', () => {
    expect(body(1)).toContain('mainBlock {\n  ... on Entry {\n    sys {\n      id\n    }\n  }\n  __typename\n}');
  });

  it('skips omitted fields', () => {
    expect(body(1)).not.toContain('legacy');
  });
});
