import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export function CaptureDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [text, setText] = useState("");
  const queryClient = useQueryClient();

  const capture = useMutation({
    mutationFn: async (value: string) => {
      const { data, error } = await api.POST("/v1/captures", { body: { text: value } });
      if (error) {
        throw new Error(error.detail ?? "The capture did not save.");
      }
      return data;
    },
    onSuccess: () => {
      setText("");
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["captures"] });
    },
    onError: (reason: Error) => toast.error(reason.message),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (value !== "" && !capture.isPending) {
      capture.mutate(value);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <div className="flex flex-col gap-1">
          <DialogTitle>Capture</DialogTitle>
          <DialogDescription>
            Write it down now. Deciding what it means happens later, in the inbox.
          </DialogDescription>
        </div>
        <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
          <label htmlFor="capture-text" className="sr-only">
            What is on your mind?
          </label>
          <textarea
            id="capture-text"
            // biome-ignore lint/a11y/noAutofocus: a capture box exists to be typed into the moment it opens
            autoFocus
            rows={3}
            placeholder="What is on your mind?"
            disabled={capture.isPending}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.currentTarget.form?.requestSubmit();
              }
            }}
            className="w-full resize-none rounded-lg border border-input bg-input/30 px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              aria-busy={capture.isPending}
              disabled={capture.isPending || text.trim() === ""}
            >
              Capture
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
