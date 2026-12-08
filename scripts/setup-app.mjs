#!/usr/bin/env node
/**
 * Creates the app definition (first run only), builds and uploads the bundle,
 * and installs the app in the space and environment given in .env.
 *
 *   npm run setup-app
 *
 * .env needs CONTENTFUL_ORG_ID, CONTENTFUL_SPACE_ID, CONTENTFUL_ENVIRONMENT_ID
 * and CONTENTFUL_ACCESS_TOKEN. CONTENTFUL_APP_DEF_ID is written back after the
 * definition is created, so later runs only redeploy and reinstall.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const ENV_FILE = '.env';
const APP_NAME = 'GraphQL Query Generator';
const API = 'https://api.contentful.com';

const env = readEnv();
for (const key of [
  'CONTENTFUL_ORG_ID',
  'CONTENTFUL_SPACE_ID',
  'CONTENTFUL_ENVIRONMENT_ID',
  'CONTENTFUL_ACCESS_TOKEN',
]) {
  if (!env[key]) {
    fail(`${key} is missing in ${ENV_FILE}.`);
  }
}

const { CONTENTFUL_ORG_ID: orgId, CONTENTFUL_SPACE_ID: spaceId, CONTENTFUL_ENVIRONMENT_ID: environmentId } = env;

let definitionId = env.CONTENTFUL_APP_DEF_ID;

if (definitionId) {
  console.log(`Using existing app definition ${definitionId}.`);
} else {
  const definition = await cma('POST', `/organizations/${orgId}/app_definitions`, {
    name: APP_NAME,
    src: 'http://localhost:5173',
    locations: [{ location: 'page', navigationItem: { name: APP_NAME, path: '/' } }],
  });
  definitionId = definition.sys.id;
  writeEnv('CONTENTFUL_APP_DEF_ID', definitionId);
  console.log(`Created app definition "${APP_NAME}" (${definitionId}) and saved its ID in ${ENV_FILE}.`);
}

console.log('Building…');
execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });

console.log('Uploading the bundle…');
execFileSync(
  'npx',
  [
    'contentful-app-scripts',
    'upload',
    '--ci',
    '--bundle-dir',
    './dist',
    '--organization-id',
    orgId,
    '--definition-id',
    definitionId,
    '--token',
    env.CONTENTFUL_ACCESS_TOKEN,
    '--comment',
    `setup-app ${new Date().toISOString()}`,
  ],
  { stdio: 'inherit' },
);

console.log(`Installing in space ${spaceId}, environment ${environmentId}…`);
await cma('PUT', `/spaces/${spaceId}/environments/${environmentId}/app_installations/${definitionId}`, {
  parameters: {},
});

console.log(`
Done. Open the app:
  https://app.contentful.com/spaces/${spaceId}/environments/${environmentId}/apps/app_installations/${definitionId}/
or use Apps > ${APP_NAME} in the Contentful top bar.`);

async function cma(method, path, body) {
  const response = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${env.CONTENTFUL_ACCESS_TOKEN}`,
      'Content-Type': 'application/vnd.contentful.management.v1+json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();

  if (!response.ok) {
    fail(`${method} ${path} failed with HTTP ${response.status}: ${text}`);
  }

  return text ? JSON.parse(text) : undefined;
}

function readEnv() {
  if (!fs.existsSync(ENV_FILE)) {
    fail(`${ENV_FILE} not found. Copy .env.example to ${ENV_FILE} and fill it.`);
  }

  return Object.fromEntries(
    fs
      .readFileSync(ENV_FILE, 'utf8')
      .split('\n')
      .filter((line) => line.includes('=') && !line.trimStart().startsWith('#'))
      .map((line) => {
        const index = line.indexOf('=');
        return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
      }),
  );
}

function writeEnv(key, value) {
  const lines = fs.readFileSync(ENV_FILE, 'utf8').split('\n');
  const index = lines.findIndex((line) => line.startsWith(`${key}=`));
  if (index === -1) {
    lines.push(`${key}=${value}`);
  } else {
    lines[index] = `${key}=${value}`;
  }
  fs.writeFileSync(ENV_FILE, lines.join('\n'));
}

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}
