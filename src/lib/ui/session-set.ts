/** A set of ids that survives a reload of the tab. Without storage it lasts as long as the page. */
export function createSessionSet(key: string) {
  let ids: Set<string> | null = null;

  function read(): Set<string> {
    if (ids) return ids;
    try {
      const stored: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      ids = new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : []);
    } catch {
      ids = new Set();
    }
    return ids;
  }

  return {
    has: (id: string) => read().has(id),
    add(id: string) {
      read().add(id);
      try {
        sessionStorage.setItem(key, JSON.stringify([...read()]));
      } catch {
        // Private browsing or full storage: remembered for this page only.
      }
    },
  };
}
