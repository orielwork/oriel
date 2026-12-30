import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Composer,
  ComposerControls,
  ComposerEditor,
  ComposerFooter,
  ComposerForm,
  ComposerHeader,
  ComposerTitle,
} from "@/components/ui/composer";
import { AttachMenu, useMarkdownEditor } from "@/components/ui/markdown-editor";

/**
 * An interruption writes a capture, so it is written in the capture composer: the same card, the
 * same title line, the same editor and the same attachments, because what is being written is the
 * same thing and lands in the same inbox. The title is optional here as it is there, and it is
 * carried through to the capture rather than thrown away at the session's door.
 */
export function InterruptComposer({
  open,
  pending,
  onOpenChange,
  onInterrupt,
}: {
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onInterrupt: (note: string, title: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const editor = useMarkdownEditor({ label: "What interrupted you?" });

  // Cleared and closed only once the note is written, because what was typed is the whole point
  // of the form and a refused request should leave it there to send again.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await onInterrupt(note.trim(), title.trim());
    } catch {
      return;
    }
    setTitle("");
    setNote("");
    editor.replaceBlocks(editor.document, [{ type: "paragraph" }]);
    onOpenChange(false);
  }

  return (
    <Composer
      open={open}
      onOpenChange={onOpenChange}
      label="Interruption"
      hint="It goes to the inbox, to deal with later. The session stays where it is."
      busy={pending}
    >
      <ComposerForm onSubmit={submit}>
        <ComposerHeader>
          <ComposerTitle
            id="interrupt-title"
            label="Title"
            placeholder="Title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </ComposerHeader>
        <ComposerEditor editor={editor} onChange={setNote} />
        <ComposerFooter>
          <ComposerControls>
            <AttachMenu editor={editor} disabled={pending} />
          </ComposerControls>
          {/* Interrupting with nothing written is a legitimate answer: the session pauses and the
              inbox stays empty, which is what being interrupted by nothing worth noting is. A
              title on its own has nowhere to go, so it waits for a note to belong to. */}
          <Button
            type="submit"
            size="sm"
            aria-busy={pending}
            disabled={pending || (title.trim() !== "" && note.trim() === "")}
          >
            Interrupt
          </Button>
        </ComposerFooter>
      </ComposerForm>
    </Composer>
  );
}
