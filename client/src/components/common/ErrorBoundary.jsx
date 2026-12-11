import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F5] px-4 text-center">
          <div className="max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
            <h1 className="font-display text-xl font-semibold text-stone-900">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-stone-600">
              An unexpected error occurred. Please reload the page to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-xl bg-[#3E2723] px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-950"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
