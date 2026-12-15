import assert from 'node:assert/strict';
import test from 'node:test';
import type { Settlement, Ticket } from './app.ts';
import {
  clearOutbox,
  clearSoveCache,
  computeClaimWarning,
  enqueueOutbox,
  flushOutbox,
  getOutbox,
  getOutboxTickets,
  loadOfflineCache,
  MINE_CACHE_KEY,
  mirrorSoveCache,
  OFFLINE_CACHE_NAME,
  OUTBOX_QUEUE_KEY,
  SHELL_CACHE_NAME,
  SOVE_CACHE_KEY,
  SOVE_CACHE_URL,
  saveSoveCache,
} from './outbox.ts';

// Simple in-memory localStorage shim for testing
function setupMockStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, String(value)),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  // biome-ignore lint/suspicious/noExplicitAny: test mock
  (globalThis as any).localStorage = mockStorage;
  return { store, mockStorage };
}

test('saveSoveCache and loadOfflineCache: stores max 50 recent tickets and retrieves from both keys', () => {
  setupMockStorage();

  const tickets: Ticket[] = [];
  const settlements: Record<string, Settlement> = {};

  for (let i = 0; i < 60; i++) {
    const id = `ticket_${i}`;
    tickets.push({
      id,
      game: 'mega645',
      draw_key: `2026-11-${String(i).padStart(2, '0')}`,
      draw_date: '2026-11-01',
      draw_ti: 0,
      draw_id: 1000 + i,
      draw_at: '2026-11-01T11:00:00Z',
      pick: { nums: [1, 2, 3, 4, 5, 6] },
      method: 'Chọn sẵn',
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-01T08:00:00Z',
      actual_won: null,
      note: null,
    });
    settlements[id] = {
      ticket_id: id,
      status: 'settled',
      prize_label: 'Trúng giải Ba',
      prize_rule: 30_000,
      prize_after_tax: 30_000,
    };
  }

  saveSoveCache(tickets, settlements);

  // Check that Sổ vé cache key exists without duplicating into legacy vf_mine_cache_v1
  // biome-ignore lint/suspicious/noExplicitAny: mock check
  const soveRaw = (globalThis as any).localStorage.getItem(SOVE_CACHE_KEY);
  // biome-ignore lint/suspicious/noExplicitAny: mock check
  const mineRaw = (globalThis as any).localStorage.getItem(MINE_CACHE_KEY);
  assert.ok(soveRaw);
  assert.equal(mineRaw, null);

  const loaded = loadOfflineCache();
  assert.ok(loaded);
  assert.equal(loaded.tickets.length, 50); // Capped to 50
  assert.equal(Object.keys(loaded.settlements).length, 50);
  assert.equal(loaded.tickets[0].id, 'ticket_0');
  assert.equal(loaded.tickets[49].id, 'ticket_49');
});

test('saveSoveCache: handles QuotaExceededError safely without throwing', () => {
  setupMockStorage();
  // biome-ignore lint/suspicious/noExplicitAny: inject quota error
  (globalThis as any).localStorage.setItem = () => {
    throw new DOMException('QuotaExceededError', 'QuotaExceededError');
  };

  assert.doesNotThrow(() => {
    saveSoveCache([], {});
  });
});

function setupMockCaches(opts: { rejectOpen?: boolean } = {}) {
  const puts: { cacheName: string; key: string; body: Promise<string> }[] = [];
  const deletes: { cacheName: string; key: string }[] = [];
  const names = new Set<string>(['vf-offline', 'vf-offline-v1', 'vf-shell-v1']);
  const mockCaches = {
    keys: () => Promise.resolve([...names]),
    open: (cacheName: string) => {
      if (opts.rejectOpen) return Promise.reject(new Error('SecurityError'));
      names.add(cacheName);
      return Promise.resolve({
        put: (key: string, res: Response) => {
          puts.push({ cacheName, key, body: res.text() });
          return Promise.resolve();
        },
        delete: (key: string) => {
          deletes.push({ cacheName, key });
          return Promise.resolve(true);
        },
      });
    },
  };
  // biome-ignore lint/suspicious/noExplicitAny: test mock
  (globalThis as any).caches = mockCaches;
  return Object.assign(puts, { deletes });
}

