import { useEffect, useRef, type RefObject } from 'react';

export interface UseDialogDismissOptions {
  containerRef?: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function isFocusableCandidate(value: unknown): value is HTMLElement {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'focus') === 'function';
}

function isElementDisabledOrHidden(element: HTMLElement): boolean {
  if (typeof element.hasAttribute === 'function' && element.hasAttribute('hidden')) return true;
  if (typeof element.getAttribute === 'function' && element.getAttribute('aria-hidden') === 'true') return true;
  return Boolean(Reflect.get(element, 'disabled'));
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  if (typeof container.querySelectorAll !== 'function') return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => isFocusableCandidate(element) && !isElementDisabledOrHidden(element),
  );
}

function isElementInsideContainer(
  container: HTMLElement,
  target: Element | null,
  focusables: readonly HTMLElement[],
): boolean {
  if (!target) return false;
  if (target === container) return true;
  if (typeof container.contains === 'function') return container.contains(target);
  return focusables.some((element) => element === target);
}

// Gestiona el cierre por Escape, el bloqueo de scroll y el ciclo de foco (entrada, trampa Tab y retorno) de un diálogo modal.
export function useDialogDismiss(
  isOpen: boolean,
  onClose: () => void,
  options?: UseDialogDismissOptions,
): void {
  const onCloseRef = useRef(onClose);
  const containerRef = options?.containerRef;
  const initialFocusRef = options?.initialFocusRef;
  const focusRefs = useRef<UseDialogDismissOptions>({ containerRef, initialFocusRef });

  useEffect(() => {
    onCloseRef.current = onClose;
    focusRefs.current = { containerRef, initialFocusRef };
  }, [onClose, containerRef, initialFocusRef]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;

    const previousOverflow = document.body.style.overflow;
    const previousFocused = isFocusableCandidate(document.activeElement) ? document.activeElement : null;
    document.body.style.overflow = 'hidden';

    const container = focusRefs.current.containerRef?.current ?? null;
    const initialTarget = focusRefs.current.initialFocusRef?.current ?? null;

    if (initialTarget && !isElementDisabledOrHidden(initialTarget)) {
      initialTarget.focus();
    } else if (container) {
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else if (isFocusableCandidate(container)) {
        container.focus();
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const activeContainer = focusRefs.current.containerRef?.current ?? null;
      if (!activeContainer) return;

      const focusables = getFocusableElements(activeContainer);
      if (focusables.length === 0) {
        event.preventDefault();
        if (isFocusableCandidate(activeContainer)) activeContainer.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const isInside = isElementInsideContainer(activeContainer, active, focusables);

      if (!isInside) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey) {
        if (active === first || active === activeContainer) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocused && previousFocused.isConnected !== false) {
        previousFocused.focus();
      }
    };
  }, [isOpen]);
}
