import { stripIgnoredCharacters } from 'graphql';

export type ContentfulFieldType =
  'Symbol' | 'Text' | 'Integer' | 'Number' | 'Boolean' | 'Date' | 'Location' | 'Object' | 'RichText' | 'Link' | 'Array';

export type LinkType = 'Entry' | 'Asset';

export interface ContentfulField {
  id: string;
  name: string;
  type: ContentfulFieldType | string;
  linkType?: LinkType | string;
  items?: {
    type?: ContentfulFieldType | string;
    linkType?: LinkType | string;
    validations?: unknown[];
  };
  validations?: unknown[];
  disabled?: boolean;
  omitted?: boolean;
}

export interface ContentfulContentType {
  sys: {
    id: string;
  };
  name: string;
  fields: ContentfulField[];
}

export type QueryMode = 'collection' | 'single';
export type OutputMode = 'full' | 'body';

export interface GeneratorOptions {
  contentTypeId: string;
  queryMode: QueryMode;
  outputMode: OutputMode;
  depth: number;
  includeEntryMetadata: boolean;
  includeAdditionalSystemFields: boolean;
  /** `limit` of the root collection (collection mode). Defaults to 10. */
  rootCollectionLimit?: number;
  /** `limit` of every nested `...Collection` field. Defaults to 10. */
  nestedCollectionLimit?: number;
}

export type RichTextLinkNodeType =
  'embedded-entry-block' | 'embedded-entry-inline' | 'entry-hyperlink' | 'embedded-asset-block' | 'asset-hyperlink';

/**
 * Link limit of one Rich Text node type, as set in the content model
 * ("Limit number of ..." validation): a number, `null` when the node type is
 * enabled without a limit, or `'disabled'` when the node type is turned off.
 */
export type RichTextLinkLimit = number | null | 'disabled';

/** Link limits of a Rich Text field selected by the query, read from the content model. */
export interface RichTextFieldLimits {
  contentTypeId: string;
  contentTypeName: string;
  fieldId: string;
  fieldName: string;
  limits: Record<RichTextLinkNodeType, RichTextLinkLimit>;
  /** What Contentful counts for the field's `links` in the query complexity. */
  countedLinks: number;
}

export interface GeneratedQuery {
  query: string;
  /** Same query with every ignorable character stripped, ready to send. */
  minifiedQuery: string;
  warnings: string[];
  /**
   * Reference loops the query really expands: a content type selected again
   * inside one of its own references, as GraphQL type names
   * (`['Page', 'CallToAction', 'Page']`). Loops of the model that the chosen
   * depth does not reach are not listed. Summed up in a single warning.
   */
  referenceCycles: string[][];
  /** Link limits of every Rich Text field the query selects, read from the content model. */
  richTextFields: RichTextFieldLimits[];
  metrics: {
    /** Maximum number of entries and assets the query can return, computed like Contentful does. */
    complexity: number;
    lineCount: number;
    byteSize: number;
    minifiedByteSize: number;
    selectedFieldCount: number;
    referenceCount: number;
  };
}

/** Contentful GraphQL Content API limits. */
export const QUERY_COMPLEXITY_LIMIT = 11000;
export const QUERY_SIZE_LIMIT_BYTES = 8 * 1024;
export const MAX_COLLECTION_LIMIT = 1000;
export const DEFAULT_COLLECTION_LIMIT = 10;
/** Linked entities Contentful counts for a Rich Text field without size validations. */
const DEFAULT_RICH_TEXT_LINK_LIMIT = 1000;

interface GenerationContext {
  contentTypes: Map<string, ContentfulContentType>;
  warnings: Set<string>;
  metrics: Pick<GeneratedQuery['metrics'], 'complexity' | 'selectedFieldCount' | 'referenceCount'>;
  includeEntryMetadata: boolean;
  includeAdditionalSystemFields: boolean;
  nestedCollectionLimit: number;
  maxDepth: number;
  /** Rich Text fields selected by the query, by `contentTypeId.fieldId`. */
  richTextFields: Map<string, RichTextFieldLimits>;
  /** Expanded reference loops, by canonical key (same loop seen from another type). */
  expandedCycles: Map<string, string[]>;
}

