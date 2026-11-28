import { createApi, fetchBaseQuery, retry, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import { setNetState } from '../../lib/network';
import { getApiBaseUrl } from '../../lib/apiBase';

const rawBaseQuery = fetchBaseQuery({
  baseUrl: getApiBaseUrl(),
  // No answer after 25 s on a bad connection → treated as a network problem (banner + retry).
  timeout: 25_000,
  prepareHeaders: (headers) => {
    const token = localStorage.getItem('token');
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  },
});

/**
 * Network problems (no answer / timeout): the banner says « connexion lente », and reads are retried a
 * couple of times before giving up. Server answers (even errors) mean the connection is fine.
 */
const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = retry(
  async (args, api, extra) => {
    const res = await rawBaseQuery(args, api, extra);
    if (api.signal.aborted) return res; // cancelled by the app, not a network problem
    const status = res.error?.status;
    if (status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR') {
      setNetState(navigator.onLine ? 'unstable' : 'offline');
      const method = typeof args === 'string' ? 'GET' : (args.method ?? 'GET').toUpperCase();
      if (method !== 'GET') retry.fail(res.error); // never repeat a save automatically
      return res; // GET: retried below
    }
    setNetState('ok');
    if (res.error) retry.fail(res.error); // a real server answer: no retry
    return res;
  },
  { maxRetries: 2 },
);

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery,
  // Back online / back to the app: the screens refresh their data by themselves.
  refetchOnReconnect: true,
  tagTypes: ['User', 'Client', 'CoClient', 'Category', 'SubCategory', 'Product', 'Command', 'DepositRequest', 'StoreHours', 'ClientFeedback', 'Newsletter', 'FeaturedProduct', 'SiteSettings', 'Notification', 'PaymentRequest'],
  endpoints: () => ({}),
});
