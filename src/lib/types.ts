// The shapes that modules pass to each other.

/** Kinds of work, named as in CSL. */
export type WorkType =
  | "article"
  | "article-journal"
  | "article-magazine"
  | "article-newspaper"
  | "book"
  | "chapter"
  | "dataset"
  | "document"
  | "entry-encyclopedia"
  | "paper-conference"
  | "report"
  | "review"
  | "software"
  | "standard"
  | "thesis"
  | "webpage";

/** Someone with a single name has only a family name. */
export interface Person {
  family: string;
  given?: string;
  suffix?: string;
}

/** An institution, or a name we cannot split. */
export interface Institution {
  literal: string;
}

export type Name = Person | Institution;

export type DateParts = [year: number, month?: number, day?: number];

export interface CslDate {
  "date-parts": [DateParts];
}

/** What we know about a record that CSL has no field for. */
export interface Facts {
  source: "Crossref" | "DataCite" | "PubMed" | "Open Library" | "this page";
  retracted?: boolean;
  concern?: boolean;
  corrected?: boolean;
  /** The DOI of the published version of a preprint. */
  published?: string;
}

/** A CSL-JSON item, the format Zotero and Pandoc also use. Titles and abstracts may hold i, b, sub and sup tags. */
export interface Reference {
  type: WorkType;
  title?: string;
  author?: Name[];
  editor?: Name[];
  issued?: CslDate;
  accessed?: CslDate;
  "container-title"?: string;
  "container-title-short"?: string;
  "collection-title"?: string;
  "event-title"?: string;
  "event-place"?: string;
  volume?: string;
  issue?: string;
  page?: string;
  number?: string;
  edition?: string;
  version?: string;
  publisher?: string;
  "publisher-place"?: string;
  genre?: string;
  abstract?: string;
  keyword?: string;
  language?: string;
  DOI?: string;
  URL?: string;
  ISSN?: string;
  ISBN?: string;
  PMID?: string;
  PMCID?: string;
  _?: Facts;
}

/** A reference that came from a database. */
export type FoundReference = Reference & { _: Facts };

export type IdKind = "doi" | "arxiv" | "pmid" | "pmcid" | "pii" | "isbn";

export interface Identifier {
  kind: IdKind;
  value: string;
}

export type Ids = Partial<Record<IdKind, string>> & {
  /** The only DOI a page links to. It may belong to another work. */
  doiGuess?: string;
};

/** What readPage() collects from a page. */
export interface PageData {
  url: string;
  canonical: string;
  title: string;
  heading: string;
  lang: string;
  metas: [name: string, content: string][];
  jsonld: string[];
  doiLinks: string[];
  /** IEEE Xplore's own description of the paper, as JSON. It has no standard metadata. */
  ieee?: string;
  /** Wikipedia's link to this version of the article. */
  permalink?: string;
  /** The channel of the video that YouTube shows now. Its metadata may still describe the one before. */
  channel?: string;
}

export interface Notice {
  level: "info" | "warn" | "danger";
  text: string;
  /** A better version of the work to offer. */
  doi?: string;
}

/** A format the user wrote. */
export interface CustomFormat {
  id: string;
  name: string;
  extension: string;
  template: string;
}

export interface LookupCache {
  get(key: string): Promise<FoundReference | undefined>;
  set(key: string, item: FoundReference): Promise<void>;
}

export interface LookupOptions {
  /** Which date to cite when a work appeared online and in print on different days. */
  dateBasis?: "print" | "online";
  cache?: LookupCache;
  fetch?: typeof fetch;
  retryDelay?: number;
  timeout?: number;
}

export interface WriteOptions {
  keyPattern?: string;
  /** Which capitals BibTeX must leave alone. */
  protect?: "smart" | "all" | "none";
  /** Write accents and symbols as LaTeX commands. Each format has its own default. */
  ascii?: boolean;
  journal?: "full" | "short";
  includeUrl?: boolean;
  includeAbstract?: boolean;
  includeKeywords?: boolean;
  risFullDate?: boolean;
  templates?: CustomFormat[];
}

export type Settings = Required<Omit<WriteOptions, "ascii"> & Pick<LookupOptions, "dateBasis">> & {
  /** The id of the chosen format. */
  format: string;
  ascii: "auto" | "on" | "off";
};
