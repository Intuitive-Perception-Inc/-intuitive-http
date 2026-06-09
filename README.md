# @intuitive/http

A lightweight, TypeScript-first HTTP client built on the native `fetch` API. It adds a structured interceptor pipeline, typed context tokens for passing metadata through the request lifecycle, automatic JSON serialization, Zod schema validation, and a factory for creating isolated per-API client instances.

---

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Common Examples](#common-examples)
- [Interceptors](#interceptors)
- [Context Tokens](#context-tokens)
- [API Reference](#api-reference)

---

## Installation

```bash
npm install @intuitive/http
```

```bash
yarn add @intuitive/http
```

> **Peer dependency:** `zod` v4 is required for schema validation support.

---

## Quick Start

The library ships a ready-to-use default client (`request`) and a factory (`createFetchClient`) for creating isolated instances scoped to a base URL.

```typescript
// Use the default global client
import { request } from '@intuitive-perception/http';

const user = await request<User>('/api/users/1');

// Create an isolated client bound to a base URL
import { createFetchClient } from '@intuitive-perception/http';

const apiClient = createFetchClient('https://api.example.com');
const products = await apiClient<Product[]>('/products');
```

---

## Common Examples

### GET request with typed response

```typescript
import { createFetchClient } from '@intuitive-perception/http';

type User = { id: number; name: string; email: string };

const client = createFetchClient('https://api.example.com');

const user = await client<User>('/users/42');
console.log(user.name);
```

---

### GET with Zod schema validation

The response is parsed and validated against the schema. If validation fails the returned promise rejects with a Zod error.

```typescript
import { createFetchClient } from '@intuitive-perception/http';
import { z } from 'zod';

const UserSchema = z.object({
    id: z.number(),
    name: z.string(),
    email: z.string().email(),
});

const client = createFetchClient('https://api.example.com');

const user = await client('/users/42', { schema: UserSchema });
// user is fully typed as z.infer<typeof UserSchema>
console.log(user.email);
```

---

### POST with a JSON body

Plain objects passed as `body` are automatically serialized to JSON and the `Content-Type: application/json` header is set automatically.

```typescript
const client = createFetchClient('https://api.example.com');

const created = await client<User>('/users', {
    method: 'POST',
    body: { name: 'Alice', email: 'alice@example.com' },
});
```

---

### URL path parameters

Use `{placeholder}` syntax in the URL and supply values via `params`.

```typescript
const client = createFetchClient('https://api.example.com');

const post = await client<Post>('/users/{userId}/posts/{postId}', {
    params: { userId: '42', postId: '7' },
});
// Resolves to: /users/42/posts/7
```

---

### Query string parameters

```typescript
const client = createFetchClient('https://api.example.com');

const results = await client<SearchResult[]>('/search', {
    query: { q: 'typescript', page: '2', limit: '20' },
});
// Resolves to: /search?q=typescript&page=2&limit=20
```

---

### Non-JSON response types

```typescript
const client = createFetchClient('https://api.example.com');

// Plain text
const html = await client('/page', { responseType: 'text' });

// Binary blob (e.g. file download)
const blob = await client('/files/report.pdf', { responseType: 'blob' });

// ArrayBuffer
const buffer = await client('/data', { responseType: 'arrayBuffer' });

// Uint8Array
const bytes = await client('/data', { responseType: 'bytes' });

// Streaming
const stream = await client('/events', { responseType: 'stream' });
```

---

### File upload with FormData

When `body` is a `FormData` instance the `Content-Type` header is intentionally left unset so the browser can populate the correct `multipart/form-data` boundary automatically.

```typescript
const client = createFetchClient('https://api.example.com');

const form = new FormData();
form.append('avatar', fileInput.files[0]);

await client('/users/42/avatar', {
    method: 'PUT',
    body: form,
});
```

---

### Error handling

Non-2xx responses are thrown as `Error` instances. The error message is the raw response body text, or the parsed JSON error object when the body is valid JSON.

```typescript
const client = createFetchClient('https://api.example.com');

try {
    const data = await client<User>('/users/999');
} catch (err) {
    console.error('Request failed:', err.message);
}
```

---

## Interceptors

Interceptors let you hook into the request and response pipeline for cross-cutting concerns such as authentication, logging, error normalisation, and caching.

Each `FetchClient` instance maintains its **own independent interceptor stack**. Interceptors added to one client do not affect another.

Interceptors run in **registration order** and each one must call `next()` to continue the chain.

---

### `client.addRequestInterceptors(interceptor)`

Registers one or more request interceptors. A request interceptor receives the pending `FetchParams` (`{ url, init }`) and a `next` function. Call `next()` to proceed, optionally passing a modified `FetchParams` object.

```typescript
import { createFetchClient, FetchParams } from '@intuitive-perception/http';

const client = createFetchClient('https://api.example.com');

// Single interceptor — attach an auth token to every request
client.addRequestInterceptors(async (params: FetchParams, next) => {
    const token = localStorage.getItem('auth_token');
    return next({
        ...params,
        init: {
            ...params.init,
            headers: {
                ...(params.init?.headers as Record<string, string>),
                Authorization: `Bearer ${token}`,
            },
        },
    });
});

// Multiple interceptors registered at once
client.addRequestInterceptors([
    async (params, next) => {
        console.log(`[request] ${params.init?.method ?? 'GET'} ${params.url}`);
        return next();
    },
    async (params, next) => {
        const result = await next();
        return result;
    },
]);
```

---

### `client.addResponseInterceptors(interceptor)`

Registers one or more response interceptors. A response interceptor receives the raw parsed response value and a `next` function. Call `next()` to continue, optionally passing a transformed response value.

```typescript
import { createFetchClient } from '@intuitive-perception/http';

const client = createFetchClient('https://api.example.com');

// Unwrap a common API envelope: { data: T, meta: {...} } → T
client.addResponseInterceptors(async (response, next) => {
    if (response && typeof response === 'object' && 'data' in (response as object)) {
        return next((response as { data: unknown }).data);
    }
    return next();
});

// Logging interceptor
client.addResponseInterceptors(async (response, next) => {
    console.log('[response]', response);
    return next();
});
```

---

### `client.addInterceptors(interceptors)`

Registers request and response interceptors together in a single call. Accepts a single pair object or an array of pair objects.

```typescript
import { createFetchClient } from '@intuitive-perception/http';

const client = createFetchClient('https://api.example.com');

// Single pair
client.addInterceptors({
    request: async (params, next) => {
        console.log('[req]', params.url);
        return next();
    },
    response: async (response, next) => {
        console.log('[res]', response);
        return next();
    },
});

// Array of pairs — useful for registering a modular plugin's interceptors
client.addInterceptors([
    {
        request: async (params, next) => {
            // add correlation ID header
            return next({
                ...params,
                init: {
                    ...params.init,
                    headers: {
                        ...(params.init?.headers as Record<string, string>),
                        'X-Correlation-Id': crypto.randomUUID(),
                    },
                },
            });
        },
    },
    {
        response: async (response, next) => {
            // normalise errors
            return next(response);
        },
    },
]);
```

---

## Context Tokens

**Context tokens** are typed keys used to attach arbitrary metadata to a request's `FetchContext`. Interceptors can read context values to make conditional decisions — such as whether to apply caching, which tenant to target, or whether to skip auth — without coupling that logic to the call site.

A `FetchContextToken<T>` carries a **default value** of type `T`. When a token has not been explicitly set on the context, `context.get(token)` returns that default.

`FetchContext` is **immutable** — every `set()` and `delete()` call returns a new context, leaving the original unchanged.

---

### Defining tokens

Define tokens once, typically in a shared module, and import them wherever needed.

```typescript
import { FetchContextToken } from '@intuitive-perception/http';

// Default: caching is disabled
export const CACHING_ENABLED = new FetchContextToken<boolean>(false);

// Default: no custom cache TTL
export const CACHE_TTL_SECONDS = new FetchContextToken<number>(60);
```

---

### Setting token values on a request

Pass a configured `FetchContext` via the `context` property of `FetchInit`.

```typescript
import { createFetchClient, FetchContext } from '@intuitive/http';
import { CACHING_ENABLED, CACHE_TTL_SECONDS } from './tokens';

const client = createFetchClient('https://api.example.com');

const context = new FetchContext()
    .set(CACHING_ENABLED, true)
    .set(CACHE_TTL_SECONDS, 300);

const products = await client<Product[]>('/products', { context });
```

---

### Reading token values inside an interceptor

The interceptor reads the token value from `params.init.context` and branches accordingly.

```typescript
import { createFetchClient, FetchContext } from '@intuitive/http';
import { CACHING_ENABLED, CACHE_TTL_SECONDS } from './tokens';

const client = createFetchClient('https://api.example.com');

const cache = new Map<string, { value: unknown; expiresAt: number }>();

client.addRequestInterceptors(async (params, next) => {
    const context: FetchContext = params.init?.context ?? new FetchContext();
    const cachingEnabled = context.get(CACHING_ENABLED);

    if (!cachingEnabled) {
        return next();
    }

    const ttl = context.get(CACHE_TTL_SECONDS);
    const cacheKey = params.url;
    const cached = cache.get(cacheKey);

    if (cached && Date.now() < cached.expiresAt) {
        // Short-circuit the request by returning a synthetic response
        // (skip calling next and handle in the response interceptor instead)
        return next({
            ...params,
            init: {
                ...params.init,
                headers: {
                    ...(params.init?.headers as Record<string, string>),
                    'X-Cache': 'HIT',
                },
            },
        });
    }

    return next();
});

client.addResponseInterceptors(async (response, next) => {
    // Store successful responses in the cache
    return next(response);
});

// Call site — opt in to caching for this specific request
const context = new FetchContext()
    .set(CACHING_ENABLED, true)
    .set(CACHE_TTL_SECONDS, 120);

const data = await client<Product[]>('/products', { context });
```

---

## API Reference

---

### `createFetchClient(baseUrl?)`

Factory function that creates and returns a new `FetchClient` instance.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `baseUrl` | `string` | No | Base URL prepended to every request URL made by this instance. |

**Returns:** `FetchClient`

---

### `request`

A pre-created `FetchClient` instance with no base URL. Suitable for one-off requests or when base URL management is handled elsewhere.

```typescript
import { request } from '@intuitive/http';
```

---

### `FetchClient` (callable)

A `FetchClient` instance is a callable function. It accepts a URL and optional `FetchInit` configuration and returns a `Promise` whose type is determined by `responseType` and `schema`.

```typescript
client(url: string, init?: FetchInit): Promise<T>
```

#### Overload return types

| Condition | Return type |
|---|---|
| `responseType` omitted or `'json'`, no `schema` | `Promise<T>` (generic, defaults to `unknown`) |
| `responseType: 'json'` with `schema: ZodSchema<T>` | `Promise<z.infer<T>>` |
| `responseType: 'text'` | `Promise<string>` |
| `responseType: 'blob'` | `Promise<Blob>` |
| `responseType: 'arrayBuffer'` | `Promise<ArrayBuffer>` |
| `responseType: 'bytes'` | `Promise<Uint8Array>` |
| `responseType: 'stream'` | `Promise<ReadableStream<Uint8Array> \| null>` |

---

### `FetchClient.addRequestInterceptors(interceptor)`

Appends one or more request interceptors to this client's pipeline.

| Parameter | Type | Description |
|---|---|---|
| `interceptor` | `RequestInterceptor \| RequestInterceptor[]` | A single interceptor function or an array of them. |

**Returns:** `void`

---

### `FetchClient.addResponseInterceptors(interceptor)`

Appends one or more response interceptors to this client's pipeline.

| Parameter | Type | Description |
|---|---|---|
| `interceptor` | `ResponseInterceptor \| ResponseInterceptor[]` | A single interceptor function or an array of them. |

**Returns:** `void`

---

### `FetchClient.addInterceptors(interceptors)`

Convenience method for registering request and response interceptors together.

| Parameter | Type | Description |
|---|---|---|
| `interceptors` | `InterceptorPair \| InterceptorPair[]` | A single `{ request?, response? }` pair or an array of pairs. |

**Returns:** `void`

---

### `FetchInit`

Extends the native `RequestInit` with additional properties.

| Property | Type | Default | Description |
|---|---|---|---|
| `params` | `Record<string, string>` | — | Replaces `{key}` path segments in the URL. |
| `query` | `Record<string, string>` | — | Appended to the URL as query string parameters. |
| `context` | `FetchContext` | `new FetchContext()` | Context token map passed to interceptors. |
| `schema` | `ZodSchema<any>` | — | Zod schema to parse and validate the JSON response. You do not have to provide a template value for this. It will infer the type from the schema. |
| `body` | `BodyInit \| object` | — | Request body. Plain objects are JSON-serialized automatically. |
| `responseType` | `'json' \| 'text' \| 'blob' \| 'arrayBuffer' \| 'bytes' \| 'stream'` | `'json'` | How the response body is read. |

> All standard `RequestInit` properties (`method`, `headers`, `signal`, `credentials`, etc.) are also accepted.

---

### `FetchParams`

The object passed through the **request interceptor** chain.

```typescript
type FetchParams = { url: string; init?: FetchInit }
```

| Property | Type | Description |
|---|---|---|
| `url` | `string` | The request URL (after path param substitution and query string expansion). |
| `init` | `FetchInit` | The full request configuration, including the active `FetchContext`. |

---

### `FetchContext`

An immutable, typed key-value map for carrying metadata through the request lifecycle. Every mutating method returns a **new** `FetchContext` instance.

#### Constructor

```typescript
new FetchContext()
```

Creates an empty context.

#### Methods

| Method | Signature | Description |
|---|---|---|
| `set` | `set<T>(token: FetchContextToken<T>, value: T): FetchContext` | Returns a new context with the token mapped to `value`. |
| `get` | `get<T>(token: FetchContextToken<T>): T` | Returns the value for the token, or the token's default value if not set. |
| `delete` | `delete<T>(token: FetchContextToken<T>): FetchContext` | Returns a new context with the token removed. |

---

### `FetchContextToken<T>`

A typed token that serves as both a key and a holder of a default value for `FetchContext`.

#### Constructor

```typescript
new FetchContextToken<T>(defaultValue: T)
```

| Parameter | Type | Description |
|---|---|---|
| `defaultValue` | `T` | The value returned by `context.get(token)` when the token has not been explicitly set. |

#### Methods

| Method | Signature | Description |
|---|---|---|
| `get` | `get(): T` | Returns the token's default value. |

---

### `RequestInterceptor`

```typescript
type RequestInterceptor = (
    fetchParams: FetchParams,
    next: (cfg?: FetchParams) => Promise<FetchParams>
) => Promise<FetchParams>
```

| Parameter | Type | Description |
|---|---|---|
| `fetchParams` | `FetchParams` | The current request parameters. |
| `next` | `(cfg?: FetchParams) => Promise<FetchParams>` | Calls the next interceptor. Pass a `FetchParams` to override; omit to forward unchanged. |

---

### `ResponseInterceptor`

```typescript
type ResponseInterceptor = (
    response: unknown,
    next: (response?: unknown) => Promise<unknown>
) => Promise<unknown>
```

| Parameter | Type | Description |
|---|---|---|
| `response` | `unknown` | The current (potentially already-transformed) response value. |
| `next` | `(response?: unknown) => Promise<unknown>` | Calls the next interceptor. Pass a new value to transform; omit to forward unchanged. |

---

### `ServerError`

Shape of error objects returned by servers and thrown on non-2xx responses.

```typescript
type ServerError = {
    type: 'ServerError' | 'NotificationError';
    message: string;
    stack?: string;
}
```

---

## License

ISC
