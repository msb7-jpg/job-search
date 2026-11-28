import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import App from './App.tsx';
import './index.css';

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: error => {
      console.error('[QueryCache] Background query failed:', error);
      showToast(error instanceof Error ? error.message : 'Request failed', TOAST_VARIANT.ERROR);
    },
  }),
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>
);
