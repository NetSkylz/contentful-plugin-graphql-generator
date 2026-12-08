# Contentful GraphQL Query Generator

A Contentful App Framework **page** app that generates ready-to-use GraphQL queries from the content model of the
current environment. Pick a content type, a query mode (collection or single entry by ID), a depth from 1 to 4, and
copy the result. Product requirements live in [`prd.md`](./prd.md).

Built with React 19, [Forma 36](https://f36.contentful.com/) and Vite.

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173
```

Opened directly in a browser, the app runs with a small sample model (`src/lib/sampleContentTypes.ts`). Inside
Contentful it loads the content types of the current environment through the App SDK.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm test` | Run the test suite once (Vitest) |
| `npm run build` | Type-check (`tsc -b`) and build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run create-app-definition` | Create the app definition in your Contentful organization |
| `npm run upload` | Upload `dist/` as a new app bundle |

## Deploying to Contentful

1. `npm run create-app-definition` once, and enable the **Page** location.
2. `npm run build`
3. `npm run upload` and pick the app definition. Install the app in the space and environment you want.

During development you can point the app definition at `http://localhost:5173` instead of uploading a bundle.

## How generation works

All the logic is in `src/lib/queryGenerator.ts`, a pure module with no React or SDK dependency.

- **Naming** follows Contentful's
  [schema generation rules](https://www.contentful.com/developers/docs/references/graphql/):
  content type IDs become PascalCase type names, prefixed with `ContentType` when they start with a digit or hit a
  reserved name (`location` → `ContentTypeLocation`). Field IDs become lower camelCase.
- **Depth** counts levels of linked entries. When the depth is exhausted, a link falls back to `sys { id }`
  (plus `__typename` when entry metadata is on).
- **References** are rendered according to their GraphQL type:
  - constrained to one content type → that type's fields directly;
  - constrained to several content types → a union: `__typename` + `... on Type` fragments, and
    `... on Entry { sys { id } }` for the fallback;
  - unconstrained, and every Rich Text `links.entries.*` list → the `Entry` interface: `sys` directly, content
    type fields through fragments.
- **Location** fields select `lat` and `lon`. **Assets** select `sys { id }`, `url`, `title`, `description`,
  `width`, `height`, `contentType`, `fileName` and `size`.

## Tests

`src/lib/queryGenerator.schema.test.ts` validates every generated query (each content type × depth 1–4 × query mode ×
option set) against a hand-written schema that mirrors what Contentful generates for the test model. When you add
support for a new field shape, add it to that model and schema first.

## Known limitations

- Unconstrained references expand into every content type of the environment, which grows very fast with depth.
- The complexity shown is an internal estimate, not Contentful's calculation (limit 11,000), and the 8 KB query
  size limit is not checked yet.
- Content types are loaded in their current (possibly draft) state; the GraphQL schema only reflects published
  versions.
