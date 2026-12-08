# PRD — Contentful GraphQL Query Generator App

## 1. Overview

### Product name
Contentful GraphQL Query Generator

### Summary
A Contentful embedded app that generates ready-to-use GraphQL queries based strictly on the structure of Contentful content types in the currently selected environment.

The app helps developers save time by automatically building GraphQL queries for:
- a full collection of entries of a selected content type
- a single entry by ID
- optional query body only

It supports configurable query depth, handles nested references correctly, and avoids over-fetching by only expanding fields that exist in the Contentful content model. When depth is insufficient, linked entries are represented minimally with:

```graphql
sys {
  id
}
__typename
```

The app should also provide:
- one-click copy
- optional query execution/testing
- query complexity estimate
- line count
- warnings for deep recursion / cyclic structures

---

## 2. Problem Statement

Developers using Contentful GraphQL frequently need to write queries manually based on content types. This is repetitive, error-prone, and time-consuming, especially when:
- content types contain multiple levels of references
- reference fields are polymorphic
- Rich Text includes embedded entries and assets
- developers need a quick but accurate query for a specific environment

There is currently no embedded Contentful utility that generates production-usable GraphQL queries directly from the content model while respecting depth constraints and nested structures.

---

## 3. Goal

Build an embedded Contentful app that generates valid GraphQL queries directly from the content type model of the current environment, with configurable depth and support for all field types.

---

## 4. Non-Goals

Out of scope for V1 unless explicitly added later:
- editing or saving generated queries inside Contentful entries
- generating Apollo / urql / fetch clients
- fragment management
- schema editing
- code export beyond GraphQL query text
- performance benchmarking against Contentful API runtime
- business KPIs / adoption tracking

Possible future enhancement:
- TypeScript type generation
- preset templates
- saved history
- favorites
- manual field selection

---

## 5. Users

### Primary users
Developers working in Contentful who need to generate GraphQL queries quickly and accurately.

### User profile
- technical users
- developer-friendly UX
- app language: English

---

## 6. Core Principles

1. Contentful content model is the only source of truth.
2. Generated queries must be directly usable without manual correction.
3. The app must not invent fields or over-fetch unsupported fields.
4. Query generation must respect the current Contentful environment.
5. Nested expansion must be strictly controlled by depth.
6. When depth is exceeded, linked entries must fall back to:
   ```graphql
   sys {
     id
   }
   __typename
   ```

---

## 7. Functional Requirements

## 7.1 App placement
The app must be:
- embedded in Contentful
- accessible through a dedicated page inside the Contentful App Framework
- similar in spirit to Contentful’s GraphiQL app

It will not be embedded in the entry editor sidebar for V1.

---

## 7.2 Content type selection
The app must display a list of available content types from the current Contentful environment.

### Requirements
- fetch all content types from the current environment
- display human-readable name and API identifier
- allow selecting exactly one content type as the query root

---

## 7.3 Query mode
The user must be able to choose between:
- collection query
- single entry query by ID

### Collection mode
Generate a query using the content type collection field, for example:

```graphql
query GetBlogPostCollection {
  blogPostCollection {
    items {
      title
      slug
    }
  }
}
```

### Single entry mode
Generate a query using the singular content type field and a GraphQL variable:

```graphql
query GetBlogPostById($id: String!) {
  blogPost(id: $id) {
    title
    slug
  }
}
```

### Notes
- single-entry mode should use `type(id: $id)` as the default strategy
- no dedicated visible input for ID is required in the UI if generation focuses on variable-based queries
- if needed in preview/test mode, the app may allow supplying variable values separately

---

## 7.4 Output type
The user must be able to choose between:
- full GraphQL query
- query body only

### Example — full query
```graphql
query GetBlogPostById($id: String!) {
  blogPost(id: $id) {
    title
    author {
      sys {
        id
      }
      __typename
    }
  }
}
```

### Example — body only
```graphql
title
author {
  sys {
    id
  }
  __typename
}
```

---

