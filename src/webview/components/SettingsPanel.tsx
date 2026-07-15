import React, { useState, useCallback } from 'react';
import { TermGridConfig, TerminalCell, MergedCell } from '../../shared/schema';
import { Language } from '../../shared/types';
import { TRANSLATIONS, TranslationKey } from '../../shared/translations';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription
} from './ui/sheet';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import CellConfigDrawer from './CellConfigDrawer';
import {
  DEFAULT_MAX_OUTPUT_LINES,
  MAX_MAX_OUTPUT_LINES,
  MIN_MAX_OUTPUT_LINES,
} from '../../shared/outputLineBuffer';

interface SettingsPanelProps {
  config: TermGridConfig;
  language: Language;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (config: TermGridConfig) => void;
  onTest: (cell: TerminalCell) => void;
  onStopTest: () => void;
  testOutput: string;
  testExitCode: number | null;
  registerTerminalRef: (cellId: string, ref: { write: (data: string) => void; clear: () => void }, action: 'register' | 'unregister') => void;
  t: (key: TranslationKey) => string;
}

const SettingsPanel: React.FC<SettingsPanelProps> = ({
  config,
  language,
  open,
  onOpenChange,
  onSave,
  onTest,
  onStopTest,
  testOutput,
  testExitCode,
  registerTerminalRef,
  t: parentT,
}) => {
  const [localConfig, setLocalConfig] = useState<TermGridConfig>(config);
  const [draftRows, setDraftRows] = useState(String(config.layout.rows));
  const [draftCols, setDraftCols] = useState(String(config.layout.cols));
  // Merge selection state: array of selected [row, col]
  const [selectedCells, setSelectedCells] = useState<[number, number][]>([]);
  // Merge mode toggle
  const [mergeMode, setMergeMode] = useState(false);
  // Cell config drawer state
  const [configDrawerOpen, setConfigDrawerOpen] = useState(false);
  const [editingCellId, setEditingCellId] = useState<string | null>(null);
  const [draggedCell, setDraggedCell] = useState<[number, number] | null>(null);
  const [dragOverCell, setDragOverCell] = useState<[number, number] | null>(null);
  const [wasDragging, setWasDragging] = useState(false);
  const draftLanguage = (localConfig.language as Language) || language;
  const t = useCallback(
    (key: TranslationKey) => TRANSLATIONS[draftLanguage]?.[key] || parentT(key),
    [draftLanguage, parentT]
  );

  // Update layout
  const updateLayout = (rows: number, cols: number) => {
    // 1. Filter out merged cells that are out of bounds in the new layout
    const validMergedCells = (localConfig.mergedCells || []).filter(
      (m) =>
        m.endRow < rows &&
        m.endCol < cols &&
        m.startRow >= 0 &&
        m.startCol >= 0
    );

    // 2. Map existing cells by their (row, col) to preserve their data spatially
    // This prevents cells from "shifting" when columns are added/removed
    const oldRows = localConfig.layout.rows;
    const oldCols = localConfig.layout.cols;
    const spatialMap = new Map<string, TerminalCell>();
    const usedCellIds = new Set<string>();
    
    localConfig.cells.forEach((cell, index) => {
      const r = Math.floor(index / oldCols);
      const c = index % oldCols;
      if (r < oldRows && c < oldCols) {
        spatialMap.set(`${r},${c}`, cell);
        if (r < rows && c < cols) {
          usedCellIds.add(cell.id);
        }
      }
    });

    // 3. Reconstruct cells array based on the new dimensions
    const newCells: TerminalCell[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const key = `${r},${c}`;
        const existingCell = spatialMap.get(key);
        
        if (existingCell) {
          newCells.push(existingCell);
        } else {
          // New position, initialize with default
          const newIndex = r * cols + c + 1;
          const baseId = `cell-${r}-${c}`;
          let cellId = baseId;
          let suffix = 1;
          while (usedCellIds.has(cellId)) {
            cellId = `${baseId}-${suffix}`;
            suffix += 1;
          }
          usedCellIds.add(cellId);
          newCells.push({
            id: cellId,
            title: `Terminal ${newIndex}`,
            cwd: '.',
            order: newIndex,
            delay: 0,
          });
        }
      }
    }

    const updatedConfig = {
      ...localConfig,
      layout: {
        ...localConfig.layout,
        rows,
        cols,
        colWidths: undefined,
        rowHeights: undefined,
      },
      cells: newCells,
      mergedCells: validMergedCells,
    };
    setLocalConfig(updatedConfig);
    setDraftRows(String(rows));
    setDraftCols(String(cols));
  };

  const parseLayoutDimension = (value: string): number | null => {
    if (!/^\d+$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 10 ? parsed : null;
  };

  const pendingRows = parseLayoutDimension(draftRows);
  const pendingCols = parseLayoutDimension(draftCols);
  const hasValidPendingLayout = pendingRows !== null && pendingCols !== null;

  const handleApplyLayout = () => {
    if (pendingRows === null || pendingCols === null) return;
    updateLayout(pendingRows, pendingCols);
  };

  // Update cell
  const updateCell = (cellId: string, updates: Partial<TerminalCell>) => {
    const updatedCells = localConfig.cells.map((cell) =>
      cell.id === cellId ? { ...cell, ...updates } : cell
    );
    const updatedConfig = { ...localConfig, cells: updatedCells };
    setLocalConfig(updatedConfig);
  };

  // Check if a grid cell is part of any merged cell
  const isInMergedCell = useCallback(
    (row: number, col: number): MergedCell | undefined => {
      return localConfig.mergedCells?.find(
        (m) =>
          row >= m.startRow &&
          row <= m.endRow &&
          col >= m.startCol &&
          col <= m.endCol
      );
    },
    [localConfig.mergedCells]
  );

  // Check if a grid cell is the start (top-left) of a merged cell
  const isMergedCellStart = useCallback(
    (row: number, col: number): MergedCell | undefined => {
      return localConfig.mergedCells?.find(
        (m) => row === m.startRow && col === m.startCol
      );
    },
    [localConfig.mergedCells]
  );

  // Get cell index (1-based) for a given row/col in the grid
  const getCellIndex = useCallback(
    (row: number, col: number): number => {
      const cols = localConfig.layout.cols;
      return row * cols + col + 1;
    },
    [localConfig.layout.cols]
  );

  // Get cell id for a given row/col in the grid
  const getCellId = useCallback(
    (row: number, col: number): string => {
      const index = getCellIndex(row, col);
      return localConfig.cells[index - 1]?.id || '';
    },
    [getCellIndex, localConfig.cells]
  );

  // Get cell data for a given row/col in the grid
  const getCellData = useCallback(
    (row: number, col: number): TerminalCell | undefined => {
      const index = getCellIndex(row, col);
      return localConfig.cells[index - 1];
    },
    [getCellIndex, localConfig.cells]
  );

  // Get all cell indices covered by a merged cell (comma-separated string)
  const getMergedCellIndices = useCallback(
    (merged: MergedCell): string => {
      const indices: number[] = [];
      for (let r = merged.startRow; r <= merged.endRow; r++) {
        for (let c = merged.startCol; c <= merged.endCol; c++) {
          indices.push(getCellIndex(r, c));
        }
      }
      return indices.join(', ');
    },
    [getCellIndex]
  );

  // Check if a grid cell is selected
  const isCellSelected = (row: number, col: number): boolean => {
    return selectedCells.some(([r, c]) => r === row && c === col);
  };

  // Check if a selection is valid (same row or same col, all unmerged, at least 2 cells)
  const isValidSelection = (cells: [number, number][]): boolean => {
    if (cells.length < 2) return false;
    const rows = cells.map(([r]) => r);
    const cols = cells.map(([, c]) => c);
    const allSameRow = rows.every((r) => r === rows[0]);
    const allSameCol = cols.every((c) => c === cols[0]);
    if (!allSameRow && !allSameCol) return false;
    // Check none are already merged
    return !cells.some(([r, c]) => isInMergedCell(r, c));
  };

  // Get the bounding box of selected cells
  const getSelectionBounds = (cells: [number, number][]): { startRow: number; startCol: number; endRow: number; endCol: number } | null => {
    if (cells.length === 0) return null;
    const rows = cells.map(([r]) => r);
    const cols = cells.map(([, c]) => c);
    return {
      startRow: Math.min(...rows),
      startCol: Math.min(...cols),
      endRow: Math.max(...rows),
      endCol: Math.max(...cols),
    };
  };

  // Handle grid cell click
  const handleGridCellClick = (row: number, col: number) => {
    if (wasDragging) return;

    if (mergeMode) {
      handleMergeCellClick(row, col);
    } else {
      // Open config drawer for this cell
      const merged = isMergedCellStart(row, col);
      if (merged) {
        // For merged cell, use the top-left cell's id
        const cellId = getCellId(merged.startRow, merged.startCol);
        if (cellId) {
          setEditingCellId(cellId);
          setConfigDrawerOpen(true);
        }
      } else {
        const cellId = getCellId(row, col);
        if (cellId) {
          setEditingCellId(cellId);
          setConfigDrawerOpen(true);
        }
      }
    }
  };

  const handleDragStart = (row: number, col: number, event: React.DragEvent<HTMLDivElement>) => {
    if (mergeMode || isInMergedCell(row, col)) {
      event.preventDefault();
      return;
    }

    setWasDragging(true);
    setDraggedCell([row, col]);
    setDragOverCell(null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `${row},${col}`);
  };

  const handleDragOver = (row: number, col: number, event: React.DragEvent<HTMLDivElement>) => {
    if (!draggedCell || mergeMode || isInMergedCell(row, col)) {
      setDragOverCell(null);
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragOverCell([row, col]);
  };

  const handleDrop = (row: number, col: number, event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();

    if (!draggedCell || mergeMode || isInMergedCell(row, col)) return;

    const [sourceRow, sourceCol] = draggedCell;
    if (isInMergedCell(sourceRow, sourceCol)) return;

    const sourceIndex = sourceRow * localConfig.layout.cols + sourceCol;
    const targetIndex = row * localConfig.layout.cols + col;
    if (sourceIndex !== targetIndex) {
      const cells = [...localConfig.cells];
      [cells[sourceIndex], cells[targetIndex]] = [cells[targetIndex], cells[sourceIndex]];
      setLocalConfig({ ...localConfig, cells });
    }

    setDragOverCell(null);
  };

  const handleDragEnd = () => {
    setDraggedCell(null);
    setDragOverCell(null);
    window.setTimeout(() => {
      setWasDragging(false);
    }, 0);
  };

  // Handle merge cell click
  const handleMergeCellClick = (row: number, col: number) => {
    // If already merged, ignore
    if (isInMergedCell(row, col)) return;

    const alreadySelected = isCellSelected(row, col);

    if (alreadySelected) {
      // Deselect this cell
      const newSelection = selectedCells.filter(([r, c]) => !(r === row && c === col));
      setSelectedCells(newSelection);
      return;
    }

    // Try adding the new cell
    const newSelection: [number, number][] = [...selectedCells, [row, col]];

    // Validate: must be same row or same col, and not merged
    if (newSelection.length === 1) {
      setSelectedCells(newSelection);
      return;
    }

    const rows = newSelection.map(([r]) => r);
    const cols = newSelection.map(([, c]) => c);
    const allSameRow = rows.every((r) => r === rows[0]);
    const allSameCol = cols.every((c) => c === cols[0]);

    if (!allSameRow && !allSameCol) {
      // Invalid: not same row or same col, start new selection with this cell
      setSelectedCells([[row, col]]);
      return;
    }

    // Check if any selected cell is already merged
    const hasMerged = newSelection.some(([r, c]) => isInMergedCell(r, c));
    if (hasMerged) {
      setSelectedCells([[row, col]]);
      return;
    }

    setSelectedCells(newSelection);
  };

  // Handle merge button click
  const handleMerge = () => {
    if (!isValidSelection(selectedCells)) return;
    const bounds = getSelectionBounds(selectedCells);
    if (!bounds) return;

    const newMergedCell: MergedCell = {
      id: `merged-${bounds.startRow}-${bounds.startCol}-${bounds.endRow}-${bounds.endCol}`,
      startRow: bounds.startRow,
      startCol: bounds.startCol,
      endRow: bounds.endRow,
      endCol: bounds.endCol,
    };

    const updatedConfig = {
      ...localConfig,
      mergedCells: [...(localConfig.mergedCells || []), newMergedCell],
    };
    setLocalConfig(updatedConfig);
    setSelectedCells([]);
  };

  // Cancel selection
  const handleCancelSelection = () => {
    setSelectedCells([]);
  };

  // Remove a merged cell
  const removeMergedCell = (id: string) => {
    const updatedConfig = {
      ...localConfig,
      mergedCells: (localConfig.mergedCells || []).filter((m) => m.id !== id),
    };
    setLocalConfig(updatedConfig);
  };

  // Clear all merged cells
  const clearAllMergedCells = () => {
    const updatedConfig = {
      ...localConfig,
      mergedCells: [],
    };
    setLocalConfig(updatedConfig);
    setSelectedCells([]);
  };

  const editingCell = editingCellId ? localConfig.cells.find((c) => c.id === editingCellId) : undefined;

  return (
    <div data-testid="SettingsPanel">
      <Sheet open={open} onOpenChange={onOpenChange} className="w-[80vw] max-w-none sm:max-w-none">
        <SheetContent className="w-full p-0 flex flex-col h-full">
          {/* Fixed header */}
          <SheetHeader className="p-6 pt-1 pb-4 shrink-0">
            <SheetTitle className="text-xl font-semibold">{t('gridSettings')}</SheetTitle>
            <SheetDescription>
              {t('settingsDescription') || 'Configure your terminal grid layout and cell settings'}
            </SheetDescription>
          </SheetHeader>

          {/* Scrollable content */}
          <div className="flex-1 overflow-y-auto px-6 space-y-6 pb-6">
            {/* Language Selection */}
            <div className="space-y-2">
              <Label>{t('interfaceLanguage')}</Label>
              <select
                value={draftLanguage}
                onChange={(e) => setLocalConfig({
                  ...localConfig,
                  language: e.target.value as Language,
                })}
                className="w-full rounded-md border border-input bg-secondary px-3 py-2 text-sm text-foreground ring-offset-background focus:outline-none focus:ring-2 focus:ring-[var(--vscode-focusBorder,var(--editor-foreground, #007fd4))] focus:ring-offset-2"
              >
                <option value="zh">中文</option>
                <option value="en">English</option>
              </select>
            </div>

            {/* Quick Layout Presets */}
            <div className="space-y-2">
              <Label>{t('quickLayout')}</Label>
              <div className="flex flex-wrap gap-2">
                {[
                  { name: '2x1', rows: 1, cols: 2 },
                  { name: '2x2', rows: 2, cols: 2 },
                  { name: '2x5', rows: 5, cols: 2 },
                  { name: '2x6', rows: 6, cols: 2 },
                  { name: '2x8', rows: 8, cols: 2 },
                  { name: '2x10', rows: 10, cols: 2 },
                  { name: '3x2', rows: 2, cols: 3 },
                  { name: '3x3', rows: 3, cols: 3 },
                  { name: '4x2', rows: 2, cols: 4 },
                  { name: '4x3', rows: 3, cols: 4 },
                  { name: '4x4', rows: 4, cols: 4 },
                ].map((preset) => (
                  <Button
                    key={preset.name}
                    variant={
                      localConfig.layout.rows === preset.rows &&
                        localConfig.layout.cols === preset.cols
                        ? 'default'
                        : 'outline'
                    }
                    size="sm"
                    onClick={() => updateLayout(preset.rows, preset.cols)}
                  >
                    {preset.name}
                  </Button>
                ))}
              </div>
            </div>

            {/* Rows and Columns */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('columns')}</Label>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={draftCols}
                  onChange={(e) => setDraftCols(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>{t('rows')}</Label>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={draftRows}
                  onChange={(e) => setDraftRows(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={handleApplyLayout}
                disabled={!hasValidPendingLayout}
              >
                {t('applyLayout')}
              </Button>
              {!hasValidPendingLayout && (
                <p className="text-xs text-red-400">{t('layoutRangeError')}</p>
              )}
            </div>

            {/* Initial Delay */}
            <div className="space-y-2">
              <Label>{t('initialDelay')}</Label>
              <Input
                type="number"
                min={0}
                max={60000}
                value={localConfig.initialDelay ?? 2000}
                onChange={(e) =>
                  setLocalConfig({
                    ...localConfig,
                    initialDelay: parseInt(e.target.value) || 0,
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                {t('initialDelayDescription')}
              </p>
            </div>

            <div className="space-y-2">
              <Label>{t('maxOutputLines')}</Label>
              <Input
                type="number"
                min={MIN_MAX_OUTPUT_LINES}
                max={MAX_MAX_OUTPUT_LINES}
                value={localConfig.maxOutputLines ?? DEFAULT_MAX_OUTPUT_LINES}
                onChange={(e) =>
                  setLocalConfig({
                    ...localConfig,
                    maxOutputLines: Math.min(
                      MAX_MAX_OUTPUT_LINES,
                      Math.max(MIN_MAX_OUTPUT_LINES, parseInt(e.target.value) || DEFAULT_MAX_OUTPUT_LINES)
                    ),
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                {t('maxOutputLinesDescription')}
              </p>
            </div>

            {/* Grid Preview with Click to Configure */}
            <div className="space-y-4">
              <div>
                <Label>{t('clickToConfigure')}</Label>
                <p className="text-sm text-muted-foreground mt-1">{t('clickToConfigureDescription')}</p>
              </div>

              <div
                className="grid w-full"
                style={{
                  aspectRatio: '16 / 10',
                  gridTemplateColumns: `repeat(${localConfig.layout.cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${localConfig.layout.rows}, minmax(0, 1fr))`,
                  gap: '8px',
                }}
              >
                {Array.from({ length: localConfig.layout.rows }).map((_, row) =>
                  Array.from({ length: localConfig.layout.cols }).map((_, col) => {
                    const merged = isInMergedCell(row, col);
                    const mergedStart = isMergedCellStart(row, col);
                    const selected = isCellSelected(row, col);
                    const cellIndex = getCellIndex(row, col);
                    const cellData = getCellData(row, col);
                    const canDrag = !mergeMode && !merged;
                    const isDragSource = draggedCell?.[0] === row && draggedCell?.[1] === col;
                    const isDragTarget = dragOverCell?.[0] === row && dragOverCell?.[1] === col;

                    // If this cell is part of a merged area but not the start, don't render it
                    if (merged && !mergedStart) {
                      return null;
                    }

                    let cellClass = 'rounded-md border-2 flex flex-col items-center justify-center cursor-pointer transition-all relative overflow-hidden';
                    if (mergeMode && selected) cellClass += ' bg-[var(--vscode-list-hoverBackground,var(--editor-background, #2a2d2e))] border-[#22c55e] shadow-md scale-[1.02]';
                    else if (isDragTarget) cellClass += ' bg-card border-ring shadow-md scale-[1.02]';
                    else if (mergeMode) cellClass += ' bg-card border-border hover:bg-[var(--vscode-list-hoverBackground,var(--editor-background, #2a2d2e))] hover:border-ring';
                    else cellClass += ' bg-card border-border hover:bg-[var(--vscode-list-hoverBackground,var(--editor-background, #2a2d2e))] hover:border-ring';
                    if (canDrag) cellClass += ' cursor-grab active:cursor-grabbing';
                    if (isDragSource) cellClass += ' opacity-50';

                    // Calculate grid span for merged cells
                    const gridStyle: React.CSSProperties = {
                      width: '100%',
                      height: '100%',
                    };
                    if (cellData?.borderColor && !selected && !isDragTarget) {
                      gridStyle.borderColor = `${cellData.borderColor}80`;
                    }
                    if (mergedStart) {
                      const rowSpan = mergedStart.endRow - mergedStart.startRow + 1;
                      const colSpan = mergedStart.endCol - mergedStart.startCol + 1;
                      gridStyle.gridRow = `span ${rowSpan}`;
                      gridStyle.gridColumn = `span ${colSpan}`;
                    }

                    return (
                      <div
                        key={`${row}-${col}`}
                        className={cellClass}
                        style={gridStyle}
                        data-row={row}
                        data-col={col}
                        draggable={canDrag}
                        onDragStart={(event) => handleDragStart(row, col, event)}
                        onDragOver={(event) => handleDragOver(row, col, event)}
                        onDrop={(event) => handleDrop(row, col, event)}
                        onDragEnd={handleDragEnd}
                        onClick={() => handleGridCellClick(row, col)}
                        title={
                          mergeMode
                            ? selected
                              ? 'Click to deselect'
                              : 'Click to select for merge'
                            : mergedStart
                              ? `Click to configure merged cell (${mergedStart.startRow},${mergedStart.startCol}) → (${mergedStart.endRow},${mergedStart.endCol})`
                              : t('clickToConfigureAndDrag')
                        }
                      >
                        <span className="absolute top-1 left-1 text-[10px] text-muted-foreground">
                          {mergedStart ? getMergedCellIndices(mergedStart) : cellIndex}
                        </span>

                        {/* Cell content */}
                        {!mergeMode && (
                          <div className="flex flex-col items-center gap-1 w-full px-2">
                            <span
                              className="text-xs font-medium text-foreground truncate w-full text-center px-1"
                              title={cellData?.title || `Terminal ${cellIndex}`}
                            >
                              {cellData?.title || `Terminal ${cellIndex}`}
                            </span>
                            {/* Edit icon on hover */}
                            <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground">
                                <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                              </svg>
                            </div>
                          </div>
                        )}

                        {/* Config gear icon (visible on hover) */}
                        {!mergeMode && (
                          <div className="absolute top-1 right-1 opacity-0 hover:opacity-100 transition-opacity">
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-ring">
                              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.1a2 2 0 0 1-1-1.72v-.51a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Merge mode toggle */}
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMergeMode(!mergeMode);
                    setSelectedCells([]);
                  }}
                >
                  {mergeMode ? t('exitMergeMode') : t('mergeCells')}
                </Button>
                {mergeMode && (
                  <span className="text-sm text-muted-foreground">
                    {t('mergeCellsDescription')}
                  </span>
                )}
              </div>

              {/* Merge action buttons */}
              {mergeMode && selectedCells.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-muted-foreground">
                    {isValidSelection(selectedCells)
                      ? `${t('mergeCells')} (${selectedCells.length} ${t('cell')})`
                      : selectedCells.length < 2
                        ? t('selectMoreCells')
                        : t('sameRowOrColOnly')}
                  </span>
                  <div className="flex items-center gap-2 ml-auto">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleCancelSelection}
                    >
                      {t('cancel')}
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      onClick={handleMerge}
                      disabled={!isValidSelection(selectedCells)}
                    >
                      {t('merge')}
                    </Button>
                  </div>
                </div>
              )}

              {/* Merged Cells List */}
              {localConfig.mergedCells && localConfig.mergedCells.length > 0 && (
                <div className="border border-border rounded-md p-3 bg-card">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium">{t('mergedCells')}</span>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={clearAllMergedCells}
                    >
                      {t('clearAll')}
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {localConfig.mergedCells.map((m) => {
                      const startIndex = getCellIndex(m.startRow, m.startCol);
                      const endIndex = getCellIndex(m.endRow, m.endCol);
                      const rowCount = m.endRow - m.startRow + 1;
                      const colCount = m.endCol - m.startCol + 1;
                      return (
                        <div key={m.id} className="flex items-center justify-between bg-background p-2 rounded">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-sm font-medium text-foreground">
                              Terminal {startIndex}{startIndex !== endIndex ? ` ~ ${endIndex}` : ''}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {draftLanguage === 'zh'
                                ? `第${m.startRow + 1}行 第${m.startCol + 1}列 → 第${m.endRow + 1}行 第${m.endCol + 1}列 (${rowCount}×${colCount})`
                                : `Row ${m.startRow + 1} Col ${m.startCol + 1} → Row ${m.endRow + 1} Col ${m.endCol + 1} (${rowCount}×${colCount})`
                              }
                            </span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-red-400"
                            onClick={() => removeMergedCell(m.id)}
                          >
                            ×
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Fixed footer */}
          <div className="p-6 pt-4 shrink-0 border-t border-border">
            <Button
              onClick={() => {
                onSave(localConfig);
                onOpenChange(false);
              }}
              variant="outline"
              className="rounded-full"
            >
              {t('saveConfiguration')}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Cell Config Drawer */}
      {configDrawerOpen && (
        <CellConfigDrawer
          cell={editingCell}
          open={configDrawerOpen}
          onOpenChange={setConfigDrawerOpen}
          onSave={updateCell}
          onTest={onTest}
          onStopTest={onStopTest}
          testOutput={testOutput}
          testExitCode={testExitCode}
          registerTerminalRef={registerTerminalRef}
          t={t}
        />
      )}
    </div>
  );
};

export default SettingsPanel;
