import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DEFAULT_PLAN } from './planner.ts';
import { msFromVN } from './schedule.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';
const { useNow, useCtx, EVENT_COOLDOWN_MS } = await import('../app/hooks.ts');
const React = (await import('react')).default;
const { todayRows, monthRows, ledger } = await import('./app.ts');
type Ctx = import('./app.ts').Ctx;

type HookSlot =
  | [unknown, (val: unknown) => void]
  | { current: unknown }
  | { deps?: unknown[]; cleanup?: () => void }
  | { fn: unknown; deps?: unknown[] }
  | { val: unknown; deps?: unknown[] };

function createHookHarness() {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;

  const windowListeners = new Map<string, Array<() => void>>();
  const docListeners = new Map<string, Array<() => void>>();

  (globalThis as unknown as { window: unknown }).window = {
    addEventListener: (type: string, cb: () => void) => {
      const list = windowListeners.get(type) ?? [];
      list.push(cb);
      windowListeners.set(type, list);
    },
    removeEventListener: (type: string, cb: () => void) => {
      const list = windowListeners.get(type) ?? [];
      windowListeners.set(
        type,
        list.filter((fn) => fn !== cb),
      );
    },
  };

  const docState = {
    visibilityState: 'visible' as 'visible' | 'hidden',
    addEventListener: (type: string, cb: () => void) => {
      const list = docListeners.get(type) ?? [];
      list.push(cb);
      docListeners.set(type, list);
    },
    removeEventListener: (type: string, cb: () => void) => {
      const list = docListeners.get(type) ?? [];
      docListeners.set(
        type,
        list.filter((fn) => fn !== cb),
      );
    },
  };
  (globalThis as unknown as { document: unknown }).document = docState;

  function renderHook<T>(hookFn: () => T) {
    const hooks: HookSlot[] = [];
    let cleanups: Array<() => void> = [];
    let currentHook = 0;
    const result = { current: undefined as unknown as T };

    const dispatcher = {
      useState: (initial: unknown) => {
        const idx = currentHook++;
        if (hooks[idx] === undefined) {
          hooks[idx] = [
            typeof initial === 'function'
              ? (initial as () => unknown)()
              : initial,
            (val: unknown) => {
              const current = (
                hooks[idx] as [unknown, (v: unknown) => void]
              )[0];
              (hooks[idx] as [unknown, (v: unknown) => void])[0] =
                typeof val === 'function'
                  ? (val as (prev: unknown) => unknown)(current)
                  : val;
            },
          ];
        }
        return hooks[idx];
      },
      useRef: (initial: unknown) => {
        const idx = currentHook++;
        if (hooks[idx] === undefined) {
          hooks[idx] = { current: initial };
        }
        return hooks[idx];
      },
      useEffect: (fn: () => unknown, deps?: unknown[]) => {
        const idx = currentHook++;
        const prev = hooks[idx] as
          | { deps?: unknown[]; cleanup?: () => void }
          | undefined;
        const hasChanged =
          !prev || !deps || deps.some((d, i) => d !== prev.deps?.[i]);
        if (hasChanged) {
          if (prev?.cleanup) prev.cleanup();
          const cleanup = fn();
          const cleanupFn =
            typeof cleanup === 'function' ? (cleanup as () => void) : undefined;
          hooks[idx] = {
            deps,
            cleanup: cleanupFn,
          };
          if (cleanupFn) cleanups.push(cleanupFn);
        }
      },
      useCallback: (fn: unknown, deps?: unknown[]) => {
        const idx = currentHook++;
        const prev = hooks[idx] as
          | { fn: unknown; deps?: unknown[] }
          | undefined;
        const hasChanged =
          !prev || !deps || deps.some((d, i) => d !== prev.deps?.[i]);
        if (hasChanged) {
          hooks[idx] = { fn, deps };
          return fn;
        }
        return prev?.fn;
      },
      useMemo: (fn: () => unknown, deps?: unknown[]) => {
        const idx = currentHook++;
        const prev = hooks[idx] as
          | { val: unknown; deps?: unknown[] }
          | undefined;
        const hasChanged =
          !prev || !deps || deps.some((d, i) => d !== prev.deps?.[i]);
        if (hasChanged) {
          const val = fn();
          hooks[idx] = { val, deps };
          return val;
        }
        return prev?.val;
      },
    };

    const internals = (
      React as unknown as {
        __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: {
          H: unknown;
        };
      }
    ).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const prevDispatcher = internals.H;

    const execute = () => {
      currentHook = 0;
      internals.H = dispatcher;
      try {
        result.current = hookFn();
      } finally {
        internals.H = prevDispatcher;
      }
    };

    execute();

    return {
      result,
      rerender: execute,
      unmount: () => {
        try {
          for (const cleanup of cleanups) cleanup();
          cleanups = [];
        } finally {
          internals.H = prevDispatcher;
        }
      },
    };
  }

  return {
    renderHook,
    fireWindow: (event: string) => {
      const list = windowListeners.get(event) ?? [];
      for (const fn of list) fn();
    },
    fireDocument: (event: string) => {
      const list = docListeners.get(event) ?? [];
      for (const fn of list) fn();
    },
    docState,
    cleanup: () => {
      (globalThis as unknown as { window: unknown }).window = origWindow;
      (globalThis as unknown as { document: unknown }).document = origDocument;
    },
  };
}

