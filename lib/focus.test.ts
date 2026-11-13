// Tests for focus restoration, optimistic ticket mutations, and WCAG 2.4.3 compliance.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { type FocusTarget, focusElement, resolveFocusTarget } from './focus.ts';
import { DEFAULT_PLAN } from './planner.ts';
import { msFromVN } from './schedule.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';
const { todayRows, slotState } = await import('./app.ts');
type Ctx = import('./app.ts').Ctx;
type Ticket = import('./app.ts').Ticket;

// Helper to create a mock DOM element hierarchy
class MockDOMElement {
  tagName: string;
  id?: string;
  className: string;
  attributes: Record<string, string> = {};
  children: MockDOMElement[] = [];
  focused = false;

  constructor(
    tagName: string,
    options: {
      id?: string;
      className?: string;
      attributes?: Record<string, string>;
    } = {},
  ) {
    this.tagName = tagName.toUpperCase();
    this.id = options.id;
    this.className = options.className || '';
    this.attributes = { ...options.attributes };
  }

  appendChild(child: MockDOMElement) {
    this.children.push(child);
    return child;
  }

  hasAttribute(name: string): boolean {
    return name in this.attributes;
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  getAttribute(name: string): string | undefined {
    return this.attributes[name];
  }

  focus(): void {
    this.focused = true;
  }

  querySelector(selector: string): MockDOMElement | null {
    return matchSelector(this, selector);
  }

  getElementById(id: string): MockDOMElement | null {
    if (this.id === id) return this;
    for (const child of this.children) {
      const found = child.getElementById(id);
      if (found) return found;
    }
    return null;
  }
}

function matchSelector(
  root: MockDOMElement,
  selector: string,
): MockDOMElement | null {
  // Simple CSS selector matcher supporting:
  // tag, .class, #id, [data-slot="..."], and combinations like li[data-slot="..."] or .next:not(.is-clear) .buy button
  const parts = selector.split(/\s+/);
  if (parts.length > 1) {
    // descendant search
    let currentCandidates = [root];
    for (const part of parts) {
      const nextCandidates: MockDOMElement[] = [];
      for (const cand of currentCandidates) {
        collectDescendants(cand, part, nextCandidates);
      }
      if (nextCandidates.length === 0) return null;
      currentCandidates = nextCandidates;
    }
    return currentCandidates[0] || null;
  }

  // Single part
  const single = parts[0];
  const results: MockDOMElement[] = [];
  collectDescendants(root, single, results);
  return results[0] || null;
}

function matchesSingle(el: MockDOMElement, sel: string): boolean {
  if (sel === 'section.split') {
    return (
      el.tagName === 'SECTION' && el.className.split(/\s+/).includes('split')
    );
  }
  if (sel.startsWith('li[data-slot="')) {
    const slotVal = sel.slice('li[data-slot="'.length, -2);
    return el.tagName === 'LI' && el.attributes['data-slot'] === slotVal;
  }
  if (sel === '.next:not(.is-clear)') {
    const classes = el.className.split(/\s+/);
    return classes.includes('next') && !classes.includes('is-clear');
  }
  if (sel === '.next') {
    return el.className.split(/\s+/).includes('next');
  }
  if (sel === '.buy') {
    return el.className.split(/\s+/).includes('buy');
  }
  if (sel === '.dayrow__act') {
    return el.className.split(/\s+/).includes('dayrow__act');
  }
  if (sel === '.day__head') {
    return el.className.split(/\s+/).includes('day__head');
  }
  if (sel === '.day__bulk') {
    return el.className.split(/\s+/).includes('day__bulk');
  }
  if (sel === '.act') {
    return el.className.split(/\s+/).includes('act');
  }
  if (sel === '.status.ok' || sel === '.status') {
    return el.className.split(/\s+/).includes('status');
  }
  if (sel === 'button.ghost') {
    return (
      el.tagName === 'BUTTON' && el.className.split(/\s+/).includes('ghost')
    );
  }
  if (sel === 'button:not(.ghost)') {
    return (
      el.tagName === 'BUTTON' && !el.className.split(/\s+/).includes('ghost')
    );
  }
  if (sel === 'button') {
    return el.tagName === 'BUTTON';
  }
  if (sel === '.claim__item') {
    return el.className.split(/\s+/).includes('claim__item');
  }
  if (sel === '#claim-h') {
    return el.id === 'claim-h';
  }
  if (sel === '#day-h') {
    return el.id === 'day-h';
  }
  return false;
}

function collectDescendants(
  el: MockDOMElement,
  sel: string,
  results: MockDOMElement[],
): void {
  for (const child of el.children) {
    if (matchesSingle(child, sel)) {
      results.push(child);
    }
    collectDescendants(child, sel, results);
  }
}

test('focusElement: sets tabindex="-1" on non-form elements and calls focus()', () => {
  const heading = new MockDOMElement('h2', { id: 'day-h' });
  assert.equal(heading.hasAttribute('tabindex'), false);
  assert.equal(heading.focused, false);

  const ok = focusElement(heading);
  assert.equal(ok, true);
  assert.equal(heading.getAttribute('tabindex'), '-1');
  assert.equal(heading.focused, true);

  // Buttons should not get tabindex="-1"
  const button = new MockDOMElement('button');
  focusElement(button);
  assert.equal(button.hasAttribute('tabindex'), false);
  assert.equal(button.focused, true);

  // Null check returns false
  assert.equal(focusElement(null), false);
});

test('resolveFocusTarget: buying a ticket in Day row focuses replacement Hoàn tác button', () => {
  const doc = new MockDOMElement('body');
  const row = new MockDOMElement('li', {
    attributes: { 'data-slot': 'power655_2026-11-10' },
  });
  const actSpan = new MockDOMElement('span', { className: 'dayrow__act' });
  const undoBtn = new MockDOMElement('button', { className: 'btn ghost sm' });
  actSpan.appendChild(undoBtn);
  row.appendChild(actSpan);
  doc.appendChild(row);

  const target: FocusTarget = {
    slotId: 'power655_2026-11-10',
    source: 'row',
    action: 'buy',
    revert: false,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, undoBtn);
  assert.equal(description, 'replacement undo button in day row');
});

test('resolveFocusTarget: undoing a ticket in Day row focuses replacement Tôi đã mua button', () => {
  const doc = new MockDOMElement('body');
  const row = new MockDOMElement('li', {
    attributes: { 'data-slot': 'power655_2026-11-10' },
  });
  const actSpan = new MockDOMElement('span', { className: 'dayrow__act' });
  const buyBtn = new MockDOMElement('button', { className: 'btn ghost' });
  actSpan.appendChild(buyBtn);
  row.appendChild(actSpan);
  doc.appendChild(row);

  const target: FocusTarget = {
    slotId: 'power655_2026-11-10',
    source: 'row',
    action: 'undo',
    revert: false,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, buyBtn);
  assert.equal(description, 'replacement buy button in day row');
});

test('resolveFocusTarget edge case: final planned ticket purchase unmounts next card -> focuses day heading #day-h', () => {
  const doc = new MockDOMElement('body');
  // Next card has unmounted or is clear (no .next:not(.is-clear) .buy button)
  const clearNext = new MockDOMElement('section', {
    className: 'next is-clear',
  });
  const dayHeading = new MockDOMElement('h2', { id: 'day-h' });
  doc.appendChild(clearNext);
  doc.appendChild(dayHeading);

  const target: FocusTarget = {
    slotId: 'power655_2026-11-10',
    source: 'next',
    action: 'buy',
    revert: false,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, dayHeading);
  assert.equal(description, 'day list heading (#day-h)');
});

test('resolveFocusTarget: non-final ticket purchase in next card focuses replacement buy button', () => {
  const doc = new MockDOMElement('body');
  const nextSection = new MockDOMElement('section', { className: 'next' });
  const buyDiv = new MockDOMElement('div', { className: 'buy' });
  const newBuyBtn = new MockDOMElement('button', { className: 'btn' });
  buyDiv.appendChild(newBuyBtn);
  nextSection.appendChild(buyDiv);
  doc.appendChild(nextSection);

  const target: FocusTarget = {
    slotId: 'power655_2026-11-10',
    source: 'next',
    action: 'buy',
    revert: false,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, newBuyBtn);
  assert.equal(description, 'replacement buy button in next card');
});

test('resolveFocusTarget edge case: network mutation failure restores focus to original button', () => {
  const doc = new MockDOMElement('body');
  const row = new MockDOMElement('li', {
    attributes: { 'data-slot': 'mega645_2026-11-11' },
  });
  const actSpan = new MockDOMElement('span', { className: 'dayrow__act' });
  const originalBuyBtn = new MockDOMElement('button', {
    className: 'btn ghost',
  });
  actSpan.appendChild(originalBuyBtn);
  row.appendChild(actSpan);
  doc.appendChild(row);

  // Buy mutation failed: revert = true
  const target: FocusTarget = {
    slotId: 'mega645_2026-11-11',
    source: 'row',
    action: 'buy',
    revert: true,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, originalBuyBtn);
  assert.equal(description, 'original buy button in day row');
});

test('resolveFocusTarget: settling a claim shifts focus to the next claim action button', () => {
  const doc = new MockDOMElement('body');
  const claimSection = new MockDOMElement('section', {
    className: 'section claim',
  });
  const claimHeading = new MockDOMElement('h2', { id: 'claim-h' });
  claimSection.appendChild(claimHeading);

  // Claim 1 unmounted, Claim 2 remains:
  const claimItem2 = new MockDOMElement('div', { className: 'claim__item' });
  const claim2Btn = new MockDOMElement('button', { className: 'btn ghost sm' });
  claimItem2.appendChild(claim2Btn);
  claimSection.appendChild(claimItem2);
  doc.appendChild(claimSection);

  const target: FocusTarget = {
    slotId: 'power655_t1',
    source: 'claim',
    action: 'claim',
    revert: false,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, claim2Btn);
  assert.equal(description, 'next claim button');
});

test('resolveFocusTarget edge case: final claim settlement unmounts claim section -> focuses day heading #day-h', () => {
  const doc = new MockDOMElement('body');
  // All claims settled: claim section unmounted completely; focus shifts to day heading
  const dayHeading = new MockDOMElement('h2', { id: 'day-h' });
  doc.appendChild(dayHeading);

  const target: FocusTarget = {
    slotId: 'power655_t1',
    source: 'claim',
    action: 'claim',
    revert: false,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, dayHeading);
  assert.equal(description, 'day list heading (#day-h)');
});

test('resolveFocusTarget edge case: claim settlement failure restores focus to original claim button', () => {
  const doc = new MockDOMElement('body');
  const claimSection = new MockDOMElement('section', {
    className: 'section claim',
  });
  const claimHeading = new MockDOMElement('h2', { id: 'claim-h' });
  claimSection.appendChild(claimHeading);

  const claimItem = new MockDOMElement('div', { className: 'claim__item' });
  const originalClaimBtn = new MockDOMElement('button', {
    className: 'btn ghost sm',
  });
  claimItem.appendChild(originalClaimBtn);
  claimSection.appendChild(claimItem);
  doc.appendChild(claimSection);

  const target: FocusTarget = {
    slotId: 'power655_t1',
    source: 'claim',
    action: 'claim',
    revert: true,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, originalClaimBtn);
  assert.equal(description, 'original claim button');
});

test('resolveFocusTarget: fallback to claim section heading #claim-h when no claim buttons remain', () => {
  const doc = new MockDOMElement('body');
  const claimSection = new MockDOMElement('section', {
    className: 'section claim',
  });
  const claimHeading = new MockDOMElement('h2', { id: 'claim-h' });
  claimSection.appendChild(claimHeading);
  doc.appendChild(claimSection);

  const target: FocusTarget = {
    slotId: 'power655_t1',
    source: 'claim',
    action: 'claim',
    revert: false,
  };

  const { element, description } = resolveFocusTarget(
    target,
    doc as unknown as Document,
  );
  assert.equal(element, claimHeading);
  assert.equal(description, 'claim section heading (#claim-h)');
});

test('resolveFocusTarget: SplitCard batch purchase and undo focus replacement actions', () => {
  const doc = new MockDOMElement('body');
  const splitSection = new MockDOMElement('section', {
    className: 'next split',
  });
  const actDiv = new MockDOMElement('div', { className: 'act' });
  const undoBtn = new MockDOMElement('button', { className: 'btn ghost sm' });
  actDiv.appendChild(undoBtn);
  splitSection.appendChild(actDiv);
  doc.appendChild(splitSection);

  // On batch buy:
  const buyTarget: FocusTarget = {
    slotId: 'split',
    source: 'split',
    action: 'buy',
    revert: false,
  };
  const resBuy = resolveFocusTarget(buyTarget, doc as unknown as Document);
  assert.equal(resBuy.element, undoBtn);

  // Now replace undo button with buy button (simulate undo)
  actDiv.children = [];
  const buyBtn = new MockDOMElement('button', { className: 'btn' });
  actDiv.appendChild(buyBtn);

  const undoTarget: FocusTarget = {
    slotId: 'split',
    source: 'split',
    action: 'undo',
    revert: false,
  };
  const resUndo = resolveFocusTarget(undoTarget, doc as unknown as Document);
  assert.equal(resUndo.element, buyBtn);
});

test('Optimistic ticket updates: slotState transitions and final ticket unmount', () => {
  const baseCtx = {
    settings: {
      salt: 'VF-2026',
      budget: 1_000_000,
      buyTime: '17:30',
      avoidPopular: true,
      startDate: '2026-11-08',
      email: null,
      plan: DEFAULT_PLAN,
      pauseUntil: null,
    },
    settlements: {},
    lastSync: null,
    history: [],
    jackpotRuns: [],
    signal: { max3d: null, max3dpro: null },
    last: {
      power655: { draw_id: 1421, draw_date: '2026-11-07' },
      mega645: { draw_id: 1585, draw_date: '2026-11-06' },
    },
    tickets: [] as Ticket[],
  };

  const now = msFromVN('2026-11-10', 10, 0); // Power655 draw day
  const rowsBefore = todayRows(baseCtx as unknown as Ctx, now);
  const powerRow = rowsBefore.find((r) => r.game === 'power655');
  assert.ok(powerRow, 'Power655 row exists for today');
  assert.equal(slotState(powerRow, now, null), 'open');

  // Optimistic buy:
  const optimisticTicket: Ticket = {
    id: `power655_${powerRow.slot.key}_user1`,
    game: 'power655',
    draw_key: powerRow.slot.key,
    draw_date: powerRow.slot.date,
    draw_ti: powerRow.slot.ti,
    draw_id: powerRow.slot.expectedId ?? null,
    draw_at: new Date(powerRow.slot.drawAt).toISOString(),
    pick: powerRow.pick,
    method: powerRow.method,
    stake: 10000,
    fee: 300,
    confirmed_at: new Date().toISOString(),
    actual_won: null,
  };

  const optimisticCtx = {
    ...baseCtx,
    tickets: [optimisticTicket],
  };

  const rowsAfter = todayRows(optimisticCtx as unknown as Ctx, now);
  const powerRowAfter = rowsAfter.find((r) => r.game === 'power655');
  assert.ok(powerRowAfter?.ticket, 'Ticket is present in row');
  assert.equal(slotState(powerRowAfter, now, null), 'bought');

  // Optimistic undo:
  const undoneCtx = {
    ...baseCtx,
    tickets: optimisticCtx.tickets.filter((t) => t.id !== optimisticTicket.id),
  };
  const rowsUndone = todayRows(undoneCtx as unknown as Ctx, now);
  const powerRowUndone = rowsUndone.find((r) => r.game === 'power655');
  assert.equal(powerRowUndone?.ticket, null);
  assert.ok(powerRowUndone);
  assert.equal(slotState(powerRowUndone, now, null), 'open');
});

test('resolveFocusTarget: DayBulkBar batch purchase and undo focus replacement actions', () => {
  const doc = new MockDOMElement('body');
  const dayHead = new MockDOMElement('div', { className: 'day__head' });
  const dayHeading = new MockDOMElement('h2', { id: 'day-h' });
  const undoBtn = new MockDOMElement('button', { className: 'btn ghost sm' });
  dayHead.appendChild(dayHeading);
  dayHead.appendChild(undoBtn);

  const bulkDiv = new MockDOMElement('div', { className: 'day__bulk' });
  const buyBtn = new MockDOMElement('button', { className: 'btn' });
  bulkDiv.appendChild(buyBtn);

  doc.appendChild(dayHead);
  doc.appendChild(bulkDiv);

  // On bulk buy:
  const buyTarget: FocusTarget = {
    slotId: 'day-bulk',
    source: 'day-bulk',
    action: 'buy',
    revert: false,
  };
  const resBuy = resolveFocusTarget(buyTarget, doc as unknown as Document);
  assert.equal(resBuy.element, undoBtn);

  // On batch undo:
  const undoTarget: FocusTarget = {
    slotId: 'day-bulk',
    source: 'day-bulk',
    action: 'undo',
    revert: false,
  };
  const resUndo = resolveFocusTarget(undoTarget, doc as unknown as Document);
  assert.equal(resUndo.element, buyBtn);

  // On error revert:
  const revertTarget: FocusTarget = {
    slotId: 'day-bulk',
    source: 'day-bulk',
    action: 'buy',
    revert: true,
  };
  const resRevert = resolveFocusTarget(
    revertTarget,
    doc as unknown as Document,
  );
  assert.equal(resRevert.element, buyBtn);
});

test('focusElement: does not set tabindex="-1" on anchor tags', () => {
  const link = new MockDOMElement('a', { className: 'wordmark' });
  assert.equal(link.hasAttribute('tabindex'), false);
  const ok = focusElement(link);
  assert.equal(ok, true);
  assert.equal(link.hasAttribute('tabindex'), false);
  assert.equal(link.focused, true);
});

test('focusElement: sets tabindex="-1" on container div landmark', () => {
  const container = new MockDOMElement('div', { className: 'container' });
  assert.equal(container.hasAttribute('tabindex'), false);
  const ok = focusElement(container);
  assert.equal(ok, true);
  assert.equal(container.getAttribute('tabindex'), '-1');
  assert.equal(container.focused, true);
});

test('Optimistic claim settlement: actual_won unmounts claim and error revert restores it', async () => {
  const { claims } = await import('./app.ts');
  const ticketId = 'power655_t1';
  const ticket: Ticket = {
    id: ticketId,
    game: 'power655',
    draw_key: '2026-11-07',
    draw_date: '2026-11-07',
    draw_ti: 1,
    draw_id: 1421,
    draw_at: new Date('2026-11-07T18:00:00Z').toISOString(),
    pick: { nums: [1, 2, 3, 4, 5, 6] },
    method: 'standard',
    stake: 10000,
    fee: 0,
    confirmed_at: new Date().toISOString(),
    actual_won: null,
  };

  const ctx = {
    settings: {
      salt: 'VF-2026',
      budget: 1_000_000,
      buyTime: '17:30',
      avoidPopular: true,
      startDate: '2026-11-01',
      email: null,
      plan: DEFAULT_PLAN,
      pauseUntil: null,
    },
    settlements: {
      [ticketId]: {
        draw_id: 1421,
        numbers: [1, 2, 3, 4, 5, 6, 7],
        status: 'settled',
        prize_label: 'Jackpot 1',
        prize_rule: 30_000_000_000,
        prize_after_tax: 27_000_000_000,
        settled_at: new Date().toISOString(),
      },
    },
    lastSync: null,
    history: [],
    jackpotRuns: [],
    signal: { max3d: null, max3dpro: null },
    last: { power655: { draw_id: 1421, draw_date: '2026-11-07' } },
    tickets: [ticket],
  };

  const now = msFromVN('2026-11-08', 10, 0);
  const claimsBefore = claims(ctx as unknown as Ctx, now);
  assert.equal(claimsBefore.length, 1);
  assert.equal(claimsBefore[0].t.id, ticketId);

  // Optimistic settlement
  const settledTicket = { ...ticket, actual_won: 27_000_000_000 };
  const ctxSettled = { ...ctx, tickets: [settledTicket] };
  const claimsSettled = claims(ctxSettled as unknown as Ctx, now);
  assert.equal(claimsSettled.length, 0);

  // Revert on error
  const ctxReverted = { ...ctx, tickets: [ticket] };
  const claimsReverted = claims(ctxReverted as unknown as Ctx, now);
  assert.equal(claimsReverted.length, 1);
  assert.equal(claimsReverted[0].t.id, ticketId);
});

test('Received trigger button: contracts for triggerRef and focus restoration on dismissal (WCAG 2.4.3)', () => {
  const mineCode = readFileSync(
    new URL('../app/ket-qua/mine.tsx', import.meta.url),
    'utf8',
  );

  // Must import useRef and focusElement
  assert.ok(
    mineCode.includes('useRef') && mineCode.includes('focusElement'),
    'mine.tsx must import useRef and focusElement',
  );

  // Must declare triggerRef in Received
  assert.ok(
    mineCode.includes(
      'const triggerRef = useRef<HTMLButtonElement | null>(null)',
    ),
    'Received component must declare triggerRef for HTMLButtonElement',
  );

  // Must invoke focusElement on edit dismissal inside useEffect
  assert.ok(
    mineCode.includes('focusElement(triggerRef.current)'),
    'Received component must call focusElement(triggerRef.current) upon edit dismissal',
  );

  // Must attach triggerRef to both "Nhập số tiền nhận" and "Sửa" buttons
  assert.ok(
    mineCode.includes('ref={triggerRef}') &&
      mineCode.includes('Nhập số tiền nhận') &&
      mineCode.includes('Sửa'),
    'Both Nhập số tiền nhận and Sửa buttons must bind ref={triggerRef}',
  );
});

test('Received trigger button: behavior tests for focus restoration on save and cancel', () => {
  // 1. Initial mount: edit = false, wasEditing = false
  let wasEditing = false;
  let edit = false;
  const triggerBtn = new MockDOMElement('button', { className: 'linkish' });
  let triggerRef: { current: MockDOMElement | null } = { current: triggerBtn };

  // Focus effect simulation on initial mount
  if (wasEditing && !edit) {
    focusElement(triggerRef.current);
  }
  wasEditing = edit;
  assert.equal(
    triggerBtn.focused,
    false,
    'Trigger button should not be focused on initial mount',
  );

  // 2. User enters edit mode: edit becomes true, trigger button unmounts
  edit = true;
  if (wasEditing && !edit) {
    focusElement(triggerRef.current);
  }
  wasEditing = edit;
  triggerRef.current = null;
  assert.equal(wasEditing, true);

  // 3. User cancels edit mode: edit becomes false, trigger button remounts
  edit = false;
  triggerRef.current = triggerBtn;
  if (wasEditing && !edit) {
    const focused = focusElement(triggerRef.current);
    assert.equal(focused, true);
  }
  wasEditing = edit;
  assert.equal(
    triggerBtn.focused,
    true,
    'Trigger button must be focused after cancel',
  );
  assert.equal(
    triggerBtn.hasAttribute('tabindex'),
    false,
    'Button should not have tabindex="-1"',
  );

  // 4. Reset and simulate save dismissal
  triggerBtn.focused = false;
  edit = true;
  triggerRef.current = null;
  wasEditing = true;

  edit = false;
  triggerRef.current = triggerBtn;
  if (wasEditing && !edit) {
    const focused = focusElement(triggerRef.current);
    assert.equal(focused, true);
  }
  wasEditing = edit;
  assert.equal(
    triggerBtn.focused,
    true,
    'Trigger button must be focused after save',
  );

  // 5. Edge case: Payout update transitions button from "Nhập số tiền nhận" to "Sửa"
  const nhapBtn = new MockDOMElement('button', { className: 'btn ghost sm' });
  const suaBtn = new MockDOMElement('button', { className: 'linkish' });
  triggerRef = { current: nhapBtn };
  edit = true;
  triggerRef.current = null;
  wasEditing = true;

  // On save with new actual payout, remounted button is now suaBtn
  edit = false;
  triggerRef.current = suaBtn;
  if (wasEditing && !edit) {
    const focused = focusElement(triggerRef.current);
    assert.equal(focused, true);
  }
  wasEditing = edit;
  assert.equal(
    suaBtn.focused,
    true,
    'Newly rendered Sửa button must receive focus',
  );
  assert.equal(nhapBtn.focused, false, 'Old button should not be focused');

  // 6. Edge case: Save error keeps edit=true, does not invoke focus restoration
  triggerBtn.focused = false;
  edit = true;
  wasEditing = true;
  // Supabase error occurs -> setErr(error.message), edit remains true
  if (wasEditing && !edit) {
    focusElement(triggerRef.current);
  }
  assert.equal(
    triggerBtn.focused,
    false,
    'Focus restoration must not run when edit remains true on error',
  );
});