function clearMockCaches() {
  // biome-ignore lint/suspicious/noExplicitAny: test mock cleanup
  delete (globalThis as any).caches;
}

test('saveSoveCache: mirrors payload into Cache Storage /__vf-sove alongside localStorage', async () => {
  setupMockStorage();
  const puts = setupMockCaches();
  try {
    const ticket = {
      id: 'tk_mirror',
      game: 'power655',
      draw_key: '2026-11-12',
      draw_date: '2026-11-12',
      draw_ti: 0,
      draw_id: 1424,
      draw_at: '2026-11-12T11:00:00Z',
      pick: { nums: [3, 14, 23, 37, 43, 52] },
      method: 'Chọn sẵn',
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-12T02:00:00Z',
      actual_won: null,
      note: 'Offline cache',
    } as Ticket;
    saveSoveCache([ticket], {});
    // biome-ignore lint/suspicious/noExplicitAny: mock check
    const soveRaw = (globalThis as any).localStorage.getItem(SOVE_CACHE_KEY);
    assert.ok(soveRaw, 'localStorage write stays synchronous');
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(puts.length, 1);
    assert.equal(puts[0].cacheName, OFFLINE_CACHE_NAME);
    assert.equal(puts[0].key, SOVE_CACHE_URL);
    const body = await puts[0].body;
    assert.equal(body, soveRaw);
    assert.equal(JSON.parse(body).tickets[0].note, 'Offline cache');
  } finally {
    clearMockCaches();
  }
});

test('saveSoveCache: works without Cache Storage and when caches.open rejects', async () => {
  setupMockStorage();
  clearMockCaches();
  assert.doesNotThrow(() => saveSoveCache([], {}));
  // biome-ignore lint/suspicious/noExplicitAny: mock check
  assert.ok((globalThis as any).localStorage.getItem(SOVE_CACHE_KEY));
  await mirrorSoveCache('{}');

  setupMockStorage();
  setupMockCaches({ rejectOpen: true });
  try {
    assert.doesNotThrow(() => saveSoveCache([], {}));
    // biome-ignore lint/suspicious/noExplicitAny: mock check
    assert.ok((globalThis as any).localStorage.getItem(SOVE_CACHE_KEY));
    await mirrorSoveCache('{}'); // resolves, never rejects
    await new Promise((r) => setTimeout(r, 0));
  } finally {
    clearMockCaches();
  }
});

test('saveSoveCache: QuotaExceededError still mirrors to Cache Storage', async () => {
  setupMockStorage();
  const puts = setupMockCaches();
  try {
    // biome-ignore lint/suspicious/noExplicitAny: inject quota error
    (globalThis as any).localStorage.setItem = () => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    };
    assert.doesNotThrow(() => saveSoveCache([], {}));
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(puts.length, 1);
  } finally {
    clearMockCaches();
  }
});

test('saveSoveCache: formatter adds numbers/raw to the Cache Storage copy only', async () => {
  setupMockStorage();
  const puts = setupMockCaches();
  try {
    const ticket = {
      id: 'tk_fmt',
      game: 'lotto535',
      pick: { nums: [5, 11, 18, 27, 34], specials: [1, 2] },
    } as unknown as Ticket;
    const other = { id: 'tk_boom', game: 'max3d', pick: { num: '007' } };
    saveSoveCache([ticket, other as unknown as Ticket], {}, (t) => {
      if (t.id === 'tk_boom') throw new Error('formatter failed');
      return { numbers: 'Bao ĐB: 05 11 18 27 34 ĐB 01 02', raw: 'RAW' };
    });
    await new Promise((r) => setTimeout(r, 0));
    const cached = JSON.parse(await puts[0].body);
    assert.equal(cached.tickets[0].numbers, 'Bao ĐB: 05 11 18 27 34 ĐB 01 02');
    assert.equal(cached.tickets[0].raw, 'RAW');
    assert.equal(
      cached.tickets[1].numbers,
      undefined,
      'throwing formatter falls back to the raw ticket',
    );
    assert.equal(cached.tickets[1].pick.num, '007');
    const local = JSON.parse(
      // biome-ignore lint/suspicious/noExplicitAny: mock check
      (globalThis as any).localStorage.getItem(SOVE_CACHE_KEY),
    );
    assert.equal(local.tickets[0].numbers, undefined);
    assert.equal(local.tickets.length, 2);
  } finally {
    clearMockCaches();
  }
});

