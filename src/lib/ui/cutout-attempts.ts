const KEY = "cutout-attempts";
const MAX_ATTEMPTS = 3;

/**
 * Remembers on this device how often a cutout was tried for a garment. Some photos never give a good one,
 * and without this every visit would try them all again.
 */
export function createCutoutAttempts(storage: () => Pick<Storage, "getItem" | "setItem">) {
  function read(): Record<string, number> {
    try {
      const saved: unknown = JSON.parse(storage().getItem(KEY) ?? "{}");
      return saved && typeof saved === "object" ? (saved as Record<string, number>) : {};
    } catch {
      return {};
    }
  }
  return {
    worthTrying: (garmentId: string) => (read()[garmentId] ?? 0) < MAX_ATTEMPTS,
    record(garmentId: string) {
      const attempts = read();
      try {
        storage().setItem(KEY, JSON.stringify({ ...attempts, [garmentId]: (attempts[garmentId] ?? 0) + 1 }));
      } catch {
        // Storage is full or blocked. The only cost is trying again next time.
      }
    },
  };
}
