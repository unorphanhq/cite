// Settings, the saved list and the short-lived lookup cache. All of it stays in this browser.

import { DEFAULT_KEY } from "../lib/key.ts";
import { sameKey } from "../lib/reference.ts";
import type { FoundReference, LookupCache, LookupOptions, Reference, Settings, WriteOptions } from "../lib/types.ts";
import { api } from "./api.ts";

export const DEFAULTS: Settings = {
  format: "bibtex",
  keyPattern: DEFAULT_KEY,
  protect: "smart",
  ascii: "auto",
  journal: "full",
  dateBasis: "print",
  includeUrl: false,
  includeAbstract: false,
  includeKeywords: false,
  risFullDate: false,
  templates: [],
};

export async function loadSettings(): Promise<Settings> {
  const { settings } = await api.storage.local.get<{ settings?: Partial<Settings> }>("settings");
  return { ...DEFAULTS, ...settings };
}

// Each change waits for the one before it, so quick changes cannot overwrite each other.
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const result = turn.then(change);
  turn = result.catch(() => {});
  return result;
}

export const saveSettings = (change: Partial<Settings>) =>
  inTurn(async () => {
    const settings = { ...(await loadSettings()), ...change };
    await api.storage.local.set({ settings });
    return settings;
  });

/** Settings in the form write() and lookup() expect. */
export function toOptions({ ascii, format: _format, ...rest }: Settings): LookupOptions & WriteOptions {
  return { ...rest, ...(ascii === "auto" ? {} : { ascii: ascii === "on" }), cache };
}

export async function loadList(): Promise<Reference[]> {
  const { list } = await api.storage.local.get<{ list?: Reference[] }>("list");
  return list ?? [];
}

const changeList = (change: (list: Reference[]) => Reference[]) =>
  inTurn(async () => {
    const list = change(await loadList());
    await api.storage.local.set({ list });
    return list;
  });

/** Add works, or replace the saved copy of a work that is already there. */
export const addToList = (items: Reference[]) =>
  changeList((list) => {
    const out = [...list];
    for (const item of items) {
      const at = out.findIndex((x) => sameKey(x) === sameKey(item));
      if (at < 0) out.push(item);
      else out[at] = item;
    }
    return out;
  });

export const removeFromList = (key: string) => changeList((list) => list.filter((x) => sameKey(x) !== key));
export const replaceList = (items: Reference[]) => changeList(() => items);

const CACHE_SIZE = 60;
type Lookups = { lookups?: Record<string, FoundReference> };

/** Cleared when the browser closes. It only saves a second request for the same work. */
export const cache: LookupCache = {
  async get(key) {
    try {
      const { lookups = {} } = await api.storage.session.get<Lookups>("lookups");
      return lookups[key];
    } catch {
      return undefined;
    }
  },
  async set(key, item) {
    try {
      const { lookups = {} } = await api.storage.session.get<Lookups>("lookups");
      const entries = Object.entries({ ...lookups, [key]: item }).slice(-CACHE_SIZE);
      await api.storage.session.set({ lookups: Object.fromEntries(entries) });
    } catch {
      // The cache is optional.
    }
  },
};