test('saveSoveCache: an empty server list overwrites stale cached tickets', async () => {
  setupMockStorage();
  const puts = setupMockCaches();
  try {
    saveSoveCache(
      [{ id: 'old', pick: { nums: [1] } } as unknown as Ticket],
      {},
    );
    saveSoveCache([], {});
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(loadOfflineCache()?.tickets.length, 0);
    assert.equal(puts.length, 2);
    assert.equal(JSON.parse(await puts[1].body).tickets.length, 0);
  } finally {
    clearMockCaches();
  }
});

test('clearSoveCache: wipes localStorage caches, /__vf-sove and /__vf-today everywhere, and the /so-ve shell', async () => {
  setupMockStorage();
  const puts = setupMockCaches();
  try {
    saveSoveCache([{ id: 'tk', pick: { nums: [1] } } as unknown as Ticket], {});
    // biome-ignore lint/suspicious/noExplicitAny: mock storage
    const ls = (globalThis as any).localStorage as Storage;
    ls.setItem(OUTBOX_QUEUE_KEY, '[]');
    await clearSoveCache();
    assert.equal(ls.getItem(SOVE_CACHE_KEY), null);
    assert.equal(ls.getItem(MINE_CACHE_KEY), null);
    assert.equal(
      ls.getItem(OUTBOX_QUEUE_KEY),
      '[]',
      'outbox queue is left alone',
    );
    assert.equal(loadOfflineCache(), null);
    const del = puts.deletes.map((d) => `${d.cacheName} ${d.key}`);
    for (const name of ['vf-offline', OFFLINE_CACHE_NAME, SHELL_CACHE_NAME]) {
      assert.ok(
        del.includes(`${name} ${SOVE_CACHE_URL}`),
        `${name} /__vf-sove`,
      );
      assert.ok(del.includes(`${name} /__vf-today`), `${name} /__vf-today`);
    }
    assert.ok(del.includes(`${SHELL_CACHE_NAME} /so-ve`));
  } finally {
    clearMockCaches();
  }
});

test('clearSoveCache: never throws without Cache Storage or when caches.open rejects', async () => {
  setupMockStorage();
  clearMockCaches();
  saveSoveCache([], {});
  await clearSoveCache();
  // biome-ignore lint/suspicious/noExplicitAny: mock check
  assert.equal((globalThis as any).localStorage.getItem(SOVE_CACHE_KEY), null);
  setupMockStorage();
  setupMockCaches({ rejectOpen: true });
  try {
    // biome-ignore lint/suspicious/noExplicitAny: inject legacy key cleanup test
    (globalThis as any).localStorage.setItem(MINE_CACHE_KEY, '{}');
    saveSoveCache([], {});
    await clearSoveCache();
    assert.equal(
      // biome-ignore lint/suspicious/noExplicitAny: mock check
      (globalThis as any).localStorage.getItem(MINE_CACHE_KEY),
      null,
    );
  } finally {
    clearMockCaches();
  }
});

test('loadOfflineCache: recovers from corrupted JSON safely', () => {
  setupMockStorage();
  // biome-ignore lint/suspicious/noExplicitAny: corrupted data
  (globalThis as any).localStorage.setItem(
    SOVE_CACHE_KEY,
    'INVALID_JSON_{{[broken',
  );

  const res = loadOfflineCache();
  assert.equal(res, null);
});

