import { FetchClient, FetchParamsWithContext } from "./client";


export type RequestInterceptor = (cfg: FetchParamsWithContext, next: (cfg?: FetchParamsWithContext) => Promise<FetchParamsWithContext>) => Promise<FetchParamsWithContext>;
export type ResponseInterceptor = (cfg: FetchParamsWithContext, response: unknown, next: (cfg: FetchParamsWithContext, response: unknown) => Promise<unknown>) => Promise<unknown>;

// weak map deletes when an assigned client is garbage collected
export const requestInterceptors: WeakMap<FetchClient, RequestInterceptor[]> = new WeakMap(); 
export const responseInterceptors: WeakMap<FetchClient, ResponseInterceptor[]> = new WeakMap();

function ensureClient(client: FetchClient) {
    if (!requestInterceptors.has(client)) requestInterceptors.set(client, []);
    if (!responseInterceptors.has(client)) responseInterceptors.set(client, []);
}

export function addRequestInterceptors(interceptor: RequestInterceptor | RequestInterceptor[], client: FetchClient) {
    ensureClient(client);
    if (Array.isArray(interceptor)) {
        requestInterceptors.get(client)!.push(...interceptor);
    } else {
        requestInterceptors.get(client)!.push(interceptor);
    }
}

export function addResponseInterceptors(interceptor: ResponseInterceptor | ResponseInterceptor[], client: FetchClient) {
    ensureClient(client);

    if (Array.isArray(interceptor)) {
        responseInterceptors.get(client)!.push(...interceptor);
    } else {
        responseInterceptors.get(client)!.push(interceptor);
    }
}

export function addInterceptors(interceptors: { request?: RequestInterceptor; response?: ResponseInterceptor; } | { request?: RequestInterceptor; response?: ResponseInterceptor; }[], client: FetchClient) {

    if (Array.isArray(interceptors)) {
        for (const interceptor of interceptors) {
            if (interceptor.request) {
                addRequestInterceptors(interceptor.request, client);
            }
            if (interceptor.response) {
                addResponseInterceptors(interceptor.response, client);
            }
        }
    }
    else {
        if (interceptors.request) {
            addRequestInterceptors(interceptors.request, client);
        }
        if (interceptors.response) {
            addResponseInterceptors(interceptors.response, client);
        }
    }
}