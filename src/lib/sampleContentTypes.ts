import type { ContentfulContentType } from './queryGenerator';

export const sampleContentTypes: ContentfulContentType[] = [
  {
    sys: { id: 'blogPost' },
    name: 'Blog Post',
    fields: [
      { id: 'title', name: 'Title', type: 'Symbol' },
      { id: 'slug', name: 'Slug', type: 'Symbol' },
      { id: 'publishedAt', name: 'Published At', type: 'Date' },
      { id: 'body', name: 'Body', type: 'RichText', validations: [{ linkContentType: ['author', 'quoteBlock'] }] },
      { id: 'heroImage', name: 'Hero Image', type: 'Link', linkType: 'Asset' },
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
      { id: 'bio', name: 'Bio', type: 'Text' },
      { id: 'avatar', name: 'Avatar', type: 'Link', linkType: 'Asset' },
      {
        id: 'featuredPost',
        name: 'Featured Post',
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
      { id: 'subheading', name: 'Subheading', type: 'Text' },
      { id: 'image', name: 'Image', type: 'Link', linkType: 'Asset' },
    ],
  },
  {
    sys: { id: 'quoteBlock' },
    name: 'Quote Block',
    fields: [
      { id: 'quote', name: 'Quote', type: 'Text' },
      { id: 'authorName', name: 'Author Name', type: 'Symbol' },
    ],
  },
];