## 7.5 Query depth
The app must allow the user to choose the query depth.

### Rules
- default depth: 1
- maximum depth: 4
- values allowed: 1 to 4

### Depth definition
Depth controls how many levels of linked entries are expanded.

#### Example
If `BlogPost` has a reference field `author` to `Author`:

- depth 1:
```graphql
title
author {
  sys {
    id
  }
  __typename
}
```

- depth 2:
```graphql
title
author {
  name
  bio
}
```

If `Author` contains another reference, that nested reference is only expanded if allowed by remaining depth.

### Fallback when depth is insufficient
Whenever a linked entry exists but the current remaining depth does not allow expansion, generate:

```graphql
sys {
  id
}
__typename
```

This applies to:
- single references
- arrays of references
- polymorphic references
- Rich Text embedded entries and links

---

## 7.6 Field type support
The app must support all Contentful field types and generate directly usable GraphQL output.

### Supported field categories
- Symbol
- Text
- Integer
- Number
- Boolean
- Date
- Location
- Object / JSON
- Rich Text
- Asset
- Entry reference
- Array of scalars
- Array of references
- polymorphic references constrained by `linkContentType` validations where applicable

---

## 7.7 Field generation rules

### Scalar-like fields
Generate the field directly:
```graphql
title
slug
publishedAt
rating
```

Applicable to:
- Symbol
- Text
- Integer
- Number
- Boolean
- Date
- Object / JSON
- Location
- arrays of scalar-compatible values when exposed directly in GraphQL

---

## 7.8 Entry references
For a reference to another content type:
- if depth allows expansion: recursively generate the referenced fields
- if depth does not allow expansion: generate fallback object

### Fallback object
```graphql
sys {
  id
}
__typename
```

---

## 7.9 Arrays of references
For arrays / collections of linked entries:
- if a single content type is allowed, generate fields for that type
- if multiple content types are allowed, generate a union selection using inline fragments
- if depth is exceeded, generate the minimal fallback per item

### Example, polymorphic reference list
```graphql
blocksCollection {
  items {
    __typename
    ... on HeroBanner {
      title
      image {
        sys {
          id
        }
        __typename
      }
    }
    ... on QuoteBlock {
      quote
      authorName
    }
  }
}
```

If depth is insufficient:
```graphql
blocksCollection {
  items {
    sys {
      id
    }
    __typename
  }
}
```

---

## 7.10 Assets
Asset fields must generate a default, useful set of GraphQL fields.

### Default asset selection
```graphql
sys {
  id
}
url
title
description
width
height
contentType
fileName
size
```

If the optional “additional system fields” setting is enabled, more system fields may be added.

---

## 7.11 Rich Text
Rich Text fields must generate:
- `json`
- full `links` structure

Depth rules also apply to linked entries and assets inside Rich Text.

### Baseline Rich Text output
Example shape:

```graphql
body {
  json
  links {
    assets {
      block {
        sys {
          id
        }
        url
        title
        description
        width
        height
        contentType
        fileName
        size
      }
      hyperlink {
        sys {
          id
        }
        url
        title
        description
        width
        height
        contentType
        fileName
        size
      }
    }
    entries {
      block {
        sys {
          id
        }
        __typename
      }
      inline {
        sys {
          id
        }
        __typename
      }
      hyperlink {
        sys {
          id
        }
        __typename
      }
    }
  }
}
```

If depth allows expansion for linked entries in `links.entries.*`, generate the referenced fields instead of only fallback fields.

For polymorphic Rich Text links, use inline fragments where needed.

---

## 7.12 System fields
By default, generated entry selections should include only:
```graphql
sys {
  id
}
```
when needed for fallback/minimal object representation.

For normal expanded selections, system fields should not be added automatically unless requested.

### Optional setting
Provide a checkbox to include additional system fields.

Example optional fields could include:
```graphql
sys {
  id
  publishedAt
  firstPublishedAt
}
```

The exact set should be predefined and documented.

---

