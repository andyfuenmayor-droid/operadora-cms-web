import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in component:', error, errorInfo);
  }

  public handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[400px] flex items-center justify-center p-6">
          <div className="bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-8 max-w-lg w-full text-center shadow-sm space-y-4">
            <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-zinc-50">Error al cargar el módulo</h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {this.state.error?.message || 'Ha ocurrido un problema al renderizar esta vista.'}
            </p>
            <button
              onClick={this.handleReset}
              className="px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-xs inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
              Recargar Vista
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
