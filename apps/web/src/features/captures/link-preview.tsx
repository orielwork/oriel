import { useQuery } from "@tanstack/react-query";
import {
  FileArchive,
  FileCode,
  FileImage,
  FileMusic,
  FileSpreadsheet,
  FileText,
  FileVideoCamera,
  Globe,
  type LucideIcon,
  Play,
  Presentation,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { classifyLink, type LinkKind, type LinkTarget } from "./link-kind";

const kindIcons: Record<LinkKind, LucideIcon> = {
  image: FileImage,
  video: FileVideoCamera,
  audio: FileMusic,
  pdf: FileText,
  document: FileText,
  spreadsheet: FileSpreadsheet,
  presentation: Presentation,
  archive: FileArchive,
  code: FileCode,
  text: FileText,
  page: Globe,
};

interface LinkMeta {
  title?: string | undefined;
  description?: string | undefined;
  image?: string | undefined;
}

async function fetchLinkMeta(url: string): Promise<LinkMeta> {
  const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}`);
  if (!res.ok) return {};
  const json = (await res.json()) as {
    status?: string;
    data?: {
      title?: string | null;
      description?: string | null;
      image?: { url?: string | null } | null;
    };
  };
  if (json.status !== "success") return {};
  const title = json.data?.title ?? undefined;
  const description = json.data?.description ?? undefined;
  const image = json.data?.image?.url ?? undefined;
  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(image ? { image } : {}),
  };
}

interface MediaFacts {
  width?: number;
  height?: number;
  duration?: number;
}

function clockTime(seconds: number | undefined): string | null {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${rest}`;
  }
  return `${minutes}:${rest}`;
}

function PlayBadge() {
  return (
    <span aria-hidden className="absolute inset-0 flex items-center justify-center">
      <span className="flex size-7 items-center justify-center rounded-full bg-background/85 shadow-sm">
        <Play className="size-3 fill-foreground text-foreground" />
      </span>
    </span>
  );
}

interface TileProps {
  url: string;
  target: LinkTarget;
  thumbnail: string | null;
  broken: boolean;
  onFacts: (facts: MediaFacts) => void;
  onBroken: () => void;
}

// The tile never comes up empty: a resource the browser can render previews itself, a page is
// previewed by whatever picture it names, and anything else says what it is with its icon.
function PreviewTile({ url, target, thumbnail, broken, onFacts, onBroken }: TileProps) {
  const Icon = kindIcons[target.kind];

  if (target.direct && target.kind === "image" && !broken) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover"
        onLoad={(event) =>
          onFacts({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          })
        }
        onError={onBroken}
      />
    );
  }

  if (target.direct && target.kind === "video" && !broken) {
    return (
      <>
        <video
          // The fragment asks for a frame rather than the first byte, which is what gives the tile
          // a still to show without fetching the whole file.
          src={`${url}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
          onLoadedMetadata={(event) =>
            onFacts({
              duration: event.currentTarget.duration,
              width: event.currentTarget.videoWidth,
              height: event.currentTarget.videoHeight,
            })
          }
          onError={onBroken}
        />
        <PlayBadge />
      </>
    );
  }

  if (thumbnail !== null) {
    return (
      <>
        <img
          src={thumbnail}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          onError={onBroken}
        />
        {target.kind === "video" || target.kind === "audio" ? <PlayBadge /> : null}
      </>
    );
  }

  return (
    <>
      <Icon className="size-7 text-muted-foreground/70" aria-hidden />
      {target.direct && target.kind === "audio" ? (
        // biome-ignore lint/a11y/useMediaCaption: reading the duration is all this element is for
        <audio
          src={url}
          preload="metadata"
          className="hidden"
          onLoadedMetadata={(event) => onFacts({ duration: event.currentTarget.duration })}
        />
      ) : null}
    </>
  );
}

export function LinkPreview({ url }: { url: string }) {
  const target = classifyLink(url);
  const [broken, setBroken] = useState(false);
  const [facts, setFacts] = useState<MediaFacts>({});
  const Icon = kindIcons[target.kind];

  // A file describes itself to the browser; only a page has to be described from the outside.
  const meta = useQuery({
    queryKey: ["link-meta", url],
    queryFn: () => fetchLinkMeta(url),
    enabled: !target.direct,
    staleTime: 1000 * 60 * 60,
    retry: false,
  });

  const thumbnail = broken ? null : (meta.data?.image?.trim() ?? null);
  const title = meta.data?.title?.trim() || target.fileName || target.pretty;
  const measured = [
    clockTime(facts.duration),
    facts.width !== undefined && facts.height !== undefined
      ? `${facts.width} × ${facts.height}`
      : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");
  const secondary = measured === "" ? (meta.data?.description?.trim() ?? "") : measured;

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="group flex h-[92px] overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm outline-none transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-4 py-3">
        <div className="truncate text-sm font-medium">{title}</div>
        {secondary === "" ? null : (
          <div className="line-clamp-1 text-xs text-muted-foreground">{secondary}</div>
        )}
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground/80">
          <Icon className="size-3 shrink-0" aria-hidden />
          <span className="truncate">
            {target.label} · {target.domain}
          </span>
        </div>
      </div>

      <div
        className={cn(
          "relative flex h-[92px] w-[92px] shrink-0 items-center justify-center border-l bg-muted/30",
          meta.isFetching && thumbnail === null && "animate-pulse",
        )}
      >
        <PreviewTile
          url={url}
          target={target}
          thumbnail={thumbnail}
          broken={broken}
          onFacts={setFacts}
          onBroken={() => setBroken(true)}
        />
      </div>
    </a>
  );
}
