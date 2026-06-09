import { FetchClient, FetchParams } from "./http";


export type RequestInteceptor = (fetchParams: FetchParams, next: (cfg?: FetchParams) => Promise<FetchParams>) => Promise<FetchParams>;
export type ResponseInterceptor = (response: unknown, next: (response?: unknown) => Promise<unknown>) => Promise<unknown>;
export const requestInterceptors: Map<FetchClient, RequestInteceptor[]> = new Map();
export const responseInterceptors: Map<FetchClient, ResponseInterceptor[]> = new Map();

function ensureClient(client: FetchClient) {
    if (!requestInterceptors.has(client)) requestInterceptors.set(client, []);
    if (!responseInterceptors.has(client)) responseInterceptors.set(client, []);
}

export function addApiRequestInterceptors(interceptor: RequestInteceptor | RequestInteceptor[], client: FetchClient) {
    ensureClient(client);
    if (Array.isArray(interceptor)) {
        requestInterceptors.get(client)!.push(...interceptor);
    } else {
        requestInterceptors.get(client)!.push(interceptor);
    }
}

export function addApiResponseInterceptors(interceptor: ResponseInterceptor | ResponseInterceptor[], client: FetchClient) {
    ensureClient(client);

    if (Array.isArray(interceptor)) {
        responseInterceptors.get(client)!.push(...interceptor);
    } else {
        responseInterceptors.get(client)!.push(interceptor);
    }
}

export function addInterceptors(interceptors: { request?: RequestInteceptor; response?: ResponseInterceptor; } | { request?: RequestInteceptor; response?: ResponseInterceptor; }[], client: FetchClient) {

    if (Array.isArray(interceptors)) {
        for (const interceptor of interceptors) {
            if (interceptor.request) {
                addApiRequestInterceptors(interceptor.request, client);
            }
            if (interceptor.response) {
                addApiResponseInterceptors(interceptor.response, client);
            }
        }
    }
    else {
        if (interceptors.request) {
            addApiRequestInterceptors(interceptors.request, client);
        }
        if (interceptors.response) {
            addApiResponseInterceptors(interceptors.response, client);
        }
    }
}