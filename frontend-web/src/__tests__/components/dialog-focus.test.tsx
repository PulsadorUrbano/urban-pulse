import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { IncidentGallery } from '../../components/incident-gallery';
import { LogoutModal } from '../../components/logout-modal';
import { TechnicalConsole } from '../../components/technical-console';
import { DetalleAuditoria } from '../../components/detalle-auditoria';
import type { useAuth } from '../../hooks/use-auth';
import type { UseDialogDismissOptions } from '../../hooks/use-dialog-dismiss';
import type { CreatedIncidentImage } from '../../types/incident';
import { createHookHarness } from '../hooks/hook-harness';

const mocks = vi.hoisted(() => ({
  useState: vi.fn(),
  useEffect: vi.fn(),
  useRef: vi.fn(),
  useDialogDismiss: vi.fn(),
}));

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useState: mocks.useState,
  useEffect: mocks.useEffect,
  useRef: mocks.useRef,
}));

vi.mock('../../hooks/use-dialog-dismiss', () => ({
  useDialogDismiss: mocks.useDialogDismiss,
}));
vi.mock('../../hooks/use-detalle-auditoria', () => ({
  useDetalleAuditoria: () => ({ resultado: null, reintentar: () => {} }),
}));

type AnyProps = Record<string, unknown>;

function findElement(
  node: ReactNode,
  predicate: (element: ReactElement<AnyProps>) => boolean,
): ReactElement<AnyProps> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findElement(child, predicate);
      if (match) return match;
    }
    return null;
  }
  if (!isValidElement<AnyProps>(node)) return null;
  if (predicate(node)) return node;
  return findElement(node.props.children as ReactNode, predicate);
}

let harness: ReturnType<typeof createHookHarness>;

beforeEach(() => {
  vi.clearAllMocks();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.useRef.mockImplementation((initial: unknown) => harness.useMemo(() => ({ current: initial }), []));
});

afterEach(() => {
  harness.unmount();
});

it('el detalle de auditoría vincula foco inicial y trampa al modal y devuelve el cierre a Escape', () => {
  const cerrar = vi.fn();
  const tree = harness.render(() => DetalleAuditoria({ token: 'jwt', evento: 'evento', alCerrar: cerrar, invalidarAcceso: vi.fn() }));
  const [, callback, opciones] = mocks.useDialogDismiss.mock.calls[0];
  const dialogo = findElement(tree, (elemento) => elemento.props.role === 'dialog');
  const boton = findElement(tree, (elemento) => elemento.type === 'button' && elemento.props.children === 'Cerrar detalle');
  expect(dialogo?.props.ref).toBe(opciones.containerRef);
  expect(dialogo?.props['aria-modal']).toBe('true');
  expect(boton?.props.ref).toBe(opciones.initialFocusRef);
  callback(); expect(cerrar).toHaveBeenCalledOnce();
});

it('LogoutModal vincula containerRef al diálogo y initialFocusRef al botón de cancelar', () => {
  const onCancel = vi.fn();
  const tree = harness.render(() => LogoutModal({ onCancel, onConfirm: vi.fn() }));

  expect(mocks.useDialogDismiss).toHaveBeenCalledTimes(1);
  const [isOpen, onClose, options] = mocks.useDialogDismiss.mock.calls[0] as [
    boolean,
    () => void,
    UseDialogDismissOptions,
  ];
  expect(isOpen).toBe(true);
  expect(onClose).toBe(onCancel);

  const dialog = findElement(tree, (el) => el.props.role === 'dialog');
  expect(dialog).not.toBeNull();
  expect(dialog?.props['aria-modal']).toBe('true');
  expect(dialog?.props.tabIndex).toBe(-1);
  expect(dialog?.props.ref).toBe(options.containerRef);

  const cancelButton = findElement(
    tree,
    (el) => el.type === 'button' && el.props.children === 'Permanecer en la sesión',
  );
  expect(cancelButton).not.toBeNull();
  expect(cancelButton?.props.ref).toBe(options.initialFocusRef);

  // Cerrar mediante el callback registrado por Escape ejecuta onCancel.
  onClose();
  expect(onCancel).toHaveBeenCalledTimes(1);
});

