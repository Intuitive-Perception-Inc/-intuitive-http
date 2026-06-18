# @intuitive-perception/utils

A lightweight, type-safe HTTP utility library that wraps the native Fetch API with Angular-style request/response interceptors, immutable context tokens, and a multi-level array sort utility.

## Overview

`@intuitive-perception/utils` provides two primary capabilities:

**HTTP client** — `createFetchClient` returns a scoped `FetchClient` with:
- Configurable base URL
- Automatic JSON serialization and `Content-Type` header injection
- Path parameter substitution (`{id}`) and query string helpers
- Zod schema validation on JSON responses
- Chainable request and response interceptors scoped per client instance
- Angular-style context tokens for passing per-request metadata through the interceptor chain
- All response body formats: JSON, text, Blob, ArrayBuffer, Uint8Array, and ReadableStream

**Array sort** — `sortArray` sorts arrays in place with multi-level `then-by` support, callback-based keys, configurable sort direction per level, and explicit `null`/`undefined` placement.

---

## Installation

```bash
npm install @intuitive-perception/utils
```

---

## Quick Start

```typescript
import { createFetchClient } from '@intuitive-perception/utils';

const api = createFetchClient('https://api.example.com');

// GET /users/42 → parsed as JSON, typed as T
const user = await api<{ id: number; name: string }>('/users/42');
console.log(user.name);
```

---

## API Reference

### `createFetchClient(baseUrl?)`

Creates a new, independent `FetchClient` instance. Each instance maintains its own interceptor list; interceptors registered on one client never affect another.

```typescript
function createFetchClient(baseUrl?: string): FetchClient;
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `baseUrl` | `string` | Optional. Prepended to every request URL as `` `${baseUrl}/${url}` ``. |

**Returns:** A `FetchClient` — a callable function with interceptor-registration methods attached.

> Interceptors are stored in a `WeakMap` keyed by client instance. When a client is garbage-collected, its interceptors are freed automatically.

---

### `request`

A pre-built default `FetchClient` with no base URL, suitable for one-off requests.

```typescript
import { request } from '@intuitive-perception/utils';

const data = await request<{ version: string }>('https://api.example.com/status');
```

---

### `FetchClient`

The callable returned by `createFetchClient`. It is overloaded to return the correct TypeScript type based on the options provided.

#### Call signatures

```typescript
// Generic JSON response
client<T = unknown>(url: string): Promise<T>;
client<T = unknown>(url: string, init?: FetchInit): Promise<T>;

// JSON with Zod schema — return type is inferred from the schema
client<T extends ZodSchema>(
  url: string,
  init: FetchInit & { schema: T; responseType?: 'json' }
): Promise<z.infer<T>>;

// Explicit response formats
client(url: string, init: FetchInit & { responseType: 'text' }): Promise<string>;
client(url: string, init: FetchInit & { responseType: 'blob' }): Promise<Blob>;
client(url: string, init: FetchInit & { responseType: 'arrayBuffer' }): Promise<ArrayBuffer>;
client(url: string, init: FetchInit & { responseType: 'bytes' }): Promise<Uint8Array>;
client(url: string, init: FetchInit & { responseType: 'stream' }): Promise<ReadableStream<Uint8Array> | null>;
```

#### Interceptor methods

```typescript
// Register one or more request interceptors on this client
client.addRequestInterceptors(interceptor: RequestInterceptor | RequestInterceptor[]): void;

// Register one or more response interceptors on this client
client.addResponseInterceptors(interceptor: ResponseInterceptor | ResponseInterceptor[]): void;

// Register a paired request/response pair (or array of pairs) in one call
client.addInterceptors(
  interceptors:
    | { request?: RequestInterceptor; response?: ResponseInterceptor }
    | { request?: RequestInterceptor; response?: ResponseInterceptor }[]
): void;
```

---

### `FetchInit`

Extends the native `RequestInit` with additional options understood by the client.

```typescript
type FetchInit = RequestInit & {
  params?: Record<string, string>;
  query?: Record<string, string>;
  context?: FetchContext;
  schema?: ZodSchema<any>;
  body?: BodyInit | object;
  responseType?: 'json' | 'text' | 'blob' | 'arrayBuffer' | 'bytes' | 'stream';
};
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `params` | `Record<string, string>` | — | Replaces `{key}` placeholders in the URL path. e.g., `/users/{id}` with `params: { id: '5' }` → `/users/5`. |
| `query` | `Record<string, string>` | — | Appended to the URL as query string parameters. |
| `context` | `FetchContext` | Empty context | Immutable context token container threaded through the interceptor chain. |
| `schema` | `ZodSchema` | — | When set (with `responseType: 'json'`), the parsed JSON is validated against the schema. Throws `ZodError` on mismatch. |
| `body` | `BodyInit \| object` | — | Plain objects are automatically `JSON.stringify`-ed. `FormData`, `Blob`, `ArrayBuffer`, `URLSearchParams`, and `ReadableStream` are passed through unchanged. |
| `responseType` | `string` | `'json'` | How the response body is consumed. `'json'` is the default. |

