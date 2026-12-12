import { useState } from 'react';
import { List, ListItem, Paragraph, TextLink } from '@contentful/f36-components';

/**
 * Single warning for every reference loop of the model. With more than one
 * loop, the list is folded behind a "Show loops" link to keep the warnings short.
 */
export function CycleWarning({ message, cycles }: { message: string; cycles: string[][] }) {
  const [isOpen, setIsOpen] = useState(false);
  const isFoldable = cycles.length > 1;

  return (
    <div>
      <Paragraph marginBottom="none">
        {message}{' '}
        {isFoldable && (
          <TextLink as="button" aria-expanded={isOpen} onClick={() => setIsOpen((open) => !open)}>
            {isOpen ? 'Hide loops' : `Show ${cycles.length} loops`}
          </TextLink>
        )}
      </Paragraph>
      {isFoldable && isOpen && (
        <List aria-label="Reference loops">
          {cycles.map((cycle) => (
            <ListItem key={cycle.join('>')}>{cycle.join(' → ')}</ListItem>
          ))}
        </List>
      )}
    </div>
  );
}
