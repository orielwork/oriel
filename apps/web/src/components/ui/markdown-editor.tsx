import { filterSuggestionItems } from "@blocknote/core/extensions";
import { en } from "@blocknote/core/locales";
import {
  AddBlockButton,
  BasicTextStyleButton,
  BlockTypeSelect,
  CreateLinkButton,
  DragHandleButton,
  DragHandleMenu,
  FileCaptionButton,
  FileDeleteButton,
  FileDownloadButton,
  FileRenameButton,
  FileReplaceButton,
  type FloatingUIOptions,
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  RemoveBlockItem,
  SideMenu,
  SideMenuController,
  type SideMenuProps,
  SuggestionMenuController,
  TableCellMergeButton,
  useCreateBlockNote,
} from "@blocknote/react";
import { AudioLines, File, Image, Paperclip, Video } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useTheme } from "@/components/theme-provider";
import { BlockNoteView } from "@/components/ui/blocknote-view";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { editorSchema } from "@/components/ui/markdown-schema";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type MarkdownEditorInstance = ReturnType<typeof useMarkdownEditor>;

function dictionary(placeholder: string) {
  return {
    ...en,
    placeholders: {
      ...en.placeholders,
      default: placeholder,
    },
    file_panel: {
      ...en.file_panel,
      embed: {
        ...en.file_panel.embed,
        embed_button: {
          ...en.file_panel.embed.embed_button,
          image: "Embed",
          video: "Embed",
          audio: "Embed",
          file: "Embed",
        },
      },
    },
  };
}

function MarkdownFormattingToolbar() {
  return (
    <FormattingToolbar>
      <BlockTypeSelect />
      <TableCellMergeButton />
      <FileCaptionButton />
      <FileReplaceButton />
      <FileRenameButton />
      <FileDownloadButton />
      <FileDeleteButton />
      <BasicTextStyleButton basicTextStyle="bold" />
      <BasicTextStyleButton basicTextStyle="italic" />
      <BasicTextStyleButton basicTextStyle="underline" />
      <BasicTextStyleButton basicTextStyle="strike" />
      <BasicTextStyleButton basicTextStyle="code" />
      <CreateLinkButton />
    </FormattingToolbar>
  );
}

// Deleting is the only thing the block menu offers. Per-block text and background colours are
// ten more decisions in a box whose whole point is that writing it down takes none.
function MarkdownBlockMenu() {
  return (
    <DragHandleMenu>
      <RemoveBlockItem>Delete</RemoveBlockItem>
    </DragHandleMenu>
  );
}

// A link in a box you are writing in is text first: a plain click belongs to the caret, and
// following it is the deliberate act, which is the modifier. Returning false hands the click
// back to the editor; opening it here is what replaces the default BlockNote would have run.
function openLinkOnModifierClick(event: MouseEvent) {
  if (!event.ctrlKey && !event.metaKey) {
    return false;
  }
  const href = (event.target as HTMLElement | null)?.closest("a")?.href;
  if (href) {
    window.open(href, "_blank", "noopener,noreferrer");
  }
  return true;
}

// The grip sits nearest the text it acts on, so the pair reads inwards from the right edge.
function MarkdownSideMenu(props: SideMenuProps) {
  return (
    <SideMenu {...props}>
      <DragHandleButton dragHandleMenu={MarkdownBlockMenu} />
      <AddBlockButton />
    </SideMenu>
  );
}

// The handles align with the top of the block. BlockNote otherwise nudges them down to centre
// on the first line, by a number of pixels calibrated for its own heading sizes rather than the
// smaller ones here, which left them hanging below a heading.
const sideMenuOptions: Partial<FloatingUIOptions> = {
  useFloatingOptions: { placement: "right-start", middleware: [] },
};

const MENU_ORDER = [
  "heading",
  "heading_2",
  "heading_3",
  "heading_4",
  "heading_5",
  "heading_6",
  "numbered_list",
  "bullet_list",
  "check_list",
  "image",
  "video",
  "audio",
  "file",
  "quote",
  "table",
  "divider",
  "code_block",
];

const MENU_GROUPS: Record<string, string> = {
  heading: "Headings",
  heading_2: "Headings",
  heading_3: "Headings",
  heading_4: "Headings",
  heading_5: "Headings",
  heading_6: "Headings",
  numbered_list: "Lists",
  bullet_list: "Lists",
  check_list: "Lists",
  image: "Media",
  video: "Media",
  audio: "Media",
  file: "Media",
  quote: "Basic blocks",
  table: "Basic blocks",
  divider: "Basic blocks",
  code_block: "Basic blocks",
};

const FILE_TITLES: Record<string, string> = {
  image: "Image",
  video: "Video",
  audio: "Audio",
  file: "File",
};

export function useMarkdownEditor({
  label,
  placeholder = "Enter text or type '/' for commands",
}: {
  label: string;
  placeholder?: string;
}) {
  return useCreateBlockNote({
    schema: editorSchema,
    dictionary: dictionary(placeholder),
    links: { onClick: openLinkOnModifierClick },
    domAttributes: {
      editor: { "aria-label": label },
    },
  });
}

export function MarkdownEditor({
  editor,
  editable = true,
  portalTarget,
  onChange,
}: {
  editor: MarkdownEditorInstance;
  editable?: boolean;
  portalTarget: HTMLElement | null;
  onChange: (markdown: string) => void;
}) {
  const { resolvedTheme } = useTheme();
  const portalElements = useMemo(
    () => (portalTarget ? { default: portalTarget } : undefined),
    [portalTarget],
  );
  const getSlashMenuItems = useCallback(
    // biome-ignore lint/suspicious/noExplicitAny: BlockNote suggestion item typing
    async (query: string): Promise<any[]> => {
      const items = getDefaultReactSlashMenuItems(editor)
        .filter((item) => MENU_ORDER.includes((item as unknown as { key: string }).key))
        .map((item) => {
          const key = (item as unknown as { key: string }).key;
          const base = { ...item, group: MENU_GROUPS[key] ?? "Basic blocks" };
          const title = FILE_TITLES[key];
          return title === undefined ? base : { ...base, title };
        })
        .sort((a, b) => {
          const keyA = (a as unknown as { key: string }).key;
          const keyB = (b as unknown as { key: string }).key;
          return MENU_ORDER.indexOf(keyA) - MENU_ORDER.indexOf(keyB);
        });
      // biome-ignore lint/suspicious/noExplicitAny: BlockNote suggestion item typing
      return filterSuggestionItems(items as any, query);
    },
    [editor],
  );

  return (
    <BlockNoteView
      editor={editor}
      theme={resolvedTheme}
      editable={editable}
      {...(portalElements ? { portalElements } : {})}
      formattingToolbar={false}
      slashMenu={false}
      sideMenu={false}
      emojiPicker={false}
      onChange={(next) => onChange(next.blocksToMarkdownLossy(next.document))}
      className="markdown-surface"
    >
      {/* Without a target of their own these land in the editor's own wrapper, which is inside
          the composer's form: the link popover then counted as a form within a form, and
          applying a link submitted the composer. */}
      <FormattingToolbarController
        formattingToolbar={MarkdownFormattingToolbar}
        {...(portalTarget ? { portalElement: portalTarget } : {})}
      />
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={getSlashMenuItems}
        {...(portalTarget ? { portalElement: portalTarget } : {})}
      />
      <SideMenuController
        sideMenu={MarkdownSideMenu}
        floatingUIOptions={sideMenuOptions}
        {...(portalTarget ? { portalElement: portalTarget } : {})}
      />
    </BlockNoteView>
  );
}

function insertFile(editor: MarkdownEditorInstance, key: string) {
  editor.focus();
  getDefaultReactSlashMenuItems(editor)
    .find((entry) => (entry as unknown as { key: string }).key === key)
    ?.onItemClick();
}

export function AttachMenu({
  editor,
  disabled = false,
}: {
  editor: MarkdownEditorInstance;
  disabled?: boolean;
}) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Add attachment"
              disabled={disabled}
            >
              <Paperclip className="size-4 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Add attachment</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => insertFile(editor, "image")}>
          <Image className="size-4 text-muted-foreground" />
          Image
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => insertFile(editor, "video")}>
          <Video className="size-4 text-muted-foreground" />
          Video
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => insertFile(editor, "audio")}>
          <AudioLines className="size-4 text-muted-foreground" />
          Audio
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => insertFile(editor, "file")}>
          <File className="size-4 text-muted-foreground" />
          File
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
