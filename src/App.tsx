import { useEffect, useMemo, useState } from 'react';
import type { PageAppSDK } from '@contentful/app-sdk';
import {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Card,
  Checkbox,
  Flex,
  FormControl,
  Grid,
  Heading,
  Note,
  Paragraph,
  Select,
  Spinner,
  Stack,
  Table,
  Text,
  TextInput,
  ToggleButton,
} from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { locations } from '@contentful/app-sdk';
import { CycleWarning } from './components/CycleWarning';
import { GraphqlCode } from './components/GraphqlCode';
import { loadPublishedContentTypes } from './lib/loadContentTypes';
import {
  DEFAULT_COLLECTION_LIMIT,
  formatKb,
  clampLimit,
  generateQuery,
  QUERY_COMPLEXITY_LIMIT,
  QUERY_SIZE_LIMIT_BYTES,
  RECURSIVE_REFERENCES_WARNING_PREFIX,
  type ContentfulContentType,
  type OutputMode,
  type QueryMode,
  type RichTextFieldLimits,
  type RichTextLinkLimit,
  type RichTextLinkNodeType,
} from './lib/queryGenerator';
import { sampleContentTypes } from './lib/sampleContentTypes';

interface AppProps {
  /** Absent when the app is opened outside Contentful (local preview with the sample model). */
  sdk?: PageAppSDK;
}

const DEPTHS = [1, 2, 3, 4];
const RICH_TEXT_LINK_COLUMNS: { nodeType: RichTextLinkNodeType; label: string }[] = [
  { nodeType: 'entry-hyperlink', label: 'Link to entry' },
  { nodeType: 'asset-hyperlink', label: 'Link to asset' },
  { nodeType: 'embedded-entry-block', label: 'Block entry' },
  { nodeType: 'embedded-entry-inline', label: 'Inline entry' },
  { nodeType: 'embedded-asset-block', label: 'Embedded asset' },
];

