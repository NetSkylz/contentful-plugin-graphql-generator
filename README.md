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

| Command                         | What it does                                                    |
| ------------------------------- | --------------------------------------------------------------- |
| `npm run dev`                   | Start the Vite dev server                                       |
| `npm test`                      | Run the test suite once (Vitest)                                |
| `npm run check`                 | Type-check, lint, check formatting and run the tests (as in CI) |
| `npm run format`                | Format every file with Prettier                                 |
| `npm run build`                 | Type-check (`tsc -b`) and build into `dist/`                    |
| `npm run create-app-definition` | Create the app definition in your Contentful organization       |
| `npm run deploy`                | Build and upload `dist/` as the active app bundle               |
| `npm run install-app`           | Open the picker to install the app in a space and environment   |

## Installing in Contentful

You need a Contentful personal access token (Account settings > CMA tokens) with access to the organization.

1. `npm install`
2. `npm run create-app-definition`. Answer the prompts: pick the organization, name the app, select the **Page**
   location (and optionally show it in the main navigation). Your token, organization ID and app definition ID are
   cached in `.env`, which is git-ignored.
3. `npm run deploy` builds the app and uploads `dist/` as the active bundle. Run it again after every change.
4. `npm run install-app` opens Contentful in the browser: choose the space and environment, then **Install**.
5. Open **Apps** in the top bar and pick **GraphQL Query Generator** (or the name you chose).

The app reads the content types of the environment it is opened in, so one installation per environment is enough;
there is no configuration screen. For CI, set `CONTENTFUL_ORG_ID`, `CONTENTFUL_APP_DEF_ID` and
`CONTENTFUL_ACCESS_TOKEN` (see `.env.example`) and run `npm run deploy-ci`.

To work against Contentful without uploading, run `npm run dev` and set the app definition's frontend URL to
`http://localhost:5173` in the app settings (`npm run open-settings`).

## How generation works

All the logic is in `src/lib/queryGenerator.ts`, a pure module with no React or SDK dependency.

- **Naming** follows Contentful's
  [schema generation rules](https://www.contentful.com/developers/docs/references/graphql/):
  content type IDs become PascalCase type names, prefixed with `ContentType` when they start with a digit or hit a
  reserved name (`location` → `ContentTypeLocation`). Field IDs become lower camelCase.
- **Depth** counts levels of linked entries. When the depth is exhausted, a link falls back to `sys { id }` and
  `__typename`.
- **Published model only**: the GraphQL schema is built from published content types, so never published ones are
  hidden. For a content type with unpublished changes, the last published snapshot is used when Contentful provides
  one (master environment); otherwise the draft is used and the app says so.
- **References** are rendered according to their GraphQL type:
  - constrained to one content type → that type's fields directly;
  - constrained to several content types → a union: `__typename` + `... on Type` fragments, and
    `... on Entry { sys { id } }` for the fallback;
  - every Rich Text `links.entries.*` list → the `Entry` interface: `sys` directly, content type fields through
    fragments;
  - unconstrained (no "accept only specified entry type" validation) → never expanded, only `sys { id }` and
    `__typename`, with a warning. Expanding it would add every content type of the environment at every level.
- **Location** fields select `lat` and `lon`. **Assets** select `sys { id }`, `url`, `title`, `description`,
  `width`, `height`, `contentType`, `fileName` and `size`.

## Tests

`src/lib/queryGenerator.schema.test.ts` validates every generated query (each content type × depth 1–4 × query mode ×
option set) against a hand-written schema that mirrors what Contentful generates for the test model. When you add
support for a new field shape, add it to that model and schema first.

## Contentful limits

The GraphQL Content API rejects queries above
[11,000 in complexity or 8 KB in size](https://www.contentful.com/developers/docs/references/graphql/).

- Every collection gets an explicit `limit` (root and nested limits are set in the UI, 10 by default).
- **Complexity** is computed like Contentful does: the product of the enclosing list limits for every entry or asset
  link, and for Rich Text the sum of the `size.max` node validations (1,000 when there are none).
- **Size** is shown formatted and minified. "Copy minified" copies the query with whitespace stripped, which is what
  counts toward the 8 KB limit.
- Cycles in the content model (A → B → A) are reported even when the selected depth does not reach them.
