import type { DependencyList } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useDialogDismiss } from '../../hooks/use-dialog-dismiss';
import { createHookHarness } from './hook-harness';

const mocks = vi.hoisted(() => ({
  useEffect: vi.fn(),
  useRef: vi.fn(),
}));

vi.mock('react', () => ({
  useEffect: mocks.useEffect,
  useRef: mocks.useRef,
}));

interface FakeElement {
  id: string;
  disabled?: boolean;
  hidden?: boolean;
  ariaHidden?: string | null;
  isConnected: boolean;
  focus: ReturnType<typeof vi.fn<() => void>>;
  hasAttribute: (name: string) => boolean;
  getAttribute: (name: string) => string | null;
}

interface FakeContainer extends FakeElement {
  childrenList: FakeElement[];
  querySelectorAll: ReturnType<typeof vi.fn<() => FakeElement[]>>;
  contains: (target: unknown) => boolean;
}

let harness: ReturnType<typeof createHookHarness>;
let keydownListeners: ((event: KeyboardEvent) => void)[];
let activeElement: FakeElement | null;
let bodyStyle: { overflow: string };

function createFakeElement(
  id: string,
  options: { disabled?: boolean; hidden?: boolean; ariaHidden?: string; isConnected?: boolean } = {},
): FakeElement {
  const element: FakeElement = {
    id,
    disabled: options.disabled ?? false,
    hidden: options.hidden ?? false,
    ariaHidden: options.ariaHidden ?? null,
    isConnected: options.isConnected ?? true,
    focus: vi.fn<() => void>(() => {
      activeElement = element;
    }),
    hasAttribute: (name: string) => name === 'hidden' && Boolean(element.hidden),
    getAttribute: (name: string) => (name === 'aria-hidden' ? element.ariaHidden ?? null : null),
  };
  return element;
}

function createFakeContainer(children: FakeElement[]): FakeContainer {
  const base = createFakeElement('dialog');
  return {
    ...base,
    childrenList: children,
    querySelectorAll: vi.fn<() => FakeElement[]>(() => children),
    contains: (target: unknown) => target === base || children.includes(target as FakeElement),
  };
}

function createKeyboardEvent(key: string, shiftKey = false) {
  const preventDefault = vi.fn();
  const event = { key, shiftKey, preventDefault } as unknown as KeyboardEvent;
  return { event, preventDefault };
}

function dispatchKeyDown(key: string, shiftKey = false) {
  const { event, preventDefault } = createKeyboardEvent(key, shiftKey);
  [...keydownListeners].forEach((listener) => listener(event));
  return { event, preventDefault };
}

