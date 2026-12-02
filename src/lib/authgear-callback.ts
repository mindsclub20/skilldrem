/**
 * Only the registered callback route may consume an Authgear authorization
 * response. Other pages can legitimately use an "error" query parameter.
 */
export function hasAuthgearCallbackResult(
  pathname: string,
  searchParams: URLSearchParams
): boolean {
  return (
    pathname === "/auth/callback" &&
    (searchParams.has("code") || searchParams.has("error"))
  );
}
