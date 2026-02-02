import React from 'react';

type ErrorBoundaryProps = {
  children: React.ReactNode;
};

type ErrorBoundaryState = {
  error: Error | null;
};

export default class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Renderer error:', error, info);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="app-shell">
        <section className="workspace" style={{ padding: '32px' }}>
          <div className="panel" style={{ maxWidth: 720 }}>
            <div className="panel-header">
              <h2>Renderer Error</h2>
            </div>
            <div className="panel-body">
              <p className="muted" style={{ marginTop: 0 }}>
                The UI hit an error and stopped rendering. The details below help us pinpoint the fix.
              </p>
              <div className="warning-list" style={{ whiteSpace: 'pre-wrap' }}>
                {error.message}
              </div>
              <button
                type="button"
                className="ghost"
                onClick={() => window.location.reload()}
                style={{ marginTop: 16 }}
              >
                Reload
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }
}