const base = {
  settings: {
    salt: 'VF-2026',
    budget: 1_000_000,
    buyTime: '17:30',
    avoidPopular: true,
    startDate: '2026-11-08',
    email: null,
    plan: DEFAULT_PLAN,
  },
  settlements: {},
  lastSync: null,
  history: [],
  jackpotRuns: [],
  signal: {
    max3d: { unit: 6, weak: true, z: 2.75, pooledZ: 4.3 },
    max3dpro: { unit: 6, weak: false, z: 3.43, pooledZ: 4.3 },
  },
  last: {
    power655: { draw_id: 1421, draw_date: '2026-11-07' },
    mega645: { draw_id: 1585, draw_date: '2026-11-06' },
    lotto535: { draw_id: 994, draw_date: '2026-11-07' },
    max3d: { draw_id: 1155, draw_date: '2026-11-06' },
    max3dpro: { draw_id: 802, draw_date: '2026-11-07' },
    bingo18: { draw_id: 195112, draw_date: '2026-11-07' },
  },
} as const;

test('useNow: default interval parameter is 60000ms', () => {
  assert.equal(typeof useNow, 'function');
  const fnStr = useNow.toString();
  assert.ok(
    fnStr.includes('60000') || fnStr.includes('60_000'),
    'useNow defaults to 60000ms',
  );
});

test('app/clock.tsx: accepts target closing timestamp and manages internal 1-second tick interval', () => {
  const clockSource = fs.readFileSync(path.resolve('app/clock.tsx'), 'utf-8');
  assert.ok(
    clockSource.includes('target?: number'),
    'Clock accepts target prop',
  );
  assert.ok(
    clockSource.includes('onExpire?: () => void'),
    'Clock accepts onExpire callback',
  );
  assert.ok(
    clockSource.includes('hết hạn'),
    'Clock handles expiration with "hết hạn"',
  );
  assert.ok(
    clockSource.includes('setTimeout') || clockSource.includes('setInterval'),
    'Clock manages its own internal tick',
  );
  assert.ok(
    clockSource.includes('onExpireRef.current?.()') ||
      clockSource.includes('onExpire?.()'),
    'Clock calls onExpire when reaching zero',
  );
});