export function App({ sdk }: AppProps) {
  const [contentTypes, setContentTypes] = useState<ContentfulContentType[]>([]);
  const [selectedContentTypeId, setSelectedContentTypeId] = useState('');
  const [queryMode, setQueryMode] = useState<QueryMode>('collection');
  const [outputMode, setOutputMode] = useState<OutputMode>('full');
  const [depth, setDepth] = useState(1);
  const [includeEntryMetadata, setIncludeEntryMetadata] = useState(false);
  const [includeAdditionalSystemFields, setIncludeAdditionalSystemFields] = useState(false);
  // Kept as typed, so the field can be cleared while editing; read through clampLimit.
  const [rootLimitInput, setRootLimitInput] = useState(String(DEFAULT_COLLECTION_LIMIT));
  const [nestedLimitInput, setNestedLimitInput] = useState(String(DEFAULT_COLLECTION_LIMIT));
  const rootCollectionLimit = parseLimit(rootLimitInput);
  const nestedCollectionLimit = parseLimit(nestedLimitInput);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadNotices, setLoadNotices] = useState<string[]>([]);

  const isContentfulRuntime = Boolean(sdk);
  const isPageLocation = sdk ? sdk.location.is(locations.LOCATION_PAGE) : true;

  useEffect(() => {
    let isMounted = true;

    async function loadContentTypes() {
      setIsLoading(true);
      setLoadError('');

      if (!sdk) {
        if (isMounted) {
          setContentTypes(sampleContentTypes);
          setSelectedContentTypeId((current) => current || sampleContentTypes[0]?.sys.id || '');
          setIsLoading(false);
        }
        return;
      }

      try {
        const loaded = await loadPublishedContentTypes(sdk);

        if (isMounted) {
          setContentTypes(loaded.contentTypes);
          setLoadNotices(loaded.notices);
          setSelectedContentTypeId((current) =>
            current && loaded.contentTypes.some((contentType) => contentType.sys.id === current)
              ? current
              : (loaded.contentTypes[0]?.sys.id ?? ''),
          );
          setIsLoading(false);
        }
      } catch (error) {
        if (isMounted) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load content types from Contentful.');
          setContentTypes([]);
          setSelectedContentTypeId('');
          setIsLoading(false);
        }
      }
    }

    void loadContentTypes();

    return () => {
      isMounted = false;
    };
  }, [sdk]);

  const generated = useMemo(
    () =>
      selectedContentTypeId
        ? generateQuery(contentTypes, {
            contentTypeId: selectedContentTypeId,
            queryMode,
            outputMode,
            depth,
            includeEntryMetadata,
            includeAdditionalSystemFields,
            rootCollectionLimit,
            nestedCollectionLimit,
          })
        : null,
    [
      contentTypes,
      depth,
      includeAdditionalSystemFields,
      includeEntryMetadata,
      nestedCollectionLimit,
      outputMode,
      queryMode,
      rootCollectionLimit,
      selectedContentTypeId,
    ],
  );

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      if (sdk) {
        sdk.notifier.success(`${label} copied to clipboard.`);
      }
    } catch {
      if (sdk) {
        sdk.notifier.error('Clipboard access was blocked.');
      }
    }
  }

  const selectedContentType = contentTypes.find((contentType) => contentType.sys.id === selectedContentTypeId);
  const activeFieldCount = selectedContentType?.fields.filter((field) => !field.omitted && !field.disabled).length ?? 0;

  return (
    <Box padding="spacingL" style={{ maxWidth: 1440, margin: '0 auto' }}>
      <Grid columns="minmax(280px, 360px) minmax(0, 1fr)" columnGap="spacingL" alignContent="start">
        <Card padding="large">
          <Stack flexDirection="column" alignItems="stretch" spacing="spacingM">
            <Box>
              <Heading marginBottom="spacingXs">GraphQL Query Generator</Heading>
              {sdk?.ids?.environment ? (
                <Badge variant="secondary">Environment: {sdk.ids.environment}</Badge>
              ) : (
                <Badge variant="warning">Preview model</Badge>
              )}
            </Box>

            {!isContentfulRuntime && (
              <Note variant="neutral">
                Running with sample content types. Open the app inside Contentful to use the current environment model.
              </Note>
            )}

            {!isPageLocation && <Note variant="warning">This app is configured for the dedicated Page location.</Note>}

            {loadNotices.map((notice) => (
              <Note key={notice} variant="neutral">
                {notice}
              </Note>
            ))}

            {loadError && (
              <Note variant="negative" title="Content types could not be loaded">
                {loadError}
              </Note>
            )}

            <FormControl marginBottom="none">
              <FormControl.Label>Content type</FormControl.Label>
              <Select
                value={selectedContentTypeId}
                isDisabled={isLoading || contentTypes.length === 0}
                onChange={(event) => setSelectedContentTypeId(event.target.value)}
              >
                {contentTypes.map((contentType) => (
                  <Select.Option key={contentType.sys.id} value={contentType.sys.id}>
                    {contentType.name} ({contentType.sys.id})
                  </Select.Option>
                ))}
              </Select>
              {selectedContentType && (
                <FormControl.HelpText>
                  {activeFieldCount} fields · API ID {selectedContentType.sys.id}
                </FormControl.HelpText>
              )}
            </FormControl>

            <SegmentedControl
              label="Query mode"
              value={queryMode}
              options={[
                { value: 'collection', label: 'Collection' },
                { value: 'single', label: 'Single by ID' },
              ]}
              onChange={setQueryMode}
            />

            <SegmentedControl
              label="Output"
              value={outputMode}
              options={[
                { value: 'full', label: 'Full query' },
                { value: 'body', label: 'Body only' },
              ]}
              onChange={setOutputMode}
            />

            <SegmentedControl
              label="Depth"
              helpText="How many levels of linked entries are expanded."
              value={String(depth)}
              options={DEPTHS.map((value) => ({ value: String(value), label: String(value) }))}
              onChange={(value) => setDepth(Number(value))}
            />

            <Flex gap="spacingS">
              {queryMode === 'collection' && (
                <LimitInput label="Root limit" value={rootLimitInput} onChange={setRootLimitInput} />
              )}
              <LimitInput label="Nested collections limit" value={nestedLimitInput} onChange={setNestedLimitInput} />
            </Flex>

            <Stack flexDirection="column" alignItems="flex-start" spacing="spacingXs">
              <Checkbox
                isChecked={includeEntryMetadata}
                onChange={(event) => setIncludeEntryMetadata(event.target.checked)}
              >
                Add sys.id &amp; __typename
              </Checkbox>
              <Checkbox
                isChecked={includeAdditionalSystemFields}
                onChange={(event) => setIncludeAdditionalSystemFields(event.target.checked)}
              >
                Include all additional system fields
              </Checkbox>
            </Stack>
          </Stack>
        </Card>

        <Card padding="large">
          <Stack flexDirection="column" alignItems="stretch" spacing="spacingM">
            <Flex justifyContent="space-between" alignItems="center" gap="spacingM">
              <Heading as="h2" marginBottom="none">
                {selectedContentType?.name ?? 'No content type selected'}
              </Heading>
              <ButtonGroup variant="spaced" spacing="spacingXs">
                <Button
                  size="small"
                  isDisabled={!generated?.query}
                  onClick={() => generated && void copy(generated.minifiedQuery, 'Minified query')}
                >
                  Copy minified
                </Button>
                <Button
                  size="small"
                  variant="primary"
                  isDisabled={!generated?.query}
                  onClick={() => generated && void copy(generated.query, 'Query')}
                >
                  Copy
                </Button>
              </ButtonGroup>
            </Flex>

            <Grid columns={4} columnGap="spacingS" aria-label="Query metrics">
              <Metric
                label={`Complexity (max ${QUERY_COMPLEXITY_LIMIT.toLocaleString('en-US')})`}
                value={(generated?.metrics.complexity ?? 0).toLocaleString('en-US')}
                isOverLimit={(generated?.metrics.complexity ?? 0) > QUERY_COMPLEXITY_LIMIT}
              />
              <Metric
                label="Size (max 8 KB)"
                value={formatKb(generated?.metrics.byteSize ?? 0)}
                isOverLimit={(generated?.metrics.byteSize ?? 0) > QUERY_SIZE_LIMIT_BYTES}
              />
              <Metric
                label="Minified size"
                value={formatKb(generated?.metrics.minifiedByteSize ?? 0)}
                isOverLimit={(generated?.metrics.minifiedByteSize ?? 0) > QUERY_SIZE_LIMIT_BYTES}
              />
              <Metric label="Lines" value={String(generated?.metrics.lineCount ?? 0)} />
            </Grid>

            {generated?.warnings.length ? (
              <Note variant="warning" title="Warnings">
                {generated.warnings.map((warning) =>
                  warning.startsWith(RECURSIVE_REFERENCES_WARNING_PREFIX) ? (
                    <CycleWarning key={warning} message={warning} cycles={generated.referenceCycles} />
                  ) : (
                    <Paragraph key={warning} marginBottom="none">
                      {warning}
                    </Paragraph>
                  ),
                )}
              </Note>
            ) : null}

            {generated?.richTextFields.length ? <RichTextLimits fields={generated.richTextFields} /> : null}

            {isLoading ? (
              <Flex alignItems="center" gap="spacingXs">
                <Spinner />
                <Text>Loading content model…</Text>
              </Flex>
            ) : (
              <Box
                as="pre"
                margin="none"
                padding="spacingM"
                style={{
                  overflow: 'auto',
                  maxHeight: 'calc(100vh - 280px)',
                  minHeight: 240,
                  background: tokens.gray100,
                  border: `1px solid ${tokens.gray300}`,
                  borderRadius: tokens.borderRadiusMedium,
                  fontFamily: tokens.fontStackMonospace,
                  fontSize: tokens.fontSizeS,
                  lineHeight: tokens.lineHeightM,
                  color: tokens.gray900,
                }}
              >
                {generated?.query ? <GraphqlCode code={generated.query} /> : <code>No query generated.</code>}
              </Box>
            )}
          </Stack>
        </Card>
      </Grid>
    </Box>
  );
}