test('enqueueOutbox and getOutbox: preserves chronological FIFO order', () => {
  setupMockStorage();
  clearOutbox();

  enqueueOutbox({
    id: 'first',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'mega645', draw_id: 100 },
    createdAt: 1000,
  });

  enqueueOutbox({
    id: 'second',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'power655', draw_id: 200 },
    createdAt: 2000,
  });

  const queue = getOutbox();
  assert.equal(queue.length, 2);
  assert.equal(queue[0].id, 'first');
  assert.equal(queue[1].id, 'second');
  assert.ok(queue[0].createdAt < queue[1].createdAt);

  const outboxTickets = getOutboxTickets();
  assert.equal(outboxTickets.length, 2);
  assert.equal(outboxTickets[0].id, 'first');
  assert.equal(outboxTickets[0].game, 'mega645');
  assert.equal(outboxTickets[1].id, 'second');
  assert.equal(outboxTickets[1].game, 'power655');

  clearOutbox();
  assert.equal(getOutbox().length, 0);
  assert.equal(
    (globalThis as unknown as { localStorage: Storage }).localStorage.getItem(
      OUTBOX_QUEUE_KEY,
    ),
    null,
  );
});

test('flushOutbox: successfully synchronizes items and clears queue', async () => {
  setupMockStorage();
  clearOutbox();

  enqueueOutbox({
    id: 'item_1',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'mega645', draw_id: 100 },
    createdAt: 1000,
  });

  const inserted: unknown[] = [];
  const fakeSupabase = {
    from: (_table: string) => ({
      insert: async (rows: unknown[]) => {
        inserted.push(...rows);
        return { error: null };
      },
    }),
  };

  const syncedItems: unknown[] = [];
  const result = await flushOutbox(fakeSupabase, (item) =>
    syncedItems.push(item),
  );

  assert.equal(result.synced, 1);
  assert.equal(result.remaining, 0);
  assert.equal(getOutbox().length, 0);
  assert.equal(inserted.length, 1);
  assert.equal(syncedItems.length, 1);
});

test('flushOutbox: treats Postgres 23505 duplicate code as success', async () => {
  setupMockStorage();
  clearOutbox();

  enqueueOutbox({
    id: 'item_dup',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'power655', draw_id: 200 },
    createdAt: 1000,
  });

  const fakeSupabase = {
    from: () => ({
      insert: async () => ({
        error: {
          code: '23505',
          message: 'duplicate key value violates unique constraint',
        },
      }),
    }),
  };

  const result = await flushOutbox(fakeSupabase);
  assert.equal(result.synced, 1);
  assert.equal(result.remaining, 0);
  assert.equal(getOutbox().length, 0);
});

test('flushOutbox: halts on network error and preserves remaining items in queue', async () => {
  setupMockStorage();
  clearOutbox();

  enqueueOutbox({
    id: 'item_ok',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'mega645', draw_id: 101 },
    createdAt: 1000,
  });
  enqueueOutbox({
    id: 'item_fail',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'power655', draw_id: 201 },
    createdAt: 2000,
  });
  enqueueOutbox({
    id: 'item_pending',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'mega645', draw_id: 102 },
    createdAt: 3000,
  });

  let callCount = 0;
  const fakeSupabase = {
    from: () => ({
      insert: async () => {
        callCount++;
        if (callCount === 1) return { error: null };
        throw new Error('Failed to fetch (offline network error)');
      },
    }),
  };

  const result = await flushOutbox(fakeSupabase);
  assert.equal(result.synced, 1);
  assert.equal(result.remaining, 2);

  const remainingQueue = getOutbox();
  assert.equal(remainingQueue.length, 2);
  assert.equal(remainingQueue[0].id, 'item_fail');
  assert.equal(remainingQueue[1].id, 'item_pending');
});

