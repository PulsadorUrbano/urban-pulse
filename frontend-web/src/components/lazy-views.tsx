import { lazy } from 'react';

// Leaflet y el dashboard solo se descargan al abrir su vista.
export const IncidentListView = lazy(() => import('./incident-list-view').then((module) => ({ default: module.IncidentListView })));
export const DashboardAuditoria = lazy(() => import('./dashboard-auditoria').then((module) => ({ default: module.DashboardAuditoria })));
