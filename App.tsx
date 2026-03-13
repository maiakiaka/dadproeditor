import React, { useState, useRef, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom/client';
import { 
  Move, MousePointer2, Image as ImageIcon, 
  ZoomIn, ZoomOut, Maximize, Minus, Plus, 
  Trash2, Undo, Redo, Eraser, Download, 
  Settings, Loader2, ImagePlus, Upload,
  Circle, CheckSquare, Square, Grid3X3,
  XCircle, ChevronLeft, ChevronRight,
  Save, AlertCircle, Copy, X, Sparkles, Layers,
  MessageSquare, Send, Maximize2, Minimize2,
  Clock, PlusCircle, History, ChevronsUp, ChevronsDown,
  SplitSquareHorizontal, ListChecks,
  Brush, Scan, Sliders, ExternalLink, Scaling, ArrowUpFromLine, Magnet, RotateCcw,
  AlignHorizontalJustifyCenter, AlignVerticalJustifyCenter, ArrowLeftRight,
  Paperclip, FileVideo, XSquare, ArrowUpToLine, Wand2, Lightbulb, Type,
  AlignLeft, AlignCenter, AlignRight, Bold, Italic, Underline, Info, MinusSquare,
  Crop, ChevronDown, ChevronUp,
  ClipboardCopy, ClipboardPaste
} from 'lucide-react';
import JSZip from 'jszip';
import { Button } from './components/Button';
import { Tooltip } from './components/Tooltip';
import { ToolType, AspectRatio, ImageSize, Point, SelectionState, HistoryItem, GenerationMode, TextBox, PathObject } from './types';
import { generateEditedImage, generateOutpaintImage, sendChatMessage, generateChatTitle } from './services/geminiService';
import { initDB, saveHistoryItem, getHistoryItems, deleteHistoryItem, saveChatSession, getChatSessions, deleteChatSession, ChatSession } from './services/storage';
import { getApiKeys, saveApiKeys, hasApiKeys, getNextApiKey, markCurrentKeyFailed, resetFailedKeys, rotateToNextKey, maskApiKey } from './services/apiKeyManager';
import { TRANSLATIONS, Language } from './locales';
import { ASPECT_RATIOS, IMAGE_SIZES, MODELS } from './constants';
import { isPointInPolygon, getAspectRatioLabel, getClosestSupportedRatio, wrapText, doesTextFit, getCursor, drawHandle } from './utils';

// Simple Icons
const BoxIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>
);

const PolygonIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2L21.5 7.5V16.5L12 22L2.5 16.5V7.5L12 2Z" />
    </svg> 
);

// Key icon for API settings
const KeyIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
    </svg>
);

interface ChatMessage {
    role: 'user' | 'model';
    text: string;
    timestamp: number;
    attachments?: { type: 'image' | 'video', url: string }[];
}

interface ExtendMargins {
    top: number;
    bottom: number;
    left: number;
    right: number;
}

type CompareAlignMode = 'actual' | 'width' | 'height';

