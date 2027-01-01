function resolveLocation(to, from) {
  const base = new URL(from || "/", "http://swirl.local");
  const target = new URL(to, base);
  return target.pathname + target.search + target.hash;
}

export function createMemoryHistory(options: any = {}) {
  const input = options.initialEntries?.length ? options.initialEntries : ["/"];
  const entries: string[] = [];
  for (const entry of input) entries.push(resolveLocation(entry, entries.at(-1) ?? "/"));
  let index = Number.isFinite(options.initialIndex)
    ? Math.max(0, Math.min(Math.trunc(options.initialIndex), entries.length - 1))
    : entries.length - 1;
  const listeners = new Set<(location: string) => void>();
  const notify = () => {
    const current = entries[index];
    for (const listener of [...listeners]) listener(current);
  };
  const go = (delta) => {
    if (!Number.isFinite(delta)) return;
    const next = Math.max(0, Math.min(index + Math.trunc(delta), entries.length - 1));
    if (next === index) return;
    index = next;
    notify();
  };
  return {
    get location() { return entries[index]; },
    get entries() { return entries.slice(); },
    get index() { return index; },
    push(to) {
      const next = resolveLocation(to, entries[index]);
      if (next === entries[index]) return;
      entries.splice(index + 1);
      entries.push(next);
      index = entries.length - 1;
      notify();
    },
    replace(to) {
      const next = resolveLocation(to, entries[index]);
      if (next === entries[index]) return;
      entries[index] = next;
      notify();
    },
    go,
    back() { go(-1); },
    forward() { go(1); },
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() { listeners.clear(); }
  };
}

export function createBrowserHistory(initialUrl?: string) {
  if (typeof window === "undefined") return createMemoryHistory({ initialEntries: [initialUrl ?? "/"] });
  if (initialUrl) {
    const target = new URL(initialUrl, window.location.href);
    if (target.origin === window.location.origin) {
      window.history.replaceState(window.history.state, "", target.href);
    }
  }
  const listeners = new Set<(location: string) => void>();
  const read = () => window.location.pathname + window.location.search + window.location.hash;
  const notify = () => { for (const listener of [...listeners]) listener(read()); };
  const onPopState = () => notify();
  const onHashChange = () => notify();
  let listening = false;
  const attach = () => {
    if (listening) return;
    listening = true;
    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onHashChange);
  };
  const detach = () => {
    if (!listening) return;
    listening = false;
    window.removeEventListener("popstate", onPopState);
    window.removeEventListener("hashchange", onHashChange);
  };
  const update = (to, method) => {
    const target = new URL(to, window.location.href);
    if (target.origin !== window.location.origin) {
      window.location.assign(target.href);
      return;
    }
    const next = target.pathname + target.search + target.hash;
    if (next === read()) return;
    window.history[method === "replace" ? "replaceState" : "pushState"](null, "", next);
    notify();
  };
  return {
    get location() { return read(); },
    push(to) { update(to, "push"); },
    replace(to) { update(to, "replace"); },
    listen(listener) {
      listeners.add(listener);
      attach();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) detach();
      };
    },
    dispose() { listeners.clear(); detach(); }
  };
}