**Automatic behaviors:**
- `Content-Type: application/json` is injected automatically unless the body is `FormData` or the header is already present.
- Non-2xx responses throw an `Error`. The library attempts to parse the error body as JSON first; if parsing fails, it throws with the raw response text.

---

### `FetchContextToken<T>`

A typed key used to read and write values in a `FetchContext`. Each token holds a **default value** that is returned when the token has not been set on a given context.

```typescript
class FetchContextToken<T> {
  constructor(defaultValue: T);
  get(): T; // Returns this token's own default value
}
```

Create one token per logical piece of per-request metadata:

```typescript
const AUTH_TOKEN    = new FetchContextToken<string | null>(null);
const CACHE_ENABLED = new FetchContextToken(false);
const RETRY_COUNT   = new FetchContextToken(3);
```

---

### `FetchContext`

An **immutable** map of context tokens to values. Every mutation method returns a new `FetchContext`; the original is never modified, making contexts safe to share across concurrent requests.

```typescript
class FetchContext {
  constructor();

  // Returns a new context with `token` set to `value`
  set<T>(token: FetchContextToken<T>, value: T): FetchContext;

  // Returns a new context with `token` removed
  delete<T>(token: FetchContextToken<T>): FetchContext;

  // Returns the value for `token`, or the token's default if not set
  get<T>(token: FetchContextToken<T>): T;
}
```

Chaining is the idiomatic way to build a context:

```typescript
const ctx = new FetchContext()
  .set(AUTH_TOKEN, 'eyJ...')
  .set(CACHE_ENABLED, true);
```

---

### `RequestInterceptor`

A function called before every `fetch` call. Receives the resolved request configuration and a `next` callback to continue the chain.

```typescript
type RequestInterceptor = (
  cfg: FetchParamsWithContext,
  next: (cfg?: FetchParamsWithContext) => Promise<FetchParamsWithContext>
) => Promise<FetchParamsWithContext>;
```

| Parameter | Description |
|-----------|-------------|
| `cfg` | Current request config: resolved URL, headers, context, `responseType`, and all other `FetchInit` fields. |
| `next` | Advances to the next interceptor. Pass a modified `cfg` to alter the request; omit the argument to pass through unchanged. |

Interceptors run in the order they were registered.

---

### `ResponseInterceptor`

A function called after the response body is consumed. Receives the original request config (for reading context tokens), the parsed response, and a `next` callback.

```typescript
type ResponseInterceptor = (
  cfg: FetchParamsWithContext,
  response: unknown,
  next: (cfg: FetchParamsWithContext, response: unknown) => Promise<unknown>
) => Promise<unknown>;
```

| Parameter | Description |
|-----------|-------------|
| `cfg` | The request config that produced this response. Use to read context tokens. |
| `response` | The parsed response body (type corresponds to `responseType`). |
| `next` | Advances to the next interceptor. Pass `cfg` and the (optionally modified) response. |

---

### `FetchParamsWithContext`

The fully-resolved request configuration visible inside interceptors.

```typescript
type FetchParamsWithContext = {
  url: string;
  init: {
    context: FetchContext;
    responseType: 'json' | 'text' | 'blob' | 'arrayBuffer' | 'bytes' | 'stream';
    headers: HeadersInit;
    // ...all other FetchInit / RequestInit fields
  };
};
```

---

### `sortArray`

Sorts an array in place with support for multi-level `then-by` criteria, callback-based sort keys, per-level direction control, and configurable `null`/`undefined` placement.

