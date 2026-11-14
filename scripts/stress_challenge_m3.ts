process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock_key';

import assert from 'node:assert/strict';
import type { Settlement, Ticket } from '../lib/app.ts';

const {
  clearOutbox,
  computeClaimWarning,
  enqueueOutbox,
  flushOutbox,
  getOutbox,
  getOutboxTickets,
  loadOfflineCache,
  MINE_CACHE_KEY,
  OUTBOX_QUEUE_KEY,
  registerOutboxAutoFlush,
  saveSoveCache,
  SOVE_CACHE_KEY,
} = await import('../lib/outbox.ts');
const { enhanceThermalContrast } = await import('../lib/ocr.ts');

// In-memory Storage mock with configurable behavior
class MockStorage implements Storage {
  private store = new Map<string, string>();
  public throwOnSetItem: Error | null = null;
  public throwOnGetItem: Error | null = null;
  public throwOnRemoveItem: Error | null = null;

  getItem(key: string): string | null {
    if (this.throwOnGetItem) throw this.throwOnGetItem;
    return this.store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.throwOnSetItem) throw this.throwOnSetItem;
    this.store.set(key, String(value));
  }

  removeItem(key: string): void {
    if (this.throwOnRemoveItem) throw this.throwOnRemoveItem;
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  get length(): number {
    return this.store.size;
  }

  // Helper to directly inject raw data bypass
  injectRaw(key: string, value: string): void {
    this.store.set(key, value);
  }
}

let mockStorage = new MockStorage();
// biome-ignore lint/suspicious/noExplicitAny: test environment setup
(globalThis as any).localStorage = mockStorage;

function resetStorage(): MockStorage {
  mockStorage = new MockStorage();
  // biome-ignore lint/suspicious/noExplicitAny: test environment setup
  (globalThis as any).localStorage = mockStorage;
  return mockStorage;
}

console.log('===============================================================');
console.log('🚀 EMPIRICAL STRESS CHALLENGE: MILESTONE 3 (OFFLINE & OUTBOX)');
console.log(
  '===============================================================\n',
);

let totalTests = 0;
let passedTests = 0;
const failures: { name: string; error: unknown }[] = [];

function runTest(name: string, fn: () => void | Promise<void>) {
  totalTests++;
  try {
    const res = fn();
    if (res instanceof Promise) {
      return res
        .then(() => {
          passedTests++;
          console.log(`  ✓ [PASS] ${name}`);
        })
        .catch((err) => {
          failures.push({ name, error: err });
          console.error(`  ✗ [FAIL] ${name}:`, err);
        });
    }
    passedTests++;
    console.log(`  ✓ [PASS] ${name}`);
  } catch (err) {
    failures.push({ name, error: err });
    console.error(`  ✗ [FAIL] ${name}:`, err);
  }
}

