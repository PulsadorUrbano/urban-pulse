import { StrictMode, createElement } from 'react';
import { createRoot } from 'react-dom/client';

import '../index.css';

// Entrada independiente de desarrollo; no forma parte del panel ni del build de producción.
if (import.meta.env.DEV) {
  void import('../mocks/incident-map-preview').then(({ IncidentMapPreview }) => {
    const root = document.getElementById('root');
    if (!root) throw new Error('No se encontró el contenedor de la vista de desarrollo.');
    createRoot(root).render(createElement(StrictMode, null, createElement(IncidentMapPreview)));
  });
}