```typescript
// Sort by an object key
function sortArray<T>(
  array: T[],
  orderBy: keyof T,
  descending?: boolean | { descending?: boolean; descendNull?: boolean }
): T[];

// Sort by callback return value
function sortArray<T>(
  array: T[],
  orderBy: (item: T) => unknown,
  descending?: boolean | { descending?: boolean; descendNull?: boolean }
): T[];

// Multi-level sort — each element specifies its own key and direction
function sortArray<T>(
  array: T[],
  orderBy: Array<
    | keyof T
    | { [K in keyof T]?: boolean }                          // { key: isDescending }
    | ((item: T) => unknown)                                // simple callback (ascending)
    | { cb: (item: T) => unknown; descending: boolean }     // callback + explicit direction
  >,
  descending?: { descendNull?: boolean }
): T[];
```

**Options object:**

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `descending` | `boolean` | `false` | Sort direction for a single-key sort. |
| `descendNull` | `boolean` | `true` | When `true`, `null`/`undefined` values sort to the **end**. Set `false` to push them to the start. |

**Returns:** The sorted array. The input array is mutated and returned.

---

## Usage Examples

### Basic — GET, POST, path params, query params, and Zod validation

```typescript
import { createFetchClient } from '@intuitive-perception/utils';
import { z } from 'zod';

const api = createFetchClient('https://api.example.com');

// Simple GET with a generic type
const user = await api<{ id: number; name: string }>('/users/1');

// Path parameter substitution: {id} is replaced with '42'
const post = await api('/users/{id}/posts/{postId}', {
  params: { id: '42', postId: '7' },
});

// Query string: resolves to /search?q=typescript&limit=20
const results = await api('/search', {
  query: { q: 'typescript', limit: '20' },
});

// POST with an auto-serialized body
await api('/users', {
  method: 'POST',
  body: { name: 'Alice', email: 'alice@example.com' },
});

// Zod schema validation — throws ZodError if the shape doesn't match
const UserSchema = z.object({
  id: z.number(),
  name: z.string(),
  email: z.string().email(),
});

const validated = await api('/users/1', { schema: UserSchema });
// `validated` is typed as { id: number; name: string; email: string }
```

---

### Advanced — Interceptors, auth, and non-JSON responses

```typescript
import {
  createFetchClient,
  FetchContext,
  FetchContextToken,
  type RequestInterceptor,
  type ResponseInterceptor,
} from '@intuitive-perception/utils';

const api = createFetchClient('https://api.example.com');

// ── Context tokens ────────────────────────────────────────────────────────────

// Token for an optional auth token; default is null (unauthenticated)
const AUTH_TOKEN = new FetchContextToken<string | null>(null);

// Token that lets a call site opt out of auth for public endpoints
const SKIP_AUTH = new FetchContextToken(false);

// ── Request interceptor: inject Authorization header ──────────────────────────

const authInterceptor: RequestInterceptor = (cfg, next) => {
  if (cfg.init.context.get(SKIP_AUTH)) {
    return next(cfg); // pass through unchanged
  }

  const token = cfg.init.context.get(AUTH_TOKEN);
  if (!token) return next(cfg);

  return next({
    ...cfg,
    init: {
      ...cfg.init,
      headers: {
        ...cfg.init.headers,
        Authorization: `Bearer ${token}`,
      },
    },
  });
};

// ── Response interceptor: structured error logging ────────────────────────────

const loggingInterceptor: ResponseInterceptor = (cfg, response, next) => {
  console.debug(`[HTTP] ${cfg.init.method ?? 'GET'} ${cfg.url}`, response);
  return next(cfg, response);
};

api.addInterceptors({
  request: authInterceptor,
  response: loggingInterceptor,
});

// ── Making requests ───────────────────────────────────────────────────────────

// Authenticated request
const authCtx = new FetchContext().set(AUTH_TOKEN, 'eyJhbGciOiJIUzI1NiJ9...');

const profile = await api<{ id: number; email: string }>('/me', {
  context: authCtx,
});

// Public endpoint — skip auth
const publicCtx = new FetchContext().set(SKIP_AUTH, true);
const health = await api('/public/health', { context: publicCtx });

// ── Non-JSON response types ───────────────────────────────────────────────────

const imageBlob  = await api('/assets/logo.png',      { responseType: 'blob',        context: authCtx });
const csvText    = await api('/reports/export.csv',    { responseType: 'text',        context: authCtx });
const pdfBuffer  = await api('/documents/report.pdf',  { responseType: 'arrayBuffer', context: authCtx });
const eventStream = await api('/events/live',          { responseType: 'stream',      context: authCtx });

// ── Error handling: non-2xx throws Error ──────────────────────────────────────

try {
  await api('/admin/secret', { context: authCtx });
} catch (err) {
  // Message is the parsed JSON error body, or raw text if not JSON
  console.error('Request failed:', (err as Error).message);
}
```

