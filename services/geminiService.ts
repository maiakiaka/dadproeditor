import { GoogleGenAI } from "@google/genai";
import { AspectRatio, ImageSize } from "../types";

// Helper to find closest supported ratio
const getClosestAspectRatio = (width: number, height: number): string => {
  const targetRatio = width / height;
  const supported = [
    { label: '1:1', value: 1.0 },
    { label: '3:4', value: 3 / 4 },
    { label: '4:3', value: 4 / 3 },
    { label: '16:9', value: 16 / 9 },
    { label: '9:16', value: 9 / 16 },
    { label: '4:5', value: 4 / 5 },
    { label: '5:4', value: 5 / 4 },
  ];

  return supported.reduce((prev, curr) => {
    return (Math.abs(curr.value - targetRatio) < Math.abs(prev.value - targetRatio) ? curr : prev);
  }).label;
};

export const generateEditedImage = async (
  apiKey: string,
  base64Image: string,
  prompt: string,
  aspectRatio: string | undefined,
  imageSize: ImageSize,
  model: string,
  maskImageBase64?: string,
  guideImageBase64?: string, 
  referenceImageBase64?: string,
  signal?: AbortSignal,
  creativity: number = 0.5
): Promise<string> => {
  
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  const parts: any[] = [];

  // 1. Add Original Image
  const cleanBase64 = base64Image.replace(/^data:image\/(png|jpeg|webp);base64,/, "");
  parts.push({
    inlineData: {
      data: cleanBase64,
      mimeType: 'image/png',
    }
  });

  // 2. Add Mask Image if provided
  if (maskImageBase64) {
    const cleanMask = maskImageBase64.replace(/^data:image\/(png|jpeg|webp);base64,/, "");
    parts.push({
      inlineData: {
        data: cleanMask,
        mimeType: 'image/png',
      }
    });
  }

  // 3. Add Guide Image if provided
  if (guideImageBase64) {
      const cleanGuide = guideImageBase64.replace(/^data:image\/(png|jpeg|webp);base64,/, "");
      parts.push({
        inlineData: {
          data: cleanGuide,
          mimeType: 'image/png',
        }
      });
  }

  // 4. Add Reference Image if provided
  if (referenceImageBase64) {
    const cleanRef = referenceImageBase64.replace(/^data:image\/(png|jpeg|webp);base64,/, "");
    parts.push({
      inlineData: {
        data: cleanRef,
        mimeType: 'image/png',
      }
    });
  }

  // 5. Construct Prompt
  let finalPrompt = prompt;
  if (maskImageBase64 || guideImageBase64) {
    finalPrompt = `
    ROLE: High-End Photo Compositor & Retoucher.
    
    INPUT IMAGES PROVIDED:
    1. [Original Image]: The destination scene.
    2. [Mask Image]: The area to edit (White = Edit, Black = Keep).
    ${guideImageBase64 ? '3. [Guide Image]: Metadata layer with SPATIAL INSTRUCTIONS (Text Boxes & Indicators).' : ''}
    ${referenceImageBase64 ? '4. [Reference Image]: The OBJECT to insert.' : ''}
    
    USER REQUEST: "${prompt}"
    
    *** CRITICAL OUTPUT RULES (STRICT) ***
    1. **NO CROP / NO ZOOM**: Return the EXACT same image dimensions as the input. Do not shift the camera or crop the frame.
    2. **REALISM**: The result must look like a raw photograph. Lighting, shadows, and perspective must match the scene.
    3. **CLEAN OUTPUT**: The final image must NOT contain any metadata, UI elements, text boxes, or dashed lines.
    
    ${guideImageBase64 ? `
    *** GUIDE IMAGE DECODING (IMPORTANT) ***
    The [Guide Image] contains "Invisible Ink" instructions.
    
    **INTERPRETING TEXT BOXES:**
    - If you see a Text Box (text on a colored background, possibly with a DASHED BLACK BORDER):
      1. **LOCATION**: The bounding box of the text/border defines the **EXACT TARGET AREA** in the 3D space of the scene.
      2. **CONTENT**: The text inside tells you *WHAT* to generate (e.g., "A red car", "Blue Vase").
      3. **ACTION**: Generate the described object **EXACTLY** at that position, scaling it to fit reasonably within that projected footprint.
    
    **STRICT NEGATIVE CONSTRAINTS (DO NOT RENDER):**
    - **NEVER** render the text characters themselves.
    - **NEVER** render the colored background box.
    - **NEVER** render the DASHED BLACK BORDER.
    - **NEVER** render Magenta (#FF00FF) lines.
    - These are purely metadata for your internal logic. The final pixels must be the requested object seamlessly integrated into the scene.
    ` : ''}
    
    ${referenceImageBase64 ? `
    *** REFERENCE INTEGRATION ***
    - Insert the object from [Reference Image].
    - **RE-LIGHTING**: Ignore the reference's original lighting. Relight it to match the [Original Image].
    - **PERSPECTIVE**: Warp/Rotate the object to sit flat on the [Original Image]'s ground plane.
    ` : ''}
    
    EXECUTION:
    Inpaint the designated area. If a Text Box is present in the Guide, use its position as the anchor for the new object. Ensure the final image is clean and contains NO UI elements.
    `;
  } else {
    finalPrompt = `Edit this image to match the request: "${prompt}". Maintain original image dimensions.`;
  }

  parts.push({
    text: finalPrompt
  });

  const config: any = {
    imageConfig: {},
    temperature: creativity
  };

  // Only add imageSize if NOT Gemini 2.5
  if (!model.includes('gemini-2.5')) {
      config.imageConfig.imageSize = imageSize;
  }

  if (aspectRatio) {
    config.imageConfig.aspectRatio = aspectRatio;
  }

  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: {
        parts: parts
      },
      config: config
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
            return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
    }
    throw new Error("No image generated in response");

  } catch (error) {
    if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
    }
    throw error;
  }
};

