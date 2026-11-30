import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  requestId: string;
  ip?: string;
  userId?: string;
  userRole?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Request scoped context (request id, user id) available anywhere without passing it around. */
export const requestContext = {
  run: <T>(context: RequestContext, fn: () => T): T => storage.run(context, fn),
  get: (): RequestContext | undefined => storage.getStore(),
};
