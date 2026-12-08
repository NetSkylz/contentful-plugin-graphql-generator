export type ContentfulFieldType =
  | 'Symbol'
  | 'Text'
  | 'Integer'
  | 'Number'
  | 'Boolean'
  | 'Date'
  | 'Location'
  | 'Object'
  | 'RichText'
  | 'Link'
  | 'Array';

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
}

export interface GeneratedQuery {
  query: string;
  warnings: string[];
  metrics: {
    estimatedComplexity: number;
    lineCount: number;
    selectedFieldCount: number;
    referenceCount: number;
    unionBranchCount: number;
  };
}

interface GenerationContext {
  contentTypes: Map<string, ContentfulContentType>;
  warnings: Set<string>;
  metrics: GeneratedQuery['metrics'];
  includeEntryMetadata: boolean;
  includeAdditionalSystemFields: boolean;
  maxDepth: number;
}

const SCALAR_FIELD_TYPES = new Set([
  'Symbol',
  'Text',
  'Integer',
  'Number',
  'Boolean',
  'Date',
  'Object',
]);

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
  const contentTypeMap = new Map(contentTypes.map((contentType) => [contentType.sys.id, contentType]));
  const rootType = contentTypeMap.get(options.contentTypeId);

  const context: GenerationContext = {
    contentTypes: contentTypeMap,
    warnings: new Set(),
    metrics: {
      estimatedComplexity: 0,
      lineCount: 0,
      selectedFieldCount: 0,
      referenceCount: 0,
      unionBranchCount: 0,
    },
    includeEntryMetadata: options.includeEntryMetadata,
    includeAdditionalSystemFields: options.includeAdditionalSystemFields,
    maxDepth: depth,
  };

  if (!rootType) {
    return {
      query: '',
      warnings: [`Content type "${options.contentTypeId}" could not be found in the current environment.`],
      metrics: { ...context.metrics, lineCount: 0 },
    };
  }

  const body = renderContentTypeSelection(rootType, depth, context, [rootType.sys.id]);
  const query = options.outputMode === 'body' ? body : wrapQuery(rootType, body, options.queryMode);
  const lineCount = query ? query.split('\n').length : 0;

  return {
    query,
    warnings: Array.from(context.warnings),
    metrics: {
      ...context.metrics,
      lineCount,
    },
  };
}

export function clampDepth(depth: number): number {
  if (Number.isNaN(depth)) {
    return 1;
  }

  return Math.min(4, Math.max(1, Math.round(depth)));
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

function wrapQuery(rootType: ContentfulContentType, body: string, queryMode: QueryMode): string {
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
    `  ${rootFieldName}Collection {`,
    '    items {',
    indent(body, 6),
    '    }',
    '  }',
    '}',
  ].join('\n');
}

function renderContentTypeSelection(
  contentType: ContentfulContentType,
  remainingDepth: number,
  context: GenerationContext,
  path: string[],
): string {
  const lines: string[] = [];

  if (context.includeEntryMetadata || context.includeAdditionalSystemFields) {
    lines.push(renderSysSelection(context.includeAdditionalSystemFields));
    context.metrics.estimatedComplexity += 2;
    context.metrics.selectedFieldCount += context.includeAdditionalSystemFields ? ADDITIONAL_ENTRY_SYS_FIELDS.length : 1;
  }

  if (context.includeEntryMetadata) {
    lines.push('__typename');
    context.metrics.selectedFieldCount += 1;
    context.metrics.estimatedComplexity += 1;
  }

  for (const field of contentType.fields) {
    if (field.omitted || field.disabled) {
      continue;
    }

    const rendered = renderField(field, remainingDepth, context, path);
    if (rendered) {
      lines.push(rendered);
    }
  }

  if (lines.length === 0) {
    return renderFallbackSelection(context);
  }

  return lines.join('\n');
}

function renderField(
  field: ContentfulField,
  remainingDepth: number,
  context: GenerationContext,
  path: string[],
): string {
  const fieldName = toGraphqlFieldName(field.id);

  if (SCALAR_FIELD_TYPES.has(field.type) || isScalarArray(field)) {
    context.metrics.selectedFieldCount += 1;
    context.metrics.estimatedComplexity += 1;
    return fieldName;
  }

  if (field.type === 'Location') {
    context.metrics.selectedFieldCount += LOCATION_FIELDS.length;
    context.metrics.estimatedComplexity += 1;
    return renderObjectField(fieldName, LOCATION_FIELDS.join('\n'));
  }

  if (field.type === 'RichText') {
    context.metrics.selectedFieldCount += 1;
    context.metrics.estimatedComplexity += 10;
    return renderObjectField(fieldName, renderRichTextSelection(field, remainingDepth, context, path));
  }

  if (field.type === 'Link') {
    return renderLinkField(fieldName, field, field.linkType, remainingDepth, context, path);
  }

  if (field.type === 'Array' && field.items?.type === 'Link') {
    return renderArrayLinkField(field, remainingDepth, context, path);
  }

  context.metrics.selectedFieldCount += 1;
  context.metrics.estimatedComplexity += 1;
  return fieldName;
}