---

### Response error interceptor — normalizing API-level errors

Many APIs return `HTTP 200` for every call but wrap business errors inside the response body (e.g., `{ success: false, code: "NOT_FOUND", message: "..." }`). A response interceptor is the right place to detect these envelope errors and convert them into thrown exceptions before they reach call-site code.

The client already throws a plain `Error` for non-2xx HTTP responses. The interceptor below adds a second layer that handles envelope-style errors in otherwise-successful responses.

```typescript
import {
  createFetchClient,
  type ResponseInterceptor,
} from '@intuitive-perception/utils';

// ── Custom error class ────────────────────────────────────────────────────────
class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// ── Client setup ──────────────────────────────────────────────────────────────
const api = createFetchClient('https://api.example.com');

// ── Response interceptor: detect envelope errors ──────────────────────────────
// Runs on every successful (2xx) response.
// If the body has `success: false`, throw a typed ApiError instead of
// letting the raw envelope propagate to call-site code.
const errorNormalizer: ResponseInterceptor = (cfg, response, next) => {
  const body = response as {
    success?: boolean;
    code?: string;
    message?: string;
  };

  if (body?.success === false) {
    return Promise.reject(
      new ApiError(
        body.code ?? 'UNKNOWN_ERROR',
        body.message ?? 'An unknown error occurred',
      ),
    );
  }

  return next(cfg, response);
};

api.addResponseInterceptors(errorNormalizer);

// ── Usage ─────────────────────────────────────────────────────────────────────
try {
  const user = await api<{ id: number; name: string }>('/users/999');
  console.log(user.name);
} catch (err) {
  if (err instanceof ApiError) {
    // Envelope error from the interceptor: business logic failed
    console.error(`API error [${err.code}]: ${err.message}`);
  } else {
    // Plain Error from the client: non-2xx HTTP status
    console.error('HTTP error:', (err as Error).message);
  }
}
```

**Layered error sources with this setup:**

| Source | Error type | Example condition |
|--------|-----------|-------------------|
| Client (built-in) | `Error` | HTTP 401, 404, 500, … |
| `errorNormalizer` interceptor | `ApiError` | `{ success: false }` in a 200 body |
| Zod schema validation | `ZodError` | Response shape doesn't match the schema |

---

### `sortArray` — multi-level, null-aware sorting

```typescript
import { sortArray } from '@intuitive-perception/utils';

interface Employee {
  firstName: string;
  lastName: string;
  department: string;
  salary: number | null;
}

const employees: Employee[] = [
  { firstName: 'Charlie', lastName: 'Brown',  department: 'HR',  salary: 70_000 },
  { firstName: 'Alice',   lastName: 'Walker', department: 'Eng', salary: null   },
  { firstName: 'Bob',     lastName: 'Smith',  department: 'Eng', salary: 90_000 },
  { firstName: 'Diana',   lastName: 'Prince', department: 'HR',  salary: 80_000 },
];

// Single key, ascending (default)
sortArray(employees, 'department');

// Single key, descending
sortArray(employees, 'salary', true);
// or
sortArray(employees, 'salary', { descending: true });

// Multi-level: department asc, then salary desc within each department
// Employees with null salary are placed at the end by default
sortArray(employees, [
  'department',
  { salary: true }, // { key: isDescending }
]);

// Move nulls to the start instead of the end
sortArray(employees, 'salary', { descendNull: false });

// Callback-based: sort by computed full name
sortArray(employees, item => `${item.lastName}, ${item.firstName}`);

// Mixed multi-level with per-level callback and explicit direction
sortArray(employees, [
  'department',
  {
    cb: item => item.salary ?? -1,
    descending: true,
  },
]);
```

---

## Context Tokens Guide

### What are context tokens?

Context tokens are typed keys for threading per-request metadata through the interceptor pipeline without coupling the call site to interceptor internals. The pattern mirrors Angular's `InjectionToken`: each token declares a **default value** and is used as a typed key on a `FetchContext` map.