it('TechnicalConsole vincula containerRef al diálogo y initialFocusRef al botón de cerrar', () => {
  const onClose = vi.fn();
  const auth = {
    token: null,
    session: null,
    user: null,
    isAuthenticated: false,
    loading: false,
    validatingToken: false,
    error: null,
    notice: null,
    validationResult: null,
    login: vi.fn(),
    logout: vi.fn(),
    validateTokenWithBackend: vi.fn(),
    resetError: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>;

  const tree = harness.render(() => TechnicalConsole({ auth, onClose }));

  expect(mocks.useDialogDismiss).toHaveBeenCalledTimes(1);
  const [isOpen, dismissCallback, options] = mocks.useDialogDismiss.mock.calls[0] as [
    boolean,
    () => void,
    UseDialogDismissOptions,
  ];
  expect(isOpen).toBe(true);
  expect(dismissCallback).toBe(onClose);

  const dialog = findElement(tree, (el) => el.props.role === 'dialog');
  expect(dialog).not.toBeNull();
  expect(dialog?.props['aria-modal']).toBe('true');
  expect(dialog?.props.tabIndex).toBe(-1);
  expect(dialog?.props.ref).toBe(options.containerRef);

  const closeButton = findElement(
    tree,
    (el) => el.type === 'button' && el.props['aria-label'] === 'Cerrar consola',
  );
  expect(closeButton).not.toBeNull();
  expect(closeButton?.props.ref).toBe(options.initialFocusRef);

  dismissCallback();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('IncidentGallery activa la gestión de foco y cierre por Escape solo cuando el lightbox está abierto', () => {
  const images: CreatedIncidentImage[] = [
    { id: 'img-1', url: '/uploads/evidencia.jpg', mimeType: 'image/jpeg', createdAt: '2026-12-03T10:00:00.000Z' },
  ];

  const closedTree = harness.render(() => IncidentGallery({ title: 'Farola rota', images }));
  expect(mocks.useDialogDismiss.mock.calls[0][0]).toBe(false);
  expect(findElement(closedTree, (el) => el.props.role === 'dialog')).toBeNull();

  const zoomButton = findElement(
    closedTree,
    (el) => el.type === 'button' && Array.isArray(el.props.children),
  );
  expect(zoomButton).not.toBeNull();
  (zoomButton?.props.onClick as () => void)();

  const openTree = harness.render(() => IncidentGallery({ title: 'Farola rota', images }));
  const [isOpen, dismissCallback, options] = mocks.useDialogDismiss.mock.calls.at(-1) as [
    boolean,
    () => void,
    UseDialogDismissOptions,
  ];
  expect(isOpen).toBe(true);

  const dialog = findElement(openTree, (el) => el.props.role === 'dialog');
  expect(dialog).not.toBeNull();
  expect(dialog?.props['aria-modal']).toBe('true');
  expect(dialog?.props.tabIndex).toBe(-1);
  expect(dialog?.props.ref).toBe(options.containerRef);

  const closeButton = findElement(
    openTree,
    (el) => el.type === 'button' && el.props['aria-label'] === 'Cerrar vista ampliada',
  );
  expect(closeButton).not.toBeNull();
  expect(closeButton?.props.ref).toBe(options.initialFocusRef);

  // Cerrar desde el callback de Escape desactiva el lightbox en el siguiente render.
  dismissCallback();
  const reopenedClosedTree = harness.render(() => IncidentGallery({ title: 'Farola rota', images }));
  expect(mocks.useDialogDismiss.mock.calls.at(-1)?.[0]).toBe(false);
  expect(findElement(reopenedClosedTree, (el) => el.props.role === 'dialog')).toBeNull();
});