interface SegmentedControlProps<T extends string> {
  label: string;
  helpText?: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}

function SegmentedControl<T extends string>({ label, helpText, value, options, onChange }: SegmentedControlProps<T>) {
  return (
    <FormControl as="fieldset" marginBottom="none" style={{ border: 0, padding: 0, margin: 0 }}>
      <FormControl.Label as="legend">{label}</FormControl.Label>
      <ButtonGroup variant="merged">
        {options.map((option) => (
          <ToggleButton
            key={option.value}
            size="small"
            isActive={option.value === value}
            aria-pressed={option.value === value}
            onToggle={() => onChange(option.value)}
          >
            {option.label}
          </ToggleButton>
        ))}
      </ButtonGroup>
      {helpText && <FormControl.HelpText>{helpText}</FormControl.HelpText>}
    </FormControl>
  );
}

function parseLimit(value: string): number {
  return clampLimit(value.trim() === '' ? undefined : Number(value));
}

function LimitInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <FormControl marginBottom="none">
      <FormControl.Label>{label}</FormControl.Label>
      <TextInput
        size="small"
        type="number"
        min={1}
        max={1000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormControl>
  );
}

/**
 * Link limits of the Rich Text fields in the query, as set in the content model.
 * Contentful counts them in the query complexity; the query cannot lower them.
 */