/** Where a selection is rendered in the query tree. */
interface Scope {
  remainingDepth: number;
  /** Content type IDs from the root to here, for cycle detection. */
  path: string[];
  /** How many times this selection can be returned: product of the limits of the enclosing lists. */
  multiplier: number;
}

const SCALAR_FIELD_TYPES = new Set(['Symbol', 'Text', 'Integer', 'Number', 'Boolean', 'Date', 'Object']);

const LOCATION_FIELDS = ['lat', 'lon'];

// Type names reserved by the Contentful GraphQL schema. A content type whose
// generated name starts with a digit or matches one of these gets a
// `ContentType` prefix (see Contentful "GraphQL schema generation" docs).
const RESERVED_TYPE_NAMES = new Set([
  'Query',
  'String',
  'Int',
  'Float',
  'Boolean',
  'Location',
  'Circle',
  'Rectangle',
  'DateTime',
  'RichText',
  'Asset',
  'AssetCollection',
  'AssetLinkingCollections',
  'AssetFilter',
  'AssetOrder',
  'Entry',
  'EntryCollection',
  'EntryOrder',
  'Sys',
  'SysFilter',
  'ContentfulMetadata',
  'ContentfulTag',
  'ContentfulMetadataFilter',
  'ContentfulMetadataTagsFilter',
  'Dimension',
  'HexColor',
  'Quality',
  'ImageResizeFocus',
  'ImageResizeStrategy',
  'ImageFormat',
  'ImageTransformOptions',
  'ResourceSys',
  'ResourceLink',
  'ResourceLinkCollection',
  'Never',
]);

const ADDITIONAL_ENTRY_SYS_FIELDS = ['id', 'publishedAt', 'firstPublishedAt', 'publishedVersion'];
const DEFAULT_ASSET_FIELDS = ['url', 'title', 'description', 'width', 'height', 'contentType', 'fileName', 'size'];

export function generateQuery(contentTypes: ContentfulContentType[], options: GeneratorOptions): GeneratedQuery {
  const depth = clampDepth(options.depth);
  const rootCollectionLimit = clampLimit(options.rootCollectionLimit);
  const contentTypeMap = new Map(contentTypes.map((contentType) => [contentType.sys.id, contentType]));
  const rootType = contentTypeMap.get(options.contentTypeId);

  const context: GenerationContext = {
    contentTypes: contentTypeMap,
    warnings: new Set(),
    metrics: { complexity: 0, selectedFieldCount: 0, referenceCount: 0 },
    includeEntryMetadata: options.includeEntryMetadata,
    includeAdditionalSystemFields: options.includeAdditionalSystemFields,
    nestedCollectionLimit: clampLimit(options.nestedCollectionLimit),
    maxDepth: depth,
    expandedCycles: new Map(),
    richTextFields: new Map(),
  };

  if (!rootType) {
    return {
      query: '',
      minifiedQuery: '',
      warnings: [`Content type "${options.contentTypeId}" could not be found in the current environment.`],
      referenceCycles: [],
      richTextFields: [],
      metrics: { ...context.metrics, lineCount: 0, byteSize: 0, minifiedByteSize: 0 },
    };
  }

  const rootMultiplier = options.queryMode === 'collection' ? rootCollectionLimit : 1;
  context.metrics.complexity += rootMultiplier;

  const body = renderContentTypeSelection(rootType, context, {
    remainingDepth: depth,
    path: [rootType.sys.id],
    multiplier: rootMultiplier,
  });
  const query =
    options.outputMode === 'body' ? body : wrapQuery(rootType, body, options.queryMode, rootCollectionLimit);
  const referenceCycles = Array.from(context.expandedCycles.values()).map((cycle) =>
    cycle.map((contentTypeId) => toGraphqlTypeName(contentTypeId)),
  );
  if (referenceCycles.length > 0) {
    context.warnings.add(formatCycleWarning(referenceCycles, depth));
  }

  const minifiedQuery = minifyQuery(query);
  const byteSize = utf8Length(query);
  const minifiedByteSize = utf8Length(minifiedQuery);

  addLimitWarnings(context, byteSize, minifiedByteSize);

  return {
    query,
    minifiedQuery,
    warnings: Array.from(context.warnings),
    referenceCycles,
    richTextFields: Array.from(context.richTextFields.values()),
    metrics: {
      ...context.metrics,
      lineCount: query ? query.split('\n').length : 0,
      byteSize,
      minifiedByteSize,
    },
  };
}

