import type { BlockSchema, InlineContentSchema, StyleSchema } from "@blocknote/core";
import { BlockNoteViewRaw, type Components, ComponentsContext } from "@blocknote/react";
import {
  ShadCNComponentsContext,
  ShadCNDefaultComponents,
  components as shadcnComponents,
} from "@blocknote/shadcn";
import type * as React from "react";
import { useTheme } from "@/components/theme-provider";
import {
  EditorMenuButton,
  EditorMenuDivider,
  EditorMenuDropdown,
  EditorMenuItem,
  EditorMenuLabel,
  EditorSideMenu,
  EditorSideMenuButton,
  EditorSuggestionMenu,
  EditorSuggestionMenuEmptyItem,
  EditorSuggestionMenuItem,
  EditorSuggestionMenuLabel,
  EditorSuggestionMenuLoader,
  EditorTableExtendButton,
  EditorTableHandle,
} from "@/components/ui/blocknote-menus";
import {
  EditorFilePanel,
  EditorFilePanelButton,
  EditorFilePanelFileInput,
  EditorFilePanelTabPanel,
  EditorFilePanelTextInput,
  EditorForm,
  EditorFormTextInput,
  EditorPopoverContent,
} from "@/components/ui/blocknote-panels";
import {
  EditorBlockTypeSelect,
  EditorToolbar,
  EditorToolbarButton,
} from "@/components/ui/blocknote-toolbar";

const toolbar = {
  Root: EditorToolbar,
  Button: EditorToolbarButton,
  Select: EditorBlockTypeSelect,
};

const components: Components = {
  ...shadcnComponents,
  FormattingToolbar: toolbar,
  LinkToolbar: toolbar,
  FilePanel: {
    Root: EditorFilePanel,
    Button: EditorFilePanelButton,
    FileInput: EditorFilePanelFileInput,
    TabPanel: EditorFilePanelTabPanel,
    TextInput: EditorFilePanelTextInput,
  },
  SideMenu: {
    Root: EditorSideMenu,
    Button: EditorSideMenuButton,
  },
  SuggestionMenu: {
    Root: EditorSuggestionMenu,
    Item: EditorSuggestionMenuItem,
    EmptyItem: EditorSuggestionMenuEmptyItem,
    Label: EditorSuggestionMenuLabel,
    Loader: EditorSuggestionMenuLoader,
  },
  TableHandle: {
    Root: EditorTableHandle,
    ExtendButton: EditorTableExtendButton,
  },
  Generic: {
    ...shadcnComponents.Generic,
    Toolbar: toolbar,
    Form: {
      Root: EditorForm,
      TextInput: EditorFormTextInput,
    },
    Menu: {
      ...shadcnComponents.Generic.Menu,
      Dropdown: EditorMenuDropdown,
      Divider: EditorMenuDivider,
      Label: EditorMenuLabel,
      Item: EditorMenuItem,
      Button: EditorMenuButton,
    },
    Popover: {
      ...shadcnComponents.Generic.Popover,
      Content: EditorPopoverContent,
    },
  },
};

export function BlockNoteView<
  BSchema extends BlockSchema,
  ISchema extends InlineContentSchema,
  SSchema extends StyleSchema,
>(props: React.ComponentProps<typeof BlockNoteViewRaw<BSchema, ISchema, SSchema>>) {
  // Told, not guessed. Left to itself the library reads `prefers-color-scheme`, so choosing Dark
  // in Settings on a light desktop left the editor on its light tokens inside a dark app: the one
  // surface that did not follow the theme. The scheme it is given is the one the app resolved.
  const { resolvedTheme } = useTheme();

  return (
    <ShadCNComponentsContext.Provider value={ShadCNDefaultComponents}>
      <ComponentsContext.Provider value={components}>
        <BlockNoteViewRaw theme={resolvedTheme} {...props} />
      </ComponentsContext.Provider>
    </ShadCNComponentsContext.Provider>
  );
}
