
import { Point, ToolType } from './types';

// --- Math Helpers ---

export const isPointInPolygon = (point: Point, vs: Point[]) => {
    let x = point.x, y = point.y;
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        let xi = vs[i].x, yi = vs[i].y;
        let xj = vs[j].x, yj = vs[j].y;
        let intersect = ((yi > y) !== (yj > y))
            && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
};

export const calculateGCD = (a: number, b: number): number => {
    return b === 0 ? a : calculateGCD(b, a % b);
};

export const getAspectRatioLabel = (width: number, height: number): string => {
    const gcd = calculateGCD(width, height);
    return `${width / gcd}:${height / gcd}`;
};

export const getClosestSupportedRatio = (width: number, height: number): string => {
    const ratio = width / height;
    const targets = [
        { r: 1, label: '1:1' },
        { r: 16/9, label: '16:9' },
        { r: 9/16, label: '9:16' },
        { r: 4/3, label: '4:3' },
        { r: 3/4, label: '3:4' },
        { r: 5/4, label: '5:4' },
        { r: 4/5, label: '4:5' }
    ];
    
    let best = targets[0];
    let minDiff = Math.abs(ratio - best.r);
    
    for(const t of targets) {
        const diff = Math.abs(ratio - t.r);
        if (diff < minDiff) {
            minDiff = diff;
            best = t;
        }
    }
    return best.label;
};

// --- Canvas Text Helpers ---

export const wrapText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
    const words = text.split(' ');
    const lines = [];
    let currentLine = words[0];

    for (let i = 1; i < words.length; i++) {
        const word = words[i];
        const width = ctx.measureText(currentLine + " " + word).width;
        if (width < maxWidth) {
            currentLine += " " + word;
        } else {
            lines.push(currentLine);
            currentLine = word;
        }
    }
    lines.push(currentLine);
    return lines;
};

export const doesTextFit = (
    ctx: CanvasRenderingContext2D, 
    text: string, 
    fontSize: number, 
    width: number, 
    height: number,
    isBold: boolean, 
    isItalic: boolean
) => {
    ctx.font = `${isItalic ? 'italic ' : ''}${isBold ? 'bold ' : ''}${fontSize}px Inter, sans-serif`;
    const lines = wrapText(ctx, text, width);
    const lineHeight = fontSize * 1.2;
    const totalHeight = lines.length * lineHeight;
    
    if (totalHeight > height) return false;
    
    const words = text.split(/\s+/);
    for (const w of words) {
        if (ctx.measureText(w).width > width) return false;
    }
    
    return true;
};

// --- Drawing Helpers ---

export const drawHandle = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, stroke: boolean = true) => {
    ctx.fillStyle = color;
    ctx.fillRect(x - size/2, y - size/2, size, size);
    if (stroke) {
        ctx.strokeRect(x - size/2, y - size/2, size, size);
    }
};

// --- Cursors ---

export const getCursor = (tool: ToolType, isDragging: boolean) => {
    if (isDragging) return 'grabbing';
    
    const baseColor = "white";
    const strokeColor = "black";
    
    // Base Crosshair SVG part (Centered at 16,16 in a 32x32 box)
    const crosshair = `<path d="M 16 9 V 23 M 9 16 H 23" stroke="${baseColor}" stroke-width="2" stroke-linecap="round"/><path d="M 16 9 V 23 M 9 16 H 23" stroke="${strokeColor}" stroke-width="1" stroke-linecap="round"/>`;

    let icon = "";
    
    switch (tool) {
        case ToolType.MOVE:
            // Refined, smaller (24px) Move Icon with sharper arrowheads
            const movePath = "M12 3L9 6M12 3L15 6M12 3V21M12 21L9 18M12 21L15 18M3 12L6 9M3 12L6 15M3 12H21M21 12L18 9M21 12L18 15";
            return `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="${movePath}" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="${movePath}" stroke="black" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>') 12 12, move`;
            
        case ToolType.RECTANGLE:
            icon = `<rect x="2" y="2" width="10" height="10" stroke="${baseColor}" stroke-width="2" fill="none"/><rect x="2" y="2" width="10" height="10" stroke="${strokeColor}" stroke-width="1" fill="none"/>`;
            break;
        case ToolType.ELLIPSE:
            icon = `<circle cx="7" cy="7" r="5" stroke="${baseColor}" stroke-width="2" fill="none"/><circle cx="7" cy="7" r="5" stroke="${strokeColor}" stroke-width="1" fill="none"/>`;
            break;
        case ToolType.POLYGON:
            icon = `<path d="M 7 2 L 12 11 L 2 11 Z" stroke="${baseColor}" stroke-width="2" fill="none"/><path d="M 7 2 L 12 11 L 2 11 Z" stroke="${strokeColor}" stroke-width="1" fill="none"/>`;
            break;
        case ToolType.TEXT:
            icon = `<text x="2" y="14" font-family="sans-serif" font-weight="900" font-size="14" fill="${baseColor}" stroke="${strokeColor}" stroke-width="0.5">T</text>`;
            break;
        case ToolType.CROP:
            // Crop icon top-left (approx 0,0 to 12,12 relative to 32x32 viewbox)
            // Combined with crosshair at center
            icon = `
            <g transform="translate(1,1) scale(0.8)">
                <path d="M6 2v14a2 2 0 0 0 2 2h14" stroke="${baseColor}" stroke-width="3" fill="none" stroke-linecap="round" />
                <path d="M6 2v14a2 2 0 0 0 2 2h14" stroke="${strokeColor}" stroke-width="1" fill="none" stroke-linecap="round" />
                <path d="M18 22V8a2 2 0 0 0-2-2H2" stroke="${baseColor}" stroke-width="3" fill="none" stroke-linecap="round" />
                <path d="M18 22V8a2 2 0 0 0-2-2H2" stroke="${strokeColor}" stroke-width="1" fill="none" stroke-linecap="round" />
            </g>
            `;
            break;
        default:
            return 'default';
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${icon}${crosshair}</svg>`;
    return `url('data:image/svg+xml;base64,${btoa(svg)}') 16 16, crosshair`;
};
