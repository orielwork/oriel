import { Command, CommandDialog, CommandInput, CommandItem, CommandList } from "cmdk";
import { useNavigate } from "react-router";
import { paletteTargets } from "@/routes/screens";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} label="Command palette">
      <Command shouldFilter>
        <CommandInput placeholder="Search..." />
        <CommandList>
          {paletteTargets().map((target) => (
            <CommandItem
              key={target.key}
              value={target.label}
              onSelect={() => {
                navigate(target.path);
                onOpenChange(false);
              }}
            >
              {target.label}
            </CommandItem>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