const App: React.FC = () => {
  // --- State ---
  const [lang, setLang] = useState<Language>('en');
  const t = (key: keyof typeof TRANSLATIONS['en']) => TRANSLATIONS[lang][key];

  const [apiKeySet, setApiKeySet] = useState(() => hasApiKeys());
  const [showApiKeySettings, setShowApiKeySettings] = useState(false);
  const [apiKeysInput, setApiKeysInput] = useState('');
  const [apiKeysCount, setApiKeysCount] = useState(() => getApiKeys().length);
  
  // Sidebar Resizing
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  // Library Resizing
  const [libraryHeight, setLibraryHeight] = useState(300); // Initial height in pixels
  const [isResizingLibrary, setIsResizingLibrary] = useState(false);

  // Images
  const [mainImage, setMainImage] = useState<HTMLImageElement | null>(null); // Main Canvas Image (Editing)
  const [currentImageId, setCurrentImageId] = useState<string | null>(null);
  
  // Compare Mode State
  const [compareImage, setCompareImage] = useState<HTMLImageElement | null>(null); // Image A (Left)
  const [compareImageId, setCompareImageId] = useState<string | null>(null);
  
  const [compareImageB, setCompareImageB] = useState<HTMLImageElement | null>(null); // Image B (Right) for explicit compare
  const [compareImageBId, setCompareImageBId] = useState<string | null>(null);

  const [isCompareMode, setIsCompareMode] = useState(false);
  const [sliderPosition, setSliderPosition] = useState(0.5); // 0.0 to 1.0
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [compareAlignMode, setCompareAlignMode] = useState<CompareAlignMode>('height');

  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null); // To distinguish Generation vs Download
  const [elapsedTime, setElapsedTime] = useState(0); // Real-time timer state
  const [error, setError] = useState<string | null>(null);
  
  // Preview / Confirmation State
  const [showGuideConfirmation, setShowGuideConfirmation] = useState(false);
  const [previewGuideUrl, setPreviewGuideUrl] = useState<string | null>(null);
  const [guideSettings, setGuideSettings] = useState({ strokeWidth: 4, opacity: 50, textBoxStrokeWidth: 4 });

  // Batch State
  const [batchCount, setBatchCount] = useState(1);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 1 });

  // Prompt Editor State
  const [isPromptExpanded, setIsPromptExpanded] = useState(false); // For Bottom Bar
  const [sidebarPromptExpanded, setSidebarPromptExpanded] = useState(false); // For Sidebar
  const [showBottomBar, setShowBottomBar] = useState(true);
  
  // Info Panel State
  const [showInfoPanel, setShowInfoPanel] = useState(true);

  // Rule of Thirds
  const [showRuleOfThirds, setShowRuleOfThirds] = useState(false);
  const [showExtendGrid, setShowExtendGrid] = useState(true);

  // Context Menu
  // UPDATED: Added 'background' to type
  const [contextMenu, setContextMenu] = useState<{ visible: boolean; x: number; y: number; type: 'text' | 'path' | 'background'; id: string } | null>(null);

  // Paste Modal Fallback State
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteModalValue, setPasteModalValue] = useState("");
  const [pasteTargetId, setPasteTargetId] = useState<string | null>(null);

  // UseRef for accurate timing
  const generationStartTimeRef = useRef<number>(0);
  
  // Abort Controller for Cancellation
  const abortControllerRef = useRef<AbortController | null>(null);

  // Canvas Transform State
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDraggingCanvas, setIsDraggingCanvas] = useState(false);
  const [lastMousePos, setLastMousePos] = useState({ x: 0, y: 0 });

  // Tools & Selection
  const [activeTool, setActiveTool] = useState<ToolType>(ToolType.MOVE);
  const [previousTool, setPreviousTool] = useState<ToolType>(ToolType.MOVE); // For reverting logic
  const [selection, setSelection] = useState<SelectionState>({ path: [], completedPaths: [] });
  const [selectionHistory, setSelectionHistory] = useState<SelectionState[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [isDrawing, setIsDrawing] = useState(false);
  const [selectedPathIds, setSelectedPathIds] = useState<Set<string>>(new Set()); // Multi-select support
  
  // Text Box State
  const [textBoxes, setTextBoxes] = useState<TextBox[]>([]);
  const [selectedTextBoxIds, setSelectedTextBoxIds] = useState<Set<string>>(new Set()); // Multi-select support
  const [isEditingText, setIsEditingText] = useState(false);
  
  // Marquee Selection State
  const [marqueeStart, setMarqueeStart] = useState<Point | null>(null);
  const [marqueeCurrent, setMarqueeCurrent] = useState<Point | null>(null);

  // Mode State
  const [generationMode, setGenerationMode] = useState<GenerationMode>(GenerationMode.INPAINT);
  
  // Extend Mode State
  const [isExtendMode, setIsExtendMode] = useState(false);
  const [extendMargins, setExtendMargins] = useState<ExtendMargins>({ top: 0, bottom: 0, left: 0, right: 0 });
  const [startExtendMargins, setStartExtendMargins] = useState<ExtendMargins | null>(null);
  
  // Extend Mode History
  const [extendHistory, setExtendHistory] = useState<ExtendMargins[]>([{ top: 0, bottom: 0, left: 0, right: 0 }]);
  const [extendHistoryIndex, setExtendHistoryIndex] = useState(0);

  // Expanded handle types to include corners
  const [dragHandle, setDragHandle] = useState<'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | null>(null);
  const [isDraggingExtendFrame, setIsDraggingExtendFrame] = useState(false); 
  const [activeSnap, setActiveSnap] = useState<string | null>(null); 
  
  // Moving Selection Logic
  const [isMovingSelection, setIsMovingSelection] = useState(false);
  const [resizingTextBoxHandle, setResizingTextBoxHandle] = useState<string | null>(null);
  
  // Path Editing State
  // UPDATED: Added initialX and initialY for constrained movement logic
  const [draggedPointIndex, setDraggedPointIndex] = useState<{ pathId: string, index: number, initialX?: number, initialY?: number } | null>(null);
  const [resizingPathHandle, setResizingPathHandle] = useState<{ pathId: string, type: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w' } | null>(null);
  
  // NEW: State for Shift/Alt constraint and cloning origin
  const [dragOrigin, setDragOrigin] = useState<{ mouse: Point } | null>(null);
  const [dragStartPositions, setDragStartPositions] = useState<{ id: string, type: 'path'|'text', x: number, y: number, points?: Point[] }[]>([]);

  // Polygon Local Undo/Redo Stack
  const [polygonRedoStack, setPolygonRedoStack] = useState<Point[]>([]);

  // Generation Config
  const [selectedModelId, setSelectedModelId] = useState(MODELS[0].id);
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('ORIGINAL');
  const [imageSize, setImageSize] = useState<ImageSize>('1K');
  const [seamlessMode, setSeamlessMode] = useState(false);
  const [featherAmount, setFeatherAmount] = useState(0);
  const [creativity, setCreativity] = useState(0.4); 
  
  // Library
  const [library, setLibrary] = useState<HistoryItem[]>([]);
  const [selectedLibraryIds, setSelectedLibraryIds] = useState<Set<string>>(new Set());
  const [thumbnailSize, setThumbnailSize] = useState(160); 
  const [draggedLibraryIndex, setDraggedLibraryIndex] = useState<number | null>(null);
  const [lastSelectedLibraryIndex, setLastSelectedLibraryIndex] = useState<number | null>(null);

  // Chat Assistant State
  const [showChat, setShowChat] = useState(false);
  const [chatExpanded, setChatExpanded] = useState(false);
  const [chatInputExpanded, setChatInputExpanded] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [showChatHistory, setShowChatHistory] = useState(false);
  const [expandedMessage, setExpandedMessage] = useState<ChatMessage | null>(null);
  
  const [chatInput, setChatInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  
  // Chat Positioning & Media
  const [chatPosition, setChatPosition] = useState({ x: 80, y: 100 }); 
  const [isDraggingChat, setIsDraggingChat] = useState(false);
  const [chatDragOffset, setChatDragOffset] = useState({ x: 0, y: 0 });
  const [chatAttachments, setChatAttachments] = useState<{url: string, type: 'image' | 'video', data: string, mimeType: string}[]>([]);
  const chatFileInputRef = useRef<HTMLInputElement>(null);

  // Refs
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);
  const drawingStartRef = useRef<Point | null>(null);

  // --- Helpers ---

  // Helper to generate a Z-Index order value
  const getNextOrder = () => Date.now();

  const toggleExtendMode = (enable: boolean) => {
      setIsExtendMode(enable);
      if (enable) {
          if (activeTool !== ToolType.CROP) setPreviousTool(activeTool);
          setActiveTool(ToolType.CROP);
          setGenerationMode(GenerationMode.OUTPAINT);
          setPrompt(''); 
          
          // --- MỚI THÊM: Xóa toàn bộ vùng chọn khi vào Extend Mode ---
          setSelection({ path: [], completedPaths: [] }); 
          setSelectedPathIds(new Set());
          setPolygonRedoStack([]);
          // -----------------------------------------------------------
      } else {
          setActiveTool(previousTool);
      }
  };

  // --- Auto Resize Helper (UPDATED LOGIC) ---
  const checkAndResizeTextBox = useCallback((boxId: string, text: string, fontSize: number, width: number, height: number, isBold: boolean, isItalic: boolean, x: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.font = `${isItalic ? 'italic ' : ''}${isBold ? 'bold ' : ''}${fontSize}px Inter, sans-serif`;

      const words = text.split(/(\s+)/); 
      let maxWordWidth = 0;
      
      words.forEach(w => {
           const wWidth = ctx.measureText(w).width;
           if (wWidth > maxWordWidth) maxWordWidth = wWidth;
      });

      const padding = 20;
      let requiredWidth = width;

      if (maxWordWidth + padding > width) {
           requiredWidth = maxWordWidth + padding;
      }
      
      const lines = wrapText(ctx, text, requiredWidth);
      const lineHeight = fontSize * 1.2;
      const requiredHeight = lines.length * lineHeight + padding;
      
      if (requiredWidth > width || requiredHeight > height) {
          const newWidth = Math.max(width, requiredWidth);
          const newHeight = Math.max(height, requiredHeight);
          
          const widthDiff = newWidth - width;
          const newX = x - (widthDiff / 2); 
          
          setTextBoxes(prev => prev.map(b => b.id === boxId ? { ...b, width: newWidth, height: newHeight, x: newX } : b));
      }
  }, []);

  // --- Initialization ---

  // API Key management
  const handleSaveApiKeys = () => {
      const keys = apiKeysInput.split('\n').map(k => k.trim()).filter(k => k.length > 0);
      saveApiKeys(keys);
      setApiKeysCount(keys.length);
      setApiKeySet(keys.length > 0);
      setApiKeysInput('');
      setShowApiKeySettings(false);
  };

  const handleClearApiKeys = () => {
      saveApiKeys([]);
      setApiKeysCount(0);
      setApiKeySet(false);
      setApiKeysInput('');
  };

  const openApiKeySettings = () => {
      // Pre-fill with masked keys for display
      setApiKeysInput('');
      setShowApiKeySettings(true);
  };

  // Helper: call an API function with retry/rotation
  const callWithKeyRotation = async <T,>(apiFn: (apiKey: string) => Promise<T>): Promise<T> => {
      let currentKey = getNextApiKey();
      if (!currentKey) throw new Error('No API keys configured');
      
      while (true) {
          try {
              const result = await apiFn(currentKey);
              resetFailedKeys();
              rotateToNextKey();
              return result;
          } catch (err: any) {
              // Don't retry on abort
              if (err.name === 'AbortError' || (err instanceof DOMException && err.name === 'AbortError')) throw err;
              
              // Try next key
              const nextKey = markCurrentKeyFailed();
              if (nextKey) {
                  console.warn(t('apiKeyRotating'), err.message);
                  currentKey = nextKey;
              } else {
                  // All keys failed, throw original error
                  throw err;
              }
          }
      }
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        await initDB();
        const items = await getHistoryItems();
        setLibrary(items);
        const sessions = await getChatSessions();
        setChatSessions(sessions);
      } catch (e) {
        console.error("Failed to load history from DB", e);
      }
    };
    loadData();
  }, []);

  useEffect(() => {
      let intervalId: number;
      if (isLoading) {
          const startTime = Date.now();
          setElapsedTime(0);
          intervalId = window.setInterval(() => {
              setElapsedTime((Date.now() - startTime) / 1000);
          }, 100);
      } else {
          setElapsedTime(0);
      }
      return () => {
          if (intervalId) clearInterval(intervalId);
      };
  }, [isLoading, batchProgress.current]);

  useEffect(() => {
      const handleMouseMove = (e: MouseEvent) => {
          if (isResizingSidebar) {
              const rawWidth = document.body.clientWidth - e.clientX;
              const minW = 320;
              const maxW = 600; // Fixed max width as requested
              const clampedWidth = Math.max(minW, Math.min(maxW, rawWidth));
              setSidebarWidth(clampedWidth);
          }
          if (isResizingLibrary) {
              const newHeight = window.innerHeight - e.clientY;
              const minH = 150;
              const maxH = window.innerHeight - 200; 
              if (newHeight >= minH && newHeight <= maxH) setLibraryHeight(newHeight);
          }
      };
      const handleMouseUp = () => {
          setIsResizingSidebar(false);
          setIsResizingLibrary(false);
          document.body.style.cursor = 'default';
          document.body.style.userSelect = 'auto';
      };
      if (isResizingSidebar || isResizingLibrary) {
          document.body.style.cursor = isResizingSidebar ? 'col-resize' : 'row-resize';
          document.body.style.userSelect = 'none';
          window.addEventListener('mousemove', handleMouseMove);
          window.addEventListener('mouseup', handleMouseUp);
      }
      return () => {
          window.removeEventListener('mousemove', handleMouseMove);
          window.removeEventListener('mouseup', handleMouseUp);
      };
  }, [isResizingSidebar, isResizingLibrary]);

  const startResizingSidebar = (e: React.MouseEvent) => {
      e.preventDefault();
      setIsResizingSidebar(true);
  };

  const startResizingLibrary = (e: React.MouseEvent) => {
      e.preventDefault();
      setIsResizingLibrary(true);
  };

  useEffect(() => {
      if (!containerRef.current || !mainImage) return;
      const ro = new ResizeObserver((entries) => {
          for (let entry of entries) {
              const { width, height } = entry.contentRect;
              if (width === 0 || height === 0) continue;
              if (isCompareMode) {
                   performSmartFit('FIT', isCompareMode, compareAlignMode);
              } else {
                  const padding = 40;
                  const availableW = Math.max(0, width - padding);
                  const availableH = Math.max(0, height - padding);
                  const scaleX = availableW / mainImage.width;
                  const scaleY = availableH / mainImage.height;
                  const newScale = Math.min(scaleX, scaleY, 1);
                  setScale(newScale);
                  setOffset({
                      x: (width - mainImage.width * newScale) / 2,
                      y: (height - mainImage.height * newScale) / 2
                  });
              }
          }
      });
      ro.observe(containerRef.current);
      return () => ro.disconnect();
  }, [mainImage, isCompareMode, compareImage, compareImageB, compareAlignMode]);

  const handleChatDragStart = (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDraggingChat(true);
      setChatDragOffset({
          x: e.clientX - chatPosition.x,
          y: e.clientY - chatPosition.y
      });
  };

  useEffect(() => {
      const handleGlobalMouseMove = (e: MouseEvent) => {
          if (isDraggingChat) {
              e.preventDefault();
              setChatPosition({
                  x: e.clientX - chatDragOffset.x,
                  y: e.clientY - chatDragOffset.y
              });
          }
      };
      const handleGlobalMouseUp = () => setIsDraggingChat(false);
      if (isDraggingChat) {
          window.addEventListener('mousemove', handleGlobalMouseMove);
          window.addEventListener('mouseup', handleGlobalMouseUp);
      }
      return () => {
          window.removeEventListener('mousemove', handleGlobalMouseMove);
          window.removeEventListener('mouseup', handleGlobalMouseUp);
      };
  }, [isDraggingChat, chatDragOffset]);


  useEffect(() => {
      if (showChat && !currentChatId && chatMessages.length === 0) {
          startNewChat(false);
          setChatPosition({ x: 80, y: window.innerHeight - 600 });
      }
  }, [showChat]);

  useEffect(() => {
      if (showChat && !showChatHistory) {
          chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
  }, [chatMessages, showChat, showChatHistory, chatInputExpanded, chatAttachments]);

  useEffect(() => {
      if (generationMode === GenerationMode.INPAINT) {
          setAspectRatio('ORIGINAL');
      }
  }, [generationMode]);

  useEffect(() => {
      setExtendMargins({ top: 0, bottom: 0, left: 0, right: 0 });
      setExtendHistory([{ top: 0, bottom: 0, left: 0, right: 0 }]);
      setExtendHistoryIndex(0);
      setActiveSnap(null);
  }, [mainImage]);

  useEffect(() => {
      if (generationMode !== GenerationMode.OUTPAINT) {
          setIsExtendMode(false);
          if (activeTool === ToolType.CROP) setActiveTool(previousTool);
      }
  }, [generationMode]);

  const generateGuidePreviewImage = useCallback((settings: { strokeWidth: number, opacity: number, feather: number, textBoxStrokeWidth: number }) => {
    if (!mainImage) return null;
    
    const canvas = document.createElement('canvas');
    canvas.width = mainImage.width;
    canvas.height = mainImage.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(mainImage, 0, 0);
    
    // Sort paths by order to respect layering (important for subtract)
    const sortedPaths = [...selection.completedPaths].sort((a,b) => (a.order || 0) - (b.order || 0));

    // Create Mask Layer
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = mainImage.width; maskCanvas.height = mainImage.height;
    const mCtx = maskCanvas.getContext('2d');
    if (!mCtx) return null;

    sortedPaths.forEach(path => {
        if (path.points.length > 0) {
            mCtx.beginPath();
            mCtx.moveTo(path.points[0].x, path.points[0].y);
            path.points.forEach(p => mCtx.lineTo(p.x, p.y));
            mCtx.closePath();
            
            // Handle Add vs Subtract for Guide Visual
            mCtx.globalCompositeOperation = path.type === 'subtract' ? 'destination-out' : 'source-over';
            mCtx.fillStyle = '#FF00FF'; 
            mCtx.fill();
            // Reset composite op
            mCtx.globalCompositeOperation = 'source-over';
        }
    });

    ctx.save();
    ctx.globalAlpha = settings.opacity / 100;
    if (settings.feather > 0) ctx.filter = `blur(${settings.feather}px)`;
    ctx.drawImage(maskCanvas, 0, 0);
    ctx.restore();

    // Draw Outlines using Boolean Operations (Add vs Subtract)
    // 1. Create canvas for "Positive Strokes cut by Negative Shapes"
    const positiveStrokeCanvas = document.createElement('canvas');
    positiveStrokeCanvas.width = mainImage.width; positiveStrokeCanvas.height = mainImage.height;
    const psCtx = positiveStrokeCanvas.getContext('2d');
    
    // 2. Create canvas for "Negative Strokes kept by Positive Shapes"
    const negativeStrokeCanvas = document.createElement('canvas');
    negativeStrokeCanvas.width = mainImage.width; negativeStrokeCanvas.height = mainImage.height;
    const nsCtx = negativeStrokeCanvas.getContext('2d');

    // 3. Create canvas for Positive Mask (to clip negative strokes)
    const positiveMaskCanvas = document.createElement('canvas');
    positiveMaskCanvas.width = mainImage.width; positiveMaskCanvas.height = mainImage.height;
    const pmCtx = positiveMaskCanvas.getContext('2d');

    if (psCtx && nsCtx && pmCtx) {
        // A. Prepare Positive Strokes & Mask
        sortedPaths.forEach(path => {
            if (path.points.length > 0 && path.type !== 'subtract') {
                // Draw to Positive Stroke Canvas
                psCtx.lineWidth = settings.strokeWidth;
                psCtx.lineCap = 'round';
                psCtx.lineJoin = 'round';
                psCtx.setLineDash([settings.strokeWidth * 2, settings.strokeWidth * 1.5]); 
                psCtx.strokeStyle = '#FF00FF'; 
                psCtx.beginPath();
                psCtx.moveTo(path.points[0].x, path.points[0].y);
                path.points.forEach(p => psCtx.lineTo(p.x, p.y));
                psCtx.closePath();
                psCtx.stroke();

                // Draw to Positive Mask Canvas
                pmCtx.fillStyle = 'black';
                pmCtx.beginPath();
                pmCtx.moveTo(path.points[0].x, path.points[0].y);
                path.points.forEach(p => pmCtx.lineTo(p.x, p.y));
                pmCtx.closePath();
                pmCtx.fill();
            }
        });

        // B. Prepare Negative Strokes & Cut Positive Strokes
        sortedPaths.forEach(path => {
            if (path.points.length > 0 && path.type === 'subtract') {
                // Cut from Positive Strokes (Destination Out)
                psCtx.globalCompositeOperation = 'destination-out';
                psCtx.fillStyle = 'black';
                psCtx.beginPath();
                psCtx.moveTo(path.points[0].x, path.points[0].y);
                path.points.forEach(p => psCtx.lineTo(p.x, p.y));
                psCtx.closePath();
                psCtx.fill();
                psCtx.globalCompositeOperation = 'source-over'; // Reset

                // Draw to Negative Stroke Canvas (Source Over initially)
                nsCtx.lineWidth = settings.strokeWidth;
                nsCtx.lineCap = 'round';
                nsCtx.lineJoin = 'round';
                nsCtx.setLineDash([settings.strokeWidth * 2, settings.strokeWidth * 1.5]); 
                nsCtx.strokeStyle = '#FF00FF'; 
                nsCtx.beginPath();
                nsCtx.moveTo(path.points[0].x, path.points[0].y);
                path.points.forEach(p => nsCtx.lineTo(p.x, p.y));
                nsCtx.closePath();
                nsCtx.stroke();
            }
        });

        // C. Clip Negative Strokes to be ONLY inside Positive Mask
        nsCtx.globalCompositeOperation = 'destination-in';
        nsCtx.drawImage(positiveMaskCanvas, 0, 0);

        // D. Composite final outlines onto Main Context
        ctx.drawImage(positiveStrokeCanvas, 0, 0);
        ctx.drawImage(negativeStrokeCanvas, 0, 0);
    }
    
    // Draw Text Boxes
    const sortedTextBoxes = [...textBoxes].sort((a,b) => (a.order || 0) - (b.order || 0));
    sortedTextBoxes.forEach(box => {
            ctx.save();
            if (box.backgroundOpacity > 0) {
                ctx.fillStyle = box.backgroundColor;
                ctx.globalAlpha = box.backgroundOpacity / 100;
                ctx.fillRect(box.x, box.y, box.width, box.height);

                ctx.globalAlpha = 1.0;
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = settings.textBoxStrokeWidth;
                ctx.setLineDash([settings.textBoxStrokeWidth * 2, settings.textBoxStrokeWidth * 2]); 
                ctx.strokeRect(box.x, box.y, box.width, box.height);
            }
            ctx.globalAlpha = 1.0;
            ctx.font = `${box.isItalic ? 'italic ' : ''}${box.isBold ? 'bold ' : ''}${box.fontSize}px Inter, sans-serif`;
            ctx.fillStyle = box.textColor;
            ctx.textBaseline = 'top';
            const lines = wrapText(ctx, box.text, box.width);
            const lineHeight = box.fontSize * 1.2;
            const totalTextHeight = lines.length * lineHeight;
            let startY = box.y;
            if (box.verticalAlign === 'middle') startY = box.y + (box.height - totalTextHeight) / 2;
            if (box.verticalAlign === 'bottom') startY = box.y + box.height - totalTextHeight;
            lines.forEach((line, i) => {
                const lineWidth = ctx.measureText(line).width;
                let startX = box.x;
                if (box.align === 'center') startX = box.x + (box.width - lineWidth) / 2;
                if (box.align === 'right') startX = box.x + box.width - lineWidth;
                const textY = startY + (i * lineHeight);
                ctx.fillText(line, startX, textY);
            });
            ctx.restore();
    });

    return canvas.toDataURL('image/png');
  }, [mainImage, selection, textBoxes]);

  useEffect(() => {
    if (showGuideConfirmation && mainImage) {
        if (!isExtendMode) {
            const url = generateGuidePreviewImage({ ...guideSettings, feather: featherAmount });
            if (url) setPreviewGuideUrl(url);
        }
    }
  }, [guideSettings, featherAmount, showGuideConfirmation, generateGuidePreviewImage, mainImage, isExtendMode, textBoxes]);



  const performSmartFit = (
      mode: 'FIT' | 'FILL' | 'ACTUAL', 
      compareModeState: boolean = isCompareMode,
      alignModeState: CompareAlignMode = compareAlignMode
  ) => {
      const container = containerRef.current;
      if (!container) return;

      const padding = 40;
      const cW = container.clientWidth;
      const cH = container.clientHeight;
      const availableW = Math.max(0, cW - padding);
      const availableH = Math.max(0, cH - padding);

      if (compareModeState && compareImage && (compareImageB || mainImage)) {
          const imgA = compareImage;
          const imgB = compareImageB || mainImage!;
          let sA = 1;
          if (alignModeState === 'height') sA = imgB.height / imgA.height;
          if (alignModeState === 'width') sA = imgB.width / imgA.width;

          const effW = Math.max(imgB.width, imgA.width * sA);
          const effH = Math.max(imgB.height, imgA.height * sA);

          let newScale = 1;
          if (mode === 'FIT') {
              newScale = Math.min(availableW / effW, availableH / effH);
          } else if (mode === 'FILL') {
              newScale = Math.max(availableW / effW, availableH / effH);
          } else {
              newScale = 1;
          }
          setScale(newScale);
          const offsetX = (cW - imgB.width * newScale) / 2;
          const offsetY = (cH - imgB.height * newScale) / 2;
          setOffset({ x: offsetX, y: offsetY });

      } else if (mainImage) {
          const img = mainImage;
          let newScale = 1;

          if (mode === 'FIT') {
              newScale = Math.min(availableW / img.width, availableH / img.height);
              if (newScale > 1) newScale = 1; 
          } else if (mode === 'FILL') {
               newScale = Math.max(availableW / img.width, availableH / img.height);
          } else {
               newScale = 1;
          }
          setScale(newScale);
          setOffset({
              x: (cW - img.width * newScale) / 2,
              y: (cH - img.height * newScale) / 2
          });
      }
  };

  // --- Copy / Paste Generation Data ---

  const handleCopyGenData = async (e: React.MouseEvent, item?: HistoryItem) => {
      e.stopPropagation();
      try {
          let data;
          if (item) {
              // Copy from library item
              data = {
                  signature: 'dad-pro-gen-data',
                  prompt: item.prompt || item.draftPrompt || "",
                  selection: item.selectionState || { path: [], completedPaths: [] },
                  textBoxes: item.textBoxes || [],
                  model: item.generationModel || MODELS[0].id,
                  // Infer mode from tool string if possible, default to Inpaint if not clear
                  mode: (item.generationTool === 'Outpaint' || item.generationTool === 'Extend') ? GenerationMode.OUTPAINT : GenerationMode.INPAINT
              };
          } else {
              // Copy from current state
              data = {
                  signature: 'dad-pro-gen-data',
                  prompt: prompt,
                  selection: selection,
                  textBoxes: textBoxes,
                  model: selectedModelId,
                  mode: generationMode
              };
          }
          await navigator.clipboard.writeText(JSON.stringify(data));
          // Could add a toast notification here
          console.log("Copied:", data);
      } catch (err) {
          console.error("Failed to copy data", err);
      }
  };

  const applyGenData = (data: any, targetId: string | null) => {
      if (targetId) {
          // Paste onto a library item
          const updatedLib = library.map(item => {
              if (item.id === targetId) {
                  const newItem = {
                      ...item,
                      prompt: data.prompt,
                      draftPrompt: data.prompt, // Update draft as well
                      selectionState: data.selection,
                      textBoxes: data.textBoxes,
                      generationModel: data.model,
                      generationTool: data.mode === GenerationMode.OUTPAINT ? 'Outpaint' : 'Inpaint'
                  };
                  saveHistoryItem(newItem); // Persist to DB
                  return newItem;
              }
              return item;
          });
          setLibrary(updatedLib);
          
          // If we pasted onto the currently active image, update the main UI state too
          if (targetId === currentImageId) {
              setPrompt(data.prompt);
              setSelection(data.selection);
              setTextBoxes(data.textBoxes);
              setSelectedModelId(data.model);
              setGenerationMode(data.mode);
              
              // Handle Extend Mode toggle based on pasted mode
              // FIX: Explicitly disable extend mode when pasting outpaint data to prevent auto-crop overlay
              setIsExtendMode(false);
              if (activeTool === ToolType.CROP) setActiveTool(previousTool);
              
              // Update history stacks for undo
              setSelectionHistory([data.selection]);
              setHistoryIndex(0);
              setSelectedPathIds(new Set());
              setSelectedTextBoxIds(new Set());
          }

      } else {
          // Paste onto current Main Canvas directly
          setPrompt(data.prompt);
          setSelection(data.selection);
          setTextBoxes(data.textBoxes);
          setSelectedModelId(data.model);
          setGenerationMode(data.mode);

          // FIX: Explicitly disable extend mode when pasting outpaint data to prevent auto-crop overlay
          setIsExtendMode(false);
          if (activeTool === ToolType.CROP) setActiveTool(previousTool);

          // Update history stacks
          setSelectionHistory([data.selection]);
          setHistoryIndex(0);
          setSelectedPathIds(new Set());
          setSelectedTextBoxIds(new Set());
      }
  };

  const handlePasteGenData = async (e: React.MouseEvent, targetId?: string) => {
      e.stopPropagation();
      try {
          const text = await navigator.clipboard.readText();
          const data = JSON.parse(text);
          if (data.signature !== 'dad-pro-gen-data') throw new Error("Invalid Sig");
          applyGenData(data, targetId || null);
      } catch (err) {
          // Fallback to Modal if Permissions Policy blocks readText or parsing fails
          console.warn("Clipboard read failed, showing modal", err);
          setPasteTargetId(targetId || null);
          setPasteModalValue("");
          setShowPasteModal(true);
      }
  };

  const confirmPasteModal = () => {
      try {
          const data = JSON.parse(pasteModalValue);
          if (data.signature !== 'dad-pro-gen-data') {
              alert("Invalid Data Signature");
              return;
          }
          applyGenData(data, pasteTargetId);
          setShowPasteModal(false);
      } catch (e) {
          alert("Invalid JSON");
      }
  };

  // --- Chat Logic ---

  const formatChatTime = (timestamp: number) => {
      return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };
  
  const startNewChat = (autoSaveCurrent = true) => {
      if (autoSaveCurrent && currentChatId && chatMessages.length > 0) {
      }
      setCurrentChatId(crypto.randomUUID());
      setChatMessages([{
          role: 'model',
          text: lang === 'en' ? 'Hi! I\'m your Gemini Assistant. How can I help you edit today?' : 'Xin chào! Tôi là Trợ lý Gemini của bạn.',
          timestamp: Date.now()
      }]);
      setShowChatHistory(false);
      setChatInputExpanded(false);
      setChatAttachments([]);
  };

  const loadChatSession = (session: ChatSession) => {
      setCurrentChatId(session.id);
      setChatMessages(session.messages);
      setShowChatHistory(false);
      setChatAttachments([]);
  };

  const handleDeleteChatSession = async (e: React.MouseEvent, id: string) => {
      e.stopPropagation();
      await deleteChatSession(id);
      setChatSessions(prev => prev.filter(s => s.id !== id));
      if (currentChatId === id) {
          startNewChat(false);
      }
  };

  const handleChatMediaUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files) processChatFiles(Array.from(files));
  };
  
  const handleChatPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const items = e.clipboardData.items;
      const files: File[] = [];
      for (let i = 0; i < items.length; i++) {
          if (items[i].kind === 'file') {
              const file = items[i].getAsFile();
              if (file) files.push(file);
          }
      }
      if (files.length > 0) processChatFiles(files);
  };

  const handleChatDrop = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer.files) processChatFiles(Array.from(e.dataTransfer.files));
  };

  const processChatFiles = useCallback(async (files: File[]) => {
      const filePromises = files.map(file => new Promise<{url: string, type: 'image' | 'video', data: string, mimeType: string} | null>((resolve) => {
          if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
              resolve(null);
              return;
          }
          const reader = new FileReader();
          reader.onload = () => {
              if (typeof reader.result === 'string') {
                  const base64 = reader.result;
                  const data = base64.split(',')[1];
                  resolve({
                      url: base64,
                      type: file.type.startsWith('video/') ? 'video' : 'image',
                      data: data,
                      mimeType: file.type
                  });
              } else {
                  resolve(null);
              }
          };
          reader.readAsDataURL(file);
      }));

      const results = await Promise.all(filePromises);
      const validAttachments = results.filter((r): r is NonNullable<typeof r> => r !== null);
      
      if (validAttachments.length > 0) {
          setChatAttachments(prev => [...prev, ...validAttachments]);
      }
  }, []);

  const removeChatAttachment = (index: number) => {
      setChatAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const handleSendChat = async () => {
      if ((!chatInput.trim() && chatAttachments.length === 0) || !apiKeySet || isChatting) return;
      if (!currentChatId) startNewChat(false); 
      
      const userMsg: ChatMessage = { 
          role: 'user', 
          text: chatInput, 
          timestamp: Date.now(),
          attachments: chatAttachments.map(a => ({ type: a.type, url: a.url }))
      };
      
      const attachmentsToSend = [...chatAttachments]; 
      
      const newMessages = [...chatMessages, userMsg];
      
      setChatInput('');
      setChatAttachments([]);
      setChatMessages(newMessages);
      setIsChatting(true);
      if (chatInputExpanded) setChatInputExpanded(false); 

      try {
          let sessionTitle = "New Chat";
          const existingSession = chatSessions.find(s => s.id === currentChatId);
          if (existingSession) {
              sessionTitle = existingSession.title;
          } else if (chatMessages.length <= 1) { 
               sessionTitle = await callWithKeyRotation((key) => generateChatTitle(key, userMsg.text || "Image Query"));
          }

          const history = newMessages.map(m => {
              return {
                  role: m.role,
                  parts: [{ text: m.text }] 
              };
          });

          const responseText = await callWithKeyRotation((key) => sendChatMessage(
              key,
              history,
              userMsg.text,
              attachmentsToSend.map(a => ({ mimeType: a.mimeType, data: a.data }))
          ));

          const modelMsg: ChatMessage = { role: 'model', text: responseText, timestamp: Date.now() };
          const finalMessages = [...newMessages, modelMsg];
          setChatMessages(finalMessages);

          if (currentChatId) {
              const session: ChatSession = {
                  id: currentChatId,
                  title: sessionTitle,
                  timestamp: Date.now(),
                  messages: finalMessages
              };
              await saveChatSession(session);
              setChatSessions(prev => {
                  const idx = prev.findIndex(s => s.id === currentChatId);
                  if (idx !== -1) {
                      const updated = [...prev];
                      updated[idx] = session;
                      updated.sort((a,b) => b.timestamp - a.timestamp);
                      return updated;
                  }
                  return [session, ...prev];
              });
          }

      } catch (e) {
          console.error("Chat error", e);
          setChatMessages(prev => [...prev, { role: 'model', text: "Sorry, I encountered an error connecting to Gemini.", timestamp: Date.now() }]);
      } finally {
          setIsChatting(false);
      }
  };

  // --- Canvas Logic ---

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return; 
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // FIX: Clear canvas immediately, BEFORE checking if mainImage exists.
    // This fixes the "ghost image" issue when library is empty.
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!mainImage) return;

    const useSplitView = isCompareMode && compareImage && compareImageB;
    const isOutpaint = generationMode === GenerationMode.OUTPAINT;

    if (useSplitView) {
        // ... (Existing Split View Logic)
        const splitX = canvas.width * sliderPosition;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, canvas.height);
        ctx.clip();
        ctx.translate(offset.x, offset.y);
        ctx.scale(scale, scale);
        
        let sA = 1, xA = 0, yA = 0;
        if (isCompareMode && compareImage && compareImageB) {
            const wA = compareImage.width;
            const hA = compareImage.height;
            const wB = compareImageB.width;
            const hB = compareImageB.height;

            if (compareAlignMode === 'width') sA = wB / wA;
            else if (compareAlignMode === 'height') sA = hB / hA;
            else sA = 1;
            
            xA = (wB - wA * sA) / 2;
            yA = (hB - hA * sA) / 2;
            ctx.translate(xA, yA);
            ctx.scale(sA, sA);
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(compareImage!, 0, 0);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, 0, canvas.width - splitX, canvas.height);
        ctx.clip();
        ctx.translate(offset.x, offset.y);
        ctx.scale(scale, scale);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(compareImageB!, 0, 0); 
        ctx.restore();
        
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, canvas.height);
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 2;
        ctx.stroke();
        const handleY = canvas.height / 2;
        ctx.fillStyle = 'white';
        ctx.beginPath();
        ctx.arc(splitX, handleY, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(splitX - 4, handleY - 6);
        ctx.lineTo(splitX - 4, handleY + 6);
        ctx.moveTo(splitX + 4, handleY - 6);
        ctx.lineTo(splitX + 4, handleY + 6);
        ctx.stroke();
        ctx.restore();

    } else {
        ctx.save();
        ctx.translate(offset.x, offset.y);
        ctx.scale(scale, scale);

        if (isExtendMode && isOutpaint) {
            // ... (Existing Extend Logic)
            const extendedWidth = mainImage.width + extendMargins.left + extendMargins.right;
            const extendedHeight = mainImage.height + extendMargins.top + extendMargins.bottom;
            ctx.fillStyle = '#1e293b'; 
            ctx.fillRect(-extendMargins.left, -extendMargins.top, extendedWidth, extendedHeight);
            
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(mainImage, 0, 0); 
            
            ctx.strokeStyle = activeSnap ? '#eab308' : '#a78bfa'; 
            ctx.lineWidth = 2 / scale;
            if (activeSnap) ctx.setLineDash([5 / scale, 5 / scale]);
            else ctx.setLineDash([]);
            
            ctx.strokeRect(-extendMargins.left, -extendMargins.top, extendedWidth, extendedHeight);
            ctx.setLineDash([]); 

            // Draw Extend Grid (Rule of Thirds)
            if (showExtendGrid) {
                const extLeft = -extendMargins.left;
                const extTop = -extendMargins.top;
                const extW = extendedWidth;
                const extH = extendedHeight;

                ctx.save();
                ctx.beginPath();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 1 / scale;
                // Verticals
                ctx.moveTo(extLeft + extW / 3, extTop); ctx.lineTo(extLeft + extW / 3, extTop + extH);
                ctx.moveTo(extLeft + (extW * 2) / 3, extTop); ctx.lineTo(extLeft + (extW * 2) / 3, extTop + extH);
                // Horizontals
                ctx.moveTo(extLeft, extTop + extH / 3); ctx.lineTo(extLeft + extW, extTop + extH / 3);
                ctx.moveTo(extLeft, extTop + (extH * 2) / 3); ctx.lineTo(extLeft + extW, extTop + (extH * 2) / 3);
                ctx.stroke();
                ctx.restore();
            }

            // Draw Grid Toggle Button (Pinned Top Right of crop area)
            const btnSize = 24 / scale;
            const btnPadding = 8 / scale;
            const btnX = -extendMargins.left + extendedWidth - btnSize - btnPadding;
            const btnY = -extendMargins.top + btnPadding;

            ctx.save();
            // Button Background
            ctx.fillStyle = showExtendGrid ? 'rgba(59, 130, 246, 0.9)' : 'rgba(30, 41, 59, 0.8)';
            ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            ctx.lineWidth = 1 / scale;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(btnX, btnY, btnSize, btnSize, 4/scale);
            else ctx.rect(btnX, btnY, btnSize, btnSize);
            ctx.fill();
            ctx.stroke();

            // Grid Icon inside button
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 1.5 / scale;
            ctx.beginPath();
            const pad = btnSize * 0.25;
            const bx = btnX + pad;
            const by = btnY + pad;
            const bw = btnSize - pad*2;
            const bh = btnSize - pad*2;
            ctx.strokeRect(bx, by, bw, bh);
            ctx.moveTo(bx + bw/3, by); ctx.lineTo(bx + bw/3, by + bh);
            ctx.moveTo(bx + (bw*2)/3, by); ctx.lineTo(bx + (bw*2)/3, by + bh);
            ctx.moveTo(bx, by + bh/3); ctx.lineTo(bx + bw, by + bh/3);
            ctx.moveTo(bx, by + (bh*2)/3); ctx.lineTo(bx + bw, by + (bh*2)/3);
            ctx.stroke();
            ctx.restore();

            const handleRadius = 8 / scale;
            const handleSize = handleRadius * 2;
            const handleColor = activeSnap ? '#eab308' : '#fff';
            
            drawHandle(ctx, (mainImage.width/2), -extendMargins.top, handleSize, handleColor, false); // Top
            drawHandle(ctx, (mainImage.width/2), mainImage.height + extendMargins.bottom, handleSize, handleColor, false); // Bottom
            drawHandle(ctx, -extendMargins.left, (mainImage.height/2), handleSize, handleColor, false); // Left
            drawHandle(ctx, mainImage.width + extendMargins.right, (mainImage.height/2), handleSize, handleColor, false); // Right
            drawHandle(ctx, -extendMargins.left, -extendMargins.top, handleSize, handleColor, false); // NW
            drawHandle(ctx, mainImage.width + extendMargins.right, -extendMargins.top, handleSize, handleColor, false); // NE
            drawHandle(ctx, -extendMargins.left, mainImage.height + extendMargins.bottom, handleSize, handleColor, false); // SW
            drawHandle(ctx, mainImage.width + extendMargins.right, mainImage.height + extendMargins.bottom, handleSize, handleColor, false); // SE
            
            if (activeSnap && dragHandle) {
                ctx.font = `bold ${14/scale}px Inter, sans-serif`;
                ctx.fillStyle = '#eab308';
                const label = `${activeSnap}`;
                ctx.fillText(label, mainImage.width/2, -extendMargins.top - (15/scale));
            }
        } else {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(mainImage, 0, 0);
        }

        if (!dragHandle) {
            // -- Selection Rendering with Subtraction Support --
            // 1. Render Combined Mask Overlay (The fill)
            // We use an offscreen canvas to compute the 'Add' vs 'Subtract' boolean operations
            if (selection.completedPaths.length > 0) {
                 const maskCv = document.createElement('canvas');
                 maskCv.width = mainImage.width;
                 maskCv.height = mainImage.height;
                 const mCtx = maskCv.getContext('2d');
                 if (mCtx) {
                     // Sort by order to respect layering
                     const sortedPaths = [...selection.completedPaths].sort((a,b) => (a.order || 0) - (b.order || 0));
                     
                     sortedPaths.forEach(path => {
                         if (path.points.length > 0) {
                             mCtx.beginPath();
                             mCtx.moveTo(path.points[0].x, path.points[0].y);
                             path.points.forEach(p => mCtx.lineTo(p.x, p.y));
                             mCtx.closePath();
                             
                             if (path.type === 'subtract') {
                                 mCtx.globalCompositeOperation = 'destination-out';
                                 mCtx.globalAlpha = 1.0; 
                                 mCtx.fillStyle = 'black'; 
                             } else {
                                 mCtx.globalCompositeOperation = 'source-over';
                                 mCtx.globalAlpha = 0.3; // Low opacity to accumulate overlap
                                 mCtx.fillStyle = isOutpaint ? '#8b5cf6' : '#3b82f6';
                             }
                             mCtx.fill();
                         }
                     });
                     
                     // Draw the combined mask onto the main canvas
                     ctx.save();
                     ctx.globalAlpha = 1.0; 
                     ctx.drawImage(maskCv, 0, 0);
                     ctx.restore();
                 }
            }

            // 2. Render Outlines & Text (Individual Items)
            const renderList = [
                ...selection.completedPaths.map(p => ({ type: 'path', data: p, order: p.order || 0 })),
                ...textBoxes.map(t => ({ type: 'text', data: t, order: t.order || 0 }))
            ].sort((a, b) => {
                if (a.order === b.order) {
                    if (a.type === 'text' && b.type === 'path') return 1;
                    if (a.type === 'path' && b.type === 'text') return -1;
                    return 0;
                }
                return a.order - b.order;
            });

            // Iterate through sorted list to draw in correct Z-order
            renderList.forEach(item => {
                if (item.type === 'text') {
                     const box = item.data as TextBox;
                     // ... Draw Box Background ...
                     if (box.backgroundOpacity > 0) {
                        ctx.fillStyle = box.backgroundColor;
                        ctx.globalAlpha = box.backgroundOpacity / 100;
                        ctx.fillRect(box.x, box.y, box.width, box.height);
                    }

                    // Selection Outline for Text Box (Multi-select supported)
                    if (selectedTextBoxIds.has(box.id)) {
                        ctx.globalAlpha = 1;
                        ctx.strokeStyle = '#3b82f6';
                        ctx.lineWidth = 1.5 / scale;
                        ctx.strokeRect(box.x, box.y, box.width, box.height);

                        const handleSize = 6 / scale;
                        const handleColor = '#fff';
                        
                        if (selectedTextBoxIds.size === 1) {
                            drawHandle(ctx, box.x, box.y, handleSize, handleColor); // NW
                            drawHandle(ctx, box.x + box.width, box.y, handleSize, handleColor); // NE
                            drawHandle(ctx, box.x, box.y + box.height, handleSize, handleColor); // SW
                            drawHandle(ctx, box.x + box.width, box.y + box.height, handleSize, handleColor); // SE
                            drawHandle(ctx, box.x + box.width/2, box.y, handleSize, handleColor); // N
                            drawHandle(ctx, box.x + box.width/2, box.y + box.height, handleSize, handleColor); // S
                            drawHandle(ctx, box.x, box.y + box.height/2, handleSize, handleColor); // W
                            drawHandle(ctx, box.x + box.width, box.y + box.height/2, handleSize, handleColor); // E
                        }
                    }

                    // ... Draw Text Content ...
                    ctx.globalAlpha = 1.0;
                    ctx.font = `${box.isItalic ? 'italic ' : ''}${box.isBold ? 'bold ' : ''}${box.fontSize}px Inter, sans-serif`;
                    ctx.fillStyle = box.textColor;
                    ctx.textBaseline = 'top';

                    const lines = wrapText(ctx, box.text, box.width);
                    const lineHeight = box.fontSize * 1.2;
                    const totalTextHeight = lines.length * lineHeight;
                    
                    let startY = box.y;
                    if (box.verticalAlign === 'middle') startY = box.y + (box.height - totalTextHeight) / 2;
                    if (box.verticalAlign === 'bottom') startY = box.y + box.height - totalTextHeight;

                    lines.forEach((line, i) => {
                        const lineWidth = ctx.measureText(line).width;
                        let startX = box.x;
                        if (box.align === 'center') startX = box.x + (box.width - lineWidth) / 2;
                        if (box.align === 'right') startX = box.x + box.width - lineWidth;

                        if (!selectedTextBoxIds.has(box.id) || !isEditingText || selectedTextBoxIds.size > 1) {
                            const textY = startY + (i * lineHeight);
                            ctx.fillText(line, startX, textY);
                            if (box.isUnderline) {
                                const ly = textY + box.fontSize; 
                                ctx.beginPath();
                                ctx.moveTo(startX, ly);
                                ctx.lineTo(startX + lineWidth, ly);
                                ctx.lineWidth = Math.max(1, box.fontSize / 15);
                                ctx.strokeStyle = box.textColor;
                                ctx.stroke();
                            }
                        }
                    });
                } else if (item.type === 'path') {
                     const pathData = item.data as PathObject;
                     
                     // Draw Selection Highlight (Yellow/Gold)
                     if (selectedPathIds.has(pathData.id)) {
                        ctx.save();
                        ctx.beginPath();
                        if (pathData.points.length > 0) {
                            ctx.moveTo(pathData.points[0].x, pathData.points[0].y);
                            pathData.points.forEach(p => ctx.lineTo(p.x, p.y));
                            ctx.closePath();
                        }
                        ctx.lineWidth = 2 / scale;
                        ctx.strokeStyle = '#eab308'; // Yellow/Gold
                        ctx.setLineDash([5 / scale, 5 / scale]);
                        ctx.stroke();
                        ctx.restore();

                        // EDIT HANDLES
                        if (activeTool === ToolType.MOVE) {
                            const handleSize = 8 / scale;
                            const handleColor = '#fff';

                            if (pathData.shape === 'ellipse') {
                                // Bounding Box for Ellipse
                                const xs = pathData.points.map(p => p.x);
                                const ys = pathData.points.map(p => p.y);
                                const minX = Math.min(...xs); const maxX = Math.max(...xs);
                                const minY = Math.min(...ys); const maxY = Math.max(...ys);
                                const w = maxX - minX; const h = maxY - minY;

                                ctx.save();
                                ctx.strokeStyle = '#3b82f6';
                                ctx.lineWidth = 1 / scale;
                                ctx.strokeRect(minX, minY, w, h);
                                ctx.restore();

                                drawHandle(ctx, minX, minY, handleSize, handleColor); // NW
                                drawHandle(ctx, maxX, minY, handleSize, handleColor); // NE
                                drawHandle(ctx, minX, maxY, handleSize, handleColor); // SW
                                drawHandle(ctx, maxX, maxY, handleSize, handleColor); // SE
                                drawHandle(ctx, minX + w/2, minY, handleSize, handleColor); // N
                                drawHandle(ctx, minX + w/2, maxY, handleSize, handleColor); // S
                                drawHandle(ctx, minX, minY + h/2, handleSize, handleColor); // W
                                drawHandle(ctx, maxX, minY + h/2, handleSize, handleColor); // E
                            } else {
                                // Vertex Editing
                                pathData.points.forEach(p => {
                                    ctx.beginPath();
                                    ctx.arc(p.x, p.y, handleSize / 1.5, 0, Math.PI * 2);
                                    ctx.fillStyle = '#fff';
                                    ctx.fill();
                                    ctx.strokeStyle = '#3b82f6';
                                    ctx.lineWidth = 1 / scale;
                                    ctx.stroke();
                                });
                            }
                        }
                     }
                }
            });

            // Draw current path being drawn
            if (selection.path.length > 0) {
                 const mCtx = ctx; 
                 mCtx.save();
                 mCtx.beginPath();
                 if (activeTool === ToolType.ELLIPSE && isDrawing) {
                      const p0 = selection.path[0];
                      const p2 = selection.path[2];
                      const rx = Math.abs(p2.x - p0.x) / 2;
                      const ry = Math.abs(p2.y - p0.y) / 2;
                      const cx = (p0.x + p2.x) / 2;
                      const cy = (p0.y + p2.y) / 2;
                      mCtx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
                 } else {
                      mCtx.moveTo(selection.path[0].x, selection.path[0].y);
                      selection.path.forEach(p => mCtx.lineTo(p.x, p.y));
                 }

                 if (activeTool === ToolType.POLYGON) {
                      mCtx.closePath(); 
                 }
                 
                 // Visual feedback for drawing subtract
                 // Note: we can't easily check Alt key state in draw loop without state, 
                 // but typically we default to blue, maybe red if we added a state "isSubtracting".
                 // For now, keep as blue/purple drawing guide.
                 mCtx.fillStyle = isOutpaint ? 'rgba(139, 92, 246, 0.3)' : 'rgba(59, 130, 246, 0.3)';
                 mCtx.fill();
                 mCtx.strokeStyle = isOutpaint ? '#a78bfa' : '#60a5fa';
                 mCtx.lineWidth = 1 / scale;
                 mCtx.stroke();
                 mCtx.restore();
            }
        }

        // Draw Marquee Selection
        if (marqueeStart && marqueeCurrent && (activeTool === ToolType.MOVE || activeTool === ToolType.TEXT)) {
            ctx.save();
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 1 / scale;
            ctx.setLineDash([4 / scale, 4 / scale]);
            ctx.fillStyle = 'rgba(59, 130, 246, 0.1)';
            
            const x = Math.min(marqueeStart.x, marqueeCurrent.x);
            const y = Math.min(marqueeStart.y, marqueeCurrent.y);
            const w = Math.abs(marqueeCurrent.x - marqueeStart.x);
            const h = Math.abs(marqueeCurrent.y - marqueeStart.y);
            
            ctx.fillRect(x, y, w, h);
            ctx.strokeRect(x, y, w, h);
            ctx.restore();
        }

        if (showRuleOfThirds) {
            ctx.save();
            ctx.lineWidth = 1 / scale;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            const w = mainImage.width;
            const h = mainImage.height;
            
            ctx.beginPath();
            ctx.moveTo(w / 3, 0); ctx.lineTo(w / 3, h);
            ctx.moveTo((w * 2) / 3, 0); ctx.lineTo((w * 2) / 3, h);
            ctx.moveTo(0, h / 3); ctx.lineTo(w, h / 3);
            ctx.moveTo(0, (h * 2) / 3); ctx.lineTo(w, (h * 2) / 3);
            ctx.stroke();
            ctx.restore();
        }

        ctx.restore();
    }

    if (!isDraggingSlider && !dragHandle) {
        ctx.save();
        ctx.translate(offset.x, offset.y);
        ctx.scale(scale, scale);

        if (activeTool === ToolType.POLYGON && selection.path.length > 0) {
            ctx.beginPath();
            ctx.strokeStyle = isOutpaint ? '#a78bfa' : '#60a5fa'; 
            ctx.lineWidth = 2 / scale;
            ctx.moveTo(selection.path[0].x, selection.path[0].y);
            for(let i=1; i < selection.path.length; i++) {
                ctx.lineTo(selection.path[i].x, selection.path[i].y);
            }
            ctx.stroke();
            
            ctx.fillStyle = '#fff';
            selection.path.forEach(p => {
                ctx.beginPath();
                ctx.arc(p.x, p.y, 3 / scale, 0, Math.PI * 2);
                ctx.fill();
            });
        }
        
        if ((activeTool === ToolType.RECTANGLE || activeTool === ToolType.ELLIPSE || activeTool === ToolType.TEXT) && isDrawing && selection.path.length > 0) {
            ctx.beginPath();
            ctx.lineWidth = 1 / scale;
            ctx.strokeStyle = '#fff';
            ctx.setLineDash([4, 4]);

            if (activeTool === ToolType.ELLIPSE) {
                 const p0 = selection.path[0];
                 const p2 = selection.path[2];
                 const rx = Math.abs(p2.x - p0.x) / 2;
                 const ry = Math.abs(p2.y - p0.y) / 2;
                 const cx = (p0.x + p2.x) / 2;
                 const cy = (p0.y + p2.y) / 2;
                 ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
            } else {
                 ctx.rect(selection.path[0].x, selection.path[0].y, selection.path[2].x - selection.path[0].x, selection.path[2].y - selection.path[0].y);
            }
            
            ctx.stroke();
            ctx.setLineDash([]);
        }
        ctx.restore();
    }

  }, [mainImage, compareImage, compareImageB, isCompareMode, sliderPosition, scale, offset, selection, activeTool, isDrawing, isDraggingSlider, generationMode, isExtendMode, extendMargins, dragHandle, activeSnap, compareAlignMode, textBoxes, selectedTextBoxIds, isEditingText, showRuleOfThirds, selectedPathIds, showExtendGrid, marqueeStart, marqueeCurrent]);

  useEffect(() => {
      requestAnimationFrame(drawCanvas);
  }, [drawCanvas]);


  // --- Event Handlers ---
  // [No changes to existing event handlers]
  const processLoadedImage = (img: HTMLImageElement, source: string, duration?: number, skipLibrary: boolean = false, existingId?: string, initialSelection?: SelectionState, generationTool?: string, generationModel?: string, initialTextBoxes?: TextBox[]) => {
    if (currentImageId && !initialSelection) {
         const currentSel = selection;
         const currentPromptText = prompt;
         const currentTextBoxes = textBoxes;

         setLibrary(prev => prev.map(item => {
             if (item.id === currentImageId) {
                 const updatedSelectionState = currentSel;
                 const updatedDraftPrompt = currentPromptText.trim() === '' ? undefined : currentPromptText;
                 const updated = { 
                    ...item, 
                    selectionState: updatedSelectionState, 
                    draftPrompt: updatedDraftPrompt,
                    textBoxes: currentTextBoxes
                 };
                 saveHistoryItem(updated); 
                 return updated;
             }
             return item;
         }));
    }

    setMainImage(img);
    setExtendMargins({ top: 0, bottom: 0, left: 0, right: 0 }); 
    if (containerRef.current) {
        const container = containerRef.current;
        const scaleX = (container.clientWidth - 40) / img.width;
        const scaleY = (container.clientHeight - 40) / img.height;
        const newScale = Math.min(scaleX, scaleY, 1);
        setScale(newScale);
        setOffset({
            x: (container.clientWidth - img.width * newScale) / 2,
            y: (container.clientHeight - img.height * newScale) / 2
        });
    }

    if (initialSelection) {
         setSelection(initialSelection);
         setSelectionHistory([initialSelection]);
         setHistoryIndex(0);
         // Inherit Text Boxes from generation result if provided
         setTextBoxes(initialTextBoxes || []); 
    } else if (existingId) {
        setCurrentImageId(existingId);
        const targetItem = library.find(i => i.id === existingId);
        if (targetItem?.selectionState) {
            setSelection(targetItem.selectionState);
            setSelectionHistory([targetItem.selectionState]);
            setHistoryIndex(0);
        } else {
            setSelection({ path: [], completedPaths: [] });
            setSelectionHistory([{ path: [], completedPaths: [] }]);
            setHistoryIndex(0);
        }
        
        if (targetItem?.textBoxes) setTextBoxes(targetItem.textBoxes);
        else setTextBoxes([]);
    } else {
        setSelection({ path: [], completedPaths: [] });
        setSelectionHistory([{ path: [], completedPaths: [] }]);
        setHistoryIndex(0);
        setTextBoxes(initialTextBoxes || []);
    }
    
    setSelectedTextBoxIds(new Set());
    setSelectedPathIds(new Set());
    setIsEditingText(false);

    if (existingId) {
        const targetItem = library.find(i => i.id === existingId);
        if (targetItem) {
            if (targetItem.draftPrompt !== undefined) setPrompt(targetItem.draftPrompt);
            else setPrompt(targetItem.prompt || "");
        } else if (skipLibrary && source) setPrompt(source);
        else setPrompt('');
    } else {
        // Force clear prompt for direct loads (skipLibrary=true and no existingId)
        setPrompt('');
    }

    if (!skipLibrary) {
        const newId = crypto.randomUUID();
        const newItem: HistoryItem = {
            id: newId,
            timestamp: Date.now(),
            thumbnail: img.src,
            fullImage: img.src,
            prompt: source,
            width: img.width,
            height: img.height,
            aspectRatioLabel: getAspectRatioLabel(img.width, img.height),
            duration: duration,
            selectionState: initialSelection,
            textBoxes: initialTextBoxes || [], 
            generationTool: generationTool || "Import",
            generationModel: generationModel || "N/A"
        };
        
        saveHistoryItem(newItem).then(() => {
             setLibrary(prev => [newItem, ...prev]);
             setCurrentImageId(newId);
        });
    }
  };

  const processBatchUpload = useCallback(async (files: File[]) => {
      const imageFiles = files.filter(f => f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;

      const itemsToAdd: HistoryItem[] = [];
      const readPromises = imageFiles.map(file => new Promise<HistoryItem | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
              if (typeof reader.result === 'string') {
                  const src = reader.result;
                  const img = new Image();
                  img.onload = () => {
                      resolve({
                          id: crypto.randomUUID(),
                          timestamp: Date.now(),
                          thumbnail: src,
                          fullImage: src,
                          prompt: "", // Empty prompt to avoid confusion
                          width: img.width,
                          height: img.height,
                          aspectRatioLabel: getAspectRatioLabel(img.width, img.height),
                          generationTool: "Import",
                          generationModel: "N/A"
                      });
                  };
                  img.src = src;
              } else {
                  resolve(null);
              }
          };
          reader.readAsDataURL(file);
      }));

      const results = await Promise.all(readPromises);
      results.forEach(item => { if (item) itemsToAdd.push(item); });

      if (itemsToAdd.length > 0) {
           for (const item of itemsToAdd) { await saveHistoryItem(item); }
           setLibrary(prev => [...itemsToAdd, ...prev]);
           // Load the first one into main editor
           const firstItem = itemsToAdd[0];
           const img = new Image();
           img.onload = () => processLoadedImage(img, firstItem.prompt, undefined, true, firstItem.id);
           img.src = firstItem.fullImage;
      }
  }, [library]);

  useEffect(() => {
      const handleGlobalPaste = async (e: ClipboardEvent) => {
          const activeEl = document.activeElement as HTMLElement;
          const tagName = activeEl?.tagName.toLowerCase();
          const isInput = tagName === 'input' || tagName === 'textarea' || activeEl?.isContentEditable;

          if (isInput) return;

          if (e.clipboardData && e.clipboardData.items) {
              const items = e.clipboardData.items;
              const files: File[] = [];

              for (let i = 0; i < items.length; i++) {
                  if (items[i].kind === 'file' && items[i].type.startsWith('image/')) {
                      const file = items[i].getAsFile();
                      if (file) files.push(file);
                  }
              }

              if (files.length > 0) {
                  e.preventDefault();
                  await processBatchUpload(files);
              }
          }
      };

      window.addEventListener('paste', handleGlobalPaste);
      return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [processBatchUpload]);

  const setCompareImageFromLibrary = (item: HistoryItem, type: 'A' | 'B') => {
      const img = new Image();
      img.onload = () => {
          if (type === 'A') {
              setCompareImage(img);
              setCompareImageId(item.id);
          } else {
              setCompareImageB(img);
              setCompareImageBId(item.id);
          }
      };
      img.src = item.fullImage;
  };

  const handleCompareAlignChange = (mode: CompareAlignMode) => {
      setCompareAlignMode(mode);
      performSmartFit('FIT', true, mode);
  };

  const handleToggleCompare = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (isCompareMode) {
          setIsCompareMode(false);
          setCompareImage(null);
          setCompareImageId(null);
          setCompareImageB(null);
          setCompareImageBId(null);
          performSmartFit('FIT', false);
      } else {
          setIsCompareMode(true);
          setCompareAlignMode('height'); 
          performSmartFit('FIT', true, 'height');
      }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
        processBatchUpload(Array.from(e.target.files));
    }
  };

  const handleMainDrop = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          processBatchUpload(Array.from(e.dataTransfer.files));
          return;
      }
      
      const internalData = e.dataTransfer.getData('application/x-dad-pro-item');
      if (internalData) {
          try {
              const liteItem = JSON.parse(internalData);
              const localItem = library.find(i => i.id === liteItem.id);
              if (localItem && localItem.fullImage) {
                   const img = new Image();
                   img.onload = () => processLoadedImage(img, localItem.prompt, localItem.duration, true, localItem.id);
                   img.src = localItem.fullImage;
                   return;
              }
              let fullImgSrc = liteItem.fullImage;
              if (!fullImgSrc) fullImgSrc = e.dataTransfer.getData('text/uri-list');
              if (fullImgSrc) {
                   const img = new Image();
                   img.onload = () => processLoadedImage(img, liteItem.prompt || "Imported", liteItem.duration, true, liteItem.id);
                   img.src = fullImgSrc;
                   return;
              }
          } catch(e) {}
      }

      const droppedSrc = e.dataTransfer.getData('text/plain');
      if (droppedSrc && (droppedSrc.startsWith('data:image') || droppedSrc.startsWith('http'))) {
          if (droppedSrc.startsWith('data:image')) {
             const item = library.find(i => i.fullImage === droppedSrc);
             const img = new Image();
             img.onload = () => processLoadedImage(img, item?.prompt || "From Library", item?.duration, true, item?.id);
             img.src = droppedSrc;
          }
      }
  };

  const addToLibrary = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
        if (typeof reader.result === 'string') {
            const src = reader.result;
            const img = new Image();
            img.onload = () => {
                const newItem: HistoryItem = {
                    id: crypto.randomUUID(),
                    timestamp: Date.now(),
                    thumbnail: src,
                    fullImage: src,
                    prompt: "",
                    width: img.width,
                    height: img.height,
                    aspectRatioLabel: getAspectRatioLabel(img.width, img.height),
                    generationTool: "Import",
                    generationModel: "N/A"
                };
                saveHistoryItem(newItem).then(() => {
                    setLibrary(prev => [newItem, ...prev]);
                });
            };
            img.src = src;
        }
    };
    reader.readAsDataURL(file);
  }, []);

  const handleReferenceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
          addToLibrary(file);
          const reader = new FileReader();
          reader.onload = () => {
              if (typeof reader.result === 'string') {
                  setReferenceImage(reader.result);
              }
          };
          reader.readAsDataURL(file);
      }
  };
  
  const handleRefDrop = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      
      // 1. Handle Files (e.g. from desktop)
      const file = e.dataTransfer.files?.[0];
      if (file && file.type.startsWith('image/')) {
          addToLibrary(file);
          const reader = new FileReader();
          reader.onload = () => {
              if (typeof reader.result === 'string') setReferenceImage(reader.result);
          };
          reader.readAsDataURL(file);
          return;
      }

      // 2. Handle Internal Library Item (Drag from Library)
      const internalData = e.dataTransfer.getData('application/x-dad-pro-item');
      if (internalData) {
          try {
              const liteItem = JSON.parse(internalData);
              const localItem = library.find(i => i.id === liteItem.id);
              // Use local item from state if found (most reliable for full image data)
              if (localItem && localItem.fullImage) {
                   setReferenceImage(localItem.fullImage);
                   return;
              }
          } catch(e) {
              console.error("Ref Drop Parse Error", e);
          }
      }

      // 3. Handle Generic URL / URI List (e.g. Browser drag)
      const uri = e.dataTransfer.getData('text/uri-list');
      if (uri && (uri.startsWith('data:image') || uri.startsWith('http'))) {
          setReferenceImage(uri);
      }
  };

  const handleLibraryUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) Array.from(e.target.files).forEach(f => addToLibrary(f as File));
  };

  const handleLibraryDrop = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer.files.length > 0) {
          Array.from(e.dataTransfer.files).forEach(f => addToLibrary(f as File));
      } else {
           // ... (Existing library drop logic)
      }
  };

  const handleLibrarySelection = (e: React.MouseEvent, id: string, index: number) => {
      e.stopPropagation();
      if (e.shiftKey && lastSelectedLibraryIndex !== null) {
          const start = Math.min(lastSelectedLibraryIndex, index);
          const end = Math.max(lastSelectedLibraryIndex, index);
          setSelectedLibraryIds(prev => {
              const next = new Set(prev);
              for (let i = start; i <= end; i++) {
                  if (library[i]) next.add(library[i].id);
              }
              return next;
          });
          setLastSelectedLibraryIndex(index);
      } else {
          setSelectedLibraryIds(prev => {
              const next = new Set(prev);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
          });
          setLastSelectedLibraryIndex(index);
      }
  };

  const handleSelectAllLibrary = () => {
      if (selectedLibraryIds.size === library.length) setSelectedLibraryIds(new Set());
      else setSelectedLibraryIds(new Set(library.map(i => i.id)));
  };

  const deleteSingleItem = async (e: React.MouseEvent, id: string) => {
      // ... (Existing delete logic)
      e.stopPropagation();
      await deleteHistoryItem(id);
      
      const itemIndex = library.findIndex(item => item.id === id);
      const newLibrary = library.filter(item => item.id !== id);
      setLibrary(newLibrary);

      if (currentImageId === id) {
          if (newLibrary.length > 0) {
              // Try to get next item at same index (shifted) or previous if last was deleted
              const nextItem = newLibrary[itemIndex] || newLibrary[newLibrary.length - 1];
              if (nextItem) {
                  const img = new Image();
                  img.onload = () => processLoadedImage(img, nextItem.prompt, nextItem.duration, true, nextItem.id);
                  img.src = nextItem.fullImage;
              }
          } else {
              setMainImage(null);
              setCurrentImageId(null);
              setSelection({ path: [], completedPaths: [] });
              setSelectionHistory([]);
              setHistoryIndex(-1);
              setTextBoxes([]);
              setPrompt('');
              setExtendMargins({ top: 0, bottom: 0, left: 0, right: 0 });
              setSelectedPathIds(new Set());
          }
      }

      if (selectedLibraryIds.has(id)) {
          setSelectedLibraryIds(prev => {
              const next = new Set(prev);
              next.delete(id);
              return next;
          });
      }
      // ...
  };
  
  const downloadSingleItem = (e: React.MouseEvent, item: HistoryItem) => {
      e.stopPropagation();
      const a = document.createElement('a');
      a.href = item.fullImage;
      a.download = `dad-pro-editor-${Date.now()}.png`;
      a.click();
  };

  const deleteSelectedLibrary = async () => {
      const ids = Array.from(selectedLibraryIds) as string[];
      for (const id of ids) await deleteHistoryItem(id);
      
      const newLibrary = library.filter(item => !selectedLibraryIds.has(item.id));
      setLibrary(newLibrary);
      
      if (newLibrary.length === 0) {
          // Reset UI if everything deleted
          setMainImage(null);
          setCurrentImageId(null);
          setSelection({ path: [], completedPaths: [] });
          setSelectionHistory([]);
          setHistoryIndex(-1);
          setTextBoxes([]);
          setPrompt('');
          setExtendMargins({ top: 0, bottom: 0, left: 0, right: 0 });
          setSelectedPathIds(new Set());
      } else if (currentImageId && selectedLibraryIds.has(currentImageId)) {
           // Load next available if current was deleted
           const nextItem = newLibrary[0];
           if (nextItem) {
               const img = new Image();
               img.onload = () => processLoadedImage(img, nextItem.prompt, nextItem.duration, true, nextItem.id);
               img.src = nextItem.fullImage;
           }
      }
      
      setSelectedLibraryIds(new Set());
  };

  const downloadSelectedLibrary = async () => {
      // ... (Existing download logic)
      const selectedItems = library.filter(item => selectedLibraryIds.has(item.id));
      if (selectedItems.length === 0) return;

      if (selectedItems.length === 1) {
          const item = selectedItems[0];
          const a = document.createElement('a');
          a.href = item.fullImage;
          a.download = `dad-pro-editor-${item.timestamp}.png`;
          a.click();
      } else {
          setIsLoading(true);
          setLoadingMessage(t('compressing')); 
          try {
              const zip = new JSZip();
              selectedItems.forEach((item, i) => {
                  const parts = item.fullImage.split(',');
                  if (parts.length === 2) {
                      const base64Data = parts[1];
                      let ext = 'png';
                      if (parts[0].includes('jpeg')) ext = 'jpg';
                      else if (parts[0].includes('webp')) ext = 'webp';
                      const filename = `dad-pro-editor-${i + 1}-${item.timestamp}.${ext}`;
                      zip.file(filename, base64Data, { base64: true });
                  }
              });
              const content = await zip.generateAsync({ type: "blob" });
              const url = URL.createObjectURL(content);
              const a = document.createElement('a');
              a.href = url;
              a.download = `dad-pro-editor-${Date.now()}.zip`;
              document.body.appendChild(a); 
              a.click();
              document.body.removeChild(a);
              URL.revokeObjectURL(url);
          } catch (e) {
              console.error("Batch download failed", e);
              setError("Failed to create zip file for download.");
          } finally {
              setIsLoading(false);
              setLoadingMessage(null); 
          }
      }
  };

  const handleLibraryDragStart = (e: React.DragEvent, index: number, item: HistoryItem) => {
      setDraggedLibraryIndex(index);
      // ... (Existing logic)
      const filename = `dad-pro-${item.timestamp}.png`;
      const liteItem = { ...item };
      delete (liteItem as any).fullImage;
      delete (liteItem as any).thumbnail;
      
      e.dataTransfer.setData('application/x-dad-pro-item', JSON.stringify(liteItem));
      try {
          e.dataTransfer.setData("DownloadURL", `image/png:${filename}:${item.fullImage}`);
          const htmlPayload = `<img src="${item.fullImage}" alt="${filename}" />`;
          e.dataTransfer.setData("text/html", htmlPayload);
          e.dataTransfer.setData("text/uri-list", item.fullImage);
      } catch (err) {
          console.warn("Drag data set failed", err);
      }
      e.dataTransfer.effectAllowed = 'copyMove';
  };

  const handleLibraryItemDrop = (e: React.DragEvent, dropIndex: number) => {
      e.preventDefault();
      e.stopPropagation();
      if (draggedLibraryIndex !== null && draggedLibraryIndex !== dropIndex) {
          const newLibrary = [...library];
          const [draggedItem] = newLibrary.splice(draggedLibraryIndex, 1);
          newLibrary.splice(dropIndex, 0, draggedItem);
          setLibrary(newLibrary);
          setDraggedLibraryIndex(null);
      } else {
           if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
               Array.from(e.dataTransfer.files).forEach(f => addToLibrary(f as File));
           }
      }
  };

  const handleLibraryDragOver = (e: React.DragEvent) => {
      e.preventDefault(); 
  };
  
  const navigateLibrary = useCallback((direction: 'prev' | 'next') => {
      if (!library.length) return;
      let nextIndex = 0;
      if (currentImageId) {
          const currentIndex = library.findIndex(item => item.id === currentImageId);
          if (currentIndex !== -1) {
              if (direction === 'next') nextIndex = currentIndex + 1;
              else nextIndex = currentIndex - 1;
          }
      }
      if (nextIndex < 0) nextIndex = library.length - 1;
      if (nextIndex >= library.length) nextIndex = 0;

      const item = library[nextIndex];
      const img = new Image();
      img.onload = () => processLoadedImage(img, item.prompt, item.duration, true, item.id);
      img.src = item.fullImage;
  }, [library, currentImageId]);


  // --- Canvas Interactions ---
  // ... (No changes to canvas logic)
  const getMousePos = (e: { clientX: number; clientY: number }) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
      };
  };

  const toImageCoords = (screenX: number, screenY: number) => {
      return {
          x: (screenX - offset.x) / scale,
          y: (screenY - offset.y) / scale
      };
  };

  const handleWheel = (e: React.WheelEvent) => {
      e.preventDefault();
      const zoomSensitivity = 0.001;
      const delta = -e.deltaY * zoomSensitivity;
      const newScale = Math.max(0.05, Math.min(10, scale * (1 + delta)));
      
      const mouse = getMousePos(e);
      const imagePos = toImageCoords(mouse.x, mouse.y);
      
      const newOffsetX = mouse.x - imagePos.x * newScale;
      const newOffsetY = mouse.y - imagePos.y * newScale;
      
      setScale(newScale);
      setOffset({ x: newOffsetX, y: newOffsetY });
  };

  const saveExtendState = () => {
      const newHistory = extendHistory.slice(0, extendHistoryIndex + 1);
      newHistory.push({ ...extendMargins });
      setExtendHistory(newHistory);
      setExtendHistoryIndex(newHistory.length - 1);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!mainImage) return;
    if (e.button === 2) return; // Right click handled by Context Menu logic
    
    // Hide context menu on click
    if (contextMenu) setContextMenu(null);

    const mouse = getMousePos(e);

    if (isCompareMode && canvasRef.current) {
        const sliderX = canvasRef.current.width * sliderPosition;
        if (Math.abs(mouse.x - sliderX) < 20) {
            setIsDraggingSlider(true);
            return;
        }
    }

    let imgPt = toImageCoords(mouse.x, mouse.y);

    // Toggle Button Hit Test for Extend Grid
    if (isExtendMode && generationMode === GenerationMode.OUTPAINT) {
        const extendedWidth = mainImage.width + extendMargins.left + extendMargins.right;
        const btnSize = 24 / scale;
        const btnPadding = 8 / scale;
        const btnX = -extendMargins.left + extendedWidth - btnSize - btnPadding;
        const btnY = -extendMargins.top + btnPadding;

        if (imgPt.x >= btnX && imgPt.x <= btnX + btnSize &&
            imgPt.y >= btnY && imgPt.y <= btnY + btnSize) {
            setShowExtendGrid(!showExtendGrid);
            return;
        }
    }
    
    // Check if middle mouse is clicked (button 1)
    if (isExtendMode && generationMode === GenerationMode.OUTPAINT && e.button !== 1) {
        // ... (Existing extend handles logic)
        const pt = imgPt;
        const handleRadius = 12 / scale; 
        saveExtendState();

        if (Math.abs(pt.x - (-extendMargins.left)) < handleRadius && Math.abs(pt.y - (-extendMargins.top)) < handleRadius) {
            setDragHandle('nw'); setLastMousePos(mouse); return;
        }
        if (Math.abs(pt.x - (mainImage.width + extendMargins.right)) < handleRadius && Math.abs(pt.y - (-extendMargins.top)) < handleRadius) {
            setDragHandle('ne'); setLastMousePos(mouse); return;
        }
        if (Math.abs(pt.x - (-extendMargins.left)) < handleRadius && Math.abs(pt.y - (mainImage.height + extendMargins.bottom)) < handleRadius) {
            setDragHandle('sw'); setLastMousePos(mouse); return;
        }
        if (Math.abs(pt.x - (mainImage.width + extendMargins.right)) < handleRadius && Math.abs(pt.y - (mainImage.height + extendMargins.bottom)) < handleRadius) {
            setDragHandle('se'); setLastMousePos(mouse); return;
        }
        if (Math.abs(pt.x - mainImage.width/2) < handleRadius * 4 && Math.abs(pt.y - (-extendMargins.top)) < handleRadius) {
            setDragHandle('n'); setLastMousePos(mouse); return;
        }
        if (Math.abs(pt.x - mainImage.width/2) < handleRadius * 4 && Math.abs(pt.y - (mainImage.height + extendMargins.bottom)) < handleRadius) {
            setDragHandle('s'); setLastMousePos(mouse); return;
        }
        if (Math.abs(pt.y - mainImage.height/2) < handleRadius * 4 && Math.abs(pt.x - (-extendMargins.left)) < handleRadius) {
            setDragHandle('w'); setLastMousePos(mouse); return;
        }
        if (Math.abs(pt.y - mainImage.height/2) < handleRadius * 4 && Math.abs(pt.x - (mainImage.width + extendMargins.right)) < handleRadius) {
            setDragHandle('e'); setLastMousePos(mouse); return;
        }

        const inBounds = pt.x >= -extendMargins.left && pt.x <= mainImage.width + extendMargins.right && 
                         pt.y >= -extendMargins.top && pt.y <= mainImage.height + extendMargins.bottom;
        
        if (inBounds) {
             setIsDraggingExtendFrame(true);
             setDragOrigin({ mouse: mouse });
             setStartExtendMargins(extendMargins);
             setLastMousePos(mouse);
             return;
        }
    }

    // Clamp coordinates for drawing tools if not extend mode
    if (mainImage) {
        if (activeTool !== ToolType.TEXT && activeTool !== ToolType.MOVE && activeTool !== ToolType.CROP) {
            imgPt.x = Math.max(0, Math.min(mainImage.width, imgPt.x));
            imgPt.y = Math.max(0, Math.min(mainImage.height, imgPt.y));
        }
    }
    
    // Middle click pan
    if (e.button === 1) { 
        setIsDraggingCanvas(true);
        setLastMousePos(mouse);
        return;
    }

    // --- TOOL LOGIC SEPARATION ---

    // 1. Drawing Tools: Check for selection hit before starting new drawing
    // Specifically for TEXT tool as requested
    if (activeTool === ToolType.TEXT) {
         // Check if clicking existing box first
         const hitBox = textBoxes.find(b => imgPt.x >= b.x && imgPt.x <= b.x + b.width && imgPt.y >= b.y && imgPt.y <= b.y + b.height);
         if (hitBox) {
             // Treat as Move/Select action for Text Box in Text Tool
             const isMultiSelect = e.ctrlKey || e.metaKey;
             let newSelectedTextBoxIds = new Set(selectedTextBoxIds);

             if (isMultiSelect) {
                if (newSelectedTextBoxIds.has(hitBox.id)) newSelectedTextBoxIds.delete(hitBox.id);
                else newSelectedTextBoxIds.add(hitBox.id);
             } else {
                 if (!newSelectedTextBoxIds.has(hitBox.id)) {
                     newSelectedTextBoxIds = new Set([hitBox.id]);
                     setSelectedPathIds(new Set());
                 }
             }

             setSelectedTextBoxIds(newSelectedTextBoxIds);

             // ALT DRAG DUPLICATION LOGIC
             if (e.altKey) {
                 const newOrderBase = getNextOrder();
                 const newClones: TextBox[] = [];
                 const newSelectedIds = new Set<string>();
                 const startPos: { id: string, type: 'path'|'text', x: number, y: number }[] = [];

                 textBoxes.forEach(b => {
                     if (newSelectedTextBoxIds.has(b.id)) {
                         const clone = { ...b, id: crypto.randomUUID(), order: newOrderBase + Math.random() }; // Ensure strict order diff
                         newClones.push(clone);
                         newSelectedIds.add(clone.id);
                         startPos.push({ id: clone.id, type: 'text', x: clone.x, y: clone.y });
                     }
                 });

                 // Add clones
                 setTextBoxes(prev => [...prev, ...newClones]);
                 // Select Clones
                 setSelectedTextBoxIds(newSelectedIds);
                 
                 setIsMovingSelection(true);
                 setDragOrigin({ mouse: mouse });
                 setLastMousePos(mouse);
                 setDragStartPositions(startPos);
                 return;
             }

             setIsMovingSelection(true);
             setDragOrigin({ mouse: mouse });
             setLastMousePos(mouse);
             
             const startPos: { id: string, type: 'path'|'text', x: number, y: number, points?: Point[] }[] = [];
             textBoxes.forEach(b => {
                 if (newSelectedTextBoxIds.has(b.id)) startPos.push({ id: b.id, type: 'text', x: b.x, y: b.y });
             });
             setDragStartPositions(startPos);
             return;
         }
    }

    // Check for Text Box Resize Handles (Allow in MOVE or TEXT tool if single text selected)
    if ((activeTool === ToolType.MOVE || activeTool === ToolType.TEXT) && selectedTextBoxIds.size === 1) {
        // ... (Existing resize handle logic)
        const activeId = Array.from(selectedTextBoxIds)[0];
        const box = textBoxes.find(b => b.id === activeId);
        if (box) {
            const handleSize = 10 / scale; 
            const handles = [
                { type: 'nw', x: box.x, y: box.y },
                { type: 'ne', x: box.x + box.width, y: box.y },
                { type: 'sw', x: box.x, y: box.y + box.height },
                { type: 'se', x: box.x + box.width, y: box.y + box.height },
                { type: 'n', x: box.x + box.width/2, y: box.y },
                { type: 's', x: box.x + box.width/2, y: box.y + box.height },
                { type: 'w', x: box.x, y: box.y + box.height/2 },
                { type: 'e', x: box.x + box.width, y: box.y + box.height/2 },
            ];
            for (const h of handles) {
                if (Math.abs(imgPt.x - h.x) < handleSize && Math.abs(imgPt.y - h.y) < handleSize) {
                    setResizingTextBoxHandle(h.type);
                    setLastMousePos(mouse);
                    return;
                }
            }
        }
    }

    if (activeTool === ToolType.RECTANGLE || activeTool === ToolType.ELLIPSE || activeTool === ToolType.TEXT) {
        setPolygonRedoStack([]);
        setIsDrawing(true);
        drawingStartRef.current = imgPt;
        setSelection(prev => ({ ...prev, path: [imgPt, imgPt, imgPt, imgPt] }));
        if (activeTool === ToolType.TEXT && (e.ctrlKey || e.metaKey)) {
             setIsDrawing(false); // Cancel text drawing
             setMarqueeStart(imgPt);
             setMarqueeCurrent(imgPt);
             return;
        }

        setSelectedTextBoxIds(new Set());
        setSelectedPathIds(new Set());
        return;
    } 
    
    if (activeTool === ToolType.POLYGON) {
        setPolygonRedoStack([]);
        if (e.shiftKey && selection.path.length > 0) {
            const lastPt = selection.path[selection.path.length - 1];
            const dx = Math.abs(imgPt.x - lastPt.x);
            const dy = Math.abs(imgPt.y - lastPt.y);
            if (dx > dy) imgPt = { x: imgPt.x, y: lastPt.y };
            else imgPt = { x: lastPt.x, y: imgPt.y };
        }
        setSelection(prev => ({ ...prev, path: [...prev.path, imgPt] }));
        return;
    }

    // 2. Move Tool: Selection & Manipulation Logic
    if (activeTool === ToolType.MOVE) {
        
        // 1. Check for Path Vertex Editing (Polygons/Rectangles)
        if (selectedPathIds.size === 1) {
            const pathId = Array.from(selectedPathIds)[0];
            const path = selection.completedPaths.find(p => p.id === pathId);
            if (path && (path.shape !== 'ellipse')) { // Ellipse uses bbox, others use vertices
                const handleSize = 8 / scale;
                for (let i = 0; i < path.points.length; i++) {
                    const p = path.points[i];
                    if (Math.abs(imgPt.x - p.x) < handleSize && Math.abs(imgPt.y - p.y) < handleSize) {
                        setDraggedPointIndex({ pathId, index: i, initialX: p.x, initialY: p.y });
                        setLastMousePos(mouse);
                        return;
                    }
                }
            }
            // 1b. Check for Ellipse Bounding Box Handles
            if (path && path.shape === 'ellipse') {
                 // ... (Existing ellipse resizing logic)
                 const xs = path.points.map(p => p.x);
                 const ys = path.points.map(p => p.y);
                 const minX = Math.min(...xs); const maxX = Math.max(...xs);
                 const minY = Math.min(...ys); const maxY = Math.max(...ys);
                 const w = maxX - minX; const h = maxY - minY;
                 const handleSize = 8 / scale;
                 
                 const handles: { type: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w', x: number, y: number }[] = [
                    { type: 'nw', x: minX, y: minY }, { type: 'ne', x: maxX, y: minY },
                    { type: 'sw', x: minX, y: maxY }, { type: 'se', x: maxX, y: maxY },
                    { type: 'n', x: minX + w/2, y: minY }, { type: 's', x: minX + w/2, y: maxY },
                    { type: 'w', x: minX, y: minY + h/2 }, { type: 'e', x: maxX, y: minY + h/2 }
                 ];

                 for (const hand of handles) {
                     if (Math.abs(imgPt.x - hand.x) < handleSize && Math.abs(imgPt.y - hand.y) < handleSize) {
                         setResizingPathHandle({ pathId, type: hand.type });
                         setLastMousePos(mouse);
                         setDragStartPositions([{ id: pathId, type: 'path', x: minX, y: minY, points: [...path.points] }]); 
                         return;
                     }
                 }
            }
        }

        // Hit Testing - Prioritize Top-Most items (Text Boxes -> Paths)
        const allItems = [
            ...textBoxes.map(t => ({ type: 'text' as const, data: t, order: t.order || 0, id: t.id })),
            ...selection.completedPaths.map(p => ({ type: 'path' as const, data: p, order: p.order || 0, id: p.id || 'unknown' }))
        ].sort((a, b) => b.order - a.order);

        let hitItem = null;
        for (const item of allItems) {
            if (item.type === 'text') {
                 const box = item.data as TextBox;
                 if (imgPt.x >= box.x && imgPt.x <= box.x + box.width && imgPt.y >= box.y && imgPt.y <= box.y + box.height) {
                     hitItem = item;
                     break;
                 }
            } else {
                 const path = item.data as PathObject;
                 if (isPointInPolygon(imgPt, path.points)) {
                     hitItem = item;
                     break;
                 }
            }
        }

        if (hitItem) {
            // Logic for Multi-Select (Ctrl/Meta)
            const isMultiSelect = e.ctrlKey || e.metaKey;
            
            // Temporary sets for this action
            let newSelectedTextIds = new Set(selectedTextBoxIds);
            let newSelectedPathIds = new Set(selectedPathIds);

            if (hitItem.type === 'text') {
                if (isMultiSelect) {
                    if (newSelectedTextIds.has(hitItem!.id)) newSelectedTextIds.delete(hitItem!.id);
                    else newSelectedTextIds.add(hitItem!.id);
                } else {
                    if (!newSelectedTextIds.has(hitItem.id)) {
                        newSelectedTextIds = new Set([hitItem.id]);
                        newSelectedPathIds = new Set();
                    }
                }
                setIsEditingText(false);
            } else {
                 if (isMultiSelect) {
                    if (newSelectedPathIds.has(hitItem!.id)) newSelectedPathIds.delete(hitItem!.id);
                    else newSelectedPathIds.add(hitItem!.id);
                } else {
                     if (!newSelectedPathIds.has(hitItem.id)) {
                        newSelectedPathIds = new Set([hitItem.id]);
                        newSelectedTextIds = new Set();
                     }
                }
            }

            // Apply Selection State (needed for drag start calculation)
            setSelectedTextBoxIds(newSelectedTextIds);
            setSelectedPathIds(newSelectedPathIds);

            // ALT KEY DUPLICATION LOGIC
            if (e.altKey) {
                const newOrderBase = getNextOrder();
                const newTextBoxes: TextBox[] = [];
                const newPaths: PathObject[] = [];
                const nextSelectedTextIds = new Set<string>();
                const nextSelectedPathIds = new Set<string>();
                const startPos: { id: string, type: 'path'|'text', x: number, y: number, points?: Point[] }[] = [];

                // Duplicate Selected Text Boxes
                textBoxes.forEach(b => {
                    if (newSelectedTextIds.has(b.id)) {
                        const clone = { ...b, id: crypto.randomUUID(), order: newOrderBase + Math.random() };
                        newTextBoxes.push(clone);
                        nextSelectedTextIds.add(clone.id);
                        startPos.push({ id: clone.id, type: 'text', x: clone.x, y: clone.y });
                    }
                });

                // Duplicate Selected Paths
                selection.completedPaths.forEach(p => {
                    if (newSelectedPathIds.has(p.id)) {
                        const clone = { ...p, id: crypto.randomUUID(), order: newOrderBase + Math.random() };
                        newPaths.push(clone);
                        nextSelectedPathIds.add(clone.id);
                        startPos.push({ id: clone.id, type: 'path', x: 0, y: 0, points: [...clone.points] });
                    }
                });

                // Update State with clones
                if (newTextBoxes.length > 0) setTextBoxes(prev => [...prev, ...newTextBoxes]);
                if (newPaths.length > 0) setSelection(prev => ({ ...prev, completedPaths: [...prev.completedPaths, ...newPaths] }));

                // Switch selection to Clones
                setSelectedTextBoxIds(nextSelectedTextIds);
                setSelectedPathIds(nextSelectedPathIds);
                
                // Initialize Drag on Clones
                setIsMovingSelection(true);
                setDragOrigin({ mouse: mouse });
                setLastMousePos(mouse);
                setDragStartPositions(startPos);
                return;
            }

            // Normal Drag Logic
            setIsMovingSelection(true);
            setDragOrigin({ mouse: mouse });
            setLastMousePos(mouse);
            
            // Store initial positions of ALL selected items for precise delta movement
            const startPos: { id: string, type: 'path'|'text', x: number, y: number, points?: Point[] }[] = [];
            
            // Construct effective sets based on the update logic above
            // Since setState is async, we use the local vars computed
            textBoxes.forEach(b => {
                if (newSelectedTextIds.has(b.id)) startPos.push({ id: b.id, type: 'text', x: b.x, y: b.y });
            });
            selection.completedPaths.forEach(p => {
                if (newSelectedPathIds.has(p.id)) startPos.push({ id: p.id, type: 'path', x: 0, y: 0, points: [...p.points] });
            });
            setDragStartPositions(startPos);

        } else {
            // Clicked on empty space
            if (!(e.ctrlKey || e.metaKey)) {
                setSelectedTextBoxIds(new Set());
                setSelectedPathIds(new Set());
            }
            // Start Marquee Selection
            setMarqueeStart(imgPt);
            setMarqueeCurrent(imgPt);
        }
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault(); // Always prevent default to block browser menu
    if (!mainImage) return;

    const mouse = getMousePos(e);
    let imgPt = toImageCoords(mouse.x, mouse.y);

    const allItems = [
        ...textBoxes.map(t => ({ type: 'text' as const, data: t, order: t.order || 0, id: t.id })),
        ...selection.completedPaths.map(p => ({ type: 'path' as const, data: p, order: p.order || 0, id: p.id || 'unknown' }))
    ].sort((a, b) => b.order - a.order);

    for (const item of allItems) {
        if (item.type === 'text') {
             const box = item.data as TextBox;
             if (imgPt.x >= box.x && imgPt.x <= box.x + box.width && imgPt.y >= box.y && imgPt.y <= box.y + box.height) {
                 e.preventDefault(); 
                 setContextMenu({ visible: true, x: e.clientX, y: e.clientY, type: 'text', id: box.id });
                 return;
             }
        } else {
             const path = item.data as PathObject;
             if (isPointInPolygon(imgPt, path.points)) {
                 e.preventDefault(); 
                 setContextMenu({ visible: true, x: e.clientX, y: e.clientY, type: 'path', id: path.id || 'unknown' });
                 return;
             }
        }
    }
    // No object hit, show background menu
    setContextMenu({ visible: true, x: e.clientX, y: e.clientY, type: 'background', id: 'bg' });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
      // ... (Existing implementation for handleMouseMove)
      const mouse = getMousePos(e);
      let imgPt = toImageCoords(mouse.x, mouse.y);
      if (mainImage && activeTool !== ToolType.TEXT && activeTool !== ToolType.CROP) {
        if (isDrawing || draggedPointIndex || resizingPathHandle) {
             // ...
        }
      }

      if (isDraggingSlider && canvasRef.current) {
          const newPos = Math.max(0, Math.min(1, mouse.x / canvasRef.current.width));
          setSliderPosition(newPos);
          return;
      }

      if (draggedPointIndex) {
          setSelection(prev => ({
              ...prev,
              completedPaths: prev.completedPaths.map(p => {
                  if (p.id === draggedPointIndex.pathId) {
                      const newPoints = [...p.points];
                      
                      let targetX = imgPt.x;
                      let targetY = imgPt.y;

                      // Shift Constraint Logic
                      if (e.shiftKey && draggedPointIndex.initialX !== undefined && draggedPointIndex.initialY !== undefined) {
                          const dx = Math.abs(targetX - draggedPointIndex.initialX);
                          const dy = Math.abs(targetY - draggedPointIndex.initialY);
                          
                          if (dx > dy) {
                              targetY = draggedPointIndex.initialY; // Lock Y, move X
                          } else {
                              targetX = draggedPointIndex.initialX; // Lock X, move Y
                          }
                      }

                      newPoints[draggedPointIndex.index] = { x: targetX, y: targetY };
                      return { ...p, points: newPoints };
                  }
                  return p;
              })
          }));
          return;
      }

      if (resizingPathHandle) {
          // ... (Existing resizingPathHandle logic)
          const { pathId, type } = resizingPathHandle;
          const initialSnapshot = dragStartPositions.find(s => s.id === pathId);
          if (initialSnapshot && initialSnapshot.points) {
               const xs = initialSnapshot.points.map(p => p.x);
               const ys = initialSnapshot.points.map(p => p.y);
               const minX = Math.min(...xs); const maxX = Math.max(...xs);
               const minY = Math.min(...ys); const maxY = Math.max(...ys);
               const oldW = maxX - minX; const oldH = maxY - minY;
               const ratio = oldW / oldH;
               const oldCx = minX + oldW / 2;
               const oldCy = minY + oldH / 2;

               let nMinX = minX, nMaxX = maxX, nMinY = minY, nMaxY = maxY;

               if (e.ctrlKey) {
                   const dx = Math.abs(imgPt.x - oldCx);
                   const dy = Math.abs(imgPt.y - oldCy);
                   if (type.includes('w')) nMinX = oldCx - dx;
                   if (type.includes('e')) nMaxX = oldCx + dx;
                   if (type.includes('n')) nMinY = oldCy - dy;
                   if (type.includes('s')) nMaxY = oldCy + dy;
                   if (type.includes('w')) nMaxX = oldCx + dx;
                   if (type.includes('e')) nMinX = oldCx - dx;
                   if (type.includes('n')) nMaxY = oldCy + dy;
                   if (type.includes('s')) nMinY = oldCy - dy;
               } else {
                   if (type.includes('w')) nMinX = imgPt.x;
                   if (type.includes('e')) nMaxX = imgPt.x;
                   if (type.includes('n')) nMinY = imgPt.y;
                   if (type.includes('s')) nMaxY = imgPt.y;
               }

               if (e.shiftKey) {
                   const newW = nMaxX - nMinX;
                   const newH = nMaxY - nMinY;
                   if (e.ctrlKey) {
                       if (type.length === 2) { 
                           if (newW / ratio > newH) { const h2 = (newW / ratio) / 2; nMinY = oldCy - h2; nMaxY = oldCy + h2; } 
                           else { const w2 = (newH * ratio) / 2; nMinX = oldCx - w2; nMaxX = oldCx + w2; }
                       } else { 
                            if (type === 'n' || type === 's') { const w2 = (newH * ratio) / 2; nMinX = oldCx - w2; nMaxX = oldCx + w2; } 
                            else { const h2 = (newW / ratio) / 2; nMinY = oldCy - h2; nMaxY = oldCy + h2; }
                       }
                   } else {
                       if (type.length === 2) { 
                            if (newW / ratio > newH) { if (type.includes('n')) nMinY = nMaxY - (newW / ratio); else nMaxY = nMinY + (newW / ratio); } 
                            else { if (type.includes('w')) nMinX = nMaxX - (newH * ratio); else nMaxX = nMinX + (newH * ratio); }
                       } else { 
                            if (type === 'n' || type === 's') { const reqW = newH * ratio; const centerX = (nMinX + nMaxX) / 2; nMinX = centerX - reqW/2; nMaxX = centerX + reqW/2; } 
                            else { const reqH = newW / ratio; const centerY = (nMinY + nMaxY) / 2; nMinY = centerY - reqH/2; nMaxY = centerY + reqH/2; }
                       }
                   }
               }
               
               const newW = nMaxX - nMinX;
               const newH = nMaxY - nMinY;
               const scaleX = newW / (oldW || 1);
               const scaleY = newH / (oldH || 1);

               setSelection(prev => ({
                  ...prev,
                  completedPaths: prev.completedPaths.map(p => {
                      if (p.id === pathId) {
                          return {
                              ...p,
                              points: initialSnapshot.points!.map(pt => ({
                                  x: nMinX + (pt.x - minX) * scaleX,
                                  y: nMinY + (pt.y - minY) * scaleY
                              }))
                          };
                      }
                      return p;
                  })
               }));
          }
          return;
      }

      if (dragHandle && mainImage) {
          // ... (Existing extend frame resize logic)
          let dy = (mouse.y - lastMousePos.y) / scale;
          let dx = (mouse.x - lastMousePos.x) / scale;
          const isSymmetric = e.ctrlKey;
          
          let newMargins = { ...extendMargins };
          
          const applyTop = () => { newMargins.top = Math.max(0, newMargins.top - dy); if(isSymmetric) newMargins.bottom = Math.max(0, newMargins.bottom - dy); };
          const applyBottom = () => { newMargins.bottom = Math.max(0, newMargins.bottom + dy); if(isSymmetric) newMargins.top = Math.max(0, newMargins.top + dy); };
          const applyLeft = () => { newMargins.left = Math.max(0, newMargins.left - dx); if(isSymmetric) newMargins.right = Math.max(0, newMargins.right - dx); };
          const applyRight = () => { newMargins.right = Math.max(0, newMargins.right + dx); if(isSymmetric) newMargins.left = Math.max(0, newMargins.left + dx); };

          if (isSymmetric && dragHandle.length === 2) {
              if (dragHandle === 'ne') { applyTop(); applyRight(); }
              else if (dragHandle === 'nw') { applyTop(); applyLeft(); }
              else if (dragHandle === 'se') { applyBottom(); applyRight(); }
              else if (dragHandle === 'sw') { applyBottom(); applyLeft(); }
          } else {
              if (dragHandle.includes('n')) applyTop();
              if (dragHandle.includes('s')) applyBottom();
              if (dragHandle.includes('w')) applyLeft();
              if (dragHandle.includes('e')) applyRight();
          }

          const edgeSnapThreshold = 8 / scale;
          if (newMargins.top < edgeSnapThreshold) newMargins.top = 0;
          if (newMargins.bottom < edgeSnapThreshold) newMargins.bottom = 0;
          if (newMargins.left < edgeSnapThreshold) newMargins.left = 0;
          if (newMargins.right < edgeSnapThreshold) newMargins.right = 0;

          setActiveSnap(null); 
          const currentW = mainImage.width + newMargins.left + newMargins.right;
          const currentH = mainImage.height + newMargins.top + newMargins.bottom;
          const ratios = [{ r: 1, label: '1:1' }, { r: 16/9, label: '16:9' }, { r: 9/16, label: '9:16' }, { r: 4/3, label: '4:3' }, { r: 3/4, label: '3:4' }, { r: 5/4, label: '5:4' }, { r: 4/5, label: '4:5' }];
          const snapThreshold = 10 / scale; 
          let snapped = false;

          if (dragHandle.length === 2 && !snapped) {
               for (const rt of ratios) {
                   const targetH = currentW / rt.r;
                   if (Math.abs(targetH - currentH) < snapThreshold) {
                       const diff = targetH - currentH;
                       if (isSymmetric) { newMargins.top += diff/2; newMargins.bottom += diff/2; } 
                       else { if (dragHandle.includes('n')) newMargins.top += diff; else newMargins.bottom += diff; }
                       setActiveSnap(rt.label); snapped = true; break;
                   }
                   const targetW = currentH * rt.r;
                   if (Math.abs(targetW - currentW) < snapThreshold) {
                       const diff = targetW - currentW;
                       if (isSymmetric) { newMargins.left += diff/2; newMargins.right += diff/2; } 
                       else { if (dragHandle.includes('w')) newMargins.left += diff; else newMargins.right += diff; }
                       setActiveSnap(rt.label); snapped = true; break;
                   }
               }
          }

          if ((dragHandle === 'w' || dragHandle === 'e') && !snapped) {
               for (const rt of ratios) {
                   const targetW = currentH * rt.r;
                   if (Math.abs(targetW - currentW) < snapThreshold) {
                       const diff = targetW - currentW;
                       if (dragHandle === 'w' && newMargins.left > 0) newMargins.left += diff;
                       else if (dragHandle === 'e' && newMargins.right > 0) newMargins.right += diff;
                       if(isSymmetric) { if (dragHandle === 'w') newMargins.right += diff; else newMargins.left += diff; }
                       setActiveSnap(rt.label); snapped = true; break;
                   }
               }
          }
          
          if ((dragHandle === 'n' || dragHandle === 's') && !snapped) {
               for (const rt of ratios) {
                   const targetH = currentW / rt.r;
                   if (Math.abs(targetH - currentH) < snapThreshold) {
                       const diff = targetH - currentH;
                       if (dragHandle === 'n' && newMargins.top > 0) newMargins.top += diff;
                       else if (dragHandle === 's' && newMargins.bottom > 0) newMargins.bottom += diff;
                       if(isSymmetric) { if (dragHandle === 'n') newMargins.bottom += diff; else newMargins.top += diff; }
                       setActiveSnap(rt.label); snapped = true; break;
                   }
               }
          }
          
          setExtendMargins(newMargins);
          setLastMousePos(mouse);
          return;
      }

      if (isDraggingExtendFrame && mainImage && dragOrigin && startExtendMargins) {
          // ... (Existing extend frame move logic)
          let dx = (mouse.x - dragOrigin.mouse.x) / scale;
          let dy = (mouse.y - dragOrigin.mouse.y) / scale;
          
          if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }

          let newMargins = { ...startExtendMargins };
          let effectiveDx = dx; let effectiveDy = dy;
          if (effectiveDx > 0) effectiveDx = Math.min(effectiveDx, startExtendMargins.left); else effectiveDx = Math.max(effectiveDx, -startExtendMargins.right);
          if (effectiveDy > 0) effectiveDy = Math.min(effectiveDy, startExtendMargins.top); else effectiveDy = Math.max(effectiveDy, -startExtendMargins.bottom);

          newMargins.left = startExtendMargins.left - effectiveDx; newMargins.right = startExtendMargins.right + effectiveDx;
          newMargins.top = startExtendMargins.top - effectiveDy; newMargins.bottom = startExtendMargins.bottom + effectiveDy;
          setExtendMargins(newMargins);
          return;
      }

      if (isDraggingCanvas) {
          const dx = mouse.x - lastMousePos.x;
          const dy = mouse.y - lastMousePos.y;
          setOffset(prev => ({ x: prev.x + dx, y: prev.y + dy }));
          setLastMousePos(mouse);
          return;
      }
      
      // Update Marquee Selection
      if (marqueeStart && (activeTool === ToolType.MOVE || activeTool === ToolType.TEXT)) {
          // const imgPt = toImageCoords(mouse.x, mouse.y); // Already calculated above
          setMarqueeCurrent(imgPt);
          return;
      }
      
      // Moving Selected Items (Multi-select supported)
      if (isMovingSelection && dragOrigin) {
          const dx = (mouse.x - dragOrigin.mouse.x) / scale;
          const dy = (mouse.y - dragOrigin.mouse.y) / scale;

          // Move Text Boxes
          setTextBoxes(prev => prev.map(box => {
              if (selectedTextBoxIds.has(box.id)) {
                  const start = dragStartPositions.find(p => p.id === box.id && p.type === 'text');
                  if (start) return { ...box, x: start.x + dx, y: start.y + dy };
              }
              return box;
          }));

          // Move Paths
          setSelection(prev => ({
              ...prev,
              completedPaths: prev.completedPaths.map(path => {
                  if (selectedPathIds.has(path.id)) {
                      const start = dragStartPositions.find(p => p.id === path.id && p.type === 'path');
                      if (start && start.points) {
                          return { ...path, points: start.points.map(pt => ({ x: pt.x + dx, y: pt.y + dy })) };
                      }
                  }
                  return path;
              })
          }));
          return;
      } 

      if (resizingTextBoxHandle && selectedTextBoxIds.size === 1) {
          // ... (Existing text box resize logic)
          const activeId = Array.from(selectedTextBoxIds)[0];
          const dx = (mouse.x - lastMousePos.x) / scale;
          const dy = (mouse.y - lastMousePos.y) / scale;
          setTextBoxes(prev => prev.map(box => {
              if (box.id === activeId) {
                  let { x, y, width, height, fontSize, text, isBold, isItalic } = box;
                  const minSize = 20;
                  
                  // Calculate new dimensions
                  let newWidth = width;
                  let newHeight = height;
                  let newX = x;
                  let newY = y;

                  if (resizingTextBoxHandle.includes('e')) {
                      newWidth = Math.max(minSize, width + dx);
                  } else if (resizingTextBoxHandle.includes('w')) {
                      const proposedWidth = width - dx;
                      newWidth = Math.max(minSize, proposedWidth);
                      newX = x + (width - newWidth);
                  }
                  
                  if (resizingTextBoxHandle.includes('s')) {
                      newHeight = Math.max(minSize, height + dy);
                  } else if (resizingTextBoxHandle.includes('n')) {
                      const proposedHeight = height - dy;
                      newHeight = Math.max(minSize, proposedHeight);
                      newY = y + (height - newHeight);
                  }

                  const ctx = canvasRef.current?.getContext('2d');
                  if (ctx) {
                      let fits = doesTextFit(ctx, text, fontSize, newWidth, newHeight, !!isBold, !!isItalic);
                      if (!fits) {
                          let tempSize = fontSize;
                          while (!fits && tempSize > 5) { tempSize -= 1; fits = doesTextFit(ctx, text, tempSize, newWidth, newHeight, !!isBold, !!isItalic); }
                          fontSize = tempSize;
                      }
                  }
                  return { ...box, x: newX, y: newY, width: newWidth, height: newHeight, fontSize };
              }
              return box;
          }));
          setLastMousePos(mouse);
          return;
      }

      if (isDrawing) {
           if (activeTool === ToolType.RECTANGLE || activeTool === ToolType.ELLIPSE || activeTool === ToolType.TEXT) {
              setSelection(prev => {
                  const origin = drawingStartRef.current || prev.path[0];
                  let dx = imgPt.x - origin.x;
                  let dy = imgPt.y - origin.y;
                  
                  if (e.shiftKey) {
                      const size = Math.max(Math.abs(dx), Math.abs(dy));
                      dx = (dx >= 0 ? 1 : -1) * size;
                      dy = (dy >= 0 ? 1 : -1) * size;
                  }
                  
                  let p0, p1, p2, p3;
                  if (e.ctrlKey) {
                      p0 = { x: origin.x - dx, y: origin.y - dy };
                      p1 = { x: origin.x + dx, y: origin.y - dy };
                      p2 = { x: origin.x + dx, y: origin.y + dy };
                      p3 = { x: origin.x - dx, y: origin.y + dy };
                  } else {
                      p0 = { x: origin.x, y: origin.y };
                      p1 = { x: origin.x + dx, y: origin.y };
                      p2 = { x: origin.x + dx, y: origin.y + dy };
                      p3 = { x: origin.x, y: origin.y + dy };
                  }

                  return {
                      ...prev,
                      path: [p0, p1, p2, p3]
                  };
              });
          }
      }
  };

  const updateHistory = (newSelection: SelectionState) => {
      const newHistory = selectionHistory.slice(0, historyIndex + 1);
      newHistory.push(newSelection);
      setSelectionHistory(newHistory);
      setHistoryIndex(newHistory.length - 1);
  };

  const handleMouseUp = (e: React.MouseEvent) => {
      if (isDraggingSlider) { setIsDraggingSlider(false); return; }
      if (dragHandle || isDraggingExtendFrame) {
          // ... (Existing extend end logic)
          const currentHistory = extendHistory.slice(0, extendHistoryIndex + 1);
          const last = currentHistory[currentHistory.length - 1];
          if (last.top !== extendMargins.top || last.bottom !== extendMargins.bottom || last.left !== extendMargins.left || last.right !== extendMargins.right) {
              currentHistory.push({ ...extendMargins });
              setExtendHistory(currentHistory);
              setExtendHistoryIndex(currentHistory.length - 1);
          }
          setDragHandle(null);
          setIsDraggingExtendFrame(false);
          setStartExtendMargins(null);
          setDragOrigin(null);
          setActiveSnap(null);
          return;
      }
      if (isDraggingCanvas) { setIsDraggingCanvas(false); return; }
      if (draggedPointIndex) { setDraggedPointIndex(null); updateHistory(selection); return; }
      if (resizingPathHandle) { setResizingPathHandle(null); setDragStartPositions([]); updateHistory(selection); return; }

      // Finish Marquee Selection
      if (marqueeStart && marqueeCurrent && (activeTool === ToolType.MOVE || activeTool === ToolType.TEXT)) {
          // ... (Existing marquee end logic)
          const x = Math.min(marqueeStart.x, marqueeCurrent.x);
          const y = Math.min(marqueeStart.y, marqueeCurrent.y);
          const w = Math.abs(marqueeCurrent.x - marqueeStart.x);
          const h = Math.abs(marqueeCurrent.y - marqueeStart.y);

          // Select Paths in Box
          const hitPaths = selection.completedPaths.filter(p => {
              const px = p.points.map(pt => pt.x);
              const py = p.points.map(pt => pt.y);
              const minX = Math.min(...px); const maxX = Math.max(...px);
              const minY = Math.min(...py); const maxY = Math.max(...py);
              return minX >= x && maxX <= x + w && minY >= y && maxY <= y + h;
          });

          // Select Text Boxes in Box
          const hitTexts = textBoxes.filter(b => b.x >= x && b.x + b.width <= x + w && b.y >= y && b.y + b.height <= y + h);

          // If Ctrl Held -> Add to existing, else Replace
          const isMultiSelect = e.ctrlKey || e.metaKey;
          const newPathIds = isMultiSelect ? new Set(selectedPathIds) : new Set<string>();
          const newTextIds = isMultiSelect ? new Set(selectedTextBoxIds) : new Set<string>();
          
          hitPaths.forEach(p => newPathIds.add(p.id));
          hitTexts.forEach(b => newTextIds.add(b.id));

          setSelectedPathIds(newPathIds);
          setSelectedTextBoxIds(newTextIds);
          setMarqueeStart(null);
          setMarqueeCurrent(null);
          return;
      }
      setMarqueeStart(null);
      setMarqueeCurrent(null);

      if (isMovingSelection || resizingTextBoxHandle) {
          setIsMovingSelection(false);
          setResizingTextBoxHandle(null);
          setDragOrigin(null);
          setDragStartPositions([]);
          if (selectedPathIds.size > 0) updateHistory(selection);
          return;
      }

      if (isDrawing) {
          setIsDrawing(false);
          drawingStartRef.current = null;
          
          // Determine operation type (add/subtract) based on Alt key
          const opType: 'add' | 'subtract' = e.altKey ? 'subtract' : 'add';

          if (activeTool === ToolType.RECTANGLE) {
              const newSelection = { 
                  ...selection, 
                  path: [], 
                  completedPaths: [...selection.completedPaths, { 
                      points: selection.path, 
                      type: opType,
                      shape: 'rectangle' as const,
                      id: crypto.randomUUID(),
                      order: getNextOrder()
                  }] 
              };
              setSelection(newSelection);
              updateHistory(newSelection);
          } else if (activeTool === ToolType.TEXT) {
              const p0 = selection.path[0];
              const p2 = selection.path[2];
              const x = Math.min(p0.x, p2.x);
              const y = Math.min(p0.y, p2.y);
              const width = Math.abs(p2.x - p0.x);
              const height = Math.abs(p2.y - p0.y);
              if (width > 10 && height > 10) {
                  // Give Text Boxes a slightly higher order so they appear on top by default
                  const newBox: TextBox = {
                      id: crypto.randomUUID(), x, y, width, height, text: "Double-click to edit", fontSize: 30, textColor: "#000000", backgroundColor: "#ffffff", backgroundOpacity: 50, align: 'center', verticalAlign: 'middle', isBold: false, isItalic: false, isUnderline: false,
                      order: getNextOrder() + 10 // Offset text boxes slightly
                  };
                  setTextBoxes(prev => [...prev, newBox]);
                  setSelectedTextBoxIds(new Set([newBox.id])); // Select new text box
                  setSelection(prev => ({ ...prev, path: [] }));
              } else {
                  setSelection(prev => ({ ...prev, path: [] }));
              }
          } else if (activeTool === ToolType.ELLIPSE) {
              const start = selection.path[0];
              const end = selection.path[2];
              const cx = (start.x + end.x) / 2;
              const cy = (start.y + end.y) / 2;
              const rx = Math.abs(end.x - start.x) / 2;
              const ry = Math.abs(end.y - start.y) / 2;
              if (rx < 1 || ry < 1) { setSelection(prev => ({...prev, path: []})); return; }
              const points: Point[] = [];
              const steps = 72; 
              for (let i = 0; i < steps; i++) {
                  const theta = (i / steps) * 2 * Math.PI;
                  points.push({ x: cx + rx * Math.cos(theta), y: cy + ry * Math.sin(theta) });
              }
              const newSelection = { 
                  ...selection, 
                  path: [], 
                  completedPaths: [...selection.completedPaths, { 
                      points: points, 
                      type: opType,
                      shape: 'ellipse' as const,
                      id: crypto.randomUUID(),
                      order: getNextOrder()
                  }] 
              };
              setSelection(newSelection);
              updateHistory(newSelection);
          }
      }
  };
  
  const handleDoubleClick = (e: React.MouseEvent) => {
      const mouse = getMousePos(e);
      let imgPt = toImageCoords(mouse.x, mouse.y);
      // Check for double click on text boxes (sort by order to check top-most first)
      const sortedBoxes = [...textBoxes].sort((a,b) => b.order - a.order);
      for (const box of sortedBoxes) {
          if (imgPt.x >= box.x && imgPt.x <= box.x + box.width && imgPt.y >= box.y && imgPt.y <= box.y + box.height) {
              e.stopPropagation();
              // When editing text, clear other selections and select ONLY this one
              setSelectedTextBoxIds(new Set([box.id]));
              setSelectedPathIds(new Set());
              setIsEditingText(true);
              return;
          }
      }
      if (activeTool === ToolType.POLYGON) {
          // Determine operation type (add/subtract) based on Alt key
          const opType: 'add' | 'subtract' = e.altKey ? 'subtract' : 'add';

          const newSelection = { 
              ...selection, 
              path: [], 
              completedPaths: [...selection.completedPaths, { 
                  points: selection.path, 
                  type: opType,
                  shape: 'polygon' as const,
                  id: crypto.randomUUID(),
                  order: getNextOrder()
              }] 
          };
          setSelection(newSelection);
          updateHistory(newSelection);
      }
  };

  useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
          // ... (Existing keydown handler)
          const activeEl = document.activeElement as HTMLElement;
          const activeTag = activeEl?.tagName.toLowerCase();
          const inputType = (activeEl as HTMLInputElement)?.type;
          const isTyping = (activeTag === 'input' && inputType !== 'range' && inputType !== 'color' && inputType !== 'file' && inputType !== 'checkbox' && inputType !== 'submit' && inputType !== 'button') || activeTag === 'textarea' || activeEl?.isContentEditable;
          
          if (e.key === 'Escape') {
              if (contextMenu) {
                  e.preventDefault();
                  setContextMenu(null);
                  return;
              }
              if (showGuideConfirmation) {
                 e.preventDefault();
                 setShowGuideConfirmation(false);
                 setPreviewGuideUrl(null);
                 return;
              }
              if (isEditingText) { e.preventDefault(); setIsEditingText(false); return; }
              // Clear Selection
              if (selectedTextBoxIds.size > 0 || selectedPathIds.size > 0) {
                  e.preventDefault();
                  setSelectedTextBoxIds(new Set());
                  setSelectedPathIds(new Set());
                  return;
              }
              // Handle Prompt Expand inside Bottom Bar manually now (if applicable)
              if (isPromptExpanded) { e.preventDefault(); setIsPromptExpanded(false); return; }
              // NEW: Exit Extend Mode on Escape
              if (isExtendMode) {
                  e.preventDefault();
                  toggleExtendMode(false);
                  return;
              }
              if (sidebarPromptExpanded) { e.preventDefault(); setSidebarPromptExpanded(false); return; }
          }

          if (isTyping) {
            // Prevent Global Undo/Redo/Delete if user is typing
            if (e.key === 'Delete' || e.key === 'Backspace' || (e.ctrlKey && (e.key === 'z' || e.key === 'y'))) {
               // Allow native browser behavior but stop propagation to app canvas
               e.stopPropagation(); 
               return; 
            }

            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && activeTag === 'textarea' && showChat) handleSendChat();
            return;
          }
          
          if (selectedTextBoxIds.size > 0 && (e.ctrlKey || e.metaKey)) {
             const key = e.key.toLowerCase();
             // Apply to all selected boxes
             selectedTextBoxIds.forEach(id => {
                const box = textBoxes.find(b => b.id === id);
                if (box) {
                    if (key === 'b') { e.preventDefault(); const newVal = !box.isBold; setTextBoxes(prev => prev.map(b => b.id === id ? {...b, isBold: newVal} : b)); checkAndResizeTextBox(id, box.text, box.fontSize, box.width, box.height, newVal, !!box.isItalic, box.x); }
                    if (key === 'i') { e.preventDefault(); const newVal = !box.isItalic; setTextBoxes(prev => prev.map(b => b.id === id ? {...b, isItalic: newVal} : b)); checkAndResizeTextBox(id, box.text, box.fontSize, box.width, box.height, !!box.isBold, newVal, box.x); }
                    if (key === 'u') { e.preventDefault(); setTextBoxes(prev => prev.map(b => b.id === id ? {...b, isUnderline: !b.isUnderline} : b)); }
                }
             });
          }

          // NEW: Copy Library Items (Ctrl+C)
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
              // Priority 1: Library Selection
              if (selectedLibraryIds.size > 0) {
                  e.preventDefault();
                  const selectedItems = library.filter(item => selectedLibraryIds.has(item.id));
                  if (selectedItems.length > 0) {
                      (async () => {
                          try {
                              if (selectedItems.length === 1) {
                                  // Single Item: Copy as proper Image Blob (image/png)
                                  const item = selectedItems[0];
                                  const res = await fetch(item.fullImage);
                                  const blob = await res.blob();
                                  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
                              } else {
                                  // Multiple Items: Copy as HTML (text/html) only to force Rich Text paste
                                  const htmlParts = selectedItems.map(i => `<img src="${i.fullImage}" alt="copied-image" style="max-width:100%; margin-bottom: 10px;" /><br/>`).join('');
                                  const fullHtml = `<!DOCTYPE html><html><body>${htmlParts}</body></html>`;
                                  const htmlBlob = new Blob([fullHtml], { type: 'text/html' });
                                  
                                  await navigator.clipboard.write([new ClipboardItem({ 
                                      'text/html': htmlBlob 
                                  })]);
                              }
                          } catch (err) {
                              console.error('Copy to clipboard failed', err);
                          }
                      })();
                  }
                  return;
              } 
              // Priority 2: Main Image (if no library selection)
              else if (mainImage && !isExtendMode && !isDrawing) {
                  e.preventDefault();
                  (async () => {
                      try {
                          const res = await fetch(mainImage.src);
                          const blob = await res.blob();
                          await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
                      } catch (err) {
                          console.error('Copy main image failed', err);
                      }
                  })();
                  return;
              }
          }

          if (e.key === 'Delete' || e.key === 'Backspace') {
              if (selectedTextBoxIds.size > 0 && !isEditingText) { 
                  e.preventDefault(); 
                  setTextBoxes(prev => prev.filter(b => !selectedTextBoxIds.has(b.id))); 
                  setSelectedTextBoxIds(new Set());
              }
              if (selectedPathIds.size > 0) {
                  e.preventDefault();
                  const newSelection = {
                      ...selection,
                      completedPaths: selection.completedPaths.filter(p => !selectedPathIds.has(p.id))
                  };
                  setSelection(newSelection);
                  updateHistory(newSelection);
                  setSelectedPathIds(new Set());
              }
          }
          if (e.key === '[') setThumbnailSize(s => Math.max(60, s - 10));
          if (e.key === ']') setThumbnailSize(s => Math.min(400, s + 10));
          if (e.key.toLowerCase() === 'v') setActiveTool(ToolType.MOVE);
          if (e.key.toLowerCase() === 'm') setActiveTool(prev => prev === ToolType.RECTANGLE ? ToolType.ELLIPSE : ToolType.RECTANGLE);
          if (e.key.toLowerCase() === 'l') setActiveTool(ToolType.POLYGON);
          if (e.key.toLowerCase() === 't') setActiveTool(ToolType.TEXT);
          // NEW: Toggle Extend Mode with C
          if (e.key.toLowerCase() === 'c') {
              toggleExtendMode(!isExtendMode);
          }

          if (e.key === 'ArrowLeft') navigateLibrary('prev');
          if (e.key === 'ArrowRight') navigateLibrary('next');

          if (e.key === 'Escape') {
             if (isDrawing || (activeTool === ToolType.POLYGON && selection.path.length > 0)) {
                 e.preventDefault();
                 setIsDrawing(false);
                 drawingStartRef.current = null;
                 if (activeTool === ToolType.POLYGON) {
                     const lastPt = selection.path[selection.path.length - 1];
                     setPolygonRedoStack(prev => [...prev, lastPt]);
                     setSelection(prev => ({ ...prev, path: prev.path.slice(0, -1) }));
                 } else setSelection(prev => ({ ...prev, path: [] }));
                 return;
             }
             if (selection.completedPaths.length > 0) {
                 // Removed behavior of removing last path on escape if nothing selected
             }
          }
          if (e.ctrlKey || e.metaKey) {
             if (e.key === 'z' && !e.shiftKey) {
                if (isExtendMode && extendHistoryIndex > 0) { e.preventDefault(); const newIndex = extendHistoryIndex - 1; setExtendHistoryIndex(newIndex); setExtendMargins(extendHistory[newIndex]); return; }
                if (activeTool === ToolType.POLYGON && selection.path.length > 0) { e.preventDefault(); const lastPt = selection.path[selection.path.length - 1]; setPolygonRedoStack(prev => [...prev, lastPt]); setSelection(prev => ({ ...prev, path: prev.path.slice(0, -1) })); return; }
                if (!isExtendMode && historyIndex > 0) { e.preventDefault(); setHistoryIndex(prev => prev - 1); setSelection(selectionHistory[historyIndex - 1]); }
             }
             if ((e.key === 'z' && e.shiftKey) || e.key === 'y') {
                 if (isExtendMode && extendHistoryIndex < extendHistory.length - 1) { e.preventDefault(); const newIndex = extendHistoryIndex + 1; setExtendHistoryIndex(newIndex); setExtendMargins(extendHistory[newIndex]); return; }
                 if (activeTool === ToolType.POLYGON && polygonRedoStack.length > 0) { e.preventDefault(); const pt = polygonRedoStack[polygonRedoStack.length - 1]; setPolygonRedoStack(prev => prev.slice(0, -1)); setSelection(prev => ({ ...prev, path: [...prev.path, pt] })); return; }
                 if (!isExtendMode && historyIndex < selectionHistory.length - 1) { e.preventDefault(); setHistoryIndex(prev => prev + 1); setSelection(selectionHistory[historyIndex + 1]); }
             }
             if (e.key === 'd') { e.preventDefault(); const empty = { path: [], completedPaths: [] }; setSelection(empty); updateHistory(empty); setPolygonRedoStack([]); setSelectedPathIds(new Set()); setSelectedTextBoxIds(new Set()); }
          }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectionHistory, historyIndex, navigateLibrary, chatInput, showChat, activeTool, selection, polygonRedoStack, isPromptExpanded, isDrawing, isExtendMode, extendHistory, extendHistoryIndex, selectedTextBoxIds, isEditingText, textBoxes, showGuideConfirmation, contextMenu, selectedPathIds, previousTool, library, selectedLibraryIds, mainImage, sidebarPromptExpanded]);

  // ... (Generation Logic remains similar)
  // [Truncated for brevity]

  const handleGenerate = async () => {
    // ... (Existing handleGenerate)
    if (!mainImage || !apiKeySet) return;
    const hasSelection = selection.completedPaths.length > 0;
    const hasTextBoxes = textBoxes.length > 0;
    const shouldShowPreview = ((hasSelection || hasTextBoxes) && !isExtendMode && (
        (generationMode === GenerationMode.INPAINT) || 
        (generationMode === GenerationMode.OUTPAINT)
    )) || (isExtendMode && generationMode === GenerationMode.OUTPAINT);

    if (shouldShowPreview) {
        if (isExtendMode && generationMode === GenerationMode.OUTPAINT) {
             const extendedW = Math.round(mainImage.width + extendMargins.left + extendMargins.right);
             const extendedH = Math.round(mainImage.height + extendMargins.top + extendMargins.bottom);
             const extCanvas = document.createElement('canvas');
             extCanvas.width = extendedW;
             extCanvas.height = extendedH;
             const eCtx = extCanvas.getContext('2d');
             if (eCtx) {
                 eCtx.fillStyle = '#FF00FF'; eCtx.fillRect(0,0, extendedW, extendedH);
                 eCtx.drawImage(mainImage, extendMargins.left, extendMargins.top);
                 eCtx.strokeStyle = 'white'; eCtx.lineWidth = 2;
                 eCtx.strokeRect(extendMargins.left, extendMargins.top, mainImage.width, mainImage.height);
                 const url = extCanvas.toDataURL('image/png');
                 setPreviewGuideUrl(url);
             }
             setGuideSettings({ strokeWidth: 0, opacity: 0, textBoxStrokeWidth: 0 }); 
        } else {
             const maxDim = Math.max(mainImage.width, mainImage.height);
             const defaultStroke = Math.round(Math.max(4, maxDim * 0.005));
             // Calculate dynamic default for text box border based on resolution
             const defaultTextBoxStroke = Math.round(Math.max(2, maxDim * 0.003));

             setGuideSettings({ 
                 strokeWidth: defaultStroke, 
                 opacity: 50,
                 textBoxStrokeWidth: defaultTextBoxStroke
             });
        }
        setShowGuideConfirmation(true);
        return; 
    }
    executeGeneration(null);
  };
  
  const cancelGeneration = () => { setShowGuideConfirmation(false); setPreviewGuideUrl(null); };
  const confirmGeneration = () => { setShowGuideConfirmation(false); executeGeneration(previewGuideUrl); setPreviewGuideUrl(null); };

  const executeGeneration = async (guideImageBase64: string | null | undefined) => {
      // ... (Existing executeGeneration)
      if (!mainImage) return;

      // --- SAVE HISTORY FOR SOURCE IMAGE ---
      // Capture current state of the source image before generation starts
      const sourceSelectionState = selection;
      const sourceTextBoxes = textBoxes;
      const sourceImageId = currentImageId;

      if (sourceImageId) {
          setLibrary(prev => prev.map(item => {
             if (item.id === sourceImageId) {
                 const updated = { 
                    ...item, 
                    selectionState: sourceSelectionState, 
                    textBoxes: sourceTextBoxes
                 };
                 saveHistoryItem(updated); // Update in DB
                 return updated;
             }
             return item;
          }));
      }
      // -------------------------------------

    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    setIsLoading(true); setLoadingMessage(null); setError(null);
    setBatchProgress({ current: 0, total: batchCount });
    
    let timeoutLimit = 60000; 
    if (imageSize === '2K') timeoutLimit = 120000;
    if (imageSize === '4K') timeoutLimit = 200000;
    let isTimeout = false;
    const timeoutId = setTimeout(() => { isTimeout = true; abortController.abort(); }, timeoutLimit * batchCount);

    try {
        const hasSelection = selection.completedPaths.length > 0;
        if (generationMode === GenerationMode.OUTPAINT) {
            let sourceImageBase64 = '';
            let finalPrompt = prompt;
            let maskBase64: string | undefined = undefined;
            let extendGuideBase64: string | undefined = undefined;
            // Mặc định lấy theo setting hiện tại
            let extendedAspectRatioStr: string = aspectRatio;

            if (isExtendMode) {
                 // Tính toán kích thước thực tế sau khi mở rộng
                 const extendedW = Math.round(mainImage.width + extendMargins.left + extendMargins.right);
                 const extendedH = Math.round(mainImage.height + extendMargins.top + extendMargins.bottom);
                 
                 // TỰ ĐỘNG TÍNH TOÁN TỈ LỆ HỖ TRỢ GẦN NHẤT
                 // Hàm này (đã có trong utils.ts) sẽ so sánh tỉ lệ extendedW/extendedH với các tỉ lệ chuẩn (1:1, 16:9, v.v.)
                 extendedAspectRatioStr = getClosestSupportedRatio(extendedW, extendedH);

                 const extCanvas = document.createElement('canvas');
                 extCanvas.width = extendedW; extCanvas.height = extendedH;
                 const eCtx = extCanvas.getContext('2d');
                 if (!eCtx) throw new Error("Canvas Error");
                 eCtx.fillStyle = '#000000'; eCtx.fillRect(0,0, extendedW, extendedH);
                 eCtx.drawImage(mainImage, extendMargins.left, extendMargins.top);
                 sourceImageBase64 = extCanvas.toDataURL('image/png');
                 const guideCanvas = document.createElement('canvas');
                 guideCanvas.width = extendedW; guideCanvas.height = extendedH;
                 const gCtx = guideCanvas.getContext('2d');
                 if (gCtx) {
                     gCtx.fillStyle = '#FF00FF'; gCtx.fillRect(0, 0, extendedW, extendedH);
                     gCtx.clearRect(extendMargins.left, extendMargins.top, mainImage.width, mainImage.height);
                     extendGuideBase64 = guideCanvas.toDataURL('image/png');
                 }
                 const maskCanvas = document.createElement('canvas');
                 maskCanvas.width = extendedW; maskCanvas.height = extendedH;
                 const mCtx = maskCanvas.getContext('2d');
                 if (!mCtx) throw new Error("Canvas Error");
                 mCtx.fillStyle = '#FFFFFF'; mCtx.fillRect(0, 0, extendedW, extendedH);
                 mCtx.fillStyle = '#000000'; mCtx.fillRect(extendMargins.left, extendMargins.top, mainImage.width, mainImage.height);
                 maskBase64 = maskCanvas.toDataURL('image/png');
                 if (!finalPrompt.trim()) finalPrompt = ""; 
            } else {
                 const fullCanvas = document.createElement('canvas');
                 fullCanvas.width = mainImage.width; fullCanvas.height = mainImage.height;
                 const fCtx = fullCanvas.getContext('2d');
                 if (fCtx) { fCtx.drawImage(mainImage, 0, 0); sourceImageBase64 = fullCanvas.toDataURL('image/png'); } 
                 else throw new Error("Canvas Error");
            }
            let selectionBounds: { width: number, height: number } | undefined = undefined;
            if (hasSelection && !isExtendMode) {
                let minX = mainImage.width, minY = mainImage.height, maxX = 0, maxY = 0;
                selection.completedPaths.forEach(path => path.points.forEach(p => { if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y; if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y; }));
                if (maxX > minX) selectionBounds = { width: maxX - minX, height: maxY - minY };
            }
            
            for (let i = 0; i < batchCount; i++) {
                if (abortController.signal.aborted) break;
                setBatchProgress({ current: i + 1, total: batchCount });
                generationStartTimeRef.current = Date.now();
                const generatedImageB64 = await callWithKeyRotation((key) => generateOutpaintImage(key, sourceImageBase64, finalPrompt, extendedAspectRatioStr, imageSize, selectedModelId, (isExtendMode ? extendGuideBase64 : guideImageBase64), referenceImage || undefined, maskBase64, selectionBounds, abortController.signal, creativity));
                await new Promise<void>((resolve) => {
                    const resultImg = new Image();
                    resultImg.onload = () => {
                        const endTime = Date.now();
                        const duration = (endTime - generationStartTimeRef.current) / 1000;
                        const toolName = isExtendMode ? "Extend" : "Outpaint";
                        // Pass source selection and boxes to the new result image
                        processLoadedImage(resultImg, prompt, duration, false, undefined, sourceSelectionState, toolName, selectedModelId, sourceTextBoxes);
                        resolve();
                    };
                    resultImg.src = generatedImageB64;
                });
            }
        } else {
            let targetRatioStr: string = aspectRatio;
            if (targetRatioStr === 'ORIGINAL') targetRatioStr = '1:1';
            const [targetW, targetH] = targetRatioStr.split(':').map(Number);
            const targetRatioVal = targetW / targetH;
            let paddedWidth = mainImage.width;
            let paddedHeight = mainImage.height;
            if (targetRatioStr === '1:1') {
                const maxDim = Math.max(paddedWidth, paddedHeight); paddedWidth = maxDim; paddedHeight = maxDim;
            } else {
                const currentRatio = paddedWidth / paddedHeight;
                if (Math.abs(currentRatio - targetRatioVal) > 0.0001) {
                    if (currentRatio > targetRatioVal) paddedHeight = paddedWidth / targetRatioVal;
                    else paddedWidth = paddedHeight * targetRatioVal;
                }
            }
            paddedWidth = Math.ceil(paddedWidth); paddedHeight = Math.ceil(paddedHeight);
            const padX = Math.floor((paddedWidth - mainImage.width) / 2);
            const padY = Math.floor((paddedHeight - mainImage.height) / 2);
            const paddedCanvas = document.createElement('canvas');
            paddedCanvas.width = paddedWidth; paddedCanvas.height = paddedHeight;
            const pCtx = paddedCanvas.getContext('2d');
            if (!pCtx) throw new Error("Canvas init failed");
            pCtx.imageSmoothingEnabled = true; pCtx.imageSmoothingQuality = 'high';
            pCtx.fillStyle = 'black'; pCtx.fillRect(0, 0, paddedWidth, paddedHeight);
            pCtx.drawImage(mainImage, padX, padY);
            const base64Main = paddedCanvas.toDataURL('image/png');
            let aiMaskBase64: string | undefined = undefined;
            let finalGuideBase64 = guideImageBase64; 
            let blendMaskCanvas: HTMLCanvasElement | undefined = undefined;

            if (hasSelection) {
                const shapeCanvas = document.createElement('canvas');
                shapeCanvas.width = mainImage.width; shapeCanvas.height = mainImage.height;
                const shapeCtx = shapeCanvas.getContext('2d');
                if (!shapeCtx) throw new Error("Canvas init failed");
                
                // Sort paths by order for correct subtraction logic
                const sortedPaths = [...selection.completedPaths].sort((a,b) => (a.order||0) - (b.order||0));

                sortedPaths.forEach(path => {
                    shapeCtx.beginPath();
                    if (path.points.length > 0) { shapeCtx.moveTo(path.points[0].x, path.points[0].y); path.points.forEach(p => shapeCtx.lineTo(p.x, p.y)); shapeCtx.closePath(); }
                    
                    if (path.type === 'subtract') {
                         shapeCtx.globalCompositeOperation = 'destination-out';
                         shapeCtx.fillStyle = 'black'; 
                    } else {
                         shapeCtx.globalCompositeOperation = 'source-over';
                         shapeCtx.fillStyle = 'white'; 
                    }
                    shapeCtx.fill(); 
                });

                const aiMaskCanvas = document.createElement('canvas');
                aiMaskCanvas.width = paddedWidth; aiMaskCanvas.height = paddedHeight;
                const aiCtx = aiMaskCanvas.getContext('2d');
                if (!aiCtx) throw new Error("Canvas init failed");
                aiCtx.fillStyle = 'black'; aiCtx.fillRect(0, 0, paddedWidth, paddedHeight);
                aiCtx.drawImage(shapeCanvas, padX, padY);
                if (featherAmount > 0) {
                     // Note: Feather drawing might need to respect Z order too but usually feather is applied to the final union mask
                     // For correct feathering of subtracted shapes, we might need a more complex compositing.
                     // Simple approximation: Blur the final shapeCanvas.
                     const tempC = document.createElement('canvas');
                     tempC.width = mainImage.width; tempC.height = mainImage.height;
                     const tempCtx = tempC.getContext('2d');
                     if(tempCtx) {
                         tempCtx.filter = `blur(${featherAmount}px)`;
                         tempCtx.drawImage(shapeCanvas, 0, 0);
                         // Re-draw onto AI mask
                         aiCtx.clearRect(padX, padY, mainImage.width, mainImage.height);
                         aiCtx.drawImage(tempC, padX, padY);
                     }
                }
                aiMaskBase64 = aiMaskCanvas.toDataURL('image/png');
                blendMaskCanvas = document.createElement('canvas');
                blendMaskCanvas.width = mainImage.width; blendMaskCanvas.height = mainImage.height;
                const blendCtx = blendMaskCanvas.getContext('2d');
                if (!blendCtx) throw new Error("Canvas init failed");
                
                if (featherAmount > 0) {
                    blendCtx.filter = `blur(${featherAmount}px)`;
                    blendCtx.drawImage(shapeCanvas, 0, 0);
                    blendCtx.filter = 'none'; 
                } else blendCtx.drawImage(shapeCanvas, 0, 0);

                if (finalGuideBase64) {
                     const guidePadCanvas = document.createElement('canvas');
                     guidePadCanvas.width = paddedWidth; guidePadCanvas.height = paddedHeight;
                     const gpCtx = guidePadCanvas.getContext('2d');
                     if(gpCtx) {
                         const rawGuide = new Image();
                         await new Promise<void>((r) => { rawGuide.onload = () => r(); rawGuide.src = finalGuideBase64!; });
                         // Usually for Guide: Background transparent? 
                         // For Gemini: Guide image usually contains Magenta mask + Text Boxes
                         // We just center it
                         gpCtx.drawImage(rawGuide, padX, padY);
                         finalGuideBase64 = guidePadCanvas.toDataURL('image/png');
                     }
                }
            }
            let finalPrompt = prompt;
            if (!finalPrompt.trim() && hasSelection) finalPrompt = "Remove the selected object and seamlessly fill the background.";
            for (let i = 0; i < batchCount; i++) {
                if (abortController.signal.aborted) break;
                setBatchProgress({ current: i + 1, total: batchCount });
                generationStartTimeRef.current = Date.now();
                const generatedImageB64 = await callWithKeyRotation((key) => generateEditedImage(key, base64Main, finalPrompt, targetRatioStr, imageSize, selectedModelId, aiMaskBase64, finalGuideBase64 || undefined, referenceImage || undefined, abortController.signal, creativity));
                await new Promise<void>((resolve) => {
                    const resultImg = new Image();
                    resultImg.onload = () => {
                        if (abortController.signal.aborted) { resolve(); return; }
                        const endTime = Date.now();
                        const duration = (endTime - generationStartTimeRef.current) / 1000;
                        const cropCanvas = document.createElement('canvas');
                        cropCanvas.width = mainImage.width; cropCanvas.height = mainImage.height;
                        const cCtx = cropCanvas.getContext('2d');
                        if(!cCtx) { resolve(); return; }
                        cCtx.imageSmoothingEnabled = true; cCtx.imageSmoothingQuality = 'high';
                        const resScaleX = resultImg.width / paddedWidth; const resScaleY = resultImg.height / paddedHeight;
                        cCtx.drawImage(resultImg, padX * resScaleX, padY * resScaleY, mainImage.width * resScaleX, mainImage.height * resScaleY, 0, 0, mainImage.width, mainImage.height);
                        let finalDataUrl = '';
                        if (hasSelection && blendMaskCanvas && !seamlessMode) {
                            const finalCanvas = document.createElement('canvas');
                            finalCanvas.width = mainImage.width; finalCanvas.height = mainImage.height;
                            const fCtx = finalCanvas.getContext('2d');
                            if (fCtx) {
                                fCtx.imageSmoothingEnabled = true; fCtx.imageSmoothingQuality = 'high';
                                fCtx.drawImage(mainImage, 0, 0);
                                const contentCanvas = document.createElement('canvas'); contentCanvas.width = mainImage.width; contentCanvas.height = mainImage.height;
                                const contentCtx = contentCanvas.getContext('2d');
                                if (contentCtx) { contentCtx.drawImage(cropCanvas, 0, 0); contentCtx.globalCompositeOperation = 'destination-in'; contentCtx.drawImage(blendMaskCanvas, 0, 0); }
                                fCtx.drawImage(contentCanvas, 0, 0); finalDataUrl = finalCanvas.toDataURL('image/png');
                            }
                        } else finalDataUrl = cropCanvas.toDataURL('image/png');
                        if (finalDataUrl) {
                            const finalImg = new Image();
                            finalImg.onload = () => {
                                // Pass source selection and boxes to the new result image
                                processLoadedImage(finalImg, finalPrompt, duration, false, undefined, sourceSelectionState, "Inpaint", selectedModelId, sourceTextBoxes); 
                                resolve();
                            };
                            finalImg.src = finalDataUrl;
                        } else resolve();
                    };
                    resultImg.src = generatedImageB64;
                    resultImg.onerror = () => resolve();
                });
            }
        } 
        setIsLoading(false);
        clearTimeout(timeoutId);
    } catch (err: any) {
        clearTimeout(timeoutId);
        setIsLoading(false);
        const isAbort = err.name === 'AbortError' || (err instanceof DOMException && err.name === 'AbortError');
        if (isAbort) { if (isTimeout) setError(`Process stopped automatically: Timeout limit reached.`); else console.log('Generation stopped by user'); } else { console.error(err); setError(`Error: ${err.message || "Failed to generate image."}`); }
    }
  };

  const handleStopGeneration = () => { if (abortControllerRef.current) abortControllerRef.current.abort(); setIsLoading(false); };
  
  const handleDownload = async () => { 
      if (!mainImage) return; 
      try {
          // Try to use File System Access API for "Save As" dialog
          if ('showSaveFilePicker' in window) {
              const res = await fetch(mainImage.src);
              const blob = await res.blob();
              const handle = await (window as any).showSaveFilePicker({
                  suggestedName: `dad-pro-editor-${Date.now()}.png`,
                  types: [{ description: 'PNG Image', accept: { 'image/png': ['.png'] } }],
              });
              const writable = await handle.createWritable();
              await writable.write(blob);
              await writable.close();
          } else {
              // Fallback for browsers not supporting showSaveFilePicker
              const a = document.createElement('a'); a.href = mainImage.src; a.download = `dad-pro-editor-${Date.now()}.png`; a.click();
          }
      } catch (err: any) {
          // If user cancels save dialog, err.name is 'AbortError' - do nothing.
          // For other errors, fallback to direct download.
          if (err.name !== 'AbortError') {
             const a = document.createElement('a'); a.href = mainImage.src; a.download = `dad-pro-editor-${Date.now()}.png`; a.click();
          }
      }
  };
  
  const handleCopyMainImage = async () => {
      setContextMenu(null);
      if (mainImage) {
          try {
              const res = await fetch(mainImage.src);
              const blob = await res.blob();
              await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
          } catch (err) {
              console.error('Copy failed', err);
          }
      }
  };

  if (!apiKeySet) {
      return (
          <div className="h-screen w-screen flex flex-col items-center justify-center bg-slate-900 text-white space-y-6 p-8 text-center">
              <h1 className="text-4xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-purple-500">DAD PRO EDITOR</h1>
              <p className="max-w-md text-slate-400">{t('welcome')}<br/>{t('apiKeyRequired')}</p>
              <div className="w-full max-w-md space-y-3">
                  <textarea
                      className="w-full h-32 bg-slate-950 border border-slate-700 rounded-lg p-3 text-sm text-slate-200 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 placeholder-slate-500 resize-none font-mono"
                      placeholder={t('apiKeyPlaceholder')}
                      value={apiKeysInput}
                      onChange={(e) => setApiKeysInput(e.target.value)}
                  />
                  <div className="flex gap-3 justify-center">
                      <Button onClick={handleSaveApiKeys} size="lg" disabled={!apiKeysInput.trim()}>{t('apiKeySave')}</Button>
                      <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="flex items-center text-blue-400 hover:underline text-sm">Get API Key ↗</a>
                  </div>
              </div>
          </div>
      );
  }

  // --- Toolbar Positioning for Selected Item ---
  const activeBoxId = selectedTextBoxIds.size === 1 ? Array.from(selectedTextBoxIds)[0] : null;
  const activeBox = activeBoxId ? textBoxes.find(b => b.id === activeBoxId) : null;

  const getToolbarPosition = () => {
      if (!activeBox || !containerRef.current) return {};
      const padding = 10; const toolbarWidth = 400; const toolbarHeight = 80;
      const boxScreenX = offset.x + (activeBox.x * scale);
      const boxScreenY = offset.y + (activeBox.y * scale);
      const boxScreenW = activeBox.width * scale;
      const boxScreenH = activeBox.height * scale;
      const containerW = containerRef.current.clientWidth;
      const containerH = containerRef.current.clientHeight;
      let left = boxScreenX + (boxScreenW / 2) - (toolbarWidth / 2);
      let top = boxScreenY + boxScreenH + 15; 
      if (left + toolbarWidth > containerW) left = Math.max(padding, containerW - toolbarWidth - padding);
      if (left < padding) left = padding;
      if (top + toolbarHeight > containerH) {
          const topPosition = boxScreenY - toolbarHeight - 15;
          if (topPosition > 0) top = topPosition; else top = containerH - toolbarHeight - padding;
      }
      return { left, top, maxWidth: '90vw' };
  };
  const toolbarStyle = getToolbarPosition();
  const currentLibraryItem = library.find(item => item.id === currentImageId);

  return (
    <div className="h-screen w-screen flex bg-slate-950 text-slate-200 overflow-hidden">
      <div className="w-16 flex flex-col items-center py-4 bg-slate-900 border-r border-slate-800 space-y-4 z-10 relative">
        <Tooltip text={`${t('movePan')} (V)`}><Button variant="ghost" active={activeTool === ToolType.MOVE} onClick={() => { setActiveTool(ToolType.MOVE); }}><Move size={20} /></Button></Tooltip>
        <div className="w-8 h-[1px] bg-slate-800 my-2" />
        <Tooltip text={`${t('rectSelect')} (M)`}><Button variant="ghost" active={activeTool === ToolType.RECTANGLE} onClick={() => setActiveTool(ToolType.RECTANGLE)}><BoxIcon /></Button></Tooltip>
        <Tooltip text={`${t('ellipseSelect')} (M)`}><Button variant="ghost" active={activeTool === ToolType.ELLIPSE} onClick={() => setActiveTool(ToolType.ELLIPSE)}><Circle size={20} /></Button></Tooltip>
        <Tooltip text={`${t('polyLasso')} (L)`}><Button variant="ghost" active={activeTool === ToolType.POLYGON} onClick={() => setActiveTool(ToolType.POLYGON)}><PolygonIcon /></Button></Tooltip>
        <Tooltip text={`${t('textTool')} (T)`}><Button variant="ghost" active={activeTool === ToolType.TEXT} onClick={() => setActiveTool(ToolType.TEXT)}><Type size={20} /></Button></Tooltip>
        <div className="w-8 h-[1px] bg-slate-800 my-2" />
        <Tooltip text={`${t('extendMode')} (C)`}><Button variant="ghost" active={activeTool === ToolType.CROP} onClick={() => toggleExtendMode(!isExtendMode)}><Crop size={20} /></Button></Tooltip>
        <div className="w-8 h-[1px] bg-slate-800 my-2" />
        <Tooltip text={`${t('clearSel')} (Ctrl+D)`}><Button variant="ghost" onClick={() => { const empty = { path: [], completedPaths: [] }; setSelection(empty); updateHistory(empty); setPolygonRedoStack([]); setSelectedPathIds(new Set()); setSelectedTextBoxIds(new Set()); }}><Eraser size={20} /></Button></Tooltip>
        <div className="flex-1" />
        <Tooltip text={`${t('undo')} (Ctrl+Z)`}><Button variant="ghost" disabled={isExtendMode ? extendHistoryIndex <= 0 : historyIndex <= 0} onClick={() => { if(isExtendMode) { if (extendHistoryIndex > 0) { const newIndex = extendHistoryIndex - 1; setExtendHistoryIndex(newIndex); setExtendMargins(extendHistory[newIndex]); } } else { if (historyIndex > 0) { setHistoryIndex(prev => prev - 1); setSelection(selectionHistory[historyIndex - 1]); } } }}><Undo size={16} /></Button></Tooltip>
        <Tooltip text={`${t('redo')} (Ctrl+Y)`}><Button variant="ghost" disabled={isExtendMode ? extendHistoryIndex >= extendHistory.length - 1 : historyIndex >= selectionHistory.length - 1} onClick={() => { if(isExtendMode) { if (extendHistoryIndex < extendHistory.length - 1) { const newIndex = extendHistoryIndex + 1; setExtendHistoryIndex(newIndex); setExtendMargins(extendHistory[newIndex]); } } else { if (historyIndex < selectionHistory.length - 1) { setHistoryIndex(prev => prev + 1); setSelection(selectionHistory[historyIndex + 1]); } } }}><Redo size={16} /></Button></Tooltip>
        <div className="mt-2 w-full flex justify-center pt-2 border-t border-slate-800"><Tooltip text={t('geminiAsst')}><Button variant="ghost" active={showChat} onClick={() => setShowChat(!showChat)} className="text-blue-400 hover:text-blue-300"><MessageSquare size={20} /></Button></Tooltip></div>
        <div className="h-2"/>
      </div>

      <div className="flex-1 flex flex-col relative bg-[#0f172a] overflow-hidden">
        {/* ... (Rest of the JSX) */}
        <div className="h-14 bg-slate-900 border-b border-slate-800 flex items-center justify-between px-4 z-10">
            {/* Header Content */}
            <div className="flex items-center space-x-2">
                <div className="w-8 h-8 bg-blue-600 rounded-md flex items-center justify-center text-white font-bold text-xl mr-1 leading-none">D</div>
                <span className="font-bold tracking-wider text-blue-500 text-lg mr-4">DAD Pro Editor</span>
                <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}><ImagePlus size={16} className="mr-2"/> {t('openImage')}</Button>
                <input type="file" multiple ref={fileInputRef} onChange={handleImageUpload} className="hidden" accept="image/*"/>
            </div>
            {/* ... */}
            <div className="flex items-center space-x-2 bg-slate-800 rounded-md p-1">
                <Button variant="ghost" size="sm" onClick={() => setScale(s => s * 0.9)}><Minus size={14}/></Button>
                <span className="text-xs w-12 text-center">{Math.round(scale * 100)}%</span>
                <Button variant="ghost" size="sm" onClick={() => setScale(s => s * 1.1)}><Plus size={14}/></Button>
                <div className="w-[1px] h-4 bg-slate-700 mx-1"></div>
                <Tooltip text={t('ruleOfThirds')}><Button variant="ghost" size="sm" active={showRuleOfThirds} onClick={() => setShowRuleOfThirds(!showRuleOfThirds)}><Grid3X3 size={16} /></Button></Tooltip>
                <div className="w-[1px] h-4 bg-slate-700 mx-1"></div>
                <Button variant="ghost" size="sm" onClick={() => performSmartFit('FIT')}>{t('fit')}</Button>
                <Button variant="ghost" size="sm" onClick={() => performSmartFit('FILL')}>{t('fill')}</Button>
                <Button variant="ghost" size="sm" onClick={() => performSmartFit('ACTUAL')}>{t('actual')}</Button>
            </div>
            <div className="flex items-center space-x-2">
                {mainImage && (
                    <>
                        <Tooltip text={t('copyData')}>
                            <Button variant="ghost" size="sm" onClick={(e) => handleCopyGenData(e)} title={t('copyData')}>
                                <ClipboardCopy size={16} className="text-blue-400" />
                            </Button>
                        </Tooltip>
                        <Tooltip text={t('pasteData')}>
                            <Button variant="ghost" size="sm" onClick={(e) => handlePasteGenData(e)} title={t('pasteData')}>
                                <ClipboardPaste size={16} className="text-purple-400" />
                            </Button>
                        </Tooltip>
                        <div className="w-[1px] h-4 bg-slate-700 mx-1"></div>
                    </>
                )}
                <Tooltip text={`${t('apiKeyManage')} (${apiKeysCount} ${t('apiKeyCount')})`}><Button variant="ghost" size="sm" onClick={openApiKeySettings} className="text-xs"><KeyIcon /></Button></Tooltip>
                <Button variant="ghost" size="sm" className="text-xs font-medium text-slate-400 hover:text-blue-400 transition-colors flex items-center gap-1" onClick={() => window.open("https://aistudio.google.com/apikey", "_blank")}>{t('backToStart')} <ExternalLink size={12} /></Button>
                <div className="w-[1px] h-4 bg-slate-700 mx-1"></div>
                <div className="px-2 py-0.5 rounded border border-slate-700 bg-slate-800/50 text-[10px] font-mono select-none">
                    <span className="text-blue-400">Version</span> <span className="text-blue-400">1.0</span>
                </div>
                <div className="w-[1px] h-4 bg-slate-700 mx-1"></div>
                <div className="flex items-center text-xs font-semibold bg-slate-800 rounded px-2 py-1 gap-2">
                     <button onClick={() => setLang('vi')} className={`transition-colors hover:text-white ${lang === 'vi' ? 'text-blue-400' : 'text-slate-500'}`}>Vi</button>
                     <span className="text-slate-600">|</span>
                     <button onClick={() => setLang('en')} className={`transition-colors hover:text-white ${lang === 'en' ? 'text-blue-400' : 'text-slate-500'}`}>En</button>
                </div>
                <div className="w-[1px] h-4 bg-slate-700 mx-1"></div>
                <Button variant="ghost" size="sm" onClick={() => handleDownload()} disabled={!mainImage} title={t('download')}><Download size={18} /></Button>
            </div>
        </div>

        <div 
            ref={containerRef} 
            className={`flex-1 relative overflow-hidden group ${isDraggingSlider ? 'cursor-col-resize' : ''} ${isDraggingExtendFrame ? 'cursor-move' : ''} ${dragHandle ? (dragHandle === 'n' || dragHandle === 's' ? 'cursor-ns-resize' : (dragHandle === 'e' || dragHandle === 'w' ? 'cursor-ew-resize' : (dragHandle === 'nw' || dragHandle === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'))) : ''} ${resizingPathHandle ? (resizingPathHandle.type === 'n' || resizingPathHandle.type === 's' ? 'cursor-ns-resize' : (resizingPathHandle.type === 'e' || resizingPathHandle.type === 'w' ? 'cursor-ew-resize' : 'cursor-nwse-resize')) : ''}`} 
            style={{ cursor: (!isDraggingSlider && !isDraggingExtendFrame && !dragHandle && !resizingPathHandle) ? getCursor(activeTool, isDraggingCanvas) : undefined }}
            onWheel={handleWheel} 
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }} 
            onDrop={handleMainDrop} 
            onContextMenu={handleContextMenu}
        >
           {/* ... (Rest of component rendering) ... */}
           {!mainImage && (<div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 pointer-events-none"><ImageIcon size={64} className="mb-4 opacity-50" /><p>{t('dragDrop')}</p></div>)}
            <canvas ref={canvasRef} className="absolute top-0 left-0" width={containerRef.current?.clientWidth || 800} height={containerRef.current?.clientHeight || 600} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onDoubleClick={handleDoubleClick} />

            {/* Context Menu */}
            {contextMenu && (
                <div className="fixed z-[100] bg-slate-800 border border-slate-700 rounded-md shadow-xl py-1 min-w-[180px] animate-in fade-in zoom-in-95 duration-100" style={{ left: contextMenu.x, top: contextMenu.y }} onMouseDown={(e) => e.stopPropagation()}>
                    {(contextMenu.type === 'text' || contextMenu.type === 'path') && (
                        <>
                            <div className="h-[1px] bg-slate-700 my-1 mx-2"></div>
                        </>
                    )}
                    <button className="w-full text-left px-3 py-2 text-sm text-slate-200 hover:bg-slate-700 flex items-center gap-2" onClick={handleCopyMainImage}><ClipboardCopy size={14}/> Copy Image</button>
                    <button className="w-full text-left px-3 py-2 text-sm text-slate-200 hover:bg-slate-700 flex items-center gap-2" onClick={() => { setContextMenu(null); handleDownload(); }}><Download size={14}/> Save Image As...</button>
                </div>
            )}

            {activeBox && (
                <>
                    {/* ... (Toolbar JSX) */}
                    <div className="absolute z-50 flex items-center gap-2 bg-white rounded-lg shadow-2xl p-2 border border-slate-300 animate-in fade-in zoom-in-95 duration-200" style={toolbarStyle} onMouseDown={(e) => e.stopPropagation()} >
                         <div className="relative group flex flex-col items-center"><div className="w-6 h-6 rounded border border-slate-300 cursor-pointer shadow-sm" style={{ backgroundColor: activeBox.textColor }}></div><input type="color" value={activeBox.textColor} onChange={(e) => setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, textColor: e.target.value} : b))} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" title="Text Color"/><span className="text-[9px] text-slate-400">Color</span></div>
                         <div className="w-[1px] h-6 bg-slate-200"></div>
                         <div className="flex gap-0.5"><button onClick={() => { const newVal = !activeBox.isBold; setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, isBold: newVal} : b)); checkAndResizeTextBox(activeBox.id, activeBox.text, activeBox.fontSize, activeBox.width, activeBox.height, newVal, !!activeBox.isItalic, activeBox.x); }} className={`p-1 rounded ${activeBox.isBold ? 'bg-slate-200 text-black' : 'text-slate-500 hover:text-slate-800'}`} title="Bold (Ctrl+B)"><Bold size={14}/></button><button onClick={() => { const newVal = !activeBox.isItalic; setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, isItalic: newVal} : b)); checkAndResizeTextBox(activeBox.id, activeBox.text, activeBox.fontSize, activeBox.width, activeBox.height, !!activeBox.isBold, newVal, activeBox.x); }} className={`p-1 rounded ${activeBox.isItalic ? 'bg-slate-200 text-black' : 'text-slate-500 hover:text-slate-800'}`} title="Italic (Ctrl+I)"><Italic size={14}/></button><button onClick={() => setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, isUnderline: !b.isUnderline} : b))} className={`p-1 rounded ${activeBox.isUnderline ? 'bg-slate-200 text-black' : 'text-slate-500 hover:text-slate-800'}`} title="Underline (Ctrl+U)"><Underline size={14}/></button></div>
                         <div className="w-[1px] h-6 bg-slate-200"></div>
                         <div className="flex items-center gap-1 bg-slate-100 rounded px-1.5 py-1 h-7"><span className="text-[10px] text-slate-500 font-bold">Size</span><input type="number" min="1" max="400" value={activeBox.fontSize} onChange={(e) => { const newSize = Number(e.target.value); setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, fontSize: newSize} : b)); checkAndResizeTextBox(activeBox.id, activeBox.text, newSize, activeBox.width, activeBox.height, !!activeBox.isBold, !!activeBox.isItalic, activeBox.x); }} className="w-10 bg-transparent text-xs outline-none text-slate-800 text-center font-bold"/></div>
                         <div className="w-[1px] h-6 bg-slate-200"></div>
                         <div className="relative group flex flex-col items-center"><div className="w-6 h-6 rounded border border-slate-300 cursor-pointer shadow-sm" style={{ backgroundColor: activeBox.backgroundColor }}></div><input type="color" value={activeBox.backgroundColor} onChange={(e) => setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, backgroundColor: e.target.value} : b))} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" title="Background Color"/><span className="text-[9px] text-slate-400">BG</span></div>
                         <div className="flex flex-col items-center gap-0.5"><div className="flex items-center gap-1"><input type="range" min="0" max="100" value={activeBox.backgroundOpacity} onChange={(e) => setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, backgroundOpacity: Number(e.target.value)} : b))} className="w-16 h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-slate-600" onMouseDown={(e) => e.stopPropagation()} title={`Opacity: ${activeBox.backgroundOpacity}%`}/></div><input type="number" min="0" max="100" value={activeBox.backgroundOpacity} onChange={(e) => setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, backgroundOpacity: Math.max(0, Math.min(100, Number(e.target.value)))} : b))} className="w-8 text-[9px] text-slate-500 bg-transparent text-center outline-none border-b border-transparent focus:border-slate-300 hover:border-slate-200 p-0"/></div>
                         <div className="w-[1px] h-6 bg-slate-200"></div>
                         <div className="flex flex-col gap-1"><div className="flex gap-0.5"><button onClick={() => setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, align: 'left'} : b))} className={`p-1 rounded ${activeBox.align === 'left' ? 'bg-slate-200 text-slate-900' : 'text-slate-500 hover:text-slate-800'}`}><AlignLeft size={14}/></button><button onClick={() => setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, align: 'center'} : b))} className={`p-1 rounded ${activeBox.align === 'center' ? 'bg-slate-200 text-slate-900' : 'text-slate-500 hover:text-slate-800'}`}><AlignCenter size={14}/></button><button onClick={() => setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, align: 'right'} : b))} className={`p-1 rounded ${activeBox.align === 'right' ? 'bg-slate-200 text-slate-900' : 'text-slate-500 hover:text-slate-800'}`}><AlignRight size={14}/></button></div></div>
                    </div>
                    {isEditingText && (
                        <textarea autoFocus value={activeBox.text} onChange={(e) => { const newText = e.target.value; setTextBoxes(prev => prev.map(b => b.id === activeBox.id ? {...b, text: newText} : b)); checkAndResizeTextBox(activeBox.id, newText, activeBox.fontSize, activeBox.width, activeBox.height, !!activeBox.isBold, !!activeBox.isItalic, activeBox.x); }} className="absolute z-40 bg-transparent resize-none border-none outline-none overflow-hidden" style={{ left: offset.x + (activeBox.x * scale), top: offset.y + (activeBox.y * scale), width: activeBox.width * scale, height: activeBox.height * scale, fontSize: `${activeBox.fontSize * scale}px`, fontFamily: 'Inter, sans-serif', fontWeight: activeBox.isBold ? 'bold' : 'normal', fontStyle: activeBox.isItalic ? 'italic' : 'normal', textDecoration: activeBox.isUnderline ? 'underline' : 'none', lineHeight: `${activeBox.fontSize * scale * 1.2}px`, color: activeBox.textColor, textAlign: activeBox.align, paddingTop: activeBox.verticalAlign === 'middle' ? Math.max(0, (activeBox.height * scale - (activeBox.text.split('\n').length * activeBox.fontSize * scale * 1.2)) / 2) : (activeBox.verticalAlign === 'bottom' ? Math.max(0, activeBox.height * scale - (activeBox.text.split('\n').length * activeBox.fontSize * scale * 1.2)) : 0), }} onBlur={() => setIsEditingText(false)} onKeyDown={(e) => { if (e.key === 'Escape') { setIsEditingText(false); e.currentTarget.blur(); } }} />
                    )}
                </>
            )}

            {mainImage && (
                <div className="absolute bottom-4 right-4 z-40 flex flex-col items-end">
                    {!showInfoPanel && (<button onClick={() => setShowInfoPanel(true)} className="bg-slate-800/80 p-2 rounded-full border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors shadow-lg backdrop-blur"><Info size={20} /></button>)}
                    {showInfoPanel && (
                        <div className="bg-slate-900/90 border border-slate-700 rounded-lg shadow-xl backdrop-blur-md p-3 text-xs w-64 animate-in slide-in-from-bottom-2 duration-300">
                             <div className="flex justify-between items-center mb-2 border-b border-slate-700 pb-1"><h4 className="font-bold text-slate-300 flex items-center gap-1"><Info size={12} className="text-blue-400"/> {t('infoTitle')}</h4><button onClick={() => setShowInfoPanel(false)} className="text-slate-500 hover:text-white"><Minimize2 size={12} /></button></div>
                             <div className="space-y-1.5 text-slate-300">
                                 <div className="flex justify-between"><span className="text-slate-500">{t('size')}:</span><span className="font-mono text-blue-300">{mainImage.width} x {mainImage.height}</span></div>
                                 <div className="flex justify-between"><span className="text-slate-500">{t('ratio')}:</span><span className="font-mono">{getAspectRatioLabel(mainImage.width, mainImage.height)}</span></div>
                                 {currentLibraryItem ? (<><div className="flex justify-between"><span className="text-slate-500">{t('tool')}:</span><span className="font-bold text-purple-300">{currentLibraryItem.generationTool || 'Import'}</span></div><div className="flex justify-between"><span className="text-slate-500">{t('model')}:</span><span className="text-right truncate max-w-[120px]" title={currentLibraryItem.generationModel}>{currentLibraryItem.generationModel || 'N/A'}</span></div>{currentLibraryItem.duration !== undefined && (<div className="flex justify-between"><span className="text-slate-500">Duration:</span><span className="font-mono text-green-400">{currentLibraryItem.duration.toFixed(2)}s</span></div>)}<div className="flex justify-between pt-1 border-t border-slate-800 mt-1"><span className="text-slate-500 text-[10px]">{t('timestamp')}:</span><span className="text-[10px] text-slate-400">{new Date(currentLibraryItem.timestamp).toLocaleString()}</span></div></>) : (<div className="text-center text-slate-500 italic py-1">Imported / Unsaved</div>)}
                             </div>
                        </div>
                    )}
                </div>
            )}
            
            {showGuideConfirmation && previewGuideUrl && (
                <div className="absolute inset-0 bg-black/90 z-50 flex flex-col items-center justify-center p-4">
                    <h3 className="text-xl font-bold text-white mb-2">{isExtendMode && generationMode === GenerationMode.OUTPAINT ? t('previewExtend') : t('previewGuide')}</h3>
                    <p className="text-slate-400 text-sm mb-4 max-w-lg text-center">{isExtendMode && generationMode === GenerationMode.OUTPAINT ? t('extendPreviewDesc') : t('guideDesc')}</p>
                    <div className="relative border-2 border-slate-700 bg-[url('https://t4.ftcdn.net/jpg/02/33/20/23/360_F_233202338_233202338_233202338.jpg')] bg-repeat shadow-2xl" style={{ maxHeight: '55vh', maxWidth: '80vw' }}><img src={previewGuideUrl} alt="Preview" className="max-h-[55vh] max-w-[80vw] object-contain" /></div>
                    {!isExtendMode && (
                        <div className="flex mt-6 w-full max-w-3xl bg-slate-800/80 p-4 rounded-xl border border-slate-700 backdrop-blur-md">
                            <div className="grid grid-cols-4 w-full gap-4 divide-x divide-slate-600">
                                <div className="px-2">
                                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                                        <span>{t('lineWidth')}</span>
                                        <div className="flex items-center gap-1">
                                            <input type="number" min="1" max="20" value={guideSettings.strokeWidth} onChange={(e) => setGuideSettings(s => ({...s, strokeWidth: Math.max(1, Math.min(20, Number(e.target.value)))}))} className="w-10 bg-slate-900 border border-slate-700 rounded text-center text-xs h-5 text-blue-400 font-bold outline-none focus:border-blue-500 p-0"/>
                                            <span className="text-slate-500 text-[10px]">px</span>
                                        </div>
                                    </div>
                                    <input type="range" min="1" max="20" value={guideSettings.strokeWidth} onChange={(e) => setGuideSettings(s => ({...s, strokeWidth: Number(e.target.value)}))} className="w-full h-1.5 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-blue-500"/>
                                </div>
                                <div className="px-2">
                                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                                        <span>{t('featherBlur')}</span>
                                        <div className="flex items-center gap-1">
                                            <input type="number" min="0" max="50" value={featherAmount} onChange={(e) => setFeatherAmount(Math.max(0, Math.min(50, Number(e.target.value))))} className="w-10 bg-slate-900 border border-slate-700 rounded text-center text-xs h-5 text-blue-400 font-bold outline-none focus:border-blue-500 p-0"/>
                                            <span className="text-slate-500 text-[10px]">px</span>
                                        </div>
                                    </div>
                                    <input type="range" min="0" max="50" value={featherAmount} onChange={(e) => setFeatherAmount(Number(e.target.value))} className="w-full h-1.5 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-blue-500"/>
                                </div>
                                <div className="px-2">
                                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                                        <span>{t('fillOpacity')}</span>
                                        <div className="flex items-center gap-1">
                                            <input type="number" min="0" max="100" value={guideSettings.opacity} onChange={(e) => setGuideSettings(s => ({...s, opacity: Math.max(0, Math.min(100, Number(e.target.value)))}))} className="w-10 bg-slate-900 border border-slate-700 rounded text-center text-xs h-5 text-blue-400 font-bold outline-none focus:border-blue-500 p-0"/>
                                            <span className="text-slate-500 text-[10px]">%</span>
                                        </div>
                                    </div>
                                    <input type="range" min="0" max="100" value={guideSettings.opacity} onChange={(e) => setGuideSettings(s => ({...s, opacity: Number(e.target.value)}))} className="w-full h-1.5 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-blue-500"/>
                                </div>
                                <div className="px-2">
                                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                                        <span>{t('textBoxWidth')}</span>
                                        <div className="flex items-center gap-1">
                                            <input type="number" min="0" max="20" value={guideSettings.textBoxStrokeWidth} onChange={(e) => setGuideSettings(s => ({...s, textBoxStrokeWidth: Math.max(0, Math.min(20, Number(e.target.value)))}))} className="w-10 bg-slate-900 border border-slate-700 rounded text-center text-xs h-5 text-blue-400 font-bold outline-none focus:border-blue-500 p-0"/>
                                            <span className="text-slate-500 text-[10px]">px</span>
                                        </div>
                                    </div>
                                    <input type="range" min="0" max="20" value={guideSettings.textBoxStrokeWidth} onChange={(e) => setGuideSettings(s => ({...s, textBoxStrokeWidth: Number(e.target.value)}))} className="w-full h-1.5 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-blue-500"/>
                                </div>
                            </div>
                        </div>
                    )}
                    <div className="flex gap-4 mt-6"><Button variant="secondary" onClick={cancelGeneration}>{t('cancel')}</Button><Button variant="primary" onClick={confirmGeneration}>{generationMode === GenerationMode.OUTPAINT ? t('runOutpaint') : t('runInpaint')}</Button></div>
                </div>
            )}

            {/* Paste Fallback Modal */}
            {showPasteModal && (
                <div className="absolute inset-0 z-[100] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowPasteModal(false)}>
                    <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 w-full max-w-lg shadow-2xl" onClick={e => e.stopPropagation()}>
                        <h3 className="text-xl font-bold text-white mb-2">{t('pasteModalTitle')}</h3>
                        <p className="text-slate-400 text-sm mb-4">{t('pasteModalDesc')}</p>
                        <textarea
                            className="w-full h-40 bg-slate-950 border border-slate-800 rounded p-3 text-xs font-mono text-slate-300 outline-none focus:border-blue-500 mb-4 resize-none"
                            placeholder={t('pastePlaceholder')}
                            value={pasteModalValue}
                            onChange={(e) => setPasteModalValue(e.target.value)}
                            autoFocus
                        />
                        <div className="flex justify-end gap-3">
                            <Button variant="secondary" onClick={() => setShowPasteModal(false)}>{t('cancel')}</Button>
                            <Button variant="primary" onClick={confirmPasteModal} disabled={!pasteModalValue.trim()}>{t('import')}</Button>
                        </div>
                    </div>
                </div>
            )}

            {/* API Key Settings Modal */}
            {showApiKeySettings && (
                <div className="absolute inset-0 z-[100] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowApiKeySettings(false)}>
                    <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 w-full max-w-lg shadow-2xl" onClick={e => e.stopPropagation()}>
                        <h3 className="text-xl font-bold text-white mb-2 flex items-center gap-2"><KeyIcon /> {t('apiKeySettings')}</h3>
                        <p className="text-slate-400 text-sm mb-4">{apiKeysCount} {t('apiKeyCount')}</p>
                        {apiKeysCount > 0 && (
                            <div className="mb-3 space-y-1">
                                {getApiKeys().map((key, i) => (
                                    <div key={i} className="flex items-center gap-2 bg-slate-800 rounded px-3 py-1.5 text-xs font-mono text-green-400">
                                        <span className="w-5 h-5 rounded-full bg-green-900/50 text-green-400 flex items-center justify-center text-[10px] font-bold">{i + 1}</span>
                                        {maskApiKey(key)}
                                    </div>
                                ))}
                            </div>
                        )}
                        <textarea
                            className="w-full h-32 bg-slate-950 border border-slate-800 rounded p-3 text-xs font-mono text-slate-300 outline-none focus:border-blue-500 mb-4 resize-none"
                            placeholder={t('apiKeyPlaceholder')}
                            value={apiKeysInput}
                            onChange={(e) => setApiKeysInput(e.target.value)}
                            autoFocus
                        />
                        <div className="flex justify-end gap-3">
                            <Button variant="secondary" onClick={handleClearApiKeys}>{t('apiKeyClear')}</Button>
                            <Button variant="secondary" onClick={() => setShowApiKeySettings(false)}>{t('cancel')}</Button>
                            <Button variant="primary" onClick={handleSaveApiKeys} disabled={!apiKeysInput.trim()}>{t('apiKeySave')}</Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Compare UI ... */}
            {compareImage && compareImageB && (
                <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={handleToggleCompare} className={`shadow-lg border-slate-600 transition-colors ${isCompareMode ? 'bg-blue-600 border-blue-500 text-white' : ''}`}><SplitSquareHorizontal size={16} className="mr-2" />{isCompareMode ? t('exitCompare') : t('compare')}</Button>
                    {isCompareMode && (
                        <div className="flex gap-1 p-1 bg-slate-800/90 rounded-md border border-slate-700 shadow-xl backdrop-blur animate-in slide-in-from-top-2">
                            <Tooltip text={t('matchHeight')}><button onClick={() => handleCompareAlignChange('height')} className={`p-1.5 rounded transition-colors ${compareAlignMode === 'height' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-700 hover:text-white'}`}><ArrowUpFromLine size={16} className="rotate-180" /></button></Tooltip>
                            <div className="w-[1px] bg-slate-700 my-1 mx-0.5"></div>
                            <Tooltip text={t('matchWidth')}><button onClick={() => handleCompareAlignChange('width')} className={`p-1.5 rounded transition-colors ${compareAlignMode === 'width' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-700 hover:text-white'}`}><ArrowLeftRight size={16} /></button></Tooltip>
                            <div className="w-[1px] bg-slate-700 my-1 mx-0.5"></div>
                            <Tooltip text={t('actualPixel')}><button onClick={() => handleCompareAlignChange('actual')} className={`p-1.5 rounded transition-colors ${compareAlignMode === 'actual' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-700 hover:text-white'}`}><Scaling size={16} /></button></Tooltip>
                        </div>
                    )}
                </div>
            )}
            
            {mainImage && (
                <>
                {/* Bottom Bar Toggle Button (if hidden) */}
                {!showBottomBar && (
                    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 animate-in fade-in slide-in-from-bottom-2">
                        <button onClick={() => setShowBottomBar(true)} className="bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-700 rounded-full p-2 shadow-lg backdrop-blur-md">
                            <ChevronUp size={20} />
                        </button>
                    </div>
                )}

                {showBottomBar && (
                <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-3 bg-slate-900/90 backdrop-blur-md border border-slate-700 p-3 rounded-2xl shadow-2xl animate-in slide-in-from-bottom-6 max-w-[95%] w-auto min-w-[600px] transition-all duration-300">
                    
                    {/* Minimize Button */}
                    <button onClick={() => setShowBottomBar(false)} className="absolute -top-3 left-1/2 -translate-x-1/2 bg-slate-900 border border-slate-700 text-slate-400 hover:text-white rounded-full p-1 shadow-md w-6 h-6 flex items-center justify-center">
                        <ChevronDown size={14} />
                    </button>

                    {/* NEW: Prompt Input Row */}
                    <div className="w-full flex items-start gap-2 border-b border-slate-700/50 pb-2">
                         <div className="flex-1 relative">
                             <textarea 
                                 className={`w-full bg-slate-950/50 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 placeholder-slate-500 transition-all shadow-inner resize-none ${isPromptExpanded ? 'h-[75vh]' : 'h-10'}`}
                                 placeholder={generationMode === GenerationMode.INPAINT ? t('describeInpaint') : t('describeOutpaint')}
                                 value={prompt}
                                 onChange={(e) => setPrompt(e.target.value)}
                                 onKeyDown={(e) => { if(e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleGenerate(); } }}
                             />
                         </div>
                         <div className="flex items-center gap-1 mt-1">
                             <Tooltip text={isPromptExpanded ? t('collapse') : t('expand')}><button onClick={() => setIsPromptExpanded(!isPromptExpanded)} className={`p-2 rounded-lg transition-colors ${isPromptExpanded ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-blue-400 hover:bg-slate-800'}`}>{isPromptExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button></Tooltip>
                             <Tooltip text={t('copy')}><button onClick={() => { navigator.clipboard.writeText(prompt); }} className="p-2 text-slate-400 hover:text-blue-400 hover:bg-slate-800 rounded-lg transition-colors"><Copy size={16} /></button></Tooltip>
                             <Tooltip text={t('clear')}><button onClick={() => setPrompt('')} className="p-2 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-colors"><X size={16} /></button></Tooltip>
                         </div>
                    </div>

                    {/* Gen Bar Controls */}
                    <div className="flex flex-wrap justify-center items-center gap-x-4 gap-y-3 w-full">
                        <div className="flex items-center gap-3 border-r border-slate-700 pr-4 shrink-0"><label className="text-xs font-semibold text-slate-400 uppercase tracking-wide hidden sm:block">{t('batchGen')}</label><div className="flex items-center gap-2"><input type="range" min="1" max="10" value={batchCount} onChange={(e) => setBatchCount(Number(e.target.value))} className="w-16 sm:w-24 h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"/><span className="text-xs font-bold text-blue-400 min-w-[1.5rem] text-center bg-slate-800 rounded px-1 py-0.5 border border-slate-700">{batchCount}</span></div></div>
                        <div className="flex items-center gap-3 border-r border-slate-700 pr-4 shrink-0"><div className="flex flex-col items-start"><label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1" title={t('creativityDesc')}><Lightbulb size={10} /> {t('creativity')}</label><div className="flex items-center gap-2"><input type="range" min="0" max="1" step="0.1" value={creativity} onChange={(e) => setCreativity(Number(e.target.value))} className="w-16 h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"/><span className="text-xs font-bold text-blue-400 w-6 text-center">{creativity}</span></div></div></div>
                        <div className="flex items-center gap-2 border-r border-slate-700 pr-4 shrink-0">
                            <div className="flex flex-col"><select className="bg-slate-800 border border-slate-700 rounded text-[10px] h-6 px-1 outline-none text-slate-300 max-w-[100px] truncate" value={selectedModelId} onChange={(e) => setSelectedModelId(e.target.value)}>{MODELS.map(m => { let label = m.name.replace('Gemini ', '').replace('Banana ', ''); if (generationMode === GenerationMode.INPAINT) { if (m.id.includes('gemini-3')) label += ` (${t('recommended')})`; if (m.id.includes('gemini-2.5')) label += ` (${t('notRecommended')})`; } if (isExtendMode && generationMode === GenerationMode.OUTPAINT) { if (m.id.includes('gemini-2.5')) label += ` (${t('unstable')})`; } return <option key={m.id} value={m.id}>{label}</option> })}</select></div>
                            <div className={`flex flex-col ${generationMode === GenerationMode.INPAINT || isExtendMode ? "opacity-50 pointer-events-none" : ""}`}><select className="bg-slate-800 border border-slate-700 rounded text-[10px] h-6 px-1 outline-none text-slate-300 disabled:cursor-not-allowed w-16" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)} disabled={generationMode === GenerationMode.INPAINT || isExtendMode} title={t('ratio')}>{ASPECT_RATIOS.map(r => (<option key={r} value={r}>{r === 'ORIGINAL' && generationMode === GenerationMode.OUTPAINT && !isExtendMode ? 'AUTO' : r}</option>))}</select></div>
                            <div className={`flex flex-col ${selectedModelId.includes('gemini-2.5') ? "opacity-50 pointer-events-none" : ""}`}><select className="bg-slate-800 border border-slate-700 rounded text-[10px] h-6 px-1 outline-none text-slate-300 w-12" value={imageSize} onChange={(e) => setImageSize(e.target.value as ImageSize)} disabled={selectedModelId.includes('gemini-2.5')} title={t('size')}>{IMAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}</select></div>
                        </div>
                        <Button variant="primary" onClick={handleGenerate} disabled={isLoading || (!prompt && selection.completedPaths.length === 0 && !isExtendMode && textBoxes.length === 0)} className={`h-10 px-6 font-bold shadow-lg transition-all whitespace-nowrap ${generationMode === GenerationMode.OUTPAINT ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-900/20' : 'bg-blue-600 hover:bg-blue-700 shadow-blue-900/20'}`}>{generationMode === GenerationMode.OUTPAINT ? (isExtendMode ? (batchCount > 1 ? `EXTEND (${batchCount})` : 'EXTEND') : (batchCount > 1 ? `OUTPAINT (${batchCount})` : 'OUTPAINT')) : (batchCount > 1 ? `GENERATE (${batchCount})` : t('generate'))} <Wand2 size={16} className="ml-2" /></Button>
                    </div>
                </div>
                )}
                </>
            )}

            {isLoading && (<div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center z-50 space-y-4"><Loader2 className="animate-spin text-blue-500 mb-2" size={48} /><div className="flex flex-col items-center"><p className="text-blue-200 font-mono animate-pulse mb-1 flex items-center gap-2">{loadingMessage ? (<span>{loadingMessage}</span>) : (<span>{generationMode === GenerationMode.OUTPAINT ? t('reimagining') : t('processing')}</span>)}{!loadingMessage && (<span className="text-white font-bold bg-white/10 px-2 py-0.5 rounded text-sm font-sans not-italic">{elapsedTime.toFixed(1)}s</span>)}</p>{batchProgress.total > 1 && !loadingMessage && (<p className="text-sm text-slate-300 font-semibold bg-slate-800 px-3 py-1 rounded-full">{t('genImage')} {batchProgress.current} / {batchProgress.total}</p>)}</div>{!loadingMessage && (<Button variant="danger" size="md" onClick={handleStopGeneration} className="shadow-lg shadow-red-900/50"><XCircle size={18} className="mr-2" /> {t('stopGen')}</Button>)}</div>)}
        </div>
        {/* ... (Chat UI and Sidebar remain similar) */}
        {showChat && (
            <div className={`absolute z-40 flex flex-col bg-slate-900 border border-slate-700 rounded-xl shadow-2xl transition-all duration-300 ${chatExpanded ? 'w-[600px] h-[80vh]' : 'w-[350px] h-[500px]'}`} style={{ left: chatPosition.x, top: chatPosition.y }} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }} onDrop={handleChatDrop}>
                {/* ... Chat Content ... */}
                <div className="flex items-center justify-between p-3 border-b border-slate-800 bg-slate-950 rounded-t-xl cursor-move handle-drag select-none" onMouseDown={handleChatDragStart}><div className="flex items-center gap-2 pointer-events-none"><div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div><span className="font-bold text-sm">{t('geminiAsst')}</span></div><div className="flex items-center gap-1"><button onClick={() => setShowChatHistory(!showChatHistory)} className="p-1 hover:bg-slate-800 rounded text-slate-400" title={t('history')}><History size={14}/></button><button onClick={() => startNewChat()} className="p-1 hover:bg-slate-800 rounded text-slate-400" title={t('newChat')}><PlusCircle size={14}/></button><button onClick={() => setChatExpanded(!chatExpanded)} className="p-1 hover:bg-slate-800 rounded text-slate-400">{chatExpanded ? <Minimize2 size={14}/> : <Maximize2 size={14}/>}</button><button onClick={() => setShowChat(false)} className="p-1 hover:bg-red-900/50 hover:text-red-400 rounded text-slate-400"><X size={14}/></button></div></div>
                <div className="flex-1 overflow-hidden relative flex">
                    <div className="absolute inset-0 z-50 bg-blue-900/50 flex flex-col items-center justify-center border-2 border-dashed border-blue-400 rounded-b-xl opacity-0 hover:opacity-100 transition-opacity pointer-events-none"><Upload size={48} className="text-blue-200 mb-2" /><p className="text-blue-100 font-bold">{t('dropMedia')}</p></div>
                    {showChatHistory && (<div className="w-48 border-r border-slate-800 bg-slate-950 overflow-y-auto"><div className="p-2"><Button variant="secondary" size="sm" className="w-full mb-2 flex gap-1" onClick={() => startNewChat()}><PlusCircle size={12} /> {t('newChat')}</Button><h3 className="text-[10px] uppercase font-bold text-slate-500 mb-2">{t('savedChats')}</h3>{chatSessions.length === 0 && <p className="text-xs text-slate-600 text-center py-2">{t('noHistory')}</p>}{chatSessions.map(s => (<div key={s.id} className="group relative"><button onClick={() => loadChatSession(s)} className={`w-full text-left text-xs p-2 rounded mb-1 truncate ${currentChatId === s.id ? 'bg-blue-900/30 text-blue-300' : 'text-slate-400 hover:bg-slate-900'}`}>{s.title}</button><button onClick={(e) => handleDeleteChatSession(e, s.id)} className="absolute right-1 top-1.5 opacity-0 group-hover:opacity-100 p-0.5 hover:text-red-400 text-slate-500"><X size={10} /></button></div>))}</div></div>)}
                    <div className="flex-1 flex flex-col overflow-hidden bg-slate-900/50">
                        <div className="flex-1 overflow-y-auto p-4 space-y-4 scroll-smooth">{chatMessages.map((msg, i) => (<div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} group relative`}><div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-md relative ${msg.role === 'user' ? 'bg-blue-600 text-white rounded-br-none' : 'bg-slate-800 text-slate-200 rounded-bl-none border border-slate-700'}`}><button onClick={() => setExpandedMessage(msg)} className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 p-1 bg-black/20 hover:bg-black/40 rounded text-white transition-opacity" title="Expand"><Maximize2 size={10} /></button>{msg.attachments && msg.attachments.length > 0 && (<div className="mb-2 flex flex-wrap gap-2">{msg.attachments.map((att, idx) => (<div key={idx} className="w-24 h-24 rounded overflow-hidden border border-white/20">{att.type === 'image' ? (<img src={att.url} alt="attachment" className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-black flex items-center justify-center"><FileVideo size={24} /></div>)}</div>))}</div>)}<p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p></div><span className="text-[10px] text-slate-500 mt-1 px-1">{formatChatTime(msg.timestamp)}</span></div>))}{isChatting && (<div className="flex items-start gap-2"><div className="bg-slate-800 rounded-2xl rounded-bl-none px-4 py-3 border border-slate-700"><div className="flex gap-1"><span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce"></span><span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce delay-75"></span><span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce delay-150"></span></div></div></div>)}<div ref={chatEndRef} /></div>
                        {chatAttachments.length > 0 && (<div className="px-4 py-2 bg-slate-900 border-t border-slate-800 flex gap-2 overflow-x-auto">{chatAttachments.map((att, idx) => (<div key={idx} className="relative w-16 h-16 shrink-0 rounded bg-slate-800 border border-slate-700 group">{att.type === 'image' ? (<img src={att.url} alt="prev" className="w-full h-full object-cover rounded" />) : (<div className="w-full h-full flex items-center justify-center text-slate-500"><FileVideo size={20} /></div>)}<button onClick={() => removeChatAttachment(idx)} className="absolute -top-1 -right-1 bg-red-500 rounded-full p-0.5 text-white shadow hover:bg-red-600"><X size={10} /></button></div>))}</div>)}
                        <div className={`p-3 bg-slate-950 border-t border-slate-800 transition-all duration-300 ${chatInputExpanded ? 'h-[400px]' : 'h-auto'}`}><div className="relative flex items-end gap-2 h-full"><button onClick={() => setChatInputExpanded(!chatInputExpanded)} className="p-2 text-slate-500 hover:text-slate-300">{chatInputExpanded ? <ChevronsDown size={16}/> : <ChevronsUp size={16}/>}</button><div className="flex-1 flex flex-col h-full bg-slate-900 border border-slate-700 rounded-xl focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 transition-all overflow-hidden"><textarea value={chatInput} onChange={(e) => setChatInput(e.target.value)} onKeyDown={(e) => { if(e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendChat(); } }} onPaste={handleChatPaste} placeholder={t('askGemini')} className="w-full bg-transparent px-4 py-2 text-sm outline-none resize-none flex-1" style={{ height: chatInputExpanded ? '100%' : '40px' }} /><div className="px-2 py-1 bg-slate-900 flex justify-between items-center border-t border-slate-800/50"><button onClick={() => chatFileInputRef.current?.click()} className="p-1.5 text-slate-400 hover:text-blue-400 hover:bg-slate-800 rounded transition-colors" title={t('addMedia')}><Paperclip size={16} /></button><input type="file" ref={chatFileInputRef} onChange={handleChatMediaUpload} className="hidden" multiple accept="image/*,video/*"/></div></div><Button size="sm" onClick={handleSendChat} disabled={(!chatInput.trim() && chatAttachments.length === 0) || isChatting} className="h-10 w-10 rounded-xl p-0 flex items-center justify-center bg-blue-600 hover:bg-blue-500 mb-0"><Send size={16} /></Button></div></div>
                    </div>
                </div>
            </div>
        )}

        {expandedMessage && (
            <div className="absolute inset-0 z-50 bg-black/80 flex items-center justify-center p-8 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setExpandedMessage(null)}>
                <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}><div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-950"><span className="font-bold text-slate-200">{expandedMessage.role === 'user' ? 'You' : 'Gemini'}</span><button onClick={() => setExpandedMessage(null)} className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"><X size={20} /></button></div><div className="p-6 overflow-y-auto text-base leading-relaxed text-slate-200 whitespace-pre-wrap font-sans">{expandedMessage.attachments && expandedMessage.attachments.length > 0 && (<div className="mb-4 flex flex-wrap gap-4">{expandedMessage.attachments.map((att, idx) => (<div key={idx} className="w-48 h-48 rounded overflow-hidden border border-slate-600">{att.type === 'image' ? (<img src={att.url} alt="attachment" className="w-full h-full object-contain bg-black" />) : (<div className="w-full h-full bg-black flex items-center justify-center"><FileVideo size={48} /></div>)}</div>))}</div>)}{expandedMessage.text}</div></div>
            </div>
        )}

      </div>
      <div className="w-1 bg-slate-900 hover:bg-blue-600 cursor-col-resize z-20 flex items-center justify-center transition-colors group border-l border-slate-800" onMouseDown={startResizingSidebar}><div className="h-8 w-0.5 bg-slate-700 group-hover:bg-white rounded transition-colors" /></div>

      <div className="bg-slate-900 flex flex-col z-10 relative overflow-hidden flex-shrink-0" style={{ width: sidebarWidth, minWidth: 320 }}>
         {/* Sidebar Content (Existing) */}
         <div className="flex-1 overflow-y-auto p-4 border-b border-slate-800">
             <div className="bg-slate-950 p-1 rounded-lg flex mb-4 border border-slate-800"><button onClick={() => setGenerationMode(GenerationMode.INPAINT)} className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold rounded-md transition-all ${generationMode === GenerationMode.INPAINT ? 'bg-blue-600 text-white shadow-md' : 'text-slate-500 hover:text-slate-300'}`}><Brush size={14} /> INPAINT</button><button onClick={() => setGenerationMode(GenerationMode.OUTPAINT)} className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold rounded-md transition-all ${generationMode === GenerationMode.OUTPAINT ? 'bg-purple-600 text-white shadow-md' : 'text-slate-500 hover:text-slate-300'}`}><Scan size={14} /> OUTPAINT</button></div>
             <h2 className="text-sm font-semibold text-slate-300 mb-4 uppercase tracking-wider">{generationMode === GenerationMode.INPAINT ? t('editParams') : t('genConfig')}</h2>

             {generationMode === GenerationMode.OUTPAINT && (
                 <div className="mb-4">
                     <button onClick={() => toggleExtendMode(!isExtendMode)} className={`w-full flex items-center justify-between p-3 rounded-md border transition-all ${isExtendMode ? 'bg-purple-900/30 border-purple-500' : 'bg-slate-800/50 border-slate-700 hover:bg-slate-800'}`}><div className="flex items-center gap-2"><div className={`w-8 h-8 rounded flex items-center justify-center ${isExtendMode ? 'bg-purple-600 text-white' : 'bg-slate-700 text-slate-400'}`}>{isExtendMode ? <Magnet size={16}/> : <Scaling size={16} />}</div><div className="text-left"><div className={`text-xs font-bold ${isExtendMode ? 'text-purple-300' : 'text-slate-300'}`}>{t('extendMode')}</div><div className="text-[10px] text-slate-500 leading-tight">{t('extendDesc')}</div></div></div><div className={`w-3 h-3 rounded-full ${isExtendMode ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]' : 'bg-slate-600'}`}></div></button>
                     {isExtendMode && (<div className="flex justify-center mt-1"><span className="text-[9px] text-yellow-500 font-semibold tracking-wide uppercase bg-yellow-900/20 px-2 py-0.5 rounded border border-yellow-700/30">{t('supportedRatioOnly')}</span></div>)}
                     {isExtendMode && (extendMargins.top > 0 || extendMargins.bottom > 0 || extendMargins.left > 0 || extendMargins.right > 0) && (<button onClick={() => { setExtendMargins({top:0, bottom:0, left:0, right:0}); setExtendHistory([{ top: 0, bottom: 0, left: 0, right: 0 }]); setExtendHistoryIndex(0); setActiveSnap(null); }} className="text-[10px] text-purple-400 hover:text-purple-300 mt-2 flex items-center justify-center gap-1 w-full bg-purple-900/20 py-1.5 rounded border border-purple-900/50"><RotateCcw size={12} /> {t('resetCrop')}</button>)}
                 </div>
             )}
             {/* ... rest of sidebar ... */}
             <div className="mb-4 bg-slate-800/50 p-2 rounded border border-slate-700"><div className="flex justify-between items-center mb-1"><label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1" title={t('creativityDesc')}><Lightbulb size={10} /> {t('creativity')}</label><div className="flex items-center gap-1"><input type="number" min="0" max="1" step="0.1" value={creativity} onChange={(e) => { const val = Math.max(0, Math.min(1, Number(e.target.value))); setCreativity(val); }} className="w-10 bg-slate-900 border border-slate-600 rounded text-center text-[10px] h-4 outline-none focus:border-blue-500 p-0"/></div></div><input type="range" min="0" max="1" step="0.1" value={creativity} onChange={(e) => setCreativity(Number(e.target.value))} className="w-full h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-blue-500 block"/></div>
            <div className="mb-4">
                <label className="block text-xs text-slate-400 mb-1">{t('model')}</label>
                <select className="w-full bg-slate-800 border border-slate-700 rounded text-xs h-8 px-2 outline-none" value={selectedModelId} onChange={(e) => setSelectedModelId(e.target.value)}>{MODELS.map(m => { let label = m.name; if (generationMode === GenerationMode.INPAINT) { if (m.id.includes('gemini-3')) label += ` (${t('recommended')})`; if (m.id.includes('gemini-2.5')) label += ` (${t('notRecommended')})`; } if (isExtendMode && generationMode === GenerationMode.OUTPAINT) { if (m.id.includes('gemini-2.5')) label += ` (${t('unstable')})`; } return <option key={m.id} value={m.id}>{label}</option> })}</select>
            </div>
             
             <div className="mb-4 relative">
                 <div className="flex items-center justify-between mb-1"><label className="block text-xs text-slate-400">{t('prompt')}</label><div className="flex items-center gap-1"><Tooltip text={sidebarPromptExpanded ? t('collapse') : t('expand')}><button onClick={() => setSidebarPromptExpanded(!sidebarPromptExpanded)} className={`p-1 rounded transition-colors ${sidebarPromptExpanded ? 'bg-blue-600 text-white' : 'text-slate-500 hover:text-white'}`}>{sidebarPromptExpanded ? <Minimize2 size={12}/> : <Maximize2 size={12}/>}</button></Tooltip><Tooltip text={t('copy')}><button onClick={() => { navigator.clipboard.writeText(prompt); }} className="p-1 text-slate-500 hover:text-blue-400 hover:bg-slate-800 rounded transition-colors"><Copy size={12} /></button></Tooltip><Tooltip text={t('clear')}><button onClick={() => setPrompt('')} className="p-1 text-slate-500 hover:text-red-400 hover:bg-slate-800 rounded transition-colors"><X size={12} /></button></Tooltip></div></div>
                 <textarea className={`w-full bg-slate-950 border border-slate-700 rounded-md p-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none resize-none transition-all duration-300 ${sidebarPromptExpanded ? 'h-[75vh] z-50 relative shadow-xl' : 'h-24'}`} placeholder={generationMode === GenerationMode.INPAINT ? t('describeInpaint') : t('describeOutpaint')} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
             </div>

             <div className={`grid gap-3 mb-4 ${sidebarWidth > 480 ? 'grid-cols-4' : 'grid-cols-2'}`}>
                 <div className={generationMode === GenerationMode.INPAINT || isExtendMode ? "opacity-50 pointer-events-none" : ""}><label className="block text-xs text-slate-400 mb-1">{t('ratio')} {generationMode === GenerationMode.OUTPAINT && !isExtendMode ? `(${t('autoRandom')})` : ''} {(generationMode === GenerationMode.INPAINT || isExtendMode) && ` (${t('locked')})`}</label><select className="w-full bg-slate-800 border border-slate-700 rounded text-xs h-8 px-2 outline-none disabled:cursor-not-allowed" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)} disabled={generationMode === GenerationMode.INPAINT || isExtendMode}>{ASPECT_RATIOS.map(r => (<option key={r} value={r}>{r === 'ORIGINAL' && generationMode === GenerationMode.OUTPAINT && !isExtendMode ? 'AUTO' : r}</option>))}</select></div>
                 <div className={selectedModelId.includes('gemini-2.5') ? "opacity-50 pointer-events-none" : ""}><label className="block text-xs text-slate-400 mb-1">{t('size')} {selectedModelId.includes('gemini-2.5') && `(${t('notSupported')})`}</label><select className="w-full bg-slate-800 border border-slate-700 rounded text-xs h-8 px-2 outline-none" value={imageSize} onChange={(e) => setImageSize(e.target.value as ImageSize)} disabled={selectedModelId.includes('gemini-2.5')}>{IMAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}</select></div>
             </div>

             <div className="mb-4"><label className="block text-xs text-slate-400 mb-1">{t('refImage')}</label><div className="h-20 border border-dashed border-slate-700 rounded bg-slate-800/50 flex items-center justify-center cursor-pointer hover:border-blue-500 transition-colors relative overflow-hidden" onClick={() => refInputRef.current?.click()} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }} onDrop={handleRefDrop}>{referenceImage ? (<img src={referenceImage} alt="Ref" className="w-full h-full object-cover opacity-80" />) : (<div className="text-center"><span className="text-xs text-slate-500">{t('dropRef')}</span></div>)}<input type="file" ref={refInputRef} onChange={handleReferenceUpload} className="hidden" accept="image/*"/></div>{referenceImage && (<button onClick={() => setReferenceImage(null)} className="text-xs text-red-400 mt-1 hover:text-red-300">{t('clearRef')}</button>)}</div>

             {generationMode === GenerationMode.INPAINT && (
                <div className="mb-4 space-y-3">
                    <div className="bg-slate-800/50 p-2 rounded border border-slate-700"><div className="flex justify-between items-center mb-1"><label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1"><Sliders size={10} /> {t('featherEdge')}</label><div className="flex items-center gap-1"><input type="number" min="0" max="250" value={featherAmount} onChange={(e) => { const val = Math.max(0, Math.min(250, Number(e.target.value))); setFeatherAmount(val); }} className="w-16 bg-slate-900 border border-slate-600 rounded text-center text-[10px] h-4 outline-none focus:border-blue-500 p-0"/><span className="text-[9px] text-slate-500">px</span></div></div><input type="range" min="0" max="250" value={featherAmount} onChange={(e) => setFeatherAmount(Number(e.target.value))} className="w-full h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-blue-500 block"/></div>
                    <button className={`flex items-center gap-2 w-full p-2 rounded border transition-colors ${seamlessMode ? 'border-blue-500 bg-blue-900/30' : 'border-slate-700 hover:bg-slate-800 bg-slate-900'}`} onClick={() => setSeamlessMode(!seamlessMode)}><div className={`w-4 h-4 rounded border flex items-center justify-center ${seamlessMode ? 'bg-blue-600 border-blue-600' : 'border-slate-500'}`}>{seamlessMode && <CheckSquare size={12} className="text-white"/>}</div><div className="flex flex-col items-start"><span className="text-xs font-semibold text-slate-200">{t('seamless')}</span><span className="text-[10px] text-slate-400 text-left leading-tight">{t('seamlessDesc')}</span></div></button>
                </div>
             )}

             <div className="mb-4 bg-slate-800/50 p-3 rounded border border-slate-700"><div className="flex justify-between items-center mb-2"><label className="text-xs font-semibold text-slate-300">{t('batchGen')}</label><span className="text-xs text-blue-400 font-bold">{batchCount} {batchCount > 1 ? t('images') : t('image')}</span></div><div className="flex items-center gap-3"><input type="range" min="1" max="10" value={batchCount} onChange={(e) => setBatchCount(Number(e.target.value))} className="flex-1 h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-blue-500" title="Batch Count Slider"/><input type="number" min="1" max="10" value={batchCount} onChange={(e) => { const val = Math.max(1, Math.min(10, Number(e.target.value))); setBatchCount(val); }} className="w-12 bg-slate-900 border border-slate-600 rounded text-center text-xs h-6 outline-none focus:border-blue-500"/></div></div>

             <Button variant="primary" className={`w-full py-6 font-bold text-lg shadow-lg ${generationMode === GenerationMode.OUTPAINT ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-900/20' : 'shadow-blue-900/20'}`} onClick={handleGenerate} disabled={!mainImage || isLoading || (!prompt && selection.completedPaths.length === 0 && !isExtendMode && textBoxes.length === 0)}>{generationMode === GenerationMode.OUTPAINT ? (isExtendMode ? (batchCount > 1 ? `EXTEND BATCH (${batchCount})` : 'EXTEND & FILL') : (batchCount > 1 ? `OUTPAINT BATCH (${batchCount})` : 'OUTPAINT / RE-IMAGINE')) : (batchCount > 1 ? `GENERATE BATCH (${batchCount})` : t('generate'))}</Button>
         </div>

         <div className="h-1 bg-slate-800 hover:bg-blue-600 cursor-row-resize z-20 flex items-center justify-center transition-colors group flex-shrink-0" onMouseDown={startResizingLibrary}><div className="w-12 h-0.5 bg-slate-600 group-hover:bg-white rounded transition-colors" /></div>

         <div className="flex flex-col overflow-hidden p-4 flex-shrink-0" style={{ height: libraryHeight }}>
             <div className="flex items-center justify-between mb-2"><div className="flex items-center gap-2"><h2 className="text-xs font-semibold text-slate-400 uppercase">{t('library')} ({library.length})</h2><Tooltip text={t('addImages')}><button className="p-1 bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white rounded transition-colors" onClick={() => libraryInputRef.current?.click()}><Plus size={14} /></button></Tooltip></div><div className="flex gap-1"><Tooltip text={t('selectAll')}><Button variant="ghost" size="sm" onClick={handleSelectAllLibrary} disabled={library.length === 0} className={selectedLibraryIds.size === library.length && library.length > 0 ? "text-blue-400" : ""}><ListChecks size={14} /></Button></Tooltip><Tooltip text={t('clearSelection')}><Button variant="ghost" size="sm" onClick={() => setSelectedLibraryIds(new Set())} disabled={selectedLibraryIds.size === 0}><XSquare size={14} /></Button></Tooltip><Button variant="ghost" size="sm" onClick={downloadSelectedLibrary} disabled={selectedLibraryIds.size === 0}><Download size={14} /></Button><Button variant="ghost" size="sm" onClick={deleteSelectedLibrary} disabled={selectedLibraryIds.size === 0}><Trash2 size={14} className="text-red-400" /></Button></div></div>
             <div className="flex items-center space-x-2 mb-2 px-1"><Grid3X3 size={12} className="text-slate-500"/><input type="range" min="60" max="400" value={thumbnailSize} onChange={(e) => setThumbnailSize(Number(e.target.value))} className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer" title="Thumbnail Size"/></div>
             <input type="file" multiple ref={libraryInputRef} className="hidden" accept="image/*" onChange={handleLibraryUpload}/>
             {/* Library Grid... */}
             <div className="flex-1 overflow-y-auto min-h-[100px] border-t border-slate-800 pt-2 flex flex-col" onDragOver={(e) => { e.preventDefault(); }} onDrop={handleLibraryDrop} onWheel={(e) => { if (e.ctrlKey) { e.preventDefault(); if (e.deltaY < 0) setThumbnailSize(s => Math.max(60, s + 10)); else setThumbnailSize(s => Math.min(400, s - 10)); } }}>
                 {library.length === 0 ? (<div className="flex-1 m-4 border-2 border-dashed border-slate-700 rounded-xl bg-slate-900/30 flex flex-col items-center justify-center text-slate-500 cursor-pointer hover:border-blue-500 hover:bg-slate-800 hover:text-blue-400 transition-all group" onClick={() => libraryInputRef.current?.click()}><Upload size={48} className="mb-4 opacity-50 group-hover:opacity-100 transition-opacity"/><p className="font-semibold text-sm">{t('importLib')}</p><p className="text-xs text-slate-600 mt-1">Supports PNG, JPG, WEBP</p></div>) : (
                     <div className="grid gap-2 w-full px-2 pb-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${thumbnailSize}px, 1fr))` }}>
                         {library.map((item, idx) => (
                             <div key={item.id} className={`bg-slate-800 rounded overflow-hidden relative group cursor-pointer border hover:border-blue-500 transition-all aspect-square ${selectedLibraryIds.has(item.id) || currentImageId === item.id ? 'border-blue-500 ring-2 ring-blue-500/50' : 'border-transparent'} ${draggedLibraryIndex === idx ? 'opacity-50 scale-95' : ''}`} onClick={() => processLoadedImage(Object.assign(new Image(), { src: item.fullImage }), item.prompt, item.duration, true, item.id)} draggable="true" onDragStart={(e) => handleLibraryDragStart(e, idx, item)} onDragOver={handleLibraryDragOver} onDrop={(e) => handleLibraryItemDrop(e, idx)}>
                                 <img src={item.thumbnail} alt="History" className="w-full h-full object-cover pointer-events-none" />
                                 <div className="absolute top-1 left-1 flex gap-1 z-20"><button onClick={(e) => { e.stopPropagation(); setCompareImageFromLibrary(item, 'A'); }} className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold shadow-sm transition-colors ${compareImageId === item.id ? 'bg-orange-500 text-white' : 'bg-black/50 text-slate-300 hover:bg-orange-600 hover:text-white'}`} title={t('setA')}>A</button><button onClick={(e) => { e.stopPropagation(); setCompareImageFromLibrary(item, 'B'); }} className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold shadow-sm transition-colors ${compareImageBId === item.id ? 'bg-blue-600 text-white' : 'bg-black/50 text-slate-300 hover:bg-blue-600 hover:text-white'}`} title={t('setB')}>B</button><button onClick={(e) => { e.stopPropagation(); setReferenceImage(item.fullImage); }} className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold bg-black/50 text-slate-300 hover:bg-purple-600 hover:text-white shadow-sm transition-colors" title={t('addToRef')}><ArrowUpToLine size={12} /></button></div>
                                 <div className="absolute top-1 right-1 flex gap-1 z-20 opacity-0 group-hover:opacity-100 transition-all">
                                    <Tooltip text={t('copyData')}><button onClick={(e) => handleCopyGenData(e, item)} className="p-1 bg-black/50 hover:bg-blue-600 rounded text-white" title={t('copyData')}><ClipboardCopy size={12} /></button></Tooltip>
                                    <Tooltip text={t('pasteData')}><button onClick={(e) => handlePasteGenData(e, item.id)} className="p-1 bg-black/50 hover:bg-purple-600 rounded text-white" title={t('pasteData')}><ClipboardPaste size={12} /></button></Tooltip>
                                    <div className="w-[1px] h-4 bg-white/20 mx-0.5"></div>
                                    <button onClick={(e) => handleLibrarySelection(e, item.id, idx)} className={`p-1 rounded transition-colors ${selectedLibraryIds.has(item.id) ? 'bg-blue-600 text-white' : 'bg-black/50 text-slate-300 hover:text-white'}`}>{selectedLibraryIds.has(item.id) ? <CheckSquare size={12}/> : <Square size={12}/>}</button><button onClick={(e) => downloadSingleItem(e, item)} className="p-1 bg-black/50 hover:bg-blue-600 rounded text-white" title={t('download')}><Save size={12} /></button><button onClick={(e) => deleteSingleItem(e, item.id)} className="p-1 bg-black/50 hover:bg-red-600 rounded text-white" title={t('delete')}><Trash2 size={12} /></button>
                                 </div>
                                 <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-2 pointer-events-none"><p className="text-[10px] text-white truncate w-full font-medium">{item.draftPrompt !== undefined ? `[Draft] ${item.draftPrompt}` : item.prompt}</p><div className="flex justify-between text-[9px] text-slate-300 mt-1"><span>{item.width}x{item.height} ({item.aspectRatioLabel})</span>{item.duration !== undefined && <span>{item.duration.toFixed(1)}s</span>}</div></div>
                             </div>
                         ))}
                     </div>
                 )}
             </div>
         </div>
      </div>
    </div>
  );
};

export default App;