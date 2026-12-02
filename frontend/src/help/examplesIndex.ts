import examples from './examples.json';

/** Example models of the course booklet exercises; the files are in public/examples. */
export interface ExampleEntry {
  file: string;
  title: string;
  /** Exercise name in the booklet (Hebrew). */
  booklet: string;
  topics: string[];
}

export const EXAMPLES: ExampleEntry[] = examples;

export const exampleTitle = (file: string): string => EXAMPLES.find(e => e.file === file)?.title ?? file;

export const exampleUrl = (file: string): string => `${import.meta.env.BASE_URL}examples/${file}`;