test('computeClaimWarning: returns correct classes and countdown for 45d, 14d, 0d, expired and claimed tickets', () => {
  const baseTicket: Ticket = {
    id: 'tk_test',
    game: 'mega645',
    draw_key: '2026-11-12',
    draw_date: '2026-11-12',
    draw_ti: 0,
    draw_id: 1000,
    draw_at: '2026-11-12T11:00:00Z',
    pick: { nums: [1, 2, 3, 4, 5, 6] },
    method: 'Chọn sẵn',
    stake: 10_000,
    fee: 0,
    confirmed_at: '2026-11-12T08:00:00Z',
    actual_won: null,
    note: null,
  };

  const winSettlement: Settlement = {
    ticket_id: 'tk_test',
    status: 'settled',
    prize_label: 'Giải Nhất',
    prize_rule: 40_000_000,
    prize_after_tax: 38_000_000,
  };

  const loseSettlement: Settlement = {
    ticket_id: 'tk_test',
    status: 'settled',
    prize_label: 'Không trúng',
    prize_rule: 0,
    prize_after_tax: 0,
  };

  // 1. Non-winning ticket returns null
  assert.equal(
    computeClaimWarning(baseTicket, loseSettlement, '2026-11-12'),
    null,
  );

  // 2. 45 days left (draw_date: 2026-10-28, today: 2026-11-12)
  // 60 days from 2026-10-28 is 2026-12-27. Days from 2026-11-12 to 2026-12-27 is 45 days.
  const t45d = { ...baseTicket, draw_date: '2026-10-28' };
  const w45d = computeClaimWarning(t45d, winSettlement, '2026-11-12');
  assert.ok(w45d);
  assert.equal(w45d.daysLeft, 45);
  assert.equal(w45d.isUrgent, false);
  assert.equal(w45d.badgeText, 'Hạn lĩnh: còn 45 ngày');
  assert.equal(w45d.badgeCls, 'tag claim-deadline claim-expire-badge');
  assert.equal(w45d.badgeCls.includes('is-urgent'), false);
  assert.equal(w45d.badgeCls.includes('claim-warning-badge'), false);

  // 3. 14 days left (draw_date: 2026-09-27, today: 2026-11-12)
  // 60 days from 2026-09-27 is 2026-11-26. Days from 2026-11-12 to 2026-11-26 is 14 days.
  const t14d = { ...baseTicket, draw_date: '2026-09-27' };
  const w14d = computeClaimWarning(t14d, winSettlement, '2026-11-12');
  assert.ok(w14d);
  assert.equal(w14d.daysLeft, 14);
  assert.equal(w14d.isUrgent, true);
  assert.equal(w14d.badgeText, 'Hạn lĩnh: còn 14 ngày');
  assert.ok(w14d.badgeCls.includes('is-urgent'));
  assert.ok(w14d.badgeCls.includes('is-danger'));
  assert.ok(w14d.badgeCls.includes('claim-warning-badge'));

  // 4. 0 days left (draw_date: 2026-09-13, today: 2026-11-12)
  // 60 days from 2026-09-13 is 2026-11-12.
  const t0d = { ...baseTicket, draw_date: '2026-09-13' };
  const w0d = computeClaimWarning(t0d, winSettlement, '2026-11-12');
  assert.ok(w0d);
  assert.equal(w0d.daysLeft, 0);
  assert.equal(w0d.isUrgent, true);
  assert.equal(w0d.badgeText, 'Hạn lĩnh: hôm nay là ngày cuối!');
  assert.ok(w0d.badgeCls.includes('is-urgent'));
  assert.ok(w0d.badgeCls.includes('claim-warning-badge'));

  // 5. Expired ticket (< 0 days)
  const tExp = { ...baseTicket, draw_date: '2026-09-01' };
  const wExp = computeClaimWarning(tExp, winSettlement, '2026-11-12');
  assert.ok(wExp);
  assert.ok(wExp.daysLeft < 0);
  assert.equal(wExp.isExpired, true);
  assert.equal(wExp.badgeText, 'Hạn lĩnh: đã quá hạn 60 ngày');
});

test('getOutbox and getOutboxTickets: safely ignores null, undefined, and primitive items in corrupted queue', () => {
  setupMockStorage();
  // biome-ignore lint/suspicious/noExplicitAny: test mock injection
  (globalThis as any).localStorage.setItem(
    OUTBOX_QUEUE_KEY,
    JSON.stringify([
      null,
      123,
      'random_string',
      {
        id: 'valid_buy',
        type: 'buy',
        userId: 'u1',
        payload: { game: 'power655', draw_id: 500 },
        createdAt: 1000,
      },
    ]),
  );

  const queue = getOutbox();
  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, 'valid_buy');

  const tickets = getOutboxTickets();
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].id, 'valid_buy');
  assert.equal(tickets[0].game, 'power655');
});

test('getOutboxTickets and flushOutbox: unwraps legacy { items: [...] } buyMany payloads', async () => {
  setupMockStorage();
  clearOutbox();

  enqueueOutbox({
    id: 'outbox_qc_1',
    type: 'buyMany',
    userId: 'u_qc',
    payload: {
      items: [
        {
          game: 'power655',
          slot: {
            key: '2026-11-12',
            date: '2026-11-12',
            ti: 0,
            expectedId: 1424,
            drawAt: Date.parse('2026-11-12T11:00:00Z'),
          },
          pick: { nums: [3, 14, 23, 37, 43, 52] },
          method: 'Tự chọn',
          stake: 10_000,
        },
        {
          game: 'power655',
          slot: {
            key: '2026-11-12#2',
            date: '2026-11-12',
            ti: 1,
            expectedId: 1424,
            drawAt: Date.parse('2026-11-12T11:00:00Z'),
          },
          pick: { nums: [1, 2, 3, 4, 5, 6] },
          method: 'Tự chọn',
          stake: 10_000,
        },
      ],
    },
    createdAt: 2000,
  });

  const preview = getOutboxTickets();
  assert.equal(preview.length, 2);
  assert.equal(preview[0].id, 'outbox_qc_1_0');
  assert.equal(preview[0].draw_key, '2026-11-12');
  assert.equal(preview[1].id, 'outbox_qc_1_1');
  assert.equal(preview[1].draw_key, '2026-11-12#2');

  const insertedBatches: unknown[][] = [];
  const fakeSupabase = {
    from: () => ({
      insert: async (rows: unknown[]) => {
        insertedBatches.push(rows);
        return { error: null };
      },
    }),
  };

  const result = await flushOutbox(fakeSupabase);
  assert.equal(result.synced, 1);
  assert.equal(result.remaining, 0);
  assert.equal(insertedBatches.length, 1);
  assert.equal(insertedBatches[0].length, 2);
  assert.equal(getOutbox().length, 0);
});

test('flushOutbox: concurrent calls share a single execution without duplicate inserts', async () => {
  setupMockStorage();
  clearOutbox();

  enqueueOutbox({
    id: 'outbox_concurrent',
    type: 'buy',
    userId: 'u_conc',
    payload: { game: 'mega645', draw_id: 1586 },
    createdAt: 3000,
  });

  let insertCalls = 0;
  const fakeSupabase = {
    from: () => ({
      insert: async () => {
        insertCalls++;
        await new Promise((r) => setTimeout(r, 20));
        return { error: null };
      },
    }),
  };

  const [r1, r2] = await Promise.all([
    flushOutbox(fakeSupabase),
    flushOutbox(fakeSupabase),
  ]);

  assert.equal(insertCalls, 1);
  assert.deepEqual(r1, { synced: 1, remaining: 0 });
  assert.deepEqual(r2, { synced: 1, remaining: 0 });
  assert.equal(getOutbox().length, 0);
});

test('enqueueOutbox: returns false on QuotaExceededError and true on success', () => {
  setupMockStorage();
  assert.equal(
    enqueueOutbox({
      id: 'q_ok',
      type: 'buy',
      userId: 'u1',
      payload: { game: 'mega645', draw_id: 100 },
      createdAt: 1000,
    }),
    true,
  );
  // biome-ignore lint/suspicious/noExplicitAny: inject quota error
  (globalThis as any).localStorage.setItem = () => {
    throw new DOMException('QuotaExceededError', 'QuotaExceededError');
  };
  assert.equal(
    enqueueOutbox({
      id: 'q_fail',
      type: 'buy',
      userId: 'u1',
      payload: { game: 'mega645', draw_id: 101 },
      createdAt: 2000,
    }),
    false,
  );
});