## 7.13 Environment awareness
The app must generate queries based on the currently active Contentful environment.

### Requirements
- detect current environment from App SDK / context
- fetch content types from that environment only
- generated query structure must reflect that environment’s model
- support multi-environment usage without app reconfiguration

---

## 7.14 Copy to clipboard
The app must provide one-click copy for the generated output.

### Requirements
- copy full query or body-only output depending on current mode
- show success feedback after copy

---

## 7.15 Optional query execution
Query execution/testing is a nice-to-have for V1, not mandatory.

If implemented:
- allow running the generated query against Contentful GraphQL API
- support variables, especially `id`
- show response and errors
- clearly separate generated query from execution result

---

## 7.16 Query statistics
The app must display:
- estimated query complexity
- line count of generated output

### Complexity estimate
Because exact server-side complexity may not be available from the model alone, V1 may provide an estimated complexity score.

The estimate should be:
- deterministic
- documented
- based on number of selected fields, nested references, collections, and union branches

The UI must label it as an estimate if it is not the exact API complexity.

---

## 7.17 Recursion and warnings
The app must identify potentially problematic nested structures.

### Requirements
- warn when deep recursive/cyclic references are detected
- enforce maximum depth of 4
- allow generation to continue if still valid within selected depth
- show a warning if the selected model contains self-referencing or cyclic paths

### Example warning
“Recursive reference structure detected: Page -> blocks -> Page. Output is limited by depth 4.”

---

## 8. UX Requirements

## 8.1 Main UI components
The main screen should include:

- content type selector
- query mode selector
  - collection
  - single by ID
- depth selector
- output mode selector
  - full query
  - body only
- checkbox: include additional system fields
- generated query panel
- copy button
- query metrics
  - estimated complexity
  - line count
- warnings area
- optional run/test panel

---

## 8.2 Suggested layout
### Left panel
Configuration
- content type
- mode
- depth
- output options
- system fields option

### Right panel
Output
- generated query
- copy action
- metrics
- warnings
- optional execute/test section

---

## 8.3 UX behavior
- generation should happen automatically when configuration changes, or via a clear “Generate” action
- output must be readable and prettified
- query formatting should be consistent
- errors must be developer-friendly and actionable

---

## 9. Query Generation Rules

## 9.1 Naming conventions
The app should generate readable operation names.

### Examples
- `GetBlogPostCollection`
- `GetBlogPostById`

If body-only mode is enabled, no operation wrapper is generated.

---

## 9.2 Single entry query variables
Single entry queries should use GraphQL variables.

### Example
```graphql
query GetAuthorById($id: String!) {
  author(id: $id) {
    name
  }
}
```

---

## 9.3 Collection queries
Collection queries should target the generated collection field.

### Example
```graphql
query GetAuthorCollection {
  authorCollection {
    items {
      name
    }
  }
}
```

Pagination arguments are out of scope for V1 unless explicitly added later.

---

## 9.4 Precision rule
The generator must only include fields that are valid according to the Contentful content type structure and field semantics.

It must not:
- invent nested fields
- assume fields exist on references without verifying target content types
- add arbitrary GraphQL metadata except where required (`__typename`, `sys { id }`)

---

## 9.5 Union / polymorphic handling
When a field can reference multiple content types:
- generate `__typename`
- generate inline fragments per allowed content type if depth allows
- otherwise fall back to minimal representation

---

## 10. Technical Notes

## 10.1 Source of truth
The source of truth is the Contentful content model in the current environment.

This means:
- content types and fields are discovered from Contentful management metadata / app context
- query generation logic must follow the content model exactly

The implementation must not rely on a separate hardcoded schema definition.

---

## 10.2 GraphQL schema alignment
Even if implementation uses model metadata as source of truth, the generated output must still match Contentful GraphQL conventions.

Special attention is needed for:
- collection wrappers
- asset fields
- Rich Text links structure
- union handling
- singular vs collection root field naming

---

