// Data loading with visible, explicit failure handling.
export const DATA_URLS = {
  aggregate: 'data/generated/aggregate.json',
  world: 'assets/geo/countries-110m.json',
  us: 'assets/geo/states-10m.json'
};

export async function fetchJson(url, fetchImpl = globalThis.fetch) {
  let res;
  try {
    res = await fetchImpl(url, { credentials: 'same-origin' });
  } catch (e) {
    throw new Error(`Network error loading ${url}: ${e.message}`);
  }
  if (!res.ok) throw new Error(`Failed to load ${url} (HTTP ${res.status})`);
  try {
    return await res.json();
  } catch (e) {
    throw new Error(`Invalid JSON in ${url}: ${e.message}`);
  }
}

/** Loads all data independently so a map failure does not hide regulation data (and vice versa). */
export async function loadAll(fetchImpl = globalThis.fetch) {
  const [aggregate, world, us] = await Promise.allSettled([
    fetchJson(DATA_URLS.aggregate, fetchImpl),
    fetchJson(DATA_URLS.world, fetchImpl),
    fetchJson(DATA_URLS.us, fetchImpl)
  ]);
  const value = (r) => (r.status === 'fulfilled' ? r.value : null);
  const error = (r) => (r.status === 'rejected' ? r.reason.message : null);
  return {
    aggregate: value(aggregate),
    world: value(world),
    us: value(us),
    errors: { aggregate: error(aggregate), world: error(world), us: error(us) }
  };
}
