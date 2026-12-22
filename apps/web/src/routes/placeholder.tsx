import { useSearchParams } from "react-router";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { type Screen, screenView } from "./screens";

export function PlaceholderRoute({ screen }: { screen: Screen }) {
  const [searchParams] = useSearchParams();
  const Icon = screen.icon;
  const summary = screenView(screen, searchParams.get("view"))?.summary ?? screen.summary;

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>Nothing here yet</EmptyTitle>
        <EmptyDescription>{summary}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