## 10.3 Formatting
Generated output must be:
- valid GraphQL
- consistently formatted
- copy-paste ready

---

## 11. Acceptance Criteria

## 11.1 Content type listing
- Given the user opens the app,
- when the current environment is loaded,
- then the app shows all content types for that environment.

## 11.2 Collection query generation
- Given a content type is selected,
- when the user selects collection mode,
- then the app generates a valid GraphQL collection query for that type.

## 11.3 Single query generation
- Given a content type is selected,
- when the user selects single-entry mode,
- then the app generates a valid GraphQL query using `type(id: $id)`.

## 11.4 Body-only mode
- Given output mode is set to body only,
- when generation occurs,
- then only the selection set is displayed without operation wrapper.

## 11.5 Depth 1 behavior
- Given a root content type with a linked entry field,
- when depth is 1,
- then root scalar fields are expanded,
- and linked entries are represented only by:
  ```graphql
  sys {
    id
  }
  __typename
  ```

## 11.6 Depth 2 behavior
- Given a root content type with a linked entry field,
- when depth is 2,
- then the linked entry’s own fields are expanded.

## 11.7 Rich Text handling
- Given a Rich Text field exists,
- when generation occurs,
- then `json` and a complete `links` structure are included.

## 11.8 Asset handling
- Given an asset field exists,
- when generation occurs,
- then the default asset fields are included.

## 11.9 Environment accuracy
- Given the user changes environment in Contentful,
- when opening the app in that environment,
- then generated queries reflect that environment’s content model.

## 11.10 Copy action
- Given a query is generated,
- when the user clicks copy,
- then the exact current output is copied to clipboard.

## 11.11 Depth limit
- Given the user attempts to exceed depth 4,
- then the app prevents it.

## 11.12 Recursive warning
- Given a cyclic content model exists,
- when generation traverses recursive references,
- then the app shows a warning.

---

## 12. Edge Cases

The app must correctly handle:

- content types with no reference fields
- content types with only references
- self-referencing content types
- cyclic references across multiple content types
- optional references
- arrays of mixed reference targets
- Rich Text fields with embedded entries and assets
- environments with different field structures for the same content type
- content types with no entries, since generation is model-based, not content-based

---

## 13. Risks

### 13.1 Model-to-GraphQL mismatch
Some Contentful GraphQL behaviors may not be inferable perfectly from content model metadata alone.

Mitigation:
- validate generated structures against Contentful GraphQL conventions
- add targeted mapping rules for known field patterns

### 13.2 Polymorphic references
Multi-target references can increase query size quickly.

Mitigation:
- use depth control
- show complexity estimate
- show recursion warning

### 13.3 Rich Text complexity
Rich Text links can be verbose and difficult to keep precise.

Mitigation:
- define a strict and testable generation strategy
- add dedicated test cases for all Rich Text link buckets

---

## 14. Future Enhancements

Potential V2+ features:
- TypeScript type generation
- exact server-side complexity integration if possible
- saved query presets
- recent history
- manual field toggling
- pagination options for collections
- locale support
- preview mode support
- export as fragments
- execution variables editor

---

## 15. Open Implementation Decisions

These are not blockers for the product definition, but they should be clarified during design/tech planning:

1. Should generation happen automatically on every change or only on button click?
2. If query execution is included, which token/auth flow will be used?
3. What exact “additional system fields” set should the checkbox enable?
4. Should collection queries include optional arguments later, such as `limit` or `where`?

---

## 16. MVP Scope Summary

### Included in MVP
- embedded app on dedicated page
- content type selection
- collection query generation
- single-entry query generation by variableized ID
- body-only mode
- depth selector from 1 to 4
- support for all field types
- correct fallback for insufficient depth
- Rich Text `json + links`
- default asset fields
- environment-aware generation
- copy to clipboard
- complexity estimate
- line count
- recursion/depth warning

### Optional for MVP
- execute/test query in app

### Not in MVP
- TypeScript generation
- saved presets/history
- manual field picking
- pagination/filter builder
