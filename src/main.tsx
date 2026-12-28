import {Component, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (import.meta.env.PROD) {
  void import('virtual:pwa-register')
    .then(({registerSW}) => {
      registerSW({immediate: true});
    })
    .catch(() => {});
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations?.()
    .then((registrations) => {
      for (const reg of registrations) {
        const scriptUrl =
          reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || '';
        if (scriptUrl.includes('dev-sw.js') || scriptUrl.includes('sw.js')) {
          void reg.unregister();
        }
      }
    })
    .catch(() => {});
}

class RootErrorBoundary extends Component<
  {children: ReactNode},
  {hasError: boolean; message: string}
> {
  constructor(props: {children: ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error) {
    return {hasError: true, message: error?.message || 'Beklenmeyen bir hata oluştu.'};
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-6 bg-[#0D0A09] text-[#EFE2C6]">
          <div className="max-w-md w-full rounded-2xl border border-[#D4AF37]/35 bg-[#1B100B] p-6 space-y-4 text-center shadow-2xl">
            <h1 className="font-magic text-lg font-bold text-[#F3DFB1]">
              Büyülü Kütüphane Yenileniyor
            </h1>
            <p className="font-lore text-sm text-[#C4AE8B]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#170F0B] font-magic text-xs font-bold cursor-pointer"
            >
              Sayfayı Yenile
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>,
);
