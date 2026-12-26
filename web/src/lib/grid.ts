// AG Grid setup. Imported by the pages that use a grid, so the login screen loads without it.
import {
  CellStyleModule, CheckboxEditorModule, ClientSideRowModelModule, CustomEditorModule, ModuleRegistry,
  NumberEditorModule, QuickFilterModule, RowDragModule, RowSelectionModule, TextEditorModule, TooltipModule,
  ValidationModule,
} from "ag-grid-community";

// Only the grid features the app uses (the full set triples the download).
// Dropdowns use our own SelectCellEditor (native picker on phones), hence CustomEditorModule.
ModuleRegistry.registerModules([
  ClientSideRowModelModule, TextEditorModule, NumberEditorModule, CustomEditorModule, CheckboxEditorModule,
  RowSelectionModule, TooltipModule, QuickFilterModule, CellStyleModule, RowDragModule,
  ...(import.meta.env.DEV ? [ValidationModule] : []), // explains missing modules while developing
]);

