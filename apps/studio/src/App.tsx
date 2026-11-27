import React, { useEffect, useState } from 'react';
import { PreviewPage } from './pages/PreviewPage.js';
import { StudioPage } from './pages/StudioPage.js';

export const App: React.FC = () => {
  const [view, setView] = useState<'studio' | 'preview'>(() =>
    window.location.hash.startsWith('#/preview') ? 'preview' : 'studio',
  );

  useEffect(() => {
    const sync = () => {
      setView(window.location.hash.startsWith('#/preview') ? 'preview' : 'studio');
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  if (view === 'preview') {
    return (
      <PreviewPage
        onBackToStudio={() => {
          window.location.hash = '';
          setView('studio');
        }}
      />
    );
  }

  return (
    <StudioPage
      onOpenPreview={() => {
        window.location.hash = '#/preview';
        setView('preview');
      }}
    />
  );
};
