import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  /** What failed, in words a user knows, e.g. "The 3D globe". */
  name: string;
  /** Class for the fallback, so it takes the failed part's place in the layout. */
  className?: string;
  /** Extra guidance under the error, e.g. what else still works. */
  hint?: ReactNode;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Keeps one failing part of the page from blanking the rest. React only catches errors thrown
 * while rendering, in lifecycle methods and in effects, not in event handlers or promises:
 * those already report their errors through the stores.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(`${this.props.name} failed`, error, info.componentStack);
  }

  private readonly retry = (): void => {
    this.setState({ error: null });
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    const { name, className, hint } = this.props;
    return (
      <section className={['error-fallback', className].filter(Boolean).join(' ')} role="alert">
        <p>
          <strong>{name} stopped working.</strong> {error.message}
        </p>
        {hint && <p className="error-hint">{hint}</p>}
        <button type="button" onClick={this.retry}>
          Try again
        </button>
      </section>
    );
  }
}
