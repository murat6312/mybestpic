/** Stand-in for expo-file-system in unit tests: files are entries (uri → size in bytes) of `disk`. */
export const disk = new Map<string, number>();

export class File {
  constructor(readonly uri: string) {}
  get exists() {
    return disk.has(this.uri);
  }
  get size() {
    return disk.get(this.uri) ?? 0;
  }
  delete() {
    disk.delete(this.uri);
  }
}

export class Directory {
  constructor(readonly uri: string) {}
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
