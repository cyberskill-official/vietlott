// Focus restoration target calculation and focus management for ticket mutations (WCAG 2.4.3).
export type FocusSource = 'next' | 'row' | 'split' | 'day-bulk' | 'claim';
export type FocusActionType = 'buy' | 'undo' | 'claim';

export interface FocusTarget {
  slotId: string;
  source: FocusSource;
  action: FocusActionType;
  revert?: boolean;
}

export interface FocusableElement {
  focus: () => void;
  hasAttribute?: (name: string) => boolean;
  setAttribute?: (name: string, value: string) => void;
  tagName?: string;
}

export function focusElement(el: FocusableElement | null | undefined): boolean {
  if (!el) return false;
  if (el.hasAttribute && el.setAttribute && el.tagName) {
    if (
      !el.hasAttribute('tabindex') &&
      el.tagName !== 'BUTTON' &&
      el.tagName !== 'A' &&
      el.tagName !== 'INPUT'
    ) {
      el.setAttribute('tabindex', '-1');
    }
  }
  el.focus();
  return true;
}

export function resolveFocusTarget(
  target: FocusTarget,
  doc: {
    querySelector: (sel: string) => unknown;
    getElementById: (id: string) => unknown;
  },
): { element: FocusableElement | null; description: string } {
  const { slotId, source, action, revert } = target;
  const q = (sel: string) => doc.querySelector(sel) as FocusableElement | null;
  const byId = (id: string) =>
    doc.getElementById(id) as FocusableElement | null;

  if (source === 'next') {
    if (action === 'buy' && !revert) {
      // Look for the replacement buy button in the next card:
      const nextBtn = q('.next:not(.is-clear) .buy button');
      if (nextBtn) {
        return {
          element: nextBtn,
          description: 'replacement buy button in next card',
        };
      }
      // Final planned ticket bought: next card unmounted! Focus day heading.
      const heading = byId('day-h');
      return { element: heading, description: 'day list heading (#day-h)' };
    } else {
      // Revert on error: focus next card's original buy button
      const nextBtn = q('.next .buy button');
      return {
        element: nextBtn,
        description: 'original buy button in next card',
      };
    }
  }

  if (source === 'split') {
    const splitSec = doc.querySelector('section.split') as {
      querySelector?: (sel: string) => unknown;
    } | null;
    if (!splitSec)
      return { element: null, description: 'split section not found' };
    if ((action === 'buy' && !revert) || (action === 'undo' && revert)) {
      const undoBtn = (splitSec.querySelector?.('.act button.ghost') ??
        splitSec.querySelector?.('.status.ok') ??
        null) as FocusableElement | null;
      return {
        element: undoBtn,
        description:
          action === 'buy' && !revert
            ? 'replacement undo button in split card'
            : 'original undo button in split card',
      };
    } else {
      const buyBtn = (splitSec.querySelector?.('.act button:not(.ghost)') ??
        splitSec.querySelector?.('.act button') ??
        null) as FocusableElement | null;
      return {
        element: buyBtn,
        description:
          action === 'undo' && !revert
            ? 'replacement buy button in split card'
            : 'original buy button in split card',
      };
    }
  }

  if (source === 'day-bulk') {
    if ((action === 'buy' && !revert) || (action === 'undo' && revert)) {
      const undoBtn = q('.day__head button') ?? byId('day-h');
      return {
        element: undoBtn,
        description:
          action === 'buy' && !revert
            ? 'batch undo button or day heading after bulk buy'
            : 'day heading after failed batch undo',
      };
    } else {
      const buyBtn = q('.day__bulk button') ?? byId('day-h');
      return {
        element: buyBtn,
        description:
          action === 'undo' && !revert
            ? 'bulk buy button or day heading after batch undo'
            : 'day heading after failed bulk buy',
      };
    }
  }

  if (source === 'row') {
    const rowEl = doc.querySelector(`li[data-slot="${slotId}"]`) as
      | (FocusableElement & { querySelector?: (sel: string) => unknown })
      | null;
    if (rowEl) {
      if ((action === 'buy' && !revert) || (action === 'undo' && revert)) {
        const undoBtn = (rowEl.querySelector?.('.dayrow__act button') ??
          rowEl.querySelector?.('.dayrow__act .status') ??
          rowEl) as FocusableElement;
        return {
          element: undoBtn,
          description:
            action === 'buy' && !revert
              ? 'replacement undo button in day row'
              : 'original undo button in day row',
        };
      } else {
        const buyBtn = (rowEl.querySelector?.('.dayrow__act button') ??
          rowEl) as FocusableElement;
        return {
          element: buyBtn,
          description:
            action === 'undo' && !revert
              ? 'replacement buy button in day row'
              : 'original buy button in day row',
        };
      }
    } else {
      const heading = byId('day-h');
      return { element: heading, description: 'day list heading fallback' };
    }
  }

  if (source === 'claim') {
    if (revert) {
      const claimBtn =
        q('.claim__item button') ?? byId('claim-h') ?? byId('day-h');
      return { element: claimBtn, description: 'original claim button' };
    }
    const nextBtn = q('.claim__item button');
    if (nextBtn) {
      return { element: nextBtn, description: 'next claim button' };
    }
    const claimHeading = byId('claim-h') ?? q('#claim-h');
    if (claimHeading) {
      return {
        element: claimHeading,
        description: 'claim section heading (#claim-h)',
      };
    }
    const heading = byId('day-h') ?? q('#day-h');
    return { element: heading, description: 'day list heading (#day-h)' };
  }

  return { element: null, description: 'unknown target' };
}
