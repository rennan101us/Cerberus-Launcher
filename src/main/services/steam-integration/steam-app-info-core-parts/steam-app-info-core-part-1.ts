export const STEAM_APP_INFO_MAGIC_V39 = 0x07564427;

export const STEAM_APP_INFO_MAGIC_V40 = 0x07564428;

export const STEAM_APP_INFO_MAGIC_V41 = 0x07564429;

export const READ_CHUNK_SIZE = 4 * 1024 * 1024;

export const KEY_VALUES_TYPE = {
  map: 0x00,
  string: 0x01,
  int32: 0x02,
  float32: 0x03,
  pointer: 0x04,
  wideString: 0x05,
  color: 0x06,
  uint64: 0x07,
  end: 0x08,
  int64: 0x0a,
  alternateEnd: 0x0b,
} as const;

export const SKIPPED_LAUNCH_TYPES = new Set(["server", "editor", "config", "manual"]);

export type SteamKeyValue = string | number | bigint | SteamKeyValues;

export interface SteamKeyValues {
  [key: string]: SteamKeyValue;
}

export interface SteamLaunchEntry {
  executable: string;
  arguments: string | null;
  type: string | null;
  oslist: string[];
  osarch: string | null;
  betakey: string | null;
}

export interface SteamAppInfo {
  appId: string;
  type: string | null;
  name: string | null;
  launch: SteamLaunchEntry[];
}

export interface AppInfoLayout {
  entriesOffset: number;
  fixedFieldsSize: number;
  stringTableOffset: number | null;
}

export const getLayout = (header: Buffer): AppInfoLayout => {
  const magic = header.readUInt32LE(0);

  if (magic === STEAM_APP_INFO_MAGIC_V39) {
    return { entriesOffset: 8, fixedFieldsSize: 40, stringTableOffset: null };
  }

  if (magic === STEAM_APP_INFO_MAGIC_V40) {
    return { entriesOffset: 8, fixedFieldsSize: 60, stringTableOffset: null };
  }

  if (magic === STEAM_APP_INFO_MAGIC_V41) {
    return {
      entriesOffset: 16,
      fixedFieldsSize: 60,
      stringTableOffset: Number(header.readBigInt64LE(8)),
    };
  }

  throw new Error(`unsupported-steam-appinfo-version:${magic.toString(16)}`);
};

export const readCString = (buffer: Buffer, offset: number) => {
  const end = buffer.indexOf(0, offset);
  if (end === -1) throw new RangeError("unterminated-string");

  return { value: buffer.toString("utf8", offset, end), next: end + 1 };
};

export const readWideString = (buffer: Buffer, offset: number) => {
  let end = offset;

  while (end + 1 < buffer.length && buffer.readUInt16LE(end) !== 0) {
    end += 2;
  }

  if (end + 1 >= buffer.length) throw new RangeError("unterminated-string");

  return { value: buffer.toString("utf16le", offset, end), next: end + 2 };
};

export const parseSteamStringTable = (buffer: Buffer): string[] => {
  const count = buffer.readUInt32LE(0);
  const strings: string[] = [];
  let offset = 4;

  for (let index = 0; index < count; index += 1) {
    const { value, next } = readCString(buffer, offset);
    strings.push(value);
    offset = next;
  }

  return strings;
};

export const parseBinaryKeyValues = (
  buffer: Buffer,
  offset = 0,
  stringTable: string[] | null = null
): SteamKeyValues => {
  let position = offset;

  const readKey = () => {
    if (stringTable) {
      const index = buffer.readUInt32LE(position);
      position += 4;

      const key = stringTable[index];
      if (key === undefined) throw new RangeError("unknown-string-index");
      return key;
    }

    const { value, next } = readCString(buffer, position);
    position = next;
    return value;
  };

  const readMap = (): SteamKeyValues => {
    const result: SteamKeyValues = {};

    for (;;) {
      const type = buffer.readUInt8(position);
      position += 1;

      if (
        type === KEY_VALUES_TYPE.end ||
        type === KEY_VALUES_TYPE.alternateEnd
      ) {
        return result;
      }

      const key = readKey();

      switch (type) {
        case KEY_VALUES_TYPE.map:
          result[key] = readMap();
          break;
        case KEY_VALUES_TYPE.string: {
          const { value, next } = readCString(buffer, position);
          result[key] = value;
          position = next;
          break;
        }
        case KEY_VALUES_TYPE.wideString: {
          const { value, next } = readWideString(buffer, position);
          result[key] = value;
          position = next;
          break;
        }
        case KEY_VALUES_TYPE.int32:
        case KEY_VALUES_TYPE.pointer:
        case KEY_VALUES_TYPE.color:
          result[key] = buffer.readInt32LE(position);
          position += 4;
          break;
        case KEY_VALUES_TYPE.float32:
          result[key] = buffer.readFloatLE(position);
          position += 4;
          break;
        case KEY_VALUES_TYPE.uint64:
          result[key] = buffer.readBigUInt64LE(position);
          position += 8;
          break;
        case KEY_VALUES_TYPE.int64:
          result[key] = buffer.readBigInt64LE(position);
          position += 8;
          break;
        default:
          throw new RangeError(`unsupported-key-values-type:${type}`);
      }
    }
  };

  return readMap();
};

export const getChild = (
  value: SteamKeyValue | undefined,
  key: string
): SteamKeyValue | undefined => {
  if (!value || typeof value !== "object") return undefined;

  const lowerKey = key.toLowerCase();
  const match = Object.keys(value).find(
    (candidate) => candidate.toLowerCase() === lowerKey
  );

  return match === undefined ? undefined : value[match];
};

export const getString = (value: SteamKeyValue | undefined, key: string) => {
  const child = getChild(value, key);
  if (child === undefined || typeof child === "object") return null;

  const text = String(child).trim();
  return text || null;
};

export const toLaunchEntry = (value: SteamKeyValue): SteamLaunchEntry | null => {
  const executable = getString(value, "executable");
  if (!executable) return null;

  const config = getChild(value, "config");
  const oslist = getString(config, "oslist");

  return {
    executable,
    arguments: getString(value, "arguments"),
    type: getString(value, "type")?.toLowerCase() ?? null,
    oslist: oslist
      ? oslist
          .split(",")
          .map((os) => os.trim().toLowerCase())
          .filter(Boolean)
      : [],
    osarch: getString(config, "osarch"),
    betakey: getString(config, "betakey"),
  };
};