test('getOutboxTickets & flushOutbox: enforces cross-user isolation and owner stamping', async () => {
  setupMockStorage();
  clearOutbox();
  enqueueOutbox({
    id: 'u1_ticket',
    type: 'buy',
    userId: 'user_1',
    payload: { game: 'mega645', draw_id: 101 },
    createdAt: 1000,
  });
  enqueueOutbox({
    id: 'u2_ticket',
    type: 'buy',
    userId: 'user_2',
    payload: { game: 'power655', draw_id: 202 },
    createdAt: 2000,
  });

  assert.deepEqual(
    getOutboxTickets('user_1').map((t) => t.id),
    ['u1_ticket'],
  );
  assert.deepEqual(
    getOutboxTickets('user_2').map((t) => t.id),
    ['u2_ticket'],
  );
  assert.deepEqual(getOutboxTickets('').length, 0);

  const written: Record<string, unknown>[] = [];
  const fakeSupabase = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'user_1' } } },
      }),
    },
    from: () => ({
      upsert: async (rows: Record<string, unknown>[]) => {
        written.push(...rows);
        return { error: null };
      },
    }),
  };

  const res = await flushOutbox(fakeSupabase);
  assert.deepEqual(res, { synced: 1, remaining: 1 });
  assert.equal(written.length, 1);
  assert.equal(written[0].owner, 'user_1');
  assert.deepEqual(
    getOutbox().map((i) => i.id),
    ['u2_ticket'],
  );
});

test('flushOutbox: preserves concurrently enqueued items and retries 429/5xx/401 safely', async () => {
  setupMockStorage();
  clearOutbox();

  enqueueOutbox({
    id: 'first_item',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'mega645', draw_id: 1 },
    createdAt: 1000,
  });

  const fakeConcurrentSupabase = {
    from: () => ({
      insert: async () => {
        await new Promise((r) => setTimeout(r, 15));
        enqueueOutbox({
          id: 'concurrent_item',
          type: 'buy',
          userId: 'u1',
          payload: { game: 'mega645', draw_id: 2 },
          createdAt: 2000,
        });
        return { error: null };
      },
    }),
  };

  const resConcurrent = await flushOutbox(fakeConcurrentSupabase);
  assert.deepEqual(resConcurrent, { synced: 2, remaining: 0 });
  assert.equal(getOutbox().length, 0);

  // 429 rate-limit stays queued with backoff metadata
  enqueueOutbox({
    id: 'rate_limited',
    type: 'buy',
    userId: 'u1',
    payload: { game: 'mega645', draw_id: 3 },
    createdAt: 3000,
  });
  const res429 = await flushOutbox({
    from: () => ({
      insert: async () => ({
        error: { status: 429, message: 'Too Many Requests' },
      }),
    }),
  });
  assert.deepEqual(res429, { synced: 0, remaining: 1 });
  assert.equal(getOutbox()[0].attempts, 1);
  assert.ok((getOutbox()[0].nextRetryAt ?? 0) > Date.now() - 100);

  // Backoff skip under respectBackoff=true, then 401 refreshSession recovers item
  const resSkipped = await flushOutbox(
    { from: () => ({ insert: async () => ({ error: null }) }) },
    undefined,
    { respectBackoff: true },
  );
  assert.deepEqual(resSkipped, { synced: 0, remaining: 1 });

  let calls = 0;
  let refreshed = 0;
  const res401 = await flushOutbox({
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
      refreshSession: async () => {
        refreshed++;
        return { error: null };
      },
    },
    from: () => ({
      insert: async () => {
        calls++;
        if (calls === 1)
          return { error: { status: 401, message: 'JWT expired' } };
        return { error: null };
      },
    }),
  });
  assert.equal(refreshed, 1);
  assert.deepEqual(res401, { synced: 1, remaining: 0 });
});

test('flushOutbox: 23505 on batch retries row-by-row so non-duplicate siblings still insert', async () => {
  setupMockStorage();
  clearOutbox();
  enqueueOutbox({
    id: 'batch_23505',
    type: 'buyMany',
    userId: 'u1',
    payload: [
      { id: 'dup_row', game: 'power655', draw_id: 1 },
      { id: 'fresh_row', game: 'power655', draw_id: 1 },
    ],
    createdAt: 1000,
  });

  const savedIds: string[] = [];
  const res = await flushOutbox({
    from: () => ({
      insert: async (rows: { id: string }[]) => {
        if (rows.length === 2) {
          return { error: { code: '23505', message: 'duplicate key' } };
        }
        if (rows[0].id === 'dup_row') {
          return { error: { code: '23505', message: 'duplicate key' } };
        }
        savedIds.push(rows[0].id);
        return { error: null };
      },
    }),
  });
  assert.deepEqual(res, { synced: 1, remaining: 0 });
  assert.deepEqual(savedIds, ['fresh_row']);
});
