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
    querySelector: (sel: string) => any;
    getElementById: (id: string) => any;
  },
): { element: FocusableElement | null; description: string } {
  const { slotId, source, action, revert } = target;

  if (source === 'next') {
    if (action === 'buy' && !revert) {
      // Look for the replacement buy button in the next card:
      const nextBtn = doc.querySelector('.next:not(.is-clear) .buy button');
      if (nextBtn) {
        return {
          element: nextBtn,
          description: 'replacement buy button in next card',
        };
      }
      // Final planned ticket bought: next card unmounted! Focus day heading.
      const heading = doc.getElementById('day-h');
      return { element: heading, description: 'day list heading (#day-h)' };
    } else {
      // Revert on error: focus next card's original buy button
      const nextBtn = doc.querySelector('.next .buy button');
      return {
        element: nextBtn,
        description: 'original buy button in next card',
      };
    }
  }

  if (source === 'split') {
    const splitSec = doc.querySelector('section.split');
    if (!splitSec)
      return { element: null, description: 'split section not found' };
    if ((action === 'buy' && !revert) || (action === 'undo' && revert)) {
      const undoBtn =
        splitSec.querySelector('.act button.ghost') ??
        splitSec.querySelector('.status.ok');
      return {
        element: undoBtn,
        description:
          action === 'buy' && !revert
            ? 'replacement undo button in split card'
            : 'original undo button in split card',
      };
    } else {
      const buyBtn =
        splitSec.querySelector('.act button:not(.ghost)') ??
        splitSec.querySelector('.act button');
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
      const undoBtn =
        doc.querySelector('.day__head button') ?? doc.getElementById('day-h');
      return {
        element: undoBtn,
        description:
          action === 'buy' && !revert
            ? 'batch undo button or day heading after bulk buy'
            : 'day heading after failed batch undo',
      };
    } else {
      const buyBtn =
        doc.querySelector('.day__bulk button') ?? doc.getElementById('day-h');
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
    const rowEl = doc.querySelector(`li[data-slot="${slotId}"]`);
    if (rowEl) {
      if ((action === 'buy' && !revert) || (action === 'undo' && revert)) {
        const undoBtn =
          rowEl.querySelector('.dayrow__act button') ??
          rowEl.querySelector('.dayrow__act .status') ??
          rowEl;
        return {
          element: undoBtn,
          description:
            action === 'buy' && !revert
              ? 'replacement undo button in day row'
              : 'original undo button in day row',
        };
      } else {
        const buyBtn = rowEl.querySelector('.dayrow__act button') ?? rowEl;
        return {
          element: buyBtn,
          description:
            action === 'undo' && !revert
              ? 'replacement buy button in day row'
              : 'original buy button in day row',
        };
      }
    } else {
      const heading = doc.getElementById('day-h');
      return { element: heading, description: 'day list heading fallback' };
    }
  }

  if (source === 'claim') {
    if (revert) {
      const claimBtn =
        doc.querySelector('.claim__item button') ??
        doc.getElementById('claim-h') ??
        doc.getElementById('day-h');
      return { element: claimBtn, description: 'original claim button' };
    }
    const nextBtn = doc.querySelector('.claim__item button');
    if (nextBtn) {
      return { element: nextBtn, description: 'next claim button' };
    }
    const claimHeading =
      doc.getElementById('claim-h') ?? doc.querySelector('#claim-h');
    if (claimHeading) {
      return {
        element: claimHeading,
        description: 'claim section heading (#claim-h)',
      };
    }
    const heading = doc.getElementById('day-h') ?? doc.querySelector('#day-h');
    return { element: heading, description: 'day list heading (#day-h)' };
  }

  return { element: null, description: 'unknown target' };
}