export const generateOutpaintImage = async (
  apiKey: string,
  sourceImageBase64: string,
  prompt: string,
  aspectRatio: string,
  imageSize: ImageSize,
  model: string,
  guideImageBase64?: string,
  referenceImageBase64?: string,
  maskImageBase64?: string,
  selectionBounds?: { width: number, height: number },
  signal?: AbortSignal,
  creativity: number = 0.5
): Promise<string> => {
    return generateEditedImage(
        apiKey,
        sourceImageBase64,
        prompt,
        aspectRatio,
        imageSize,
        model,
        maskImageBase64,
        guideImageBase64,
        referenceImageBase64,
        signal,
        creativity
    );
};

export const sendChatMessage = async (
    apiKey: string,
    history: { role: 'user' | 'model', parts: { text: string }[] }[],
    message: string,
    attachments: { mimeType: string, data: string }[] = []
): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey });
    
    const pastHistory = history.slice(0, -1).map(h => ({
        role: h.role,
        parts: h.parts
    }));

    const chat = ai.chats.create({
        model: 'gemini-3-flash-preview',
        config: {
            systemInstruction: "You are a helpful assistant. Do not use markdown formatting. Strictly avoid using asterisks (*), hashes (#), or single quotes (') for emphasis or list items. Keep the text clean and unformatted."
        },
        history: pastHistory
    });

    const parts: any[] = [];
    if (attachments && attachments.length > 0) {
        attachments.forEach(a => {
            parts.push({
                inlineData: {
                    mimeType: a.mimeType,
                    data: a.data
                }
            });
        });
    }
    parts.push({ text: message });

    const result = await chat.sendMessage({ message: parts });
    return result.text || "";
};

export const generateChatTitle = async (apiKey: string, message: string): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Generate a very short, concise title (max 5 words) for a chat that starts with this message: "${message}". Do not use quotes in output.`
    });
    return response.text?.trim() || "New Chat";
};