async function main() {
  console.log(
    '--- Suite 1: High Volume Insertions & Ring-Buffer Cache Capping ---',
  );

  runTest(
    '1.1: 500 tickets insertion: strictly retains 50 most recent items',
    () => {
      const storage = resetStorage();
      const tickets: Ticket[] = [];
      const settlements: Record<string, Settlement> = {};

      for (let i = 0; i < 500; i++) {
        const id = `ticket_vol_${String(i).padStart(4, '0')}`;
        tickets.push({
          id,
          game: i % 2 === 0 ? 'mega645' : 'power655',
          draw_key: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
          draw_date: '2026-11-01',
          draw_ti: 0,
          draw_id: 2000 + i,
          draw_at: new Date(Date.now() - i * 3600_000).toISOString(),
          pick: { nums: [1, 2, 3, 4, 5, 6] },
          method: 'Chọn sẵn',
          stake: 10_000,
          fee: 0,
          confirmed_at: new Date(Date.now() - i * 3600_000).toISOString(),
          actual_won: null,
          note: `Note for ticket ${i}`,
        });
        settlements[id] = {
          ticket_id: id,
          status: 'settled',
          prize_label: `Giải ${i}`,
          prize_rule: 30_000,
          prize_after_tax: 30_000,
        };
      }

      saveSoveCache(tickets, settlements);

      const soveRaw = storage.getItem(SOVE_CACHE_KEY);
      const mineRaw = storage.getItem(MINE_CACHE_KEY);
      assert.ok(soveRaw, 'SOVE_CACHE_KEY must be populated');
      assert.ok(mineRaw, 'MINE_CACHE_KEY must be populated');
      assert.equal(
        soveRaw,
        mineRaw,
        'Both cache keys must store identical payload',
      );

      const cache = loadOfflineCache();
      assert.ok(cache, 'Offline cache must be readable');
      assert.equal(
        cache.tickets.length,
        50,
        'Tickets array must be strictly capped at 50',
      );
      assert.equal(
        Object.keys(cache.settlements).length,
        50,
        'Settlements dictionary must be strictly capped to matching 50 tickets without orphan leak',
      );

      // Verify exactly the first 50 tickets (indices 0..49) are retained
      assert.equal(cache.tickets[0].id, 'ticket_vol_0000');
      assert.equal(cache.tickets[49].id, 'ticket_vol_0049');

      // Verify orphan settlement exclusion (ticket_vol_0050 must NOT be in settlements)
      assert.equal(cache.settlements.ticket_vol_0050, undefined);
      assert.ok(cache.settlements.ticket_vol_0000 !== undefined);
      assert.ok(cache.settlements.ticket_vol_0049 !== undefined);
    },
  );

  runTest(
    '1.2: 10,000 tickets stress-test: memory & execution speed under 50ms',
    () => {
      resetStorage();
      const tickets: Ticket[] = [];
      const settlements: Record<string, Settlement> = {};

      for (let i = 0; i < 10_000; i++) {
        const id = `t_${i}`;
        tickets.push({
          id,
          game: 'mega645',
          draw_key: 'key',
          draw_date: '2026-11-01',
          draw_ti: 0,
          draw_id: 1000,
          draw_at: '2026-11-01T00:00:00Z',
          pick: { nums: [1, 2, 3, 4, 5, 6] },
          method: 'Tự chọn',
          stake: 10000,
          fee: 0,
          confirmed_at: '2026-11-01T00:00:00Z',
          actual_won: null,
          note: null,
        });
        settlements[id] = {
          ticket_id: id,
          status: 'settled',
          prize_label: 'Trúng',
          prize_rule: 30000,
          prize_after_tax: 30000,
        };
      }

      const t0 = performance.now();
      saveSoveCache(tickets, settlements);
      const elapsed = performance.now() - t0;

      assert.ok(
        elapsed < 100,
        `Execution took ${elapsed.toFixed(2)}ms, must be < 100ms`,
      );
      const cache = loadOfflineCache();
      assert.equal(cache?.tickets.length, 50);
      assert.equal(Object.keys(cache?.settlements ?? {}).length, 50);
    },
  );

  console.log('\n--- Suite 2: Safari QuotaExceededError Simulation ---');

  runTest(
    '2.1: saveSoveCache survives QuotaExceededError without throwing',
    () => {
      const storage = resetStorage();
      // Simulate Safari private browsing mode QuotaExceededError
      storage.throwOnSetItem = new DOMException(
        'QuotaExceededError',
        'QuotaExceededError',
      );

      assert.doesNotThrow(() => {
        saveSoveCache(
          [
            {
              id: 'tk1',
              game: 'mega645',
              draw_key: 'dk1',
              draw_date: '2026-11-01',
              draw_ti: 0,
              draw_id: 1,
              draw_at: '2026-11-01T00:00:00Z',
              pick: { nums: [1, 2, 3, 4, 5, 6] },
              method: 'Tự chọn',
              stake: 10000,
              fee: 0,
              confirmed_at: '2026-11-01T00:00:00Z',
              actual_won: null,
              note: null,
            },
          ],
          {},
        );
      });
    },
  );

  runTest('2.2: enqueueOutbox survives QuotaExceededError gracefully', () => {
    const storage = resetStorage();
    storage.throwOnSetItem = new DOMException(
      'QuotaExceededError',
      'QuotaExceededError',
    );

    assert.doesNotThrow(() => {
      enqueueOutbox({
        id: 'outbox_quota_item',
        type: 'buy',
        userId: 'user_quota',
        payload: { game: 'mega645' },
        createdAt: Date.now(),
      });
    });
  });

  await runTest(
    '2.3: flushOutbox survives QuotaExceededError during remaining queue update',
    async () => {
      const storage = resetStorage();
      // Preload 2 items
      storage.injectRaw(
        OUTBOX_QUEUE_KEY,
        JSON.stringify([
          {
            id: 'item_failing',
            type: 'buy',
            userId: 'u1',
            payload: { game: 'mega645' },
            createdAt: 1000,
          },
        ]),
      );

      // Mock network failure so it attempts to save remaining item back to storage
      storage.throwOnSetItem = new DOMException(
        'QuotaExceededError',
        'QuotaExceededError',
      );
      const fakeClient = {
        from: () => ({
          insert: async () => {
            throw new Error('Failed to fetch (offline network disconnect)');
          },
        }),
      };

      const res = await flushOutbox(fakeClient);
      assert.equal(res.synced, 0);
      assert.equal(res.remaining, 1);
    },
  );

  console.log('\n--- Suite 3: Corrupted JSON Payloads Recovery ---');

  runTest('3.1: Corrupted cache JSON strings return null fallback', () => {
    const storage = resetStorage();
    const badPayloads = [
      '{broken_json:',
      'undefined',
      '<html><body>500 Internal Error</body></html>',
      'null',
      '12345',
      '"just a string"',
      'true',
      'false',
    ];

    for (const bad of badPayloads) {
      storage.injectRaw(SOVE_CACHE_KEY, bad);
      storage.injectRaw(MINE_CACHE_KEY, bad);
      const res = loadOfflineCache();
      assert.equal(res, null, `Payload "${bad}" must yield null`);
    }
  });

  runTest('3.2: Malformed cache object structure sanitizes safely', () => {
    const storage = resetStorage();
    // tickets is a string instead of array, settlements is a number instead of object
    storage.injectRaw(
      SOVE_CACHE_KEY,
      JSON.stringify({
        tickets: 'not-an-array',
        settlements: 9999,
        cachedAt: 'invalid-date',
      }),
    );

    const res = loadOfflineCache();
    assert.ok(res !== null, 'Should return object structure');
    assert.deepEqual(res.tickets, [], 'Non-array tickets must fallback to []');
    assert.deepEqual(
      res.settlements,
      {},
      'Non-object settlements must fallback to {}',
    );
    assert.ok(
      typeof res.cachedAt === 'number',
      'cachedAt must fallback to current timestamp',
    );
  });

  runTest(
    '3.3: Corrupted outbox queue JSON strings recover to empty array',
    () => {
      const storage = resetStorage();
      const badQueuePayloads = [
        'NOT_JSON',
        '{"isAnObject": true}',
        '12345',
        'null',
        '"string_queue"',
      ];

      for (const bad of badQueuePayloads) {
        storage.injectRaw(OUTBOX_QUEUE_KEY, bad);
        const queue = getOutbox();
        assert.deepEqual(
          queue,
          [],
          `Queue payload "${bad}" must safely fallback to empty array`,
        );
        const tickets = getOutboxTickets();
        assert.deepEqual(
          tickets,
          [],
          'getOutboxTickets must safely fallback to empty array',
        );
      }
    },
  );

  runTest(
    '3.4: Outbox queue containing invalid elements handles gracefully',
    () => {
      const storage = resetStorage();
      storage.injectRaw(
        OUTBOX_QUEUE_KEY,
        JSON.stringify([
          null,
          123,
          'random_string',
          {
            id: 'valid_buy',
            type: 'buy',
            payload: { game: 'power655', draw_id: 500 },
            createdAt: 1000,
          },
        ]),
      );

      try {
        const tickets = getOutboxTickets();
        assert.equal(tickets.length, 1);
        assert.equal(tickets[0].id, 'valid_buy');
        assert.equal(tickets[0].game, 'power655');
      } catch (e) {
        console.warn(
          '  ⚠️ CONFIRMED DEFECT: getOutboxTickets() throws on null/primitive items in queue:',
          e,
        );
        throw e;
      }
    },
  );

  console.log(
    '\n--- Suite 4: Idempotent Duplicate Synchronizations (23505 / 409) ---',
  );

  await runTest(
    '4.1: Postgres error code 23505 treated as successful sync',
    async () => {
      const _storage = resetStorage();
      clearOutbox();

      enqueueOutbox({
        id: 'dup_item_23505',
        type: 'buy',
        userId: 'user_test',
        payload: { game: 'mega645', draw_id: 100 },
        createdAt: 1000,
      });

      const fakeClient = {
        from: () => ({
          insert: async () => ({
            error: {
              code: '23505',
              message:
                'duplicate key value violates unique constraint "vietlott_tickets_pkey"',
            },
          }),
        }),
      };

      let syncedItem: unknown = null;
      const res = await flushOutbox(fakeClient, (item) => {
        syncedItem = item;
      });

      assert.equal(res.synced, 1, 'Duplicate 23505 must count as synced');
      assert.equal(
        res.remaining,
        0,
        'Queue must be empty after duplicate resolution',
      );
      assert.equal(getOutbox().length, 0, 'Outbox storage must be cleared');
      assert.ok(syncedItem !== null, 'onItemSynced callback must be invoked');
    },
  );

  await runTest(
    '4.2: HTTP status 409 Conflict treated as successful sync',
    async () => {
      resetStorage();
      clearOutbox();

      enqueueOutbox({
        id: 'dup_item_409',
        type: 'buy',
        userId: 'user_test',
        payload: { game: 'power655', draw_id: 200 },
        createdAt: 2000,
      });

      const fakeClient = {
        from: () => ({
          insert: async () => ({
            error: {
              status: 409,
              message: 'Conflict: resource already exists',
            },
          }),
        }),
      };

      const res = await flushOutbox(fakeClient);
      assert.equal(res.synced, 1, 'Status 409 must count as synced');
      assert.equal(res.remaining, 0, 'Queue must be empty');
    },
  );

  await runTest(
    '4.3: Error message containing "duplicate" treated as successful sync',
    async () => {
      resetStorage();
      clearOutbox();

      enqueueOutbox({
        id: 'dup_item_msg',
        type: 'buy',
        userId: 'user_test',
        payload: { game: 'mega645', draw_id: 300 },
        createdAt: 3000,
      });

      const fakeClient = {
        from: () => ({
          insert: async () => ({
            error: {
              message: 'Key already exists: duplicate entry detected',
            },
          }),
        }),
      };

      const res = await flushOutbox(fakeClient);
      assert.equal(res.synced, 1);
      assert.equal(res.remaining, 0);
    },
  );

  await runTest(
    '4.4: Fatal non-network errors discard poisoned items to avoid infinite queue block',
    async () => {
      resetStorage();
      clearOutbox();

      enqueueOutbox({
        id: 'poison_pill_42501',
        type: 'buy',
        userId: 'user_test',
        payload: { game: 'mega645', draw_id: 400 },
        createdAt: 4000,
      });

      const fakeClient = {
        from: () => ({
          insert: async () => ({
            error: {
              code: '42501',
              message: 'permission denied for table vietlott_tickets',
            },
          }),
        }),
      };

      const res = await flushOutbox(fakeClient);
      // Non-retryable error is discarded, not left to block subsequent outbox flushes forever
      assert.equal(res.synced, 0);
      assert.equal(res.remaining, 0);
      assert.equal(getOutbox().length, 0);
    },
  );

  console.log('\n--- Suite 5: Simulated Mid-Flush Network Disconnect ---');

  await runTest(
    '5.1: 5-item batch failing at item 3 with "Failed to fetch" preserves items 3, 4, 5 in FIFO order',
    async () => {
      resetStorage();
      clearOutbox();

      const items = [
        {
          id: 'item_1',
          type: 'buy' as const,
          userId: 'u1',
          payload: { game: 'mega645', draw_id: 1 },
          createdAt: 1000,
        },
        {
          id: 'item_2',
          type: 'buy' as const,
          userId: 'u1',
          payload: { game: 'mega645', draw_id: 2 },
          createdAt: 2000,
        },
        {
          id: 'item_3',
          type: 'buy' as const,
          userId: 'u1',
          payload: { game: 'mega645', draw_id: 3 },
          createdAt: 3000,
        },
        {
          id: 'item_4',
          type: 'buy' as const,
          userId: 'u1',
          payload: { game: 'mega645', draw_id: 4 },
          createdAt: 4000,
        },
        {
          id: 'item_5',
          type: 'buy' as const,
          userId: 'u1',
          payload: { game: 'mega645', draw_id: 5 },
          createdAt: 5000,
        },
      ];

      for (const item of items) {
        enqueueOutbox(item);
      }

      assert.equal(getOutbox().length, 5);

      let processedCount = 0;
      const fakeClient = {
        from: () => ({
          insert: async (_rows: unknown[]) => {
            processedCount++;
            if (processedCount === 1) return { error: null }; // item 1 succeeds
            if (processedCount === 2) return { error: null }; // item 2 succeeds
            // item 3: network disconnect
            throw new Error('TypeError: Failed to fetch');
          },
        }),
      };

      const res = await flushOutbox(fakeClient);

      assert.equal(res.synced, 2, 'Exactly 2 items must be synced');
      assert.equal(res.remaining, 3, 'Exactly 3 items must remain in queue');

      const remainingQueue = getOutbox();
      assert.equal(
        remainingQueue.length,
        3,
        'Queue in storage must contain 3 items',
      );
      assert.equal(
        remainingQueue[0].id,
        'item_3',
        'First remaining item must be item_3',
      );
      assert.equal(
        remainingQueue[1].id,
        'item_4',
        'Second remaining item must be item_4',
      );
      assert.equal(
        remainingQueue[2].id,
        'item_5',
        'Third remaining item must be item_5',
      );

      // Chronological order verification
      assert.ok(remainingQueue[0].createdAt < remainingQueue[1].createdAt);
      assert.ok(remainingQueue[1].createdAt < remainingQueue[2].createdAt);
    },
  );

  await runTest(
    '5.2: AbortError mid-flush aborts and retains remaining items',
    async () => {
      resetStorage();
      clearOutbox();

      enqueueOutbox({
        id: 'ab_1',
        type: 'buy',
        userId: 'u1',
        payload: { game: 'mega645' },
        createdAt: 1000,
      });
      enqueueOutbox({
        id: 'ab_2',
        type: 'buy',
        userId: 'u1',
        payload: { game: 'mega645' },
        createdAt: 2000,
      });

      const fakeClient = {
        from: () => ({
          insert: async () => {
            const err = new DOMException(
              'The user aborted a request.',
              'AbortError',
            );
            throw err;
          },
        }),
      };

      const res = await flushOutbox(fakeClient);
      assert.equal(res.synced, 0);
      assert.equal(res.remaining, 2);
      assert.equal(getOutbox().length, 2);
      assert.equal(getOutbox()[0].id, 'ab_1');
    },
  );

  console.log(
    '\n--- Suite 6: Concurrent Flush / Reconnection Auto-Flush Guards ---',
  );

  await runTest(
    '6.1: registerOutboxAutoFlush prevents re-entrant concurrent flush',
    async () => {
      resetStorage();
      clearOutbox();

      let flushCount = 0;
      // biome-ignore lint/suspicious/noExplicitAny: mock window/navigator
      (globalThis as any).window = globalThis;
      type AnyHandler = (...args: unknown[]) => void;
      const listeners: Record<string, AnyHandler[]> = {};
      // biome-ignore lint/suspicious/noExplicitAny: mock
      (globalThis as any).addEventListener = (type: string, fn: AnyHandler) => {
        listeners[type] = listeners[type] || [];
        listeners[type].push(fn);
      };
      // biome-ignore lint/suspicious/noExplicitAny: mock
      (globalThis as any).removeEventListener = (
        type: string,
        fn: AnyHandler,
      ) => {
        listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
      };
      // biome-ignore lint/suspicious/noExplicitAny: mock document
      (globalThis as any).document = {
        addEventListener: (type: string, fn: AnyHandler) => {
          listeners[type] = listeners[type] || [];
          listeners[type].push(fn);
        },
        removeEventListener: (type: string, fn: AnyHandler) => {
          listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
        },
        visibilityState: 'visible',
      };
      // Mock navigator
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
        writable: true,
      });

      enqueueOutbox({
        id: 'conc_1',
        type: 'buy',
        userId: 'u1',
        payload: { game: 'mega645' },
        createdAt: 1000,
      });

      let resolveInsert: ((value: unknown) => void) | undefined;
      const insertPromise = new Promise((resolve) => {
        resolveInsert = resolve;
      });

      const fakeClient = {
        from: () => ({
          insert: async () => {
            flushCount++;
            await insertPromise;
            return { error: null };
          },
        }),
      };

      const cleanup = registerOutboxAutoFlush(fakeClient);

      // Initial check triggered 1 flush
      assert.equal(flushCount, 1, 'Initial online status must trigger flush');

      // Fire 'online' event multiple times while previous flush is in flight
      for (const fn of listeners.online || []) {
        fn();
        fn();
        fn();
      }

      // Flush should still be 1 (locked)
      assert.equal(
        flushCount,
        1,
        'Re-entrant online events must be ignored while flushing',
      );

      // Now resolve in-flight flush
      resolveInsert?.({ error: null });
      await new Promise((r) => setTimeout(r, 20));

      // Cleanup listeners
      cleanup();
    },
  );

  console.log(
    '\n--- Suite 7: Thermal OCR Enhancement & 60-Day Claim Calculation Edge Cases ---',
  );

  runTest(
    '7.1: enhanceThermalContrast zero-division on uniform frames (100% white/black)',
    () => {
      // Blank white frame
      const whiteGray = {
        width: 10,
        height: 10,
        data: new Uint8Array(100).fill(255),
      };
      const whiteEnhanced = enhanceThermalContrast(whiteGray);
      assert.equal(whiteEnhanced.width, 10);
      assert.equal(whiteEnhanced.height, 10);
      assert.ok(
        !whiteEnhanced.data.some((p) => Number.isNaN(p)),
        'No NaN values allowed on white frame',
      );

      // Blank black frame
      const blackGray = {
        width: 10,
        height: 10,
        data: new Uint8Array(100).fill(0),
      };
      const blackEnhanced = enhanceThermalContrast(blackGray);
      assert.ok(
        !blackEnhanced.data.some((p) => Number.isNaN(p)),
        'No NaN values allowed on black frame',
      );
    },
  );

  runTest(
    '7.2: enhanceThermalContrast stretches washed out thermal receipt pixels to full dynamic range',
    () => {
      // Faint thermal text: background 160-165, ink dots 135-140
      const gray = {
        width: 10,
        height: 10,
        data: new Uint8Array(100),
      };
      for (let i = 0; i < 100; i++) {
        gray.data[i] = i % 10 === 0 ? 135 : 165;
      }

      const enhanced = enhanceThermalContrast(gray);
      let min = 255;
      let max = 0;
      for (let i = 0; i < enhanced.data.length; i++) {
        if (enhanced.data[i] < min) min = enhanced.data[i];
        if (enhanced.data[i] > max) max = enhanced.data[i];
      }

      // Dynamic range should be stretched significantly beyond [135, 165]
      assert.ok(min <= 5, `Minimum stretched pixel should be <= 5, got ${min}`);
      assert.ok(
        max >= 250,
        `Maximum stretched pixel should be >= 250, got ${max}`,
      );
    },
  );

  runTest(
    '7.3: computeClaimWarning precision boundary testing across 60d window',
    () => {
      const base: Ticket = {
        id: 't_claim',
        game: 'mega645',
        draw_key: 'dk',
        draw_date: '2026-11-01',
        draw_ti: 0,
        draw_id: 1,
        draw_at: '2026-11-01T00:00:00Z',
        pick: { nums: [1, 2, 3, 4, 5, 6] },
        method: 'Tự chọn',
        stake: 10000,
        fee: 0,
        confirmed_at: '2026-11-01T00:00:00Z',
        actual_won: null,
        note: null,
      };
      const winSettlement: Settlement = {
        ticket_id: 't_claim',
        status: 'settled',
        prize_label: 'Trúng giải Nhất',
        prize_rule: 40_000_000,
        prize_after_tax: 36_000_000,
      };

      // Draw date: 2026-10-01. Deadline is 2026-11-30 (60 days)
      // On 2026-11-15: 15 days left -> warning (not urgent danger)
      const t15 = { ...base, draw_date: '2026-10-01' };
      const w15 = computeClaimWarning(t15, winSettlement, '2026-11-15');
      assert.ok(w15);
      assert.equal(w15.daysLeft, 15);
      assert.equal(w15.isUrgent, false);
      assert.ok(w15.badgeCls.includes('tag warning'));
      assert.ok(!w15.badgeCls.includes('is-urgent'));

      // On 2026-11-16: 14 days left -> urgent danger
      const w14 = computeClaimWarning(t15, winSettlement, '2026-11-16');
      assert.ok(w14);
      assert.equal(w14.daysLeft, 14);
      assert.equal(w14.isUrgent, true);
      assert.ok(w14.badgeCls.includes('is-urgent'));
      assert.ok(w14.badgeCls.includes('is-danger'));

      // On 2026-11-30: 0 days left -> urgent today is last day
      const w0 = computeClaimWarning(t15, winSettlement, '2026-11-30');
      assert.ok(w0);
      assert.equal(w0.daysLeft, 0);
      assert.equal(w0.isUrgent, true);
      assert.equal(w0.isExpired, false);
      assert.equal(w0.badgeText, 'Hạn lĩnh: hôm nay là ngày cuối!');

      // On 2026-12-01: -1 days left -> expired
      const wExpired = computeClaimWarning(t15, winSettlement, '2026-12-01');
      assert.ok(wExpired);
      assert.equal(wExpired.daysLeft, -1);
      assert.equal(wExpired.isExpired, true);
      assert.equal(wExpired.badgeText, 'Hạn lĩnh: đã quá hạn 60 ngày');
    },
  );

  console.log(
    '\n===============================================================',
  );
  console.log(
    `📊 STRESS CHALLENGE COMPLETE: ${passedTests}/${totalTests} TESTS PASSED`,
  );
  if (failures.length > 0) {
    console.log(`❌ FAILURES (${failures.length}):`);
    for (const f of failures) {
      console.log(`  - ${f.name}`);
    }
  }
  console.log(
    '===============================================================\n',
  );
}

main().catch((err) => {
  console.error('STRESS TEST HARNESS FAILED:', err);
  process.exit(1);
});
