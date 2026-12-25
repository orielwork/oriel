import { CommandDialog, CommandEmpty, CommandInput, CommandItem, CommandList } from "cmdk";
import { useNavigate } from "react-router";
import { paletteTargets } from "@/routes/screens";

export function CommandPalette({
  open,
  onOpenChange,
  onNavigate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate?: ((path: string) => void) | undefined;
}) {
  const navigate = useNavigate();

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command palette"
      overlayClassName="fixed inset-0 z-50 bg-black/40"
      contentClassName="fixed left-1/2 top-[15vh] z-50 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg"
    >
      <CommandInput
        placeholder="Search..."
        className="w-full border-b bg-transparent px-3 py-3 text-sm outline-none placeholder:text-muted-foreground"
      />
      <CommandList className="max-h-72 overflow-y-auto p-1">
        <CommandEmpty className="px-3 py-6 text-center text-sm text-muted-foreground">
          No results found.
        </CommandEmpty>
        {paletteTargets().map((target) => (
          <CommandItem
            key={target.key}
            value={target.label}
            onSelect={() => {
              (onNavigate ?? navigate)(target.path);
              onOpenChange(false);
            }}
            className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm outline-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
          >
            {target.label}
          </CommandItem>
        ))}
      </CommandList>
    </CommandDialog>
  );
}