/** Prefix of the warning that sums up the reference loops, so a UI can find it. */
export const RECURSIVE_REFERENCES_WARNING_PREFIX = 'Recursive references:';

function formatCycleWarning(cycles: string[][], depth: number): string {
  const loops = cycles.length === 1 ? `1 loop (${cycles[0].join(' -> ')})` : `${cycles.length} loops`;
  return `${RECURSIVE_REFERENCES_WARNING_PREFIX} the query selects a content type again inside its own references (${loops}). Like every reference, they stop at sys and __typename at depth ${depth}.`;
}

export function clampDepth(depth: number): number {
  if (Number.isNaN(depth)) {
    return 1;
  }

  return Math.min(4, Math.max(1, Math.round(depth)));
}

export function clampLimit(limit: number | undefined): number {
  if (limit === undefined || Number.isNaN(limit)) {
    return DEFAULT_COLLECTION_LIMIT;
  }

  return Math.min(MAX_COLLECTION_LIMIT, Math.max(1, Math.round(limit)));
}

/** Strips whitespace, commas and comments, as GraphQL allows. Works on body-only output too. */
export function minifyQuery(query: string): string {
  return query ? stripIgnoredCharacters(query) : '';
}

function addLimitWarnings(context: GenerationContext, byteSize: number, minifiedByteSize: number) {
  const { complexity } = context.metrics;

  if (complexity > QUERY_COMPLEXITY_LIMIT) {
    context.warnings.add(
      `Query complexity is ${formatNumber(complexity)}, above Contentful's limit of ${formatNumber(QUERY_COMPLEXITY_LIMIT)}: the API will reject it (TOO_COMPLEX_QUERY). Lower the collection limits or the depth.`,
    );
  }

  if (minifiedByteSize > QUERY_SIZE_LIMIT_BYTES) {
    context.warnings.add(
      `Query is ${formatKb(minifiedByteSize)} even minified, above Contentful's 8 KB limit: the API will reject it (QUERY_TOO_BIG). Lower the depth.`,
    );
  } else if (byteSize > QUERY_SIZE_LIMIT_BYTES) {
    context.warnings.add(
      `Formatted query is ${formatKb(byteSize)}, above Contentful's 8 KB limit. Use "Copy minified" (${formatKb(minifiedByteSize)}) to send it.`,
    );
  }
}

export function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * Content type ID -> GraphQL type name, following Contentful's rules:
 * PascalCase, non-alphanumeric characters stripped, `ContentType` prefix when
 * the result starts with a digit or collides with a reserved type name.
 *   `my-2content-type` -> `My2ContentType`, `location` -> `ContentTypeLocation`
 */
export function toGraphqlTypeName(contentTypeId: string): string {
  const pascal = toPascalCase(contentTypeId);

  if (!pascal || /^[0-9]/.test(pascal) || RESERVED_TYPE_NAMES.has(pascal)) {
    return `ContentType${pascal}`;
  }

  return pascal;
}

/** Content type ID -> root query field name (`friendly-user` -> `friendlyUser`). */
export function toRootFieldName(contentTypeId: string): string {
  return lowerFirst(toGraphqlTypeName(contentTypeId));
}

/** Field ID -> GraphQL field name: lower camelCase, non-alphanumeric stripped (`my-field8-name` -> `myField8Name`). */
export function toGraphqlFieldName(fieldId: string): string {
  return lowerFirst(toPascalCase(fieldId));
}

function toPascalCase(value: string): string {
  return value
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.replace(/[A-Za-z]/, (letter) => letter.toUpperCase()))
    .join('');
}

