import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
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
  const queryClient = useQueryClient();
  const editor = useMarkdownEditor({
    label: "What is on your mind?",
    placeholder: "Context worth keeping, or type '/' for commands",
  });

  const capture = useMutation({
    mutationFn: (value: { title?: string; text: string }) =>
      send(
        api.POST("/v1/captures", { body: source === undefined ? value : { ...value, source } }),
        "The capture did not save.",
        "Could not reach the server. What you wrote is still here.",
      ),
    onSuccess: () => {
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
      capture.mutate(nextTitle ? { title: nextTitle, text: value } : { text: value });
    }
  }

  return (
    <Composer
      open={open}
      onOpenChange={onOpenChange}
      label="Capture"
      hint={hint}
      busy={capture.isPending}
    >
      <ComposerForm onSubmit={handleSubmit}>
        <ComposerHeader>
          <ComposerTitle
            id="capture-title"
            label="Title"
            autoFocus
            placeholder="What is it?"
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
