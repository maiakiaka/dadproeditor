
export enum ToolType {
  MOVE = 'MOVE',
  RECTANGLE = 'RECTANGLE',
  ELLIPSE = 'ELLIPSE',
  POLYGON = 'POLYGON',
  TEXT = 'TEXT',
  CROP = 'CROP',
}

export enum GenerationMode {
  INPAINT = 'INPAINT',
  OUTPAINT = 'OUTPAINT',
}

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export type AspectRatio = 'ORIGINAL' | '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '4:5' | '5:4';
export type ImageSize = '1K' | '2K' | '4K';

export interface TextBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
  textColor: string; // Hex
  backgroundColor: string; // Hex
  backgroundOpacity: number; // 0-100
  align: 'left' | 'center' | 'right';
  verticalAlign: 'top' | 'middle' | 'bottom';
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  order: number; // Z-Index
}

export interface PathObject {
  id: string;
  points: Point[];
  type: 'add' | 'subtract'; // Operation type
  shape?: 'rectangle' | 'ellipse' | 'polygon'; // Distinguish editing modes
  order: number; // Z-Index
}

export interface SelectionState {
  path: Point[]; // Current active path being drawn
  completedPaths: PathObject[]; // Applied paths
}

export interface HistoryItem {
  id: string;
  timestamp: number;
  thumbnail: string; // base64
  fullImage: string; // base64
  prompt: string;
  draftPrompt?: string; // Temporary prompt draft storage
  width: number;
  height: number;
  aspectRatioLabel: string;
  duration?: number; // seconds
  selectionState?: SelectionState; // Saved selection data
  textBoxes?: TextBox[]; // Saved text boxes
  generationTool?: string; // e.g. "Inpaint", "Outpaint", "Extend", "Import"
  generationModel?: string; // e.g. "gemini-3-pro-image-preview"
}
