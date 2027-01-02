import { lazy } from 'react';

// Leaflet, el dashboard y las sugerencias solo se descargan al abrir su vista.
export const IncidentListView = lazy(() => import('./incident-list-view').then((module) => ({ default: module.IncidentListView })));
export const DashboardAuditoria = lazy(() => import('./dashboard-auditoria').then((module) => ({ default: module.DashboardAuditoria })));
export const DuplicatesView = lazy(() => import('./duplicates-view').then((module) => ({ default: module.DuplicatesView })));
