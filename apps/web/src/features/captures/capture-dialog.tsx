import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import { api } from "@/api/client";
import { send } from "@/api/send";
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

export function CaptureDialog({
  open,
  onOpenChange,
  source,
  hint = "Write it down now. Deciding what it means happens later, in the inbox.",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source?: "interruption";
  hint?: string;
}) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  // The server answers a repeated id with the capture it already has, so sending the same words
  // again after a lost reply cannot save them twice. Edited words need an id of their own, or the
  // server would keep the first version and drop the edit.
  const attempt = useRef({ id: "", words: "" });
  const queryClient = useQueryClient();
  const editor = useMarkdownEditor({
    label: "What is on your mind?",
    placeholder: "What is on your mind? Type '/' for commands",
  });

  const capture = useMutation({
    mutationFn: (value: { id: string; title?: string; text: string }) =>
      send(
        api.POST("/v1/captures", { body: source === undefined ? value : { ...value, source } }),
        "The capture did not save.",
        "Could not reach the server. What you wrote is still here.",
      ),
    onSuccess: () => {
      attempt.current = { id: "", words: "" };
      setTitle("");
      setText("");
      editor.replaceBlocks(editor.document, [{ type: "paragraph" }]);
      onOpenChange(false);
    },
    onError: (reason: Error) => toast.error(reason.message),
    // A request that got no answer may still have been saved.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["captures"] }),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextTitle = title.trim();
    const value = text.trim();
    if (value !== "" && !capture.isPending) {
      const words = JSON.stringify([nextTitle, value]);
      if (attempt.current.words !== words) {
        attempt.current = { id: uuidv7(), words };
      }
      const { id } = attempt.current;
      capture.mutate(nextTitle ? { id, title: nextTitle, text: value } : { id, text: value });
    }
  }

  return (
    <Composer
      open={open}
      onOpenChange={onOpenChange}
      label="Capture"
      hint={hint}
      busy={capture.isPending}
      onOpened={() => editor.focus()}
    >
      <ComposerForm onSubmit={handleSubmit}>
        <ComposerHeader>
          <ComposerTitle
            id="capture-title"
            label="Title"
            placeholder="Title, if you want one"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </ComposerHeader>
        <ComposerEditor editor={editor} onChange={setText} />
        <ComposerFooter>
          <ComposerControls>
            <AttachMenu editor={editor} disabled={capture.isPending} />
          </ComposerControls>
          <Button
            type="submit"
            size="sm"
            aria-busy={capture.isPending}
            disabled={capture.isPending || text.trim() === ""}
          >
            Create capture
          </Button>
        </ComposerFooter>
      </ComposerForm>
    </Composer>
  );
}
