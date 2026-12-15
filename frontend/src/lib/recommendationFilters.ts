import { useSyncExternalStore } from "react";
import { useSearchParams } from "react-router-dom";

const change = "recommendation-filters-changed";
function subscribe(notify: () => void) {
  window.addEventListener(change, notify);
  window.addEventListener("popstate", notify);
  return () => {
    window.removeEventListener(change, notify);
    window.removeEventListener("popstate", notify);
  };
}
const currentSearch = () => window.location.search;

export function useRecommendationFilters() {
  const [, setParams] = useSearchParams();
  const search = useSyncExternalStore(subscribe, currentSearch);
  function update(values: Record<string, string | null>) {
    const next = new URLSearchParams(currentSearch());
    for (const [key, value] of Object.entries(values)) {
      if (value !== null) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true, preventScrollReset: true });
    // Keep controlled inputs in sync even during a router transition.
    window.dispatchEvent(new Event(change));
  }
  return { params: new URLSearchParams(search), update };
}
