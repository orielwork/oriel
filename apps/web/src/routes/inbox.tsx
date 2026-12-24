import { useSearchParams } from "react-router";
import { CapturePage, CaptureSheet } from "@/features/captures/capture-detail";
import { CaptureList } from "@/features/captures/capture-list";
import { CAPTURE_VIEWS, type CaptureView } from "@/features/captures/use-captures";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DESKTOP_QUERY } from "@/lib/sidebar-preference";

function toView(value: string | null): CaptureView {
  return CAPTURE_VIEWS.includes(value as CaptureView) ? (value as CaptureView) : "inbox";
}

export function InboxRoute() {
  const [searchParams] = useSearchParams();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const view = toView(searchParams.get("view"));
  const selected = searchParams.get("capture");

  if (selected !== null && !isDesktop) {
    return <CapturePage id={selected} view={view} />;
  }

  return (
    <>
      <CaptureList view={view} selected={selected} />
      {isDesktop ? <CaptureSheet id={selected} view={view} /> : null}
    </>
  );
}
