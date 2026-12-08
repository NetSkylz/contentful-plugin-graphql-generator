import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Box,
  ButtonGroup,
  Card,
  Checkbox,
  CopyButton,
  Flex,
  FormControl,
  Grid,
  Heading,
  Note,
  Paragraph,
  Select,
  Spinner,
  Stack,
  Text,
  ToggleButton,
} from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { generateQuery, type ContentfulContentType, type OutputMode, type QueryMode } from './lib/queryGenerator';
import { sampleContentTypes } from './lib/sampleContentTypes';

interface ContentfulSdk {
  ids?: {
    space?: string;
    environment?: string;
  };
  location?: {
    is?: (location: string) => boolean;
  };
  cma?: {
    contentType?: {
      getMany: (params: unknown) => Promise<{ items?: ContentfulContentType[] }>;
    };
  };
  notifier?: {
    success?: (message: string) => void;
    error?: (message: string) => void;
  };
}

interface AppProps {
  sdk?: ContentfulSdk;
}

const PAGE_LOCATION = 'page';
const DEPTHS = [1, 2, 3, 4];

export function App({ sdk }: AppProps) {
  const [contentTypes, setContentTypes] = useState<ContentfulContentType[]>([]);
  const [selectedContentTypeId, setSelectedContentTypeId] = useState('');
  const [queryMode, setQueryMode] = useState<QueryMode>('collection');
  const [outputMode, setOutputMode] = useState<OutputMode>('full');
  const [depth, setDepth] = useState(1);
  const [includeEntryMetadata, setIncludeEntryMetadata] = useState(true);
  const [includeAdditionalSystemFields, setIncludeAdditionalSystemFields] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const isContentfulRuntime = Boolean(sdk);
  const isPageLocation = sdk?.location?.is ? sdk.location.is(PAGE_LOCATION) : true;

  useEffect(() => {
    let isMounted = true;

    async function loadContentTypes() {
      setIsLoading(true);
      setLoadError('');

      if (!sdk?.cma?.contentType?.getMany) {
        if (isMounted) {
          setContentTypes(sampleContentTypes);
          setSelectedContentTypeId((current) => current || sampleContentTypes[0]?.sys.id || '');
          setIsLoading(false);
        }
        return;
      }

      try {
        const response = await sdk.cma.contentType.getMany({
          spaceId: sdk.ids?.space,
          environmentId: sdk.ids?.environment,
          query: { limit: 1000 },
        });

        const fetchedContentTypes = [...(response.items ?? [])].sort((a, b) => a.name.localeCompare(b.name));

        if (isMounted) {
          setContentTypes(fetchedContentTypes);
          setSelectedContentTypeId((current) =>
            current && fetchedContentTypes.some((contentType) => contentType.sys.id === current)
              ? current
              : (fetchedContentTypes[0]?.sys.id ?? ''),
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
          })
        : null,
    [contentTypes, depth, includeAdditionalSystemFields, includeEntryMetadata, outputMode, queryMode, selectedContentTypeId],
  );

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

            <Stack flexDirection="column" alignItems="flex-start" spacing="spacingXs">
              <Checkbox isChecked={includeEntryMetadata} onChange={(event) => setIncludeEntryMetadata(event.target.checked)}>
                Add entry metadata (sys.id and __typename)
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
              <CopyButton
                value={generated?.query ?? ''}
                isDisabled={!generated?.query}
                tooltipText="Copy query"
                tooltipCopiedText="Query copied"
                onCopy={() => sdk?.notifier?.success?.('Query copied to clipboard.')}
              />
            </Flex>

            <Grid columns={4} columnGap="spacingS" aria-label="Query metrics">
              <Metric label="Estimated complexity" value={generated?.metrics.estimatedComplexity ?? 0} />
              <Metric label="Lines" value={generated?.metrics.lineCount ?? 0} />
              <Metric label="Fields" value={generated?.metrics.selectedFieldCount ?? 0} />
              <Metric label="References" value={generated?.metrics.referenceCount ?? 0} />
            </Grid>

            {generated?.warnings.length ? (
              <Note variant="warning" title="Warnings">
                {generated.warnings.map((warning) => (
                  <Paragraph key={warning} marginBottom="none">
                    {warning}
                  </Paragraph>
                ))}
              </Note>
            ) : null}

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
                <code>{generated?.query || 'No query generated.'}</code>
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

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <Box padding="spacingS" style={{ border: `1px solid ${tokens.gray200}`, borderRadius: tokens.borderRadiusMedium }}>
      <Text as="div" fontColor="gray600" fontSize="fontSizeS">
        {label}
      </Text>
      <Text as="div" fontWeight="fontWeightDemiBold" fontSize="fontSizeXl">
        {value}
      </Text>
    </Box>
  );
}
