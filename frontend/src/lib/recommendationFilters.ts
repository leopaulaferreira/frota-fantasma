import { useSearchParams } from "react-router-dom";

export function useRecommendationFilters() {
  const [params, setParams] = useSearchParams();
  function update(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true, preventScrollReset: true });
  }
  return { params, update };
}
