import type { paths } from '@/api/openapi';

/** HTTP methods supported by OpenAPI path operations. */
type HttpMethodKey = 'get' | 'put' | 'post' | 'delete' | 'patch';

/** Valid HTTP method names for a given OpenAPI path. */
export type MethodsFor<Path extends keyof paths> = {
  [Method in HttpMethodKey]: paths[Path][Method] extends never | undefined ? never : Method;
}[HttpMethodKey];

/** Resolved OpenAPI operation object for a path and HTTP method. */
export type Operation<Path extends keyof paths, Method extends MethodsFor<Path>> = Exclude<
  paths[Path][Method],
  undefined
>;

/** Path parameters object required by an OpenAPI operation, or `never` when none exist. */
type PathParams<Op> = Op extends { parameters: { path: infer PathMap } } ? PathMap : never;

/** Query parameters object accepted by an OpenAPI operation, or `never` when none exist. */
export type QueryParams<Op> = Op extends { parameters: { query?: infer QueryMap } }
  ? Exclude<QueryMap, undefined>
  : never;

/** Resolved non-nullable `requestBody` of an OpenAPI operation, or `never`. */
type RequestBodyOf<Op> = Op extends { requestBody?: infer ReqBody } ? NonNullable<ReqBody> : never;

/** JSON request body type accepted by an OpenAPI operation, or `never` when none exists. */
type JsonBody<Op> = [RequestBodyOf<Op>] extends [never]
  ? never
  : RequestBodyOf<Op> extends { content: { 'application/json': infer Body } }
    ? Body
    : never;

/** Whether an OpenAPI operation accepts a `multipart/form-data` request body. */
type HasFormData<Op> = [RequestBodyOf<Op>] extends [never]
  ? false
  : RequestBodyOf<Op> extends { content: { 'multipart/form-data': unknown } }
    ? true
    : false;

/** JSON response body type returned by an OpenAPI operation. */
export type JsonResponse<Op> = Op extends { responses: { 200: { content: { 'application/json': infer Res } } } }
  ? Res
  : Op extends { responses: { 201: { content: { 'application/json': infer Res } } } }
    ? Res
    : unknown;

/** Path parameter option for `buildApiUrl` and `apiFetch`. */
type PathParamsOption<Op> = [PathParams<Op>] extends [never] ? { pathParams?: never } : { pathParams: PathParams<Op> };

/** Query parameter option for `buildApiUrl` and `apiFetch`. */
type QueryParamsOption<Op> = [QueryParams<Op>] extends [never] ? { query?: never } : { query?: QueryParams<Op> };

/** Request body option for `apiFetch`. */
type BodyOption<Op> = [JsonBody<Op>] extends [never]
  ? HasFormData<Op> extends true
    ? { body: FormData }
    : { body?: never }
  : { body: JsonBody<Op> };

/** Request configuration derived from the OpenAPI operation schema. */
export type ApiFetchOptions<Path extends keyof paths, Method extends MethodsFor<Path>> = {
  /** HTTP method to invoke (must be defined on `Path` in `openapi.d.ts`). */
  method: Method;
  /** Optional additional HTTP headers. */
  headers?: Record<string, string>;
  /** Optional AbortSignal for cancelling the request. */
  signal?: AbortSignal;
} & PathParamsOption<Operation<Path, Method>> &
  QueryParamsOption<Operation<Path, Method>> &
  BodyOption<Operation<Path, Method>>;

/** URL construction options derived from an OpenAPI GET/POST operation. */
export type ApiUrlOptions<Path extends keyof paths, Method extends MethodsFor<Path>> = PathParamsOption<
  Operation<Path, Method>
> &
  QueryParamsOption<Operation<Path, Method>> & {
    /** Optional extra query parameter pairs (e.g. cache-busters) not declared in OpenAPI. */
    extraQuery?: Array<[string, string | number]>;
  };

/**
 * Typed HTTP error thrown when a backend API request returns a non-2xx status.
 */
class ApiError extends Error {
  /** HTTP status code returned by the server. */
  status: number;

  /**
   * Creates an `ApiError` from an HTTP status code and server message.
   *
   * @param status - HTTP status code returned by the server.
   * @param message - Human-readable error detail extracted from the response.
   */
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Replaces `{param}` placeholders in an OpenAPI path template with encoded values.
 *
 * @param pathTemplate - OpenAPI path template string.
 * @param pathParams - Optional path parameter key-value map.
 * @returns Resolved path string with interpolated parameters.
 */
function interpolatePathParams(pathTemplate: string, pathParams?: Record<string, string | number>): string {
  if (!pathParams) return pathTemplate;
  let resolvedPath = pathTemplate;
  for (const [paramKey, paramValue] of Object.entries(pathParams)) {
    resolvedPath = resolvedPath.replace(`{${paramKey}}`, encodeURIComponent(String(paramValue)));
  }
  return resolvedPath;
}

/**
 * Appends defined, non-empty query entries onto a `URLSearchParams` instance.
 *
 * @param searchParams - Target `URLSearchParams` accumulator.
 * @param queryParams - Optional query parameter key-value map.
 */
function appendQueryMap(searchParams: URLSearchParams, queryParams?: Record<string, unknown>): void {
  if (!queryParams) return;
  for (const [queryKey, queryValue] of Object.entries(queryParams)) {
    if (queryValue !== undefined && queryValue !== null && queryValue !== '') {
      searchParams.set(queryKey, String(queryValue));
    }
  }
}

/**
 * Builds a URL string by interpolating OpenAPI `{param}` placeholders and appending query parameters.
 *
 * @param path - OpenAPI path template from `paths`.
 * @param options - Path, query, and optional extra query parameters.
 * @returns Encoded relative API URL string.
 */
export function buildApiUrl<Path extends keyof paths, Method extends MethodsFor<Path> = MethodsFor<Path>>(
  path: Path,
  options?: ApiUrlOptions<Path, Method>,
): string {
  const resolvedPath = interpolatePathParams(
    String(path),
    options?.pathParams as Record<string, string | number> | undefined,
  );
  const searchParams = new URLSearchParams();
  appendQueryMap(searchParams, options?.query as Record<string, unknown> | undefined);
  for (const [extraKey, extraValue] of options?.extraQuery ?? []) {
    searchParams.set(extraKey, String(extraValue));
  }

  const queryString = searchParams.toString();
  return queryString ? `${resolvedPath}?${queryString}` : resolvedPath;
}

/**
 * Extracts a human-readable error message from a non-2xx Fetch `Response`.
 *
 * @param response - Non-OK Fetch response object.
 * @returns Extracted FastAPI `detail` string or fallback status message.
 */
async function extractApiErrorDetail(response: Response): Promise<string> {
  const rawText = await response.text().catch(() => '');
  if (!rawText) return `Request failed (${response.status})`;
  try {
    const errBody = JSON.parse(rawText) as { detail?: unknown };
    return errBody?.detail ? String(errBody.detail) : rawText.slice(0, 200);
  } catch {
    return rawText.slice(0, 200);
  }
}

/**
 * Prepares the resolved URL and Fetch `RequestInit` for an OpenAPI-typed request.
 *
 * @param path - OpenAPI endpoint path template.
 * @param options - Typed method, path/query params, and JSON or `FormData` body.
 * @returns Resolved URL string and `RequestInit` configuration.
 */
export function prepareRequest<Path extends keyof paths, Method extends MethodsFor<Path>>(
  path: Path,
  options: ApiFetchOptions<Path, Method>,
): { url: string; init: RequestInit } {
  const url = buildApiUrl<Path, Method>(path, {
    pathParams: options.pathParams,
    query: options.query,
  } as ApiUrlOptions<Path, Method>);

  const rawBody = (options as { body?: unknown }).body;
  const isFormData = rawBody instanceof FormData;
  const headers: Record<string, string> = isFormData ? {} : { 'Content-Type': 'application/json' };

  const init: RequestInit = {
    method: String(options.method).toUpperCase(),
    headers: { ...headers, ...options.headers },
    signal: options.signal,
  };

  if (rawBody !== undefined) {
    init.body = isFormData ? (rawBody as FormData) : JSON.stringify(rawBody);
  }

  return { url, init };
}

/**
 * OpenAPI-typed `fetch` wrapper that validates paths, methods, path/query params, request bodies, and responses.
 *
 * @param path - OpenAPI endpoint path template.
 * @param options - Typed method, path/query params, and JSON or `FormData` body.
 * @returns Parsed JSON response body inferred from the OpenAPI schema.
 */
export async function apiFetch<Path extends keyof paths, Method extends MethodsFor<Path>>(
  path: Path,
  options: ApiFetchOptions<Path, Method>,
): Promise<JsonResponse<Operation<Path, Method>>> {
  const { url, init } = prepareRequest(path, options);
  const resp = await fetch(url, init);
  if (!resp.ok) {
    throw new ApiError(resp.status, await extractApiErrorDetail(resp));
  }

  return (await resp.json()) as JsonResponse<Operation<Path, Method>>;
}
