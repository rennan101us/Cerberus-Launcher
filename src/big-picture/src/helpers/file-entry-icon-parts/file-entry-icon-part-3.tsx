import type { ReactNode } from "react";
import { AppleLogoIcon, DiscIcon, FileArchiveIcon, HeadphonesIcon, FileCIcon, FileCodeIcon, FileCppIcon, FileCSharpIcon, FileCssIcon, FileCsvIcon, FileDocIcon, FileHtmlIcon, FileIcon, ImageIcon, FileIniIcon, FileJsIcon, FileJsxIcon, FileLockIcon, FileMdIcon, FilePyIcon, FileSqlIcon, FileSvgIcon, FileTsIcon, FileTsxIcon, FileTxtIcon, VideoCameraIcon, FloppyDiskIcon, FolderIcon, LinuxLogoIcon, TerminalWindowIcon, WindowsLogoIcon, FilePdfIcon } from "@phosphor-icons/react";
import { iconProps, imageExtensions, audioExtensions, videoExtensions, archiveExtensions } from "./file-entry-icon-part-1";
import { discExtensions, scriptExtensions, saveExtensions, patchExtensions, codeExtensions } from "./file-entry-icon-part-2";
import type { DirectoryEntry } from "./file-entry-icon-part-1";

export const extensionIcons: Record<string, ReactNode> = {
  c: <FileCIcon {...iconProps} />,
  h: <FileCIcon {...iconProps} />,

  cs: <FileCSharpIcon {...iconProps} />,

  cpp: <FileCppIcon {...iconProps} />,
  cxx: <FileCppIcon {...iconProps} />,
  cc: <FileCppIcon {...iconProps} />,
  "c++": <FileCppIcon {...iconProps} />,
  hpp: <FileCppIcon {...iconProps} />,
  hxx: <FileCppIcon {...iconProps} />,
  hh: <FileCppIcon {...iconProps} />,

  css: <FileCssIcon {...iconProps} />,
  scss: <FileCssIcon {...iconProps} />,
  less: <FileCssIcon {...iconProps} />,
  sass: <FileCssIcon {...iconProps} />,

  csv: <FileCsvIcon {...iconProps} />,
  tsv: <FileCsvIcon {...iconProps} />,
  xls: <FileCsvIcon {...iconProps} />,
  xlsx: <FileCsvIcon {...iconProps} />,
  xlsm: <FileCsvIcon {...iconProps} />,
  ods: <FileCsvIcon {...iconProps} />,

  doc: <FileDocIcon {...iconProps} />,
  docx: <FileDocIcon {...iconProps} />,
  gdoc: <FileDocIcon {...iconProps} />,
  odt: <FileDocIcon {...iconProps} />,
  rtf: <FileDocIcon {...iconProps} />,
  tex: <FileDocIcon {...iconProps} />,
  ppt: <FileDocIcon {...iconProps} />,
  pptx: <FileDocIcon {...iconProps} />,
  odp: <FileDocIcon {...iconProps} />,
  epub: <FileDocIcon {...iconProps} />,
  mobi: <FileDocIcon {...iconProps} />,
  azw: <FileDocIcon {...iconProps} />,
  azw3: <FileDocIcon {...iconProps} />,

  html: <FileHtmlIcon {...iconProps} />,
  htm: <FileHtmlIcon {...iconProps} />,
  xhtml: <FileHtmlIcon {...iconProps} />,

  ini: <FileIniIcon {...iconProps} />,
  cfg: <FileIniIcon {...iconProps} />,
  conf: <FileIniIcon {...iconProps} />,
  config: <FileIniIcon {...iconProps} />,
  properties: <FileIniIcon {...iconProps} />,

  js: <FileJsIcon {...iconProps} />,
  mjs: <FileJsIcon {...iconProps} />,
  cjs: <FileJsIcon {...iconProps} />,

  jsx: <FileJsxIcon {...iconProps} />,

  lock: <FileLockIcon {...iconProps} />,
  env: <FileLockIcon {...iconProps} />,
  pem: <FileLockIcon {...iconProps} />,
  key: <FileLockIcon {...iconProps} />,
  crt: <FileLockIcon {...iconProps} />,
  cer: <FileLockIcon {...iconProps} />,
  pfx: <FileLockIcon {...iconProps} />,
  p12: <FileLockIcon {...iconProps} />,
  asc: <FileLockIcon {...iconProps} />,
  sig: <FileLockIcon {...iconProps} />,

  md: <FileMdIcon {...iconProps} />,
  markdown: <FileMdIcon {...iconProps} />,
  mdx: <FileMdIcon {...iconProps} />,
  rst: <FileMdIcon {...iconProps} />,

  py: <FilePyIcon {...iconProps} />,
  pyw: <FilePyIcon {...iconProps} />,

  sql: <FileSqlIcon {...iconProps} />,
  sqlite: <FileSqlIcon {...iconProps} />,
  sqlite3: <FileSqlIcon {...iconProps} />,
  db: <FileSqlIcon {...iconProps} />,

  svg: <FileSvgIcon {...iconProps} />,

  ts: <FileTsIcon {...iconProps} />,
  tsx: <FileTsxIcon {...iconProps} />,

  txt: <FileTxtIcon {...iconProps} />,
  text: <FileTxtIcon {...iconProps} />,
  log: <FileTxtIcon {...iconProps} />,
  nfo: <FileTxtIcon {...iconProps} />,

  exe: <WindowsLogoIcon {...iconProps} />,
  msi: <WindowsLogoIcon {...iconProps} />,
  msp: <WindowsLogoIcon {...iconProps} />,
  msu: <WindowsLogoIcon {...iconProps} />,
  appx: <WindowsLogoIcon {...iconProps} />,
  appxbundle: <WindowsLogoIcon {...iconProps} />,
  msix: <WindowsLogoIcon {...iconProps} />,
  msixbundle: <WindowsLogoIcon {...iconProps} />,
  appinstaller: <WindowsLogoIcon {...iconProps} />,
  com: <WindowsLogoIcon {...iconProps} />,
  scr: <WindowsLogoIcon {...iconProps} />,
  dll: <WindowsLogoIcon {...iconProps} />,
  sys: <WindowsLogoIcon {...iconProps} />,

  appimage: <LinuxLogoIcon {...iconProps} />,
  deb: <LinuxLogoIcon {...iconProps} />,
  udeb: <LinuxLogoIcon {...iconProps} />,
  rpm: <LinuxLogoIcon {...iconProps} />,
  flatpak: <LinuxLogoIcon {...iconProps} />,
  flatpakref: <LinuxLogoIcon {...iconProps} />,
  flatpakrepo: <LinuxLogoIcon {...iconProps} />,
  snap: <LinuxLogoIcon {...iconProps} />,
  desktop: <LinuxLogoIcon {...iconProps} />,

  dmg: <AppleLogoIcon {...iconProps} />,
  app: <AppleLogoIcon {...iconProps} />,
  ipa: <AppleLogoIcon {...iconProps} />,
  xip: <AppleLogoIcon {...iconProps} />,
  mpkg: <AppleLogoIcon {...iconProps} />,

  pdf: <FilePdfIcon {...iconProps} />,
};

