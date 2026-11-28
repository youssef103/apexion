/** One wizard-parsed CSV file, before mapping. */
export type ParsedFile = {
  name: string;
  headers: string[];
  rows: string[][];
};
