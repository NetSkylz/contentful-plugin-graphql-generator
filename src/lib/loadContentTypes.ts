import type { PageAppSDK } from '@contentful/app-sdk';
import type { ContentfulContentType } from './queryGenerator';

export interface ContentTypeWithVersions extends ContentfulContentType {
  sys: ContentfulContentType['sys'] & { version?: number; publishedVersion?: number };
}

export interface LoadedContentTypes {
  contentTypes: ContentfulContentType[];
  /** Messages for the user about what was left out or could not be resolved. */
  notices: string[];
}

/** Loads one published snapshot of a content type, or nothing when snapshots are unavailable. */
export type PublishedSnapshotLoader = (contentTypeId: string) => Promise<ContentfulContentType | undefined>;

const PAGE_SIZE = 1000;

/**
 * Loads the content model the GraphQL schema is built from: the published
 * version of each content type. Never published content types are not in the
 * schema, and draft field changes are not either, so a query built on them
 * would be rejected.
 */
export async function loadPublishedContentTypes(sdk: PageAppSDK): Promise<LoadedContentTypes> {
  const contentTypes: ContentTypeWithVersions[] = [];

  for (let skip = 0; ; skip += PAGE_SIZE) {
    const page = await sdk.cma.contentType.getMany({ query: { limit: PAGE_SIZE, skip } });
    contentTypes.push(...(page.items as unknown as ContentTypeWithVersions[]));

    if (page.items.length === 0 || contentTypes.length >= page.total) {
      break;
    }
  }

  return resolvePublishedContentTypes(contentTypes, async (contentTypeId) => {
    const snapshots = await sdk.cma.snapshot.getManyForContentType({
      contentTypeId,
      query: { limit: 1, order: '-sys.createdAt' },
    } as Parameters<PageAppSDK['cma']['snapshot']['getManyForContentType']>[0]);

    return snapshots.items[0]?.snapshot as unknown as ContentfulContentType | undefined;
  });
}

/**
 * Keeps published content types only. For those with unpublished changes,
 * swaps in the last published snapshot (snapshots exist on the master
 * environment only); when none is available, keeps the draft and says so.
 */
export async function resolvePublishedContentTypes(
  contentTypes: ContentTypeWithVersions[],
  loadPublishedSnapshot: PublishedSnapshotLoader,
): Promise<LoadedContentTypes> {
  const published = contentTypes.filter((contentType) => contentType.sys.publishedVersion !== undefined);
  const neverPublished = contentTypes.length - published.length;
  const notices: string[] = [];
  const keptDrafts: string[] = [];

  if (neverPublished > 0) {
    notices.push(
      neverPublished === 1
        ? '1 content type was never published. It is not in the GraphQL schema, so it is hidden.'
        : `${neverPublished} content types were never published. They are not in the GraphQL schema, so they are hidden.`,
    );
  }

  const resolved = await Promise.all(
    published.map(async (contentType) => {
      if (!hasUnpublishedChanges(contentType)) {
        return contentType;
      }

      const snapshot = await loadPublishedSnapshot(contentType.sys.id).catch(() => undefined);
      if (snapshot?.fields) {
        return { ...contentType, fields: snapshot.fields };
      }

      keptDrafts.push(contentType.name);
      return contentType;
    }),
  );

  if (keptDrafts.length > 0) {
    notices.push(
      `Unpublished changes on ${keptDrafts.sort().join(', ')}: the published version could not be loaded, so queries use the draft fields. Publish the content type if a query is rejected.`,
    );
  }

  return { contentTypes: resolved.sort((a, b) => a.name.localeCompare(b.name)), notices };
}

/** A published content type's version is publishedVersion + 1 until it is edited again. */
function hasUnpublishedChanges(contentType: ContentTypeWithVersions): boolean {
  return (contentType.sys.version ?? 0) > (contentType.sys.publishedVersion ?? 0) + 1;
}