function renderLinkField(
  fieldId: string,
  field: ContentfulField,
  linkType: string | undefined,
  remainingDepth: number,
  context: GenerationContext,
  path: string[],
): string {
  if (linkType === 'Asset') {
    context.metrics.referenceCount += 1;
    context.metrics.estimatedComplexity += 4;
    return renderObjectField(fieldId, renderAssetSelection(context));
  }

  if (linkType === 'Entry') {
    context.metrics.referenceCount += 1;
    context.metrics.estimatedComplexity += 3;
    return renderObjectField(fieldId, renderEntryLinkSelection(field, remainingDepth, context, path));
  }

  return '';
}

function renderArrayLinkField(
  field: ContentfulField,
  remainingDepth: number,
  context: GenerationContext,
  path: string[],
): string {
  const fieldName = `${toGraphqlFieldName(field.id)}Collection`;
  const itemLinkType = field.items?.linkType;

  context.metrics.referenceCount += 1;
  context.metrics.estimatedComplexity += 5;

  if (itemLinkType === 'Asset') {
    return renderObjectField(fieldName, renderObjectField('items', renderAssetSelection(context)));
  }

  if (itemLinkType === 'Entry') {
    return renderObjectField(fieldName, renderObjectField('items', renderEntryLinkSelection(field, remainingDepth, context, path)));
  }

  return '';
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
 */
function renderEntryLinkSelection(
  field: ContentfulField,
  remainingDepth: number,
  context: GenerationContext,
  path: string[],
  { isRichText = false }: { isRichText?: boolean } = {},
): string {
  const { targets, allowedIds } = getAllowedContentTypes(field, context);
  const position: EntryPosition =
    isRichText || allowedIds.length === 0 ? 'interface' : allowedIds.length === 1 ? 'concrete' : 'union';

  if (remainingDepth <= 1) {
    return renderFallbackSelection(context, position);
  }

  if (targets.length === 0) {
    context.warnings.add(
      `Reference field "${field.name}" has no resolvable target content types in this environment. Output is limited to a minimal selection.`,
    );
    return renderFallbackSelection(context, position);
  }

  if (position === 'concrete') {
    return renderTargetSelection(targets[0], remainingDepth - 1, context, path);
  }

  context.metrics.unionBranchCount += targets.length;
  context.metrics.estimatedComplexity += targets.length * 3;

  return [
    '__typename',
    ...targets.map((target) =>
      renderObjectField(`... on ${toGraphqlTypeName(target.sys.id)}`, renderTargetSelection(target, remainingDepth - 1, context, path)),
    ),
  ].join('\n');
}

function renderTargetSelection(
  target: ContentfulContentType,
  remainingDepth: number,
  context: GenerationContext,
  path: string[],
): string {
  if (path.includes(target.sys.id)) {
    const cyclePath = [...path, target.sys.id].map((contentTypeId) => toGraphqlTypeName(contentTypeId)).join(' -> ');
    context.warnings.add(`Recursive reference structure detected: ${cyclePath}. Output is limited by depth ${context.maxDepth}.`);
  }

  return renderContentTypeSelection(target, remainingDepth, context, [...path, target.sys.id]);
}

function renderRichTextSelection(
  field: ContentfulField,
  remainingDepth: number,
  context: GenerationContext,
  path: string[],
): string {
  const entrySelection = renderEntryLinkSelection(field, remainingDepth, context, path, { isRichText: true });
  const assetSelection = renderAssetSelection(context);

  return [
    'json',
    'links {',
    '  assets {',
    '    block {',
    indent(assetSelection, 6),
    '    }',
    '    hyperlink {',
    indent(assetSelection, 6),
    '    }',
    '  }',
    '  entries {',
    '    block {',
    indent(entrySelection, 6),
    '    }',
    '    inline {',
    indent(entrySelection, 6),
    '    }',
    '    hyperlink {',
    indent(entrySelection, 6),
    '    }',
    '  }',
    '}',
  ].join('\n');
}

function renderAssetSelection(context: GenerationContext): string {
  context.metrics.selectedFieldCount += DEFAULT_ASSET_FIELDS.length + 1;

  return [
    renderSysSelection(context.includeAdditionalSystemFields),
    ...DEFAULT_ASSET_FIELDS,
  ].join('\n');
}

function renderFallbackSelection(context: GenerationContext, position: EntryPosition = 'concrete'): string {
  const sysSelection = renderSysSelection(context.includeAdditionalSystemFields);
  const fallbackLines =
    position === 'union' ? [renderObjectField('... on Entry', sysSelection)] : [sysSelection];

  if (context.includeEntryMetadata) {
    fallbackLines.push('__typename');
  }

  context.metrics.selectedFieldCount += context.includeEntryMetadata ? 2 : 1;
  context.metrics.estimatedComplexity += 2;

  return fallbackLines.join('\n');
}

function renderSysSelection(includeAdditionalSystemFields: boolean): string {
  const fields = includeAdditionalSystemFields ? ADDITIONAL_ENTRY_SYS_FIELDS : ['id'];

  return renderObjectField('sys', fields.join('\n'));
}

function getAllowedContentTypes(
  field: ContentfulField,
  context: GenerationContext,
): { targets: ContentfulContentType[]; allowedIds: string[] } {
  const validations = [
    ...(field.validations ?? []),
    ...(field.items?.validations ?? []),
  ];
  const allowedIds = Array.from(new Set(extractLinkContentTypeIds(validations)));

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
  const directIds = Array.isArray(directValue) ? directValue.filter((item): item is string => typeof item === 'string') : [];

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