test('Plan & Results memoization contracts', () => {
  const ctx = { ...base, tickets: [] } as unknown as Ctx;
  const now1 = msFromVN('2026-11-10', 10, 0);
  const now2 = now1 + 500; // 500ms later (within the same minute)

  // todayRows output only needs recomputation when minute boundary or tickets change
  const rows1 = todayRows(ctx, now1);
  const rows2 = todayRows(ctx, now2);
  assert.deepEqual(
    rows1,
    rows2,
    'todayRows produce identical rows within the same minute',
  );

  // monthRows is independent of second ticks
  const m1 = monthRows(ctx, 2026, 11);
  const m2 = monthRows(ctx, 2026, 11);
  assert.deepEqual(m1, m2, 'monthRows is identical and independent of now');

  // ledger totals only depend on ctx and minuteNow
  const L1 = ledger(ctx, now1);
  const L2 = ledger(ctx, now2);
  assert.equal(L1.cost, L2.cost);
  assert.equal(L1.actual, L2.actual);
  assert.equal(L1.net, L2.net);
});

test('useCtx: concurrent reload calls share a single loadCtx execution', async () => {
  const env = createHookHarness();
  try {
    let fetchCount = 0;
    let pendingResolve: ((val: Ctx) => void) | null = null;

    const mockFetch = () => {
      fetchCount++;
      return new Promise<Ctx>((resolve) => {
        pendingResolve = resolve;
      });
    };

    const { result, unmount } = env.renderHook(() => useCtx(mockFetch));

    // Mount triggers the initial reload
    assert.equal(fetchCount, 1, 'Initial reload triggered on mount');
    assert.ok(pendingResolve, 'Initial fetch is in-flight');

    // Trigger two additional reload calls concurrently while the first fetch is in flight
    const p1 = result.current.reload();
    const p2 = result.current.reload();

    assert.equal(
      fetchCount,
      1,
      'No new network fetch started during in-flight fetch',
    );
    assert.equal(
      p1,
      p2,
      'Concurrent reload calls return the exact same in-flight promise',
    );

    // Settle the pending fetch
    const resolver = pendingResolve;
    if (resolver) (resolver as (val: unknown) => void)(base);
    await p1;

    assert.equal(
      fetchCount,
      1,
      'Still only 1 fetch execution after settlement',
    );

    // Subsequent reload after settling initiates a new fetch
    const p3 = result.current.reload();
    assert.equal(
      fetchCount,
      2,
      'New fetch initiated after previous one settled',
    );
    assert.notEqual(p3, p1, 'New promise returned for subsequent reload');
    if (pendingResolve) (pendingResolve as (val: unknown) => void)(base);
    await p3;

    unmount();
  } finally {
    env.cleanup();
  }
});

test('useCtx: simultaneous focus and visibility events trigger only one network fetch', async () => {
  const env = createHookHarness();
  try {
    let fetchCount = 0;
    const mockFetch = async () => {
      fetchCount++;
      await new Promise((r) => setTimeout(r, 10));
      return base as unknown as Ctx;
    };

    const { result, unmount } = env.renderHook(() => useCtx(mockFetch));
    await result.current.reload();

    // Advance time past initial mount cooldown window
    await new Promise((r) => setTimeout(r, EVENT_COOLDOWN_MS + 20));

    // Simulate simultaneous focus and visibilitychange events in the same event loop turn
    const beforeSimultaneous = fetchCount;
    env.fireDocument('visibilitychange');
    env.fireWindow('focus');

    // Wait for in-flight fetch to complete
    await new Promise((r) => setTimeout(r, 50));

    assert.equal(
      fetchCount - beforeSimultaneous,
      1,
      'Simultaneous focus and visibilitychange events triggered exactly one network fetch',
    );

    unmount();
  } finally {
    env.cleanup();
  }
});

test('useCtx: request failure clears inflight reference and allows subsequent retry', async () => {
  const env = createHookHarness();
  try {
    let shouldFail = true;
    let fetchCount = 0;

    const mockFetch = async () => {
      fetchCount++;
      await new Promise((r) => setTimeout(r, 10));
      if (shouldFail) {
        throw new Error('Connection refused');
      }
      return base as unknown as Ctx;
    };

    const { result, rerender, unmount } = env.renderHook(() =>
      useCtx(mockFetch),
    );

    // Wait for failed reload to complete
    await result.current.reload();
    rerender();
    assert.equal(
      result.current.err,
      'Connection refused',
      'Error recorded on failure',
    );

    // Inflight reference is cleared; subsequent reload can retry
    shouldFail = false;
    await result.current.reload();
    rerender();
    assert.equal(result.current.err, '', 'Error cleared on successful retry');
    assert.deepEqual(result.current.ctx, base, 'Context loaded successfully');
    assert.equal(
      fetchCount,
      2,
      'Both attempts executed separate network fetches',
    );

    unmount();
  } finally {
    env.cleanup();
  }
});