function setupDocument(initialOverflow = 'auto', initialActive: FakeElement | null = null) {
  keydownListeners = [];
  activeElement = initialActive;
  bodyStyle = { overflow: initialOverflow };

  vi.stubGlobal('document', {
    get activeElement() {
      return activeElement;
    },
    body: { style: bodyStyle },
    addEventListener: vi.fn((type: string, listener: (event: KeyboardEvent) => void) => {
      if (type === 'keydown') keydownListeners.push(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: (event: KeyboardEvent) => void) => {
      if (type === 'keydown') {
        keydownListeners = keydownListeners.filter((item) => item !== listener);
      }
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  harness = createHookHarness();
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.useRef.mockImplementation((initial: unknown) => harness.useMemo(() => ({ current: initial }), []));
});

afterEach(() => {
  harness.unmount();
  vi.unstubAllGlobals();
});

it('mueve el foco al elemento inicial indicado, bloquea el scroll y devuelve el foco al cerrar', () => {
  const trigger = createFakeElement('trigger');
  const firstBtn = createFakeElement('first');
  const cancelBtn = createFakeElement('cancel');
  const container = createFakeContainer([firstBtn, cancelBtn]);
  setupDocument('scroll', trigger);

  const onClose = vi.fn();
  const containerRef = { current: container as unknown as HTMLElement };
  const initialFocusRef = { current: cancelBtn as unknown as HTMLElement };

  harness.render(() => useDialogDismiss(true, onClose, { containerRef, initialFocusRef }));

  expect(bodyStyle.overflow).toBe('hidden');
  expect(cancelBtn.focus).toHaveBeenCalledTimes(1);
  expect(activeElement).toBe(cancelBtn);

  // Re-render con isOpen = true no debe robar el foco si el usuario se movió a otro botón.
  firstBtn.focus();
  harness.render(() => useDialogDismiss(true, onClose, { containerRef, initialFocusRef }));
  expect(activeElement).toBe(firstBtn);
  expect(cancelBtn.focus).toHaveBeenCalledTimes(1);

  // Al cerrar restaura overflow y devuelve el foco al disparador original.
  harness.render(() => useDialogDismiss(false, onClose, { containerRef, initialFocusRef }));
  expect(bodyStyle.overflow).toBe('scroll');
  expect(trigger.focus).toHaveBeenCalledTimes(1);
  expect(activeElement).toBe(trigger);
});

it('enfoca el primer elemento focusable habilitado o el contenedor cuando no hay foco inicial', () => {
  const trigger = createFakeElement('trigger');
  const disabledBtn = createFakeElement('disabled', { disabled: true });
  const hiddenBtn = createFakeElement('hidden', { hidden: true });
  const validBtn = createFakeElement('valid');
  const container = createFakeContainer([disabledBtn, hiddenBtn, validBtn]);
  setupDocument('', trigger);

  const containerRef = { current: container as unknown as HTMLElement };
  harness.render(() => useDialogDismiss(true, vi.fn(), { containerRef }));

  expect(validBtn.focus).toHaveBeenCalledTimes(1);
  expect(disabledBtn.focus).not.toHaveBeenCalled();
  expect(hiddenBtn.focus).not.toHaveBeenCalled();

  harness.unmount();
  expect(trigger.focus).toHaveBeenCalledTimes(1);
});

it('enfoca el contenedor si el diálogo no tiene controles focusables y atrapa Tab en él', () => {
  const emptyContainer = createFakeContainer([]);
  setupDocument('', null);
  const containerRef = { current: emptyContainer as unknown as HTMLElement };

  harness.render(() => useDialogDismiss(true, vi.fn(), { containerRef }));
  expect(emptyContainer.focus).toHaveBeenCalledTimes(1);

  const { preventDefault } = dispatchKeyDown('Tab');
  expect(preventDefault).toHaveBeenCalledTimes(1);
  expect(emptyContainer.focus).toHaveBeenCalledTimes(2);
});

it('atrapa Tab y Shift+Tab dentro del diálogo sin salir al fondo y permite navegar entre botones intermedios', () => {
  const outside = createFakeElement('outside');
  const first = createFakeElement('first');
  const middle = createFakeElement('middle');
  const last = createFakeElement('last');
  const container = createFakeContainer([first, middle, last]);
  setupDocument('', outside);

  const containerRef = { current: container as unknown as HTMLElement };
  harness.render(() => useDialogDismiss(true, vi.fn(), { containerRef }));
  expect(activeElement).toBe(first);

  // Shift+Tab desde el primero salta al último.
  const shiftFromFirst = dispatchKeyDown('Tab', true);
  expect(shiftFromFirst.preventDefault).toHaveBeenCalledTimes(1);
  expect(activeElement).toBe(last);

  // Tab desde el último vuelve al primero.
  const tabFromLast = dispatchKeyDown('Tab', false);
  expect(tabFromLast.preventDefault).toHaveBeenCalledTimes(1);
  expect(activeElement).toBe(first);

  // Tab en un control intermedio deja actuar al navegador.
  middle.focus();
  const tabFromMiddle = dispatchKeyDown('Tab', false);
  expect(tabFromMiddle.preventDefault).not.toHaveBeenCalled();
  expect(activeElement).toBe(middle);

  // Si el foco se escapa fuera del contenedor, Tab lo devuelve al primero y Shift+Tab al último.
  outside.focus();
  const recoverForward = dispatchKeyDown('Tab', false);
  expect(recoverForward.preventDefault).toHaveBeenCalledTimes(1);
  expect(activeElement).toBe(first);

  outside.focus();
  const recoverBackward = dispatchKeyDown('Tab', true);
  expect(recoverBackward.preventDefault).toHaveBeenCalledTimes(1);
  expect(activeElement).toBe(last);
});

it('cierra el diálogo al pulsar Escape y no restaura el foco si el disparador fue desmontado', () => {
  const trigger = createFakeElement('trigger');
  const onlyButton = createFakeElement('only');
  const container = createFakeContainer([onlyButton]);
  setupDocument('', trigger);

  const onClose = vi.fn();
  const containerRef = { current: container as unknown as HTMLElement };
  harness.render(() => useDialogDismiss(true, onClose, { containerRef }));

  // Con un único control, Tab y Shift+Tab mantienen el foco en él.
  const tabSingle = dispatchKeyDown('Tab', false);
  expect(tabSingle.preventDefault).toHaveBeenCalledTimes(1);
  expect(activeElement).toBe(onlyButton);

  const escapeResult = dispatchKeyDown('Escape');
  expect(escapeResult.preventDefault).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);

  // Si el elemento disparador ya no está conectado al DOM al desmontar, no intenta enfocarlo.
  trigger.isConnected = false;
  harness.unmount();
  expect(trigger.focus).not.toHaveBeenCalled();
});

it('mantiene la dependencia exacta en isOpen cuando cambia el callback onClose', () => {
  const trigger = createFakeElement('trigger');
  const cancelBtn = createFakeElement('cancel');
  const container = createFakeContainer([cancelBtn]);
  setupDocument('', trigger);

  const firstClose = vi.fn();
  const secondClose = vi.fn();
  const containerRef = { current: container as unknown as HTMLElement };

  const syncCalls: DependencyList[] = [];
  mocks.useEffect.mockImplementation((callback: () => void, deps?: DependencyList) => {
    if (deps) syncCalls.push(deps);
    harness.useEffect(callback, deps);
  });

  harness.render(() => useDialogDismiss(true, firstClose, { containerRef }));
  harness.render(() => useDialogDismiss(true, secondClose, { containerRef }));

  dispatchKeyDown('Escape');
  expect(firstClose).not.toHaveBeenCalled();
  expect(secondClose).toHaveBeenCalledTimes(1);
  expect(cancelBtn.focus).toHaveBeenCalledTimes(1);
  expect(syncCalls.some((deps) => deps.length === 1 && deps[0] === true)).toBe(true);
});
