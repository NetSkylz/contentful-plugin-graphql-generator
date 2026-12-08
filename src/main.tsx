import React from 'react';
import ReactDOM from 'react-dom/client';
import { init } from '@contentful/app-sdk';
import { GlobalStyles } from '@contentful/f36-components';
import { App } from './App';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found.');
}

const root = ReactDOM.createRoot(rootElement);

function renderApp(sdk?: Parameters<typeof App>[0]['sdk']) {
  root.render(
    <React.StrictMode>
      <GlobalStyles />
      <App sdk={sdk} />
    </React.StrictMode>,
  );
}

// Inside Contentful the app always runs in an iframe: wait for the SDK, however
// long it takes. Opened directly (local dev), render with the sample model.
const isInsideContentful = window.self !== window.top;

if (isInsideContentful) {
  init((sdk) => renderApp(sdk as unknown as Parameters<typeof App>[0]['sdk']));
} else {
  renderApp();
}
