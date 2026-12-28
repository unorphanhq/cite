// Types the standard library leaves out.

type Falsy = false | 0 | "" | null | undefined;

interface Array<T> {
  /** filter(Boolean) and find(Boolean) leave no empty values behind, which TypeScript does not work out by itself. */
  filter(keep: BooleanConstructor): Exclude<T, Falsy>[];
  find(keep: BooleanConstructor): Exclude<T, Falsy> | undefined;
}
