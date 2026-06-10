import z, { ZodSchema } from 'zod';
import { RequestInterceptor, requestInterceptors, ResponseInterceptor, responseInterceptors, addRequestInterceptors, addResponseInterceptors, addInterceptors } from "./interceptor";

function runRequestChain(interceptors: RequestInterceptor[], index: number, cfg: FetchParamsWithContext): Promise<FetchParamsWithContext> {
    if (index >= interceptors.length) return Promise.resolve(cfg);
    const next = (newCfg?: FetchParamsWithContext) => runRequestChain(interceptors, index + 1, newCfg ?? cfg);
    return interceptors[index](cfg, next);
}

function runResponseChain(interceptors: ResponseInterceptor[], index: number, cfg: FetchParamsWithContext, response: unknown): Promise<unknown> {
    if (index >= interceptors.length) return Promise.resolve(response);
    const next = (newResponse?: unknown) => runResponseChain(interceptors, index + 1, cfg, newResponse ?? response);
    return interceptors[index](cfg, response, next);
}



export type FetchInit = RequestInit & {
    params?: Record<string, string>,
    query?: Record<string, string>,
    context?: FetchContext,
    schema?: ZodSchema<any>,
    body?: BodyInit | object,
    responseType?: 'json' | 'text' | 'blob' | 'arrayBuffer' | 'bytes' | 'stream',
}

export class FetchContextToken<T> {
    value: T;

    constructor(value: T) {
        this.value = value;
    }

    get() {
        return this.value;
    }
}

export class FetchContext {
    private contextMap: Map<FetchContextToken<unknown>, FetchContextToken<unknown>>;

    private static newContext(map: Map<FetchContextToken<unknown>, FetchContextToken<unknown>>) {
        const context = new FetchContext();
        context.contextMap = map;
        return context;
    }

    constructor() {
        this.contextMap = new Map();
    }

    set<T>(token: FetchContextToken<T>, value: T) {
        const newMap = new Map(this.contextMap);
        newMap.set(token, new FetchContextToken(value));
        return FetchContext.newContext(newMap);
    }

    delete<T>(token: FetchContextToken<T>) {
        const newMap = new Map(this.contextMap);
        newMap.delete(token);
        return FetchContext.newContext(newMap);
    }

    get<T>(token: FetchContextToken<T>): T {
        const value = this.contextMap.get(token);
        if (!value)
            return token.get();

        return value.get() as T;
    }
}

export type FetchParams = { url: string; init?: FetchInit }
export type FetchParamsWithContext = FetchParams & { init: { context: FetchContext, responseType: 'json' | 'text' | 'blob' | 'arrayBuffer' | 'bytes' | 'stream', headers: HeadersInit }  };

async function fetch(url: string, init?: FetchInit): Promise<Response> {
    let response = await fetch(url, init);

    if (!response.ok) {
        let text = await response.text();

        try {
            const errorData = JSON.parse(text);
            throw new Error(errorData);
        } catch (e) {
            throw new Error(text);
        }
    }

    return response;
}

export type FetchClient = {
    <T = unknown>(
        url: string
    ): Promise<T>;
    <T extends ZodSchema<any>>(
        url: string,
        init: FetchInit & { responseType?: 'json'; schema: T }
    ): Promise<z.infer<T>>;
    <T = unknown>(
        url: string,
        init: FetchInit & { responseType?: undefined }
    ): Promise<T>;
    (
        url: string,
        init: FetchInit & { responseType: 'text' }
    ): Promise<string>;
    (
        url: string,
        init: FetchInit & { responseType: 'blob' }
    ): Promise<Blob>;
    (
        url: string,
        init: FetchInit & { responseType: 'arrayBuffer' }
    ): Promise<ArrayBuffer>;
    (
        url: string,
        init: FetchInit & { responseType: 'bytes' }
    ): Promise<Uint8Array>;
    (
        url: string,
        init: FetchInit & { responseType: 'stream' }
    ): Promise<ReadableStream<Uint8Array> | null>;
    <T>(url: string, init?: FetchInit): Promise<unknown>;
    addRequestInterceptors(interceptor: RequestInterceptor | RequestInterceptor[]): void;
    addResponseInterceptors(interceptor: ResponseInterceptor | ResponseInterceptor[]): void;
    addInterceptors(interceptors: { request?: RequestInterceptor; response?: ResponseInterceptor; } | { request?: RequestInterceptor; response?: ResponseInterceptor; }[]): void;
}

