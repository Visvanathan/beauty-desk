import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The staff app's bearer token for the request being handled by /api/app/*.
 * Only `appRoute` sets it, so a token sent to any other URL (an admin page, a Server Action
 * posted from a browser) is ignored: the app can't open the admin dashboard.
 */
const store = new AsyncLocalStorage<string>();

export const withAppToken = <T>(token: string, fn: () => Promise<T>) => store.run(token, fn);

export const appToken = (): string | undefined => store.getStore();

/** `Authorization: Bearer <token>` → the token, or null. */
export const bearer = (request: Request) => request.headers.get("authorization")?.match(/^Bearer\s+(\S{20,200})$/i)?.[1] ?? null;
