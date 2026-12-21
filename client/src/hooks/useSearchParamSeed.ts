import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * `?search=<text>` (sent by the repDepot assistant, or any link) fills the page's search box, then leaves
 * the URL. Works on the first render and when the page is already open (same path, new query).
 */
export function useSearchParamSeed(setSearch: (value: string) => void) {
  const [params, setParams] = useSearchParams();
  const seed = params.get('search');
  useEffect(() => {
    if (seed === null) return;
    setSearch(seed);
    const next = new URLSearchParams(params);
    next.delete('search');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
}
