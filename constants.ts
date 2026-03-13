
import { AspectRatio, ImageSize } from './types';

export const ASPECT_RATIOS: AspectRatio[] = ['ORIGINAL', '1:1', '16:9', '9:16', '4:3', '3:4', '4:5', '5:4'];
export const IMAGE_SIZES: ImageSize[] = ['1K', '2K', '4K'];

export const MODELS = [
    { id: 'gemini-3-pro-image-preview', name: 'Gemini 3.0 (Nano Banana Pro)' },
    { id: 'gemini-2.5-flash-image', name: 'Gemini 2.5 (Nano Banana)' }
];
