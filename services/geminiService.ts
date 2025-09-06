import { GoogleGenAI, Modality, GenerateContentResponse, Part } from "@google/genai";
import { EditedImageResult } from '../types';

if (!process.env.API_KEY) {
  throw new Error("API_KEY environment variable is not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
const modelName = 'gemini-2.5-flash-image-preview';

/**
 * Converts a File object to a base64 encoded string.
 * @param file The file to convert.
 * @returns A promise that resolves with the base64 string.
 */
const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      // remove the "data:image/jpeg;base64," part
      resolve(result.split(',')[1]);
    };
    reader.onerror = (error) => reject(error);
  });
};


export const editImageWithGemini = async (
  imageFile: File,
  prompt: string,
  objectImageFiles?: File[],
  styleImageFile?: File,
  backgroundImageFile?: File,
  poseImageFile?: File
): Promise<EditedImageResult[]> => {
  try {
    const base64ImageData = await fileToBase64(imageFile);
    if (!base64ImageData) {
      throw new Error("Failed to convert image to base64.");
    }

    const baseParts: Part[] = [];

    // 1. Add the main image (subject)
    baseParts.push({
      inlineData: { data: base64ImageData, mimeType: imageFile.type },
    });
    
    // 2. Add the background image if it exists
    if (backgroundImageFile) {
        const base64BackgroundData = await fileToBase64(backgroundImageFile);
        baseParts.push({
            inlineData: { data: base64BackgroundData, mimeType: backgroundImageFile.type },
        });
    }

    // 3. Add the object images if they exist
    if (objectImageFiles && objectImageFiles.length > 0) {
      const objectPromises = objectImageFiles.map(async (file) => {
        const base64ObjectData = await fileToBase64(file);
        return {
          inlineData: { data: base64ObjectData, mimeType: file.type },
        };
      });
      const objectParts = await Promise.all(objectPromises);
      baseParts.push(...objectParts);
    }
    
    // 4. Add the style image if it exists
    if (styleImageFile) {
        const base64StyleData = await fileToBase64(styleImageFile);
        baseParts.push({
            inlineData: { data: base64StyleData, mimeType: styleImageFile.type },
        });
    }

    // 5. Add the pose image if it exists
    if (poseImageFile) {
        const base64PoseData = await fileToBase64(poseImageFile);
        baseParts.push({
            inlineData: { data: base64PoseData, mimeType: poseImageFile.type },
        });
    }

    // 6. Create variations of the prompt to encourage diverse results
    const promptVariations = [
      prompt,
      `${prompt}, try a different creative approach.`,
      `${prompt}, offer another variation.`
    ];
    
    const generateSingleEdit = async (currentPrompt: string): Promise<EditedImageResult> => {
        const finalParts: Part[] = [...baseParts, { text: currentPrompt }];

        const response: GenerateContentResponse = await ai.models.generateContent({
          model: modelName,
          contents: { parts: finalParts },
          config: {
            responseModalities: [Modality.IMAGE, Modality.TEXT],
          },
        });
        
        const result: EditedImageResult = { imageB64: '', text: null };
        const responseParts = response.candidates?.[0]?.content?.parts || [];
    
        let imageFound = false;
        for (const part of responseParts) {
          if (part.inlineData) {
            result.imageB64 = part.inlineData.data;
            imageFound = true;
          }
          if (part.text) {
            result.text = (result.text || "") + part.text;
          }
        }
    
        if (!imageFound) {
          throw new Error("API did not return an image. It might have been blocked due to safety policies or an invalid prompt.");
        }
        
        return result;
    };

    // Make 3 parallel calls with different prompts to get different results
    const promises = promptVariations.map(p => generateSingleEdit(p));
    const results = await Promise.all(promises);

    return results;

  } catch (error) {
    console.error("Error editing image with Gemini:", error);
    if (error instanceof Error) {
        throw new Error(`Failed to edit image: ${error.message}`);
    }
    throw new Error("An unknown error occurred while editing the image.");
  }
};