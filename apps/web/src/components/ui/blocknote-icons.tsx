import {
  ALargeSmall,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  AudioLines,
  Bold,
  Captions,
  Code,
  CodeXml,
  Columns3,
  Download,
  ExternalLink,
  File,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Image,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  Minus,
  PaintBucket,
  Palette,
  Pencil,
  Plus,
  Quote,
  Replace,
  Rows3,
  Strikethrough,
  Table,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Type,
  Underline,
  Unlink,
  Upload,
  Video,
} from "lucide-react";

// BlockNote ships react-icons and gives most controls no icon at all, so every surface is
// matched back to lucide through the one string it does expose: the control's label, the
// menu item's text, or the slash command's title.
const iconsByLabel: Record<string, LucideIcon> = {
  Bold,
  Italic,
  Underline,
  Strike: Strikethrough,
  Code,
  Colors: Palette,
  "Create link": Link,

  Edit: Pencil,
  "Edit link": Pencil,
  "Open in new tab": ExternalLink,
  "Remove link": Unlink,

  "Align text left": AlignLeft,
  "Align text center": AlignCenter,
  "Align text right": AlignRight,
  "Justify text": AlignJustify,
  "Nest block": IndentIncrease,
  "Unnest block": IndentDecrease,

  "Edit caption": Captions,
  "Replace image": Replace,
  "Replace video": Replace,
  "Replace audio": Replace,
  "Replace file": Replace,
  "Alternative text": ALargeSmall,
  "Rename video": ALargeSmall,
  "Rename audio": ALargeSmall,
  "Rename file": ALargeSmall,
  "Download image": Download,
  "Download video": Download,
  "Download audio": Download,
  "Download file": Download,
  "Delete image": Trash2,
  "Delete video": Trash2,
  "Delete audio": Trash2,
  "Delete file": Trash2,

  "Add block": Plus,
  "Open block menu": GripVertical,

  Delete: Trash2,
  "Header row": Rows3,
  "Header column": Columns3,

  "Delete column": Trash2,
  "Delete row": Trash2,
  "Add column left": ArrowLeft,
  "Add column right": ArrowRight,
  "Add row above": ArrowUp,
  "Add row below": ArrowDown,
  "Split cell": TableCellsSplit,
  "Merge cells": TableCellsMerge,
  "Background color": PaintBucket,

  Paragraph: Type,
  "Heading 1": Heading1,
  "Heading 2": Heading2,
  "Heading 3": Heading3,
  "Heading 4": Heading4,
  "Heading 5": Heading5,
  "Heading 6": Heading6,
  Quote,
  "Bullet List": List,
  "Numbered List": ListOrdered,
  "Check List": ListChecks,
  "Code Block": CodeXml,
  Image,
  "Image from URL": Image,
  Video,
  "Video from URL": Video,
  Audio: AudioLines,
  "Audio from URL": AudioLines,
  File,
  "File from URL": File,
  Table,
  Divider: Minus,

  Upload,
  Embed: Link,
};

export function editorIcon(label: string | undefined | null, className = "size-4") {
  if (!label) {
    return null;
  }
  const Icon = iconsByLabel[label];
  return Icon ? <Icon className={className} /> : null;
}

export function suggestionIcon(item: Record<string, unknown>, className = "size-4") {
  const name = (item.title ?? item.text ?? item.name) as string | undefined;
  return editorIcon(name, className);
}

const destructiveLabels = new Set([
  "Delete",
  "Delete row",
  "Delete column",
  "Delete image",
  "Delete video",
  "Delete audio",
  "Delete file",
]);

export function isDestructiveLabel(label: string | undefined | null) {
  return label !== null && label !== undefined && destructiveLabels.has(label);
}
