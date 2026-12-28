// Read data that someone else wrote. TypeScript cannot check it, so these functions do.

/** Returns the value when it has the expected shape, otherwise undefined. */
export type Reader<T> = (value: unknown) => T | undefined;
/** The type a reader returns. */
export type Shape<R extends Reader<unknown>> = Exclude<ReturnType<R>, undefined>;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Text. Some records hold a number, such as a volume, where others hold text. */
export const text: Reader<string> = (value) =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : undefined;

/** A list, without the entries that have another shape. */
export const list =
  <T>(item: Reader<T>): Reader<T[]> =>
  (value) =>
    Array.isArray(value)
      ? value.map((entry: unknown) => item(entry)).filter((entry) => entry !== undefined)
      : undefined;

/** An object with these fields. Records are often incomplete, so every field is optional. */
export const object =
  <F extends Record<string, Reader<unknown>>>(fields: F): Reader<{ [K in keyof F]?: Shape<F[K]> }> =>
  (value) => {
    if (!isObject(value) || Array.isArray(value)) return undefined;
    const found = Object.entries(fields)
      .map(([name, read]) => [name, read(value[name])])
      .filter(([, field]) => field !== undefined);
    return Object.fromEntries(found) as { [K in keyof F]?: Shape<F[K]> };
  };

/** An object whose keys we do not know in advance. */
export const dictionary =
  <T>(entry: Reader<T>): Reader<Record<string, T | undefined>> =>
  (value) => {
    if (!isObject(value) || Array.isArray(value)) return undefined;
    return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, entry(field)]));
  };

/** One field of an object, when the rest does not matter. */
export const at =
  <T>(name: string, read: Reader<T>): Reader<T> =>
  (value) =>
    isObject(value) ? read(value[name]) : undefined;