function RichTextLimits({ fields }: { fields: RichTextFieldLimits[] }) {
  return (
    <Box>
      <Text as="p" fontWeight="fontWeightDemiBold" marginBottom="spacing2Xs">
        Rich Text link limits (content model)
      </Text>
      <Table aria-label="Rich Text link limits" style={{ fontSize: tokens.fontSizeS }}>
        <Table.Head>
          <Table.Row>
            <Table.Cell>Field</Table.Cell>
            {RICH_TEXT_LINK_COLUMNS.map(({ nodeType, label }) => (
              <Table.Cell key={nodeType}>{label}</Table.Cell>
            ))}
            <Table.Cell>Counted</Table.Cell>
          </Table.Row>
        </Table.Head>
        <Table.Body>
          {fields.map((field) => (
            <Table.Row key={`${field.contentTypeId}.${field.fieldId}`}>
              <Table.Cell>
                {field.contentTypeName} › {field.fieldName}
              </Table.Cell>
              {RICH_TEXT_LINK_COLUMNS.map(({ nodeType }) => (
                <Table.Cell key={nodeType}>{formatLinkLimit(field.limits[nodeType])}</Table.Cell>
              ))}
              <Table.Cell>
                <Text fontColor={field.countedLinks >= 1000 ? 'red600' : 'gray900'}>{field.countedLinks}</Text>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
      <Text as="p" fontColor="gray600" fontSize="fontSizeS" marginTop="spacing2Xs">
        Set in Contentful on the field: Validation › Limit number of…. A link type left without a limit counts as 1000,
        and the query cannot lower these limits.
      </Text>
    </Box>
  );
}

function formatLinkLimit(limit: RichTextLinkLimit): string {
  if (limit === 'disabled') {
    return 'Off';
  }

  return limit === null ? 'No limit' : String(limit);
}

function Metric({ label, value, isOverLimit = false }: { label: string; value: string; isOverLimit?: boolean }) {
  return (
    <Box
      padding="spacingS"
      style={{
        border: `1px solid ${isOverLimit ? tokens.red400 : tokens.gray200}`,
        borderRadius: tokens.borderRadiusMedium,
        background: isOverLimit ? tokens.red100 : undefined,
      }}
    >
      <Text as="div" fontColor="gray600" fontSize="fontSizeS">
        {label}
      </Text>
      <Text
        as="div"
        fontWeight="fontWeightDemiBold"
        fontSize="fontSizeXl"
        fontColor={isOverLimit ? 'red600' : 'gray900'}
      >
        {value}
      </Text>
    </Box>
  );
}