Without tokens, you would need to pass flags through custom headers or other out-of-band mechanisms. Tokens provide a structured, type-safe alternative.

### How they work

**1. Define a token with a default value.**

```typescript
// Default: caching is disabled
const CACHE_ENABLED = new FetchContextToken(false);
// Default: 60-second TTL
const CACHE_TTL_MS  = new FetchContextToken(60_000);
```

**2. Read the token inside an interceptor.**

Interceptors receive `cfg.init.context` — a `FetchContext` holding any values the caller set. Calling `.get(token)` returns the caller-supplied value, or the token's default if none was provided.

```typescript
api.addResponseInterceptors((cfg, response, next) => {
  if (cfg.init.context.get(CACHE_ENABLED)) {
    const ttl = cfg.init.context.get(CACHE_TTL_MS);
    storeInCache(cfg.url, response, ttl);
  }
  return next(cfg, response);
});
```

**3. Supply values at the call site.**

```typescript
const ctx = new FetchContext()
  .set(CACHE_ENABLED, true)
  .set(CACHE_TTL_MS, 300_000); // 5 minutes

await api('/products', { context: ctx });
```

`FetchContext` is **immutable**: every `.set()` / `.delete()` returns a new instance. You can safely build a base context once and branch off it for specific requests.

```typescript
const baseCtx   = new FetchContext().set(AUTH_TOKEN, 'eyJ...');
const cachedCtx = baseCtx.set(CACHE_ENABLED, true); // new object; baseCtx unchanged
```

---

### Caching example with context tokens

The following is a complete, copy-pasteable example showing how to use context tokens to implement opt-in response caching.

```typescript
import {
  createFetchClient,
  FetchContext,
  FetchContextToken,
} from '@intuitive-perception/utils';

// ── Token definitions ─────────────────────────────────────────────────────────
const CACHE_ENABLED = new FetchContextToken(false);   // opt-in; default = off
const CACHE_TTL_MS  = new FetchContextToken(60_000);  // default = 60 s

// ── In-memory cache ───────────────────────────────────────────────────────────
interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

function readCache<T>(url: string): T | null {
  const entry = cache.get(url);
  if (entry && entry.expiresAt > Date.now()) return entry.data as T;
  cache.delete(url); // expired
  return null;
}

// ── Client with caching response interceptor ──────────────────────────────────
const api = createFetchClient('https://api.example.com');

api.addResponseInterceptors((cfg, response, next) => {
  if (cfg.init.context.get(CACHE_ENABLED)) {
    const ttl = cfg.init.context.get(CACHE_TTL_MS);
    cache.set(cfg.url, { data: response, expiresAt: Date.now() + ttl });
  }
  return next(cfg, response);
});

// ── Helper that checks cache before issuing a network request ─────────────────
async function cachedFetch<T>(url: string, ttlMs?: number): Promise<T> {
  const hit = readCache<T>(url);
  if (hit !== null) return hit;

  const context = new FetchContext()
    .set(CACHE_ENABLED, true)
    .set(CACHE_TTL_MS, ttlMs ?? 60_000);

  return api<T>(url, { context });
}

// ── Usage ─────────────────────────────────────────────────────────────────────

// First call: cache miss → hits the network, stores result for 5 minutes
const products = await cachedFetch<{ id: number; name: string }[]>(
  '/products',
  300_000,
);

// Subsequent calls within the TTL: served from the in-memory cache
const sameProducts = await cachedFetch<{ id: number; name: string }[]>(
  '/products',
  300_000,
);

// A normal request without caching — CACHE_ENABLED falls back to its
// default value of `false`, so the response interceptor skips caching
const freshUser = await api<{ id: number; name: string }>('/users/1');
```

**Key points:**
- Token defaults act as the "do nothing" baseline. Interceptors that read `CACHE_ENABLED` skip caching on any request that doesn't explicitly opt in.
- `new FetchContext().set(...).set(...)` builds contexts immutably — safe to construct once and reuse across concurrent requests.
- Each token governs one concern (on/off, TTL). Add more tokens to control cache namespace, max size, or stale-while-revalidate behavior without changing the interceptor signature.
- When the `api` client is garbage-collected, its interceptors are released automatically via the internal `WeakMap`.