function lowerFirst(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

function wrapQuery(
  rootType: ContentfulContentType,
  body: string,
  queryMode: QueryMode,
  rootCollectionLimit: number,
): string {
  const rootFieldName = toRootFieldName(rootType.sys.id);
  const operationTypeName = toGraphqlTypeName(rootType.sys.id);

  if (queryMode === 'single') {
    return [
      `query Get${operationTypeName}ById($id: String!) {`,
      `  ${rootFieldName}(id: $id) {`,
      indent(body, 4),
      '  }',
      '}',
    ].join('\n');
  }

  return [
    `query Get${operationTypeName}Collection {`,
    `  ${rootFieldName}Collection(limit: ${rootCollectionLimit}) {`,
    '    items {',
    indent(body, 6),
    '    }',
    '  }',
    '}',
  ].join('\n');
}

function renderContentTypeSelection(
  contentType: ContentfulContentType,
  context: GenerationContext,
  scope: Scope,
): string {
  const lines: string[] = [];

  if (context.includeEntryMetadata || context.includeAdditionalSystemFields) {
    lines.push(renderSysSelection(context.includeAdditionalSystemFields));
    context.metrics.selectedFieldCount += context.includeAdditionalSystemFields
      ? ADDITIONAL_ENTRY_SYS_FIELDS.length
      : 1;
  }

  if (context.includeEntryMetadata) {
    lines.push('__typename');
    context.metrics.selectedFieldCount += 1;
  }

  for (const field of contentType.fields) {
    if (field.omitted || field.disabled) {
      continue;
    }

    const rendered = renderField(field, context, scope);
    if (rendered) {
      lines.push(rendered);
    }
  }

  if (lines.length === 0) {
    return renderFallbackSelection(context);
  }

  return lines.join('\n');
}

function renderField(field: ContentfulField, context: GenerationContext, scope: Scope): string {
  const fieldName = toGraphqlFieldName(field.id);

  if (SCALAR_FIELD_TYPES.has(field.type) || isScalarArray(field)) {
    context.metrics.selectedFieldCount += 1;
    return fieldName;
  }

  if (field.type === 'Location') {
    context.metrics.selectedFieldCount += LOCATION_FIELDS.length;
    return renderObjectField(fieldName, LOCATION_FIELDS.join('\n'));
  }

  if (field.type === 'RichText') {
    context.metrics.selectedFieldCount += 1;
    return renderObjectField(fieldName, renderRichTextSelection(field, context, scope));
  }

  if (field.type === 'Link') {
    return renderLinkField(fieldName, field, context, scope);
  }

  if (field.type === 'Array' && field.items?.type === 'Link') {
    return renderArrayLinkField(fieldName, field, context, scope);
  }

  context.metrics.selectedFieldCount += 1;
  return fieldName;
}

function renderLinkField(fieldName: string, field: ContentfulField, context: GenerationContext, scope: Scope): string {
  if (field.linkType !== 'Asset' && field.linkType !== 'Entry') {
    return '';
  }

  context.metrics.referenceCount += 1;
  context.metrics.complexity += scope.multiplier;

  return renderObjectField(
    fieldName,
    field.linkType === 'Asset' ? renderAssetSelection(context) : renderEntryLinkSelection(field, context, scope),
  );
}

function renderArrayLinkField(
  fieldName: string,
  field: ContentfulField,
  context: GenerationContext,
  scope: Scope,
): string {
  const itemLinkType = field.items?.linkType;

  if (itemLinkType !== 'Asset' && itemLinkType !== 'Entry') {
    return '';
  }

  const limit = context.nestedCollectionLimit;
  const itemScope: Scope = { ...scope, multiplier: scope.multiplier * limit };

  context.metrics.referenceCount += 1;
  context.metrics.complexity += itemScope.multiplier;

  const items =
    itemLinkType === 'Asset' ? renderAssetSelection(context) : renderEntryLinkSelection(field, context, itemScope);

  return renderObjectField(`${fieldName}Collection(limit: ${limit})`, renderObjectField('items', items));
}

type EntryPosition = 'concrete' | 'union' | 'interface';

/**
 * Selection for a link to entries.
 *
 * The GraphQL type of the position decides what can be selected:
 * - `concrete`: reference constrained to exactly one content type. Fields of
 *   that type can be selected directly.
 * - `union`: reference constrained to several content types. Only
 *   `__typename` and inline fragments are allowed, so `sys` goes through
 *   `... on Entry`.
 * - `interface`: no `linkContentType` validation, and always inside Rich Text
 *   `links.entries.*`. Typed as the `Entry` interface: `sys` can be selected
 *   directly, content type fields need inline fragments.
 *
 * A link that accepts any content type is never expanded: expanding it would
 * add a fragment for every content type of the environment at every level.
 */
function renderEntryLinkSelection(
  field: ContentfulField,
  context: GenerationContext,
  scope: Scope,
  { isRichText = false, linkContentTypeIds }: { isRichText?: boolean; linkContentTypeIds?: string[] } = {},
): string {
  const { targets, allowedIds } = getAllowedContentTypes(field, context, linkContentTypeIds);
  const position: EntryPosition =
    isRichText || allowedIds.length === 0 ? 'interface' : allowedIds.length === 1 ? 'concrete' : 'union';

  if (scope.remainingDepth <= 1) {
    return renderFallbackSelection(context, position);
  }

  if (allowedIds.length === 0) {
    context.warnings.add(
      `"${field.name}" accepts any content type, so it is not expanded (only sys.id and __typename). Restrict it with an "Accept only specified entry type" validation to expand it.`,
    );
    return renderFallbackSelection(context, position);
  }

  if (targets.length === 0) {
    context.warnings.add(
      `Reference field "${field.name}" has no resolvable target content types in this environment. Output is limited to a minimal selection.`,
    );
    return renderFallbackSelection(context, position);
  }

  const childScope = (target: ContentfulContentType): Scope => ({
    remainingDepth: scope.remainingDepth - 1,
    path: [...scope.path, target.sys.id],
    multiplier: scope.multiplier,
  });

  if (position === 'concrete') {
    return renderTargetSelection(targets[0], context, childScope(targets[0]));
  }

  return [
    '__typename',
    ...targets.map((target) =>
      renderObjectField(
        `... on ${toGraphqlTypeName(target.sys.id)}`,
        renderTargetSelection(target, context, childScope(target)),
      ),
    ),
  ].join('\n');
}

function renderTargetSelection(target: ContentfulContentType, context: GenerationContext, scope: Scope): string {
  // `scope.path` ends with `target`: an earlier occurrence means the query loops.
  const loopStart = scope.path.slice(0, -1).lastIndexOf(target.sys.id);
  if (loopStart !== -1) {
    const cycle = scope.path.slice(loopStart);
    const key = canonicalCycleKey(cycle);
    if (!context.expandedCycles.has(key)) {
      context.expandedCycles.set(key, cycle);
    }
  }

  return renderContentTypeSelection(target, context, scope);
}

function canonicalCycleKey(cycle: string[]): string {
  const nodes = cycle.slice(0, -1);
  const rotations = nodes.map((_, index) => [...nodes.slice(index), ...nodes.slice(0, index)].join('>'));
  return rotations.sort()[0];
}

const RICH_TEXT_ENTRY_BUCKETS = [
  { bucket: 'block', nodeType: 'embedded-entry-block' },
  { bucket: 'inline', nodeType: 'embedded-entry-inline' },
  { bucket: 'hyperlink', nodeType: 'entry-hyperlink' },
] as const;

const RICH_TEXT_ASSET_BUCKETS = [
  { bucket: 'block', nodeType: 'embedded-asset-block' },
  { bucket: 'hyperlink', nodeType: 'asset-hyperlink' },
] as const;

/**
 * Selection of a Rich Text field. Each `links` bucket matches one node type,
 * so it only selects what that node type can link to:
 * - a node type disabled with `enabledNodeTypes` gets no bucket at all (no
 *   bucket left: only `json`);
 * - an entry bucket expands only the content types its own
 *   `nodes.<type>[].linkContentType` allows (or, failing that, the ones
 *   allowed on the field itself).
 */
function renderRichTextSelection(field: ContentfulField, context: GenerationContext, scope: Scope): string {
  const { enabledNodeTypes, nodes } = getRichTextValidations(field);
  const isEnabled = (nodeType: string) => !enabledNodeTypes || enabledNodeTypes.includes(nodeType);
  recordRichTextField(field, context, scope);
  const entryBuckets = RICH_TEXT_ENTRY_BUCKETS.filter(({ nodeType }) => isEnabled(nodeType));
  const assetBuckets = RICH_TEXT_ASSET_BUCKETS.filter(({ nodeType }) => isEnabled(nodeType));

  if (entryBuckets.length === 0 && assetBuckets.length === 0) {
    return 'json';
  }

  const linkLimit = getRichTextLinkLimit(field);
  const linkScope: Scope = { ...scope, multiplier: scope.multiplier * linkLimit };

  context.metrics.complexity += linkScope.multiplier;

  const fieldLevelIds = extractLinkContentTypeIds(
    (field.validations ?? []).filter((validation) => !hasNodes(validation)),
  );
  const groups: string[] = [];

  if (assetBuckets.length > 0) {
    groups.push(
      renderObjectField(
        'assets',
        assetBuckets.map(({ bucket }) => renderObjectField(bucket, renderAssetSelection(context))).join('\n'),
      ),
    );
  }

  if (entryBuckets.length > 0) {
    groups.push(
      renderObjectField(
        'entries',
        entryBuckets
          .map(({ bucket, nodeType }) => {
            const nodeIds = extractLinkContentTypeIds(nodes[nodeType]);
            const selection = renderEntryLinkSelection(field, context, linkScope, {
              isRichText: true,
              linkContentTypeIds: nodeIds.length > 0 ? nodeIds : fieldLevelIds,
            });
            return renderObjectField(bucket, selection);
          })
          .join('\n'),
      ),
    );
  }

  return ['json', renderObjectField('links', groups.join('\n'))].join('\n');
}

function recordRichTextField(field: ContentfulField, context: GenerationContext, scope: Scope): void {
  const contentTypeId = scope.path[scope.path.length - 1];
  const key = `${contentTypeId}.${field.id}`;
  if (context.richTextFields.has(key)) {
    return;
  }

  const { enabledNodeTypes, nodes } = getRichTextValidations(field);
  const limits = Object.fromEntries(
    RICH_TEXT_LINK_NODE_TYPES.map((nodeType) => [
      nodeType,
      enabledNodeTypes && !enabledNodeTypes.includes(nodeType)
        ? 'disabled'
        : (getNodeSizeLimit(nodes[nodeType]) ?? null),
    ]),
  ) as Record<RichTextLinkNodeType, RichTextLinkLimit>;

  context.richTextFields.set(key, {
    contentTypeId,
    contentTypeName: context.contentTypes.get(contentTypeId)?.name ?? contentTypeId,
    fieldId: field.id,
    fieldName: field.name,
    limits,
    countedLinks: getRichTextLinkLimit(field),
  });
}

function hasNodes(validation: unknown): boolean {
  const nodes = (validation as { nodes?: unknown })?.nodes;
  return Boolean(nodes) && typeof nodes === 'object';
}

function getRichTextValidations(field: ContentfulField): {
  enabledNodeTypes?: string[];
  nodes: Record<string, unknown>;
} {
  const validations = (field.validations ?? []) as Array<{
    enabledNodeTypes?: unknown;
    nodes?: Record<string, unknown>;
  }>;
  const enabledNodeTypes = validations.find((validation) => Array.isArray(validation?.enabledNodeTypes))
    ?.enabledNodeTypes as string[] | undefined;
  const nodes = validations.find(hasNodes)?.nodes ?? {};

  return { enabledNodeTypes, nodes };
}

/**
 * Rich Text node types that link to an entry or an asset. Each one can carry
 * its own "Limit number of ..." validation (`nodes.<type>[].size.max`).
 */
const RICH_TEXT_LINK_NODE_TYPES: readonly RichTextLinkNodeType[] = [
  'entry-hyperlink',
  'asset-hyperlink',
  'embedded-entry-block',
  'embedded-entry-inline',
  'embedded-asset-block',
];

/**
 * Contentful counts the `links` of a Rich Text field as the maximum number of
 * entries and assets it can link to: by default 1000 for all node types
 * together. Each enabled link node type adds its own limit, or the default
 * when it has none, so a single unlimited node type is enough to reach 1000.
 * Node types disabled with `enabledNodeTypes` count for 0.
 */
function getRichTextLinkLimit(field: ContentfulField): number {
  const { enabledNodeTypes, nodes } = getRichTextValidations(field);

  const total = RICH_TEXT_LINK_NODE_TYPES.filter((nodeType) => !enabledNodeTypes || enabledNodeTypes.includes(nodeType))
    .map((nodeType) => getNodeSizeLimit(nodes[nodeType]) ?? DEFAULT_RICH_TEXT_LINK_LIMIT)
    .reduce((sum, limit) => sum + limit, 0);

  return Math.min(total, DEFAULT_RICH_TEXT_LINK_LIMIT);
}

function getNodeSizeLimit(nodeValidations: unknown): number | undefined {
  if (!Array.isArray(nodeValidations)) {
    return undefined;
  }

  const sizes = nodeValidations
    .map((nodeValidation) => (nodeValidation as { size?: { max?: unknown } })?.size?.max)
    .filter((max): max is number => typeof max === 'number');

  return sizes.length > 0 ? Math.min(...sizes) : undefined;
}

function renderAssetSelection(context: GenerationContext): string {
  context.metrics.selectedFieldCount += DEFAULT_ASSET_FIELDS.length + 1;

  return [renderSysSelection(context.includeAdditionalSystemFields), ...DEFAULT_ASSET_FIELDS].join('\n');
}

function renderFallbackSelection(context: GenerationContext, position: EntryPosition = 'concrete'): string {
  const sysSelection = renderSysSelection(context.includeAdditionalSystemFields);
  const fallbackLines = position === 'union' ? [renderObjectField('... on Entry', sysSelection)] : [sysSelection];

  // Always tell the client which content type the unexpanded entry is.
  fallbackLines.push('__typename');
  context.metrics.selectedFieldCount += 2;

  return fallbackLines.join('\n');
}

function renderSysSelection(includeAdditionalSystemFields: boolean): string {
  const fields = includeAdditionalSystemFields ? ADDITIONAL_ENTRY_SYS_FIELDS : ['id'];

  return renderObjectField('sys', fields.join('\n'));
}

function getAllowedContentTypes(
  field: ContentfulField,
  context: GenerationContext,
  linkContentTypeIds?: string[],
): { targets: ContentfulContentType[]; allowedIds: string[] } {
  const validations = [...(field.validations ?? []), ...(field.items?.validations ?? [])];
  const allowedIds = Array.from(new Set(linkContentTypeIds ?? extractLinkContentTypeIds(validations)));

  if (allowedIds.length === 0) {
    return { targets: Array.from(context.contentTypes.values()), allowedIds };
  }

  return {
    targets: allowedIds
      .map((contentTypeId) => context.contentTypes.get(contentTypeId))
      .filter((contentType): contentType is ContentfulContentType => Boolean(contentType)),
    allowedIds,
  };
}

function extractLinkContentTypeIds(value: unknown): string[] {
  if (!value || typeof value !== 'object') {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap(extractLinkContentTypeIds);
  }

  const record = value as Record<string, unknown>;
  const directValue = record.linkContentType;
  const directIds = Array.isArray(directValue)
    ? directValue.filter((item): item is string => typeof item === 'string')
    : [];

  return [
    ...directIds,
    ...Object.entries(record)
      .filter(([key]) => key !== 'linkContentType')
      .flatMap(([, nested]) => extractLinkContentTypeIds(nested)),
  ];
}

function isScalarArray(field: ContentfulField): boolean {
  return field.type === 'Array' && Boolean(field.items?.type && field.items.type !== 'Link');
}

function renderObjectField(fieldName: string, body: string): string {
  return [`${fieldName} {`, indent(body, 2), '}'].join('\n');
}

function indent(value: string, spaces: number): string {
  const padding = ' '.repeat(spaces);
  return value
    .split('\n')
    .map((line) => (line.length > 0 ? `${padding}${line}` : line))
    .join('\n');
}