test('useCtx: document visibility check suppresses automatic reloads when hidden', async () => {
  const env = createHookHarness();
  try {
    let fetchCount = 0;
    const mockFetch = async () => {
      fetchCount++;
      return base as unknown as Ctx;
    };

    const { unmount } = env.renderHook(() => useCtx(mockFetch));
    await new Promise((r) => setTimeout(r, 10));
    const countAfterMount = fetchCount;

    // Document is hidden
    env.docState.visibilityState = 'hidden';

    // Wait past cooldown
    await new Promise((r) => setTimeout(r, EVENT_COOLDOWN_MS + 20));

    env.fireDocument('visibilitychange');
    env.fireWindow('focus');
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(
      fetchCount,
      countAfterMount,
      'No reloads triggered when document is hidden',
    );

    // Document becomes visible
    env.docState.visibilityState = 'visible';
    env.fireDocument('visibilitychange');
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(
      fetchCount,
      countAfterMount + 1,
      'Reload triggered once document is visible',
    );

    unmount();
  } finally {
    env.cleanup();
  }
});

test('useCtx: unmounting during active fetch discards state updates', async () => {
  const env = createHookHarness();
  try {
    let resolveFetch: ((val: Ctx) => void) | null = null;
    const mockFetch = () =>
      new Promise<Ctx>((resolve) => {
        resolveFetch = resolve;
      });

    const { result, unmount } = env.renderHook(() => useCtx(mockFetch));

    assert.equal(result.current.ctx, null, 'Context is initially null');

    // Unmount while fetch is pending
    unmount();

    // Settle fetch after unmount
    if (resolveFetch) (resolveFetch as (val: unknown) => void)(base);
    await new Promise((r) => setTimeout(r, 20));

    // State update was discarded, ctx remains null
    assert.equal(
      result.current.ctx,
      null,
      'State update discarded after unmount',
    );
  } finally {
    env.cleanup();
  }
});

test('useCtx: event trigger postpones periodic interval execution', async () => {
  const env = createHookHarness();
  const origClearInterval = globalThis.clearInterval;
  const origSetInterval = globalThis.setInterval;

  let clearedIntervals = 0;
  let scheduledIntervals = 0;

  (globalThis as unknown as { clearInterval: unknown }).clearInterval = (
    id: unknown,
  ) => {
    clearedIntervals++;
    return origClearInterval(id as Parameters<typeof origClearInterval>[0]);
  };
  (globalThis as unknown as { setInterval: unknown }).setInterval = (
    fn: unknown,
    ms?: number,
    ...args: unknown[]
  ) => {
    scheduledIntervals++;
    return origSetInterval(
      fn as Parameters<typeof origSetInterval>[0],
      ms,
      ...args,
    );
  };

  try {
    const mockFetch = async () => base as unknown as Ctx;
    const { result, unmount } = env.renderHook(() => useCtx(mockFetch));
    await result.current.reload();

    const clearedBefore = clearedIntervals;
    const scheduledBefore = scheduledIntervals;

    // Advance past cooldown
    await new Promise((r) => setTimeout(r, EVENT_COOLDOWN_MS + 20));

    // Event trigger
    env.fireWindow('focus');
    await new Promise((r) => setTimeout(r, 20));

    assert.ok(
      clearedIntervals > clearedBefore,
      'Existing interval was cleared to postpone execution',
    );
    assert.ok(
      scheduledIntervals > scheduledBefore,
      'New interval was scheduled after event trigger',
    );

    unmount();
  } finally {
    globalThis.clearInterval = origClearInterval;
    globalThis.setInterval = origSetInterval;
    env.cleanup();
  }
});
