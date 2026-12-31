export type LinkKind =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "archive"
  | "code"
  | "text"
  | "page";

export interface LinkTarget {
  kind: LinkKind;
  label: string;
  domain: string;
  // The address as it reads best when nothing else names the resource: no scheme, no www, no
  // trailing slash.
  pretty: string;
  fileName: string | null;
  extension: string | null;
  // True when the URL is the file itself, which is what decides whether the browser can read
  // the resource's own metadata or whether the page has to be described from the outside.
  direct: boolean;
}

const extensionKinds: Record<string, LinkKind> = {
  apng: "image",
  avif: "image",
  bmp: "image",
  gif: "image",
  heic: "image",
  heif: "image",
  ico: "image",
  jfif: "image",
  jpeg: "image",
  jpg: "image",
  png: "image",
  svg: "image",
  tif: "image",
  tiff: "image",
  webp: "image",

  "3gp": "video",
  avi: "video",
  m4v: "video",
  mkv: "video",
  mov: "video",
  mp4: "video",
  mpeg: "video",
  mpg: "video",
  ogv: "video",
  webm: "video",
  wmv: "video",

  aac: "audio",
  aiff: "audio",
  flac: "audio",
  m4a: "audio",
  mid: "audio",
  midi: "audio",
  mp3: "audio",
  oga: "audio",
  ogg: "audio",
  opus: "audio",
  wav: "audio",
  weba: "audio",
  wma: "audio",

  pdf: "pdf",

  doc: "document",
  docx: "document",
  epub: "document",
  mobi: "document",
  odt: "document",
  pages: "document",
  rtf: "document",

  csv: "spreadsheet",
  numbers: "spreadsheet",
  ods: "spreadsheet",
  tsv: "spreadsheet",
  xls: "spreadsheet",
  xlsx: "spreadsheet",

  key: "presentation",
  odp: "presentation",
  ppt: "presentation",
  pptx: "presentation",

  "7z": "archive",
  bz2: "archive",
  dmg: "archive",
  gz: "archive",
  iso: "archive",
  rar: "archive",
  tar: "archive",
  tgz: "archive",
  xz: "archive",
  zip: "archive",

  c: "code",
  cpp: "code",
  cs: "code",
  css: "code",
  go: "code",
  h: "code",
  java: "code",
  js: "code",
  json: "code",
  jsx: "code",
  kt: "code",
  lua: "code",
  nix: "code",
  php: "code",
  py: "code",
  rb: "code",
  rs: "code",
  sh: "code",
  sql: "code",
  swift: "code",
  toml: "code",
  ts: "code",
  tsx: "code",
  xml: "code",
  yaml: "code",
  yml: "code",

  log: "text",
  md: "text",
  txt: "text",
};

const hostKinds: [RegExp, LinkKind, string][] = [
  [/(^|\.)youtube\.com$|^youtu\.be$/, "video", "YouTube video"],
  [/(^|\.)vimeo\.com$/, "video", "Vimeo video"],
  [/(^|\.)dailymotion\.com$/, "video", "Dailymotion video"],
  [/(^|\.)twitch\.tv$/, "video", "Twitch"],
  [/(^|\.)loom\.com$/, "video", "Loom recording"],
  [/(^|\.)spotify\.com$/, "audio", "Spotify"],
  [/(^|\.)soundcloud\.com$/, "audio", "SoundCloud"],
  [/(^|\.)bandcamp\.com$/, "audio", "Bandcamp"],
  [/^music\.apple\.com$|^podcasts\.apple\.com$/, "audio", "Apple Music"],
  [/^docs\.google\.com$/, "document", "Google Docs"],
  [/^drive\.google\.com$/, "document", "Google Drive"],
  [/(^|\.)figma\.com$/, "page", "Figma"],
  [/(^|\.)github\.com$/, "page", "GitHub"],
  [/(^|\.)gitlab\.com$/, "page", "GitLab"],
];

const kindNouns: Record<LinkKind, string> = {
  image: "image",
  video: "video",
  audio: "audio",
  pdf: "document",
  document: "document",
  spreadsheet: "spreadsheet",
  presentation: "presentation",
  archive: "archive",
  code: "source file",
  text: "text file",
  page: "web page",
};

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function classifyLink(url: string): LinkTarget {
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }

  const domain = parsed === null ? url : parsed.hostname.replace(/^www\./, "");
  const path = parsed === null || parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, "");
  const pretty = parsed === null ? url : `${domain}${path}${parsed.search}`;

  // A host that is known to serve pages answers first, so a file name in the path of one of its
  // pages is not mistaken for the file itself.
  const host = hostKinds.find(([pattern]) => pattern.test(parsed?.hostname ?? ""));
  if (host !== undefined) {
    return {
      kind: host[1],
      label: host[2],
      domain,
      pretty,
      fileName: null,
      extension: null,
      direct: false,
    };
  }

  const segment = parsed === null ? "" : decodeURIComponent(parsed.pathname.split("/").pop() ?? "");
  const extension = /\.([a-z0-9]{1,8})$/i.exec(segment)?.[1]?.toLowerCase() ?? null;
  const fromExtension = extension === null ? undefined : extensionKinds[extension];

  if (extension !== null && fromExtension !== undefined) {
    return {
      kind: fromExtension,
      label: `${extension.toUpperCase()} ${kindNouns[fromExtension]}`,
      domain,
      pretty,
      fileName: segment,
      extension,
      direct: true,
    };
  }

  return {
    kind: "page",
    label: capitalise(kindNouns.page),
    domain,
    pretty,
    fileName: null,
    extension: null,
    direct: false,
  };
}
