import { useCreateBlockNote } from "@blocknote/react";
import { useMemo } from "react";
import { useTheme } from "@/components/theme-provider";
import { BlockNoteView } from "@/components/ui/blocknote-view";
import { markdownSchema, parseMarkdown } from "./markdown-schema";

export function Markdown({ children }: { children: string }) {
  const { resolvedTheme } = useTheme();
  const initialContent = useMemo(() => parseMarkdown(children), [children]);
  const editor = useCreateBlockNote(
    {
      schema: markdownSchema,
      initialContent,
    },
    [initialContent],
  );

  return (
    <BlockNoteView
      editor={editor}
      editable={false}
      theme={resolvedTheme}
      formattingToolbar={false}
      linkToolbar={false}
      slashMenu={false}
      sideMenu={false}
      filePanel={false}
      tableHandles={false}
      emojiPicker={false}
      className="markdown-surface markdown-content"
    />
  );
}