export function createFetchClient(baseUrl?: string): FetchClient {

    const request: FetchClient = Object.assign(
    
        <T = unknown>(url: string, init?: FetchInit): Promise<any> => {

            if (!(init?.headers as Record<string, string>)?.['Content-Type'] && !(init?.body instanceof FormData)) {
                init = {
                    ...init,
                    headers: {
                        ...init?.headers,
                        'Content-Type': 'application/json',
                    }
                }
            }

            if (init?.body && typeof init.body === 'object' && !(init.body instanceof FormData) && !(init.body instanceof URLSearchParams) && !(init.body instanceof Blob) && !(init.body instanceof ArrayBuffer) && !(init.body instanceof ReadableStream) && !(init.body instanceof Uint8Array) && !(init.body instanceof String) && !(init.body instanceof ReadableStream) && (init.headers && (init.headers as Record<string, string>)['Content-Type']) !== 'application/json') {
                init.body = JSON.stringify(init.body);
            }

            if (!init?.context) {
                init = {
                    ...init,
                    context: new FetchContext()
                }
            }

            if (!init?.responseType) {
                init = {
                    ...init,
                    responseType: 'json'
                }
            }

            if (init?.params) {
                for (const [key, value] of Object.entries(init.params)) {
                    url = url.replace(`{${key}}`, value);
                }
            }

            if (init?.query) {
                let u = new URL(url, 'http://dummy-base');
                for (const [key, value] of Object.entries(init.query)) {
                    u.searchParams.append(key, value);
                }

                url = u.toString().replace('http://dummy-base/', '');
            }

            let promise: Promise<FetchParamsWithContext> = Promise.resolve({ url, init })
                .then((cfg) => runRequestChain(requestInterceptors.get(request) ?? [], 0, cfg as FetchParamsWithContext));

            let rpromise = promise.then(({ url, init: modifiedInit }) => {
                init = modifiedInit;
                url = url.replace(/^\//g, '/');
                return fetch(`${baseUrl ?? ''}/${url}`, init).then(response => {
                    if (init?.responseType === 'text') {
                        return response.text();
                    } else if (init?.responseType === 'blob') {
                        return response.blob();
                    } else if (init?.responseType === 'arrayBuffer') {
                        return response.arrayBuffer();
                    } else if (init?.responseType === 'bytes') {
                        return response.bytes();
                    } else if (init?.responseType === 'stream') {
                        return response.body;
                    } else {
                        const schema = init?.schema;
                        if (!schema)
                            return response.json() as Promise<T>;

                        return response.json().then((data: unknown) => {
                            try {
                                const parsed = schema.parse(data);
                                return parsed as z.infer<typeof schema>;
                            } catch (error) {
                                return Promise.reject(error);
                            }
                        });
                    }
                }, err => Promise.reject(err));
            }, err => Promise.reject(err));

            return rpromise.then((response) => runResponseChain(responseInterceptors.get(request) ?? [], 0, {url, init} as FetchParamsWithContext, response));
        },
        {
            addRequestInterceptors(interceptor: RequestInterceptor | RequestInterceptor[]) {
                addRequestInterceptors(interceptor, request);
            },
            addResponseInterceptors(interceptor: ResponseInterceptor | ResponseInterceptor[]) {
                addResponseInterceptors(interceptor, request);
            },
            addInterceptors(interceptors: { request?: RequestInterceptor; response?: ResponseInterceptor; } | { request?: RequestInterceptor; response?: ResponseInterceptor; }[]) {
                addInterceptors(interceptors, request);
            }
        }
    );

    requestInterceptors.set(request, []);
    responseInterceptors.set(request, []);

    return request;
    
}

export const request = createFetchClient();