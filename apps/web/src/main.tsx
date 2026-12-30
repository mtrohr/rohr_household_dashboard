import '@fontsource/atkinson-hyperlegible-next/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-700.css';
import '@fontsource/source-serif-4/latin-600.css';
import '../../../packages/shared/tokens.css';
import './styles.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { restoreCache } from './cache';

const BoardTest = lazy(() => import('./screens/BoardTest'));

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, gcTime: Infinity, networkMode: 'always' } },
});
restoreCache(client);

// Works on https, localhost, and origins the kiosk flag trusts.
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      {location.pathname === '/board-test' ? (
        <Suspense>
          <BoardTest />
        </Suspense>
      ) : (
        <App />
      )}
    </QueryClientProvider>
  </StrictMode>,
);
