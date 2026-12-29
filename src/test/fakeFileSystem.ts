/** Stand-in for expo-file-system in unit tests: files are entries (uri → size in bytes) of `disk`. */
export const disk = new Map<string, number>();
/** Last change of a file (epoch ms); files without an entry report null, like a file whose time cannot be read. */
export const modified = new Map<string, number>();

export class File {
  constructor(readonly uri: string) {}
  get exists() {
    return disk.has(this.uri);
  }
  get size() {
    return disk.get(this.uri) ?? 0;
  }
  get modificationTime() {
    return modified.get(this.uri) ?? null;
  }
  delete() {
    disk.delete(this.uri);
    modified.delete(this.uri);
  }
}

export class Directory {
  readonly uri: string;
  constructor(base: Directory | string, ...names: string[]) {
    const start = typeof base === 'string' ? base : base.uri;
    this.uri = [start.replace(/\/$/, ''), ...names].join('/') + '/';
  }
  get exists() {
    return true;
  }
  list() {
    return [...disk.keys()].filter((k) => k.startsWith(this.uri)).map((k) => new File(k));
  }
  get size() {
    return this.list().reduce((sum, f) => sum + f.size, 0);
  }
}

export const Paths = { cache: new Directory('file:///cache/') };
