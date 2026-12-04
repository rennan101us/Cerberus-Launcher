export interface SnapshotDataProviders {
  gamesSublevel?: { iterator: () => { all: () => Promise<Array<[string, any]>> } };
  downloadsSublevel?: { iterator: () => { all: () => Promise<Array<[string, any]>> } };
  downloadSourcesSublevel?: { iterator: () => { all: () => Promise<Array<[string, any]>> } };
  controllerProfilesSublevel?: { iterator: () => { all: () => Promise<Array<[string, any]>> } };
}
