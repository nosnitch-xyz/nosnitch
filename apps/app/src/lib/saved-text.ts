/** A text that this browser keeps. `subscribe` and `get` fit `useSyncExternalStore`. */
export function savedText(key: string) {
  const subscribers = new Set<() => void>();
  const notify = () => {
    for (const onChange of subscribers) onChange();
  };
  return {
    /** Also tells about changes in other tabs. */
    subscribe: (onChange: () => void) => {
      subscribers.add(onChange);
      window.addEventListener("storage", onChange);
      return () => {
        subscribers.delete(onChange);
        window.removeEventListener("storage", onChange);
      };
    },
    get: () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null; // The browser blocks storage. Saving then fails too.
      }
    },
    /** Throws if the browser did not save it. */
    set: (text: string) => {
      localStorage.setItem(key, text);
      notify();
    },
    remove: () => {
      localStorage.removeItem(key);
      notify();
    },
  };
}
