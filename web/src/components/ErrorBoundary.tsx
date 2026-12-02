import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Props accepted by the root `ErrorBoundary` component. */
export interface ErrorBoundaryProps {
  /** Child React subtree guarded by this boundary. */
  children: ReactNode;
}

/** Internal error state tracked by `ErrorBoundary`. */
interface ErrorBoundaryState {
  /** Whether a child render error has been captured. */
  hasError: boolean;
  /** Human-readable error message from the captured exception. */
  errorMessage: string;
}

/**
 * Top-level React error boundary that captures unhandled render errors,
 * logs diagnostic context, and offers a recovery action.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  /** Derives fallback UI state when a descendant throws during render. */
  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected rendering error',
    };
  }

  /** Logs captured UI error details and React component stack to the console. */
  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Unhandled UI exception:', error.message, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  /** Renders children normally or a recovery card when an unhandled error occurs. */
  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] p-6 text-[#09090B]">
        <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
          <div className="mb-3 flex items-center gap-2.5 text-rose-700">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h1 className="text-base font-semibold">Something went wrong</h1>
          </div>
          <p className="mb-4 text-sm text-zinc-600">
            An unexpected UI error occurred. Details have been recorded in the browser console.
          </p>
          <pre className="mb-5 max-h-28 overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-700">
            {this.state.errorMessage}
          </pre>
          <Button
            type="button"
            onClick={this.handleReset}
            className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Reload Dashboard
          </Button>
        </div>
      </div>
    );
  }
}
