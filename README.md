# Contentful GraphQL Query Generator

A Contentful App Framework **page** app that generates ready-to-use GraphQL queries from the content model of the
current environment. Pick a content type, a query mode (collection or single entry by ID), a depth from 1 to 4, and
copy the result. Product requirements live in [`prd.md`](./prd.md).

Built with React 19, [Forma 36](https://f36.contentful.com/) and Vite.

## Prerequisites

- Node.js 22 (see `.nvmrc`; run `nvm use`) and npm.
- A Contentful account with access to the organization, and a personal access token (Account settings > CMA tokens)
  to create and install the app.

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
| `npm run setup-app`             | Create (first run), deploy and install the app from `.env`      |
| `npm run deploy-ci`             | Build and upload without prompts, from environment variables    |
| `npm run open-settings`         | Open the app definition settings in Contentful                  |

## Building

```bash
npm install
npm run check      # optional: type-check, lint, format check and tests, as in CI
npm run build      # outputs the static bundle into dist/
```

`dist/` is what gets uploaded to Contentful. It is git-ignored and rebuilt by every deploy command below.

## Installing in Contentful

You need a Contentful personal access token (Account settings > CMA tokens) with access to the organization.

### Quick setup (one command)

1. `cp .env.example .env` and fill `CONTENTFUL_ORG_ID`, `CONTENTFUL_SPACE_ID`, `CONTENTFUL_ENVIRONMENT_ID` and
   `CONTENTFUL_ACCESS_TOKEN`. Leave `CONTENTFUL_APP_DEF_ID` empty the first time. Never commit `.env`.
2. `npm install`
3. `npm run setup-app`. On the first run it creates the app definition (Page location, shown in the main navigation)
   and writes its ID back into `.env`. Every run then builds, uploads `dist/` as the active bundle and installs the
   app in the space and environment from `.env`. It prints the URL of the app when it is done.

To install in another environment (for example a sandbox), change `CONTENTFUL_ENVIRONMENT_ID` and run
`npm run setup-app` again: the existing app definition is reused.

### Step by step (interactive)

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

## Using the app

Open **Apps** in the Contentful top bar and pick **GraphQL Query Generator**. The query is regenerated on every
change.

| Setting                                       | Effect                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Content type**                              | The content type to query. The list comes from the environment the app is opened in.                               |
| **Query mode**                                | `Collection` queries `xxxCollection(limit: …)`; `Single by ID` queries `xxx(id: $id)`.                             |
| **Output**                                    | `Full query` gives a complete `query { … }`; `Body only` gives the selection to paste.                             |
| **Depth** (1–4)                               | How many levels of linked entries are expanded. Beyond it, links only get `sys { id }`.                            |
| **Root limit** / **Nested collections limit** | Number fields (1–1000, 10 by default): the `limit` of the root collection and of every nested `…Collection` field. |
| **Add sys.id & \_\_typename**                 | Adds `sys { id }` and `__typename` to every expanded entry.                                                        |
| **Include all additional system fields**      | Adds every `sys` field (publication dates, versions…).                                                             |

The panel on the right shows the query, its complexity and size against Contentful's limits, and any warning
(unconstrained references, reference cycles, draft content types). **Copy** copies the formatted query, **Copy
minified** the minified one.

The **Rich Text link limits (content model)** table lists, for every Rich Text field in the query, the limit of each
link type (link to entry, link to asset, block entry, inline entry, embedded asset) and what Contentful counts for the
field. The limits are read from the field's "Limit number of…" validations: `No limit` counts as 1,000 and `Off` means
the link type is disabled. A GraphQL query cannot lower them; change them on the field in Contentful.

Typical workflow: pick the content type, start at depth 1, raise the depth until the references you need are
expanded, check that complexity and minified size stay under the limits (lower the limits or the depth otherwise),
copy the query and remove the fields you do not need.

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
