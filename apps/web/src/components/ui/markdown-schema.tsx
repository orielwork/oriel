import {
  BlockNoteEditor,
  BlockNoteSchema,
  type BlockSpec,
  defaultBlockSpecs,
  defaultStyleSpecs,
  type PropSchema,
} from "@blocknote/core";

const styleSpecs = {
  bold: { ...defaultStyleSpecs.bold, extensions: defaultStyleSpecs.bold.extensions ?? [] },
  italic: { ...defaultStyleSpecs.italic, extensions: defaultStyleSpecs.italic.extensions ?? [] },
  underline: {
    ...defaultStyleSpecs.underline,
    extensions: defaultStyleSpecs.underline.extensions ?? [],
  },
  strike: { ...defaultStyleSpecs.strike, extensions: defaultStyleSpecs.strike.extensions ?? [] },
  code: { ...defaultStyleSpecs.code, extensions: defaultStyleSpecs.code.extensions ?? [] },
};

const blockSpecs = {
  paragraph: defaultBlockSpecs.paragraph,
  heading: defaultBlockSpecs.heading as unknown as BlockSpec<"heading", PropSchema, "inline">,
  bulletListItem: defaultBlockSpecs.bulletListItem,
  numberedListItem: defaultBlockSpecs.numberedListItem,
  checkListItem: defaultBlockSpecs.checkListItem,
  codeBlock: defaultBlockSpecs.codeBlock,
  quote: defaultBlockSpecs.quote,
  table: defaultBlockSpecs.table,
  image: defaultBlockSpecs.image,
  video: defaultBlockSpecs.video,
  audio: defaultBlockSpecs.audio,
  file: defaultBlockSpecs.file,
  divider: defaultBlockSpecs.divider,
};

export const markdownSchema = BlockNoteSchema.create({
  blockSpecs,
  styleSpecs,
});

export const editorSchema = markdownSchema;

const markdownParser = BlockNoteEditor.create({ schema: markdownSchema });

export function parseMarkdown(markdown: string) {
  return markdownParser.tryParseMarkdownToBlocks(markdown);
}