export const groupedExtensionIcons: Array<[Set<string>, ReactNode]> = [
  [imageExtensions, <ImageIcon {...iconProps} key="image" />],
  [audioExtensions, <HeadphonesIcon {...iconProps} key="audio" />],
  [videoExtensions, <VideoCameraIcon {...iconProps} key="video" />],
  [archiveExtensions, <FileArchiveIcon {...iconProps} key="archive" />],
  [discExtensions, <DiscIcon {...iconProps} key="disc" />],
  [scriptExtensions, <TerminalWindowIcon {...iconProps} key="script" />],
  [saveExtensions, <FloppyDiskIcon {...iconProps} key="save" />],
  [patchExtensions, <FileCodeIcon {...iconProps} key="patch" />],
  [codeExtensions, <FileCodeIcon {...iconProps} key="code" />],
];

export function normalizeExtension(extension: string): string {
  return extension.replace(/^\./, "").toLowerCase();
}

export function getIconByExtension(extension: string): ReactNode {
  const directIcon = extensionIcons[extension];

  if (directIcon) return directIcon;

  const groupedIcon = groupedExtensionIcons.find(([extensions]) =>
    extensions.has(extension)
  );

  return groupedIcon?.[1] ?? <FileIcon {...iconProps} />;
}

export function getEntryIcon(entry: DirectoryEntry): ReactNode {
  const extension = normalizeExtension(entry.extension);

  if (entry.isDirectory) {
    if (entry.name.toLowerCase().endsWith(".app")) {
      return <AppleLogoIcon {...iconProps} />;
    }

    return <FolderIcon {...iconProps} />;
  }

  return getIconByExtension(extension);
}
