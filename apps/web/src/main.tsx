import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/b612-mono/400.css';
import '@fontsource/b612-mono/700.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';

import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
// Loaded with the entry, not on demand: every page needs it, and a separate request delayed first paint.
import { App } from './App';
import { ThemeProvider } from './lib/theme';
import { AppLoading } from './ui/Feedback';

class RootErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    window.dispatchEvent(new Event('ratecap:ready'));
    console.error('Ratecap could not render this page:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="crash">
        <div className="crash__panel">
          <h1>This page stopped working</h1>
          <p>Something in the page failed to load. Reloading usually fixes it. If it keeps happening, the message below helps us find the cause.</p>
          <pre>{this.state.error.message}</pre>
          <button className="btn btn--primary" type="button" onClick={() => window.location.reload()}>
            Reload the page
          </button>
        </div>
      </main>
    );
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <ThemeProvider>
        <React.Suspense fallback={<AppLoading />}>
          <App />
        </React.Suspense>
      </ThemeProvider>
    </RootErrorBoundary>
  </React.StrictMode>,
);
