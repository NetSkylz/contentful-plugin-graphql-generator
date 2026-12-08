import { describe, expect, it, vi } from 'vitest';
import { type ContentTypeWithVersions, resolvePublishedContentTypes } from './loadContentTypes';

const contentType = (id: string, version: number, publishedVersion?: number): ContentTypeWithVersions => ({
  sys: { id, version, publishedVersion },
  name: id,
  fields: [{ id: 'draftField', name: 'Draft field', type: 'Symbol' }],
});

describe('resolvePublishedContentTypes', () => {
  it('hides never published content types', async () => {
    const result = await resolvePublishedContentTypes([contentType('a', 2, 1), contentType('b', 1)], vi.fn());

    expect(result.contentTypes.map((item) => item.sys.id)).toEqual(['a']);
    expect(result.notices).toEqual([
      '1 content type was never published. It is not in the GraphQL schema, so it is hidden.',
    ]);
  });

  it('uses the published snapshot when a content type has unpublished changes', async () => {
    const loadSnapshot = vi.fn().mockResolvedValue({
      sys: { id: 'a' },
      name: 'a',
      fields: [{ id: 'publishedField', name: 'Published field', type: 'Symbol' }],
    });

    const result = await resolvePublishedContentTypes([contentType('a', 5, 2), contentType('b', 3, 2)], loadSnapshot);

    expect(loadSnapshot).toHaveBeenCalledTimes(1);
    expect(loadSnapshot).toHaveBeenCalledWith('a');
    expect(result.contentTypes[0].fields[0].id).toBe('publishedField');
    expect(result.contentTypes[1].fields[0].id).toBe('draftField');
    expect(result.notices).toEqual([]);
  });

  it('keeps the draft and says so when no snapshot is available', async () => {
    const result = await resolvePublishedContentTypes(
      [contentType('a', 5, 2)],
      vi.fn().mockRejectedValue(new Error('404')),
    );

    expect(result.contentTypes[0].fields[0].id).toBe('draftField');
    expect(result.notices[0]).toContain('Unpublished changes on a');
  });
});
