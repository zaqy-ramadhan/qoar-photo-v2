import React, { useState, useCallback, useEffect } from 'react';
import { EditedImageResult } from './types';
import { editImageWithGemini } from './services/geminiService';
import { UploadIcon, DownloadIcon, XCircleIcon, BrushIcon, PhotoIcon, CubeIcon, UserIcon, ChevronLeftIcon, ChevronRightIcon } from './components/icons';
import Loader from './components/Loader';

// Helper component for displaying static images
const ImageDisplay = ({ title, imageUrl, aspectRatio }: { title: string; imageUrl: string | null | undefined; aspectRatio: string; }) => (
    <div className="w-full bg-white rounded-2xl shadow-lg p-6 flex flex-col items-center justify-center transition-all duration-300 border border-stone-200/80" style={{ aspectRatio }}>
        <h3 className="text-lg font-semibold text-stone-800 mb-4 self-start">{title}</h3>
        <div className="relative w-full h-full border border-stone-200 rounded-xl flex items-center justify-center overflow-hidden bg-stone-50">
          {imageUrl ? (
            <img src={imageUrl} alt={title} className="w-full h-full object-contain" />
          ) : (
            <div className="text-center text-stone-500">
              <p className="font-medium">{title === 'Original' || title === 'Subject' ? 'Upload an image to start' : 'Upload an image'}</p>
            </div>
          )}
        </div>
      </div>
);

// Helper component for displaying the final edited image
const ImageViewer = ({ title, imageUrl, isLoading = false, onPreview, onUseAsBase }: { title: string; imageUrl: string | null; isLoading?: boolean; onPreview: (url: string) => void; onUseAsBase?: (url: string) => void; }) => (
  <div className="w-full bg-white rounded-2xl shadow-lg p-4 flex flex-col transition-all duration-300 border border-stone-200/80">
    <div className="flex justify-between items-center w-full mb-3">
      <h3 className="text-md font-semibold text-stone-800 self-start">{title}</h3>
    </div>
    <div 
      className={`relative w-full aspect-square border border-stone-200 rounded-xl flex items-center justify-center overflow-hidden bg-stone-50 ${imageUrl ? 'cursor-pointer group' : ''}`}
      onClick={() => imageUrl && onPreview(imageUrl)}
      role={imageUrl ? 'button' : 'figure'}
      aria-label={imageUrl ? `Preview ${title}` : title}
      tabIndex={imageUrl ? 0 : -1}
      onKeyDown={(e) => {
        if (imageUrl && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onPreview(imageUrl);
        }
      }}
    >
      {isLoading && <Loader />}
      {imageUrl ? (
        <>
          <img src={imageUrl} alt={title} className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105" />
          <div className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
            <p className="text-white font-bold text-lg">Preview</p>
          </div>
        </>
      ) : (
        <div className="text-center text-stone-400 text-sm">
          <p className="font-medium">{title}</p>
        </div>
      )}
    </div>
    {onUseAsBase && imageUrl && !isLoading && (
      <button
          onClick={(e) => {
              e.stopPropagation();
              if (imageUrl) onUseAsBase(imageUrl);
          }}
          className="w-full mt-4 px-4 py-2 bg-stone-100 text-stone-700 text-sm font-semibold rounded-lg hover:bg-amber-100 border border-stone-200 transition-colors duration-200 focus-visible-custom"
          aria-label="Use this result as the new base image for further edits"
      >
          Use as Base
      </button>
    )}
  </div>
);

// Custom hook for handling drag and drop functionality
const useDragAndDrop = (onDropCallback: (files: FileList) => void) => {
    const [isDragging, setIsDragging] = useState(false);

    const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    };

    const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    };

    const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
    };

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        const files = e.dataTransfer.files;
        if (files && files.length > 0) {
            onDropCallback(files);
        }
    };

    return {
        isDragging,
        dragProps: {
            onDragEnter: handleDragEnter,
            onDragLeave: handleDragLeave,
            onDragOver: handleDragOver,
            onDrop: handleDrop,
        },
    };
};


// Main App Component
const App: React.FC = () => {
  const [originalImage, setOriginalImage] = useState<{ url: string; file: File } | null>(null);
  const [backgroundImage, setBackgroundImage] = useState<{ url: string; file: File } | null>(null);
  const [objectImages, setObjectImages] = useState<{ url: string; file: File }[]>([]);
  const [styleImage, setStyleImage] = useState<{ url: string; file: File } | null>(null);
  const [poseImage, setPoseImage] = useState<{ url: string; file: File } | null>(null);
  const [editHistory, setEditHistory] = useState<EditedImageResult[][]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [prompt, setPrompt] = useState<string>('');
  const [upscaleFactor, setUpscaleFactor] = useState<number>(1);
  const [preserveFace, setPreserveFace] = useState<boolean>(true);
  const [seamlessLighting, setSeamlessLighting] = useState<boolean>(true);
  const [matchAspectRatio, setMatchAspectRatio] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewImageIndex, setPreviewImageIndex] = useState<number | null>(null);
  
  const [originalAspectRatio, setOriginalAspectRatio] = useState<string>('4/5');
  const [backgroundAspectRatio, setBackgroundAspectRatio] = useState<string>('16/9');

  const processFiles = (files: FileList | null, imageType: 'original' | 'background' | 'object' | 'style' | 'pose') => {
    if (!files || files.length === 0) return;

    setError(null);
      
    const processSingleImage = (file: File, setAspectRatio: (ratio: string) => void, setImage: (img: {url: string, file: File}) => void) => {
        const fileUrl = URL.createObjectURL(file);
        const newImage = { url: fileUrl, file };
        const img = new Image();
        img.onload = () => {
            setAspectRatio((img.naturalWidth / img.naturalHeight).toString());
        };
        img.src = fileUrl;
        setImage(newImage);
    };
    
    if (imageType === 'original') {
        processSingleImage(files[0], setOriginalAspectRatio, setOriginalImage);
        setEditHistory([]);
        setHistoryIndex(-1);
        setObjectImages([]);
        setStyleImage(null);
        setPoseImage(null);
        setBackgroundImage(null);
    } else if (imageType === 'background') {
        processSingleImage(files[0], setBackgroundAspectRatio, setBackgroundImage);
    } else if (imageType === 'object') {
        const newImages = Array.from(files).map(file => ({
            url: URL.createObjectURL(file),
            file: file
        }));
        setObjectImages(prevImages => [...prevImages, ...newImages]);
    } else if (imageType === 'style') {
        const file = files[0];
        const fileUrl = URL.createObjectURL(file);
        setStyleImage({ url: fileUrl, file });
    } else { // pose
        const file = files[0];
        const fileUrl = URL.createObjectURL(file);
        setPoseImage({ url: fileUrl, file });
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>, imageType: 'original' | 'background' | 'object' | 'style' | 'pose') => {
      processFiles(event.target.files, imageType);
      event.target.value = ''; // Allow re-uploading the same file
  };
  
  const subjectDropHandler = useDragAndDrop((files) => processFiles(files, 'original'));
  const backgroundDropHandler = useDragAndDrop((files) => originalImage && processFiles(files, 'background'));
  const objectDropHandler = useDragAndDrop((files) => originalImage && processFiles(files, 'object'));
  const styleDropHandler = useDragAndDrop((files) => originalImage && processFiles(files, 'style'));
  const poseDropHandler = useDragAndDrop((files) => originalImage && processFiles(files, 'pose'));

  const handleRemoveObjectImage = (indexToRemove: number) => {
    setObjectImages(objectImages.filter((_, index) => index !== indexToRemove));
  };

  const handleRemoveStyleImage = () => {
    setStyleImage(null);
    const fileInput = document.getElementById('file-upload-style') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };
  
  const handleRemovePoseImage = () => {
    setPoseImage(null);
    const fileInput = document.getElementById('file-upload-pose') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };

  const handleEditRequest = useCallback(async () => {
    const hasInstruction = prompt.trim() || objectImages.length > 0 || styleImage || poseImage || backgroundImage;
    if (!originalImage || !hasInstruction) {
      setError('Please provide a subject image and an instruction (prompt, background, object, or reference image).');
      return;
    }
    setError(null);
    setIsLoading(true);
    
    try {
      let finalPrompt = prompt.trim();
      const autoPromptParts: string[] = [];
      
      if (backgroundImage) autoPromptParts.push(`place the subject image into the background`);
      if (objectImages.length > 0) autoPromptParts.push(`incorporate the uploaded object${objectImages.length > 1 ? 's' : ''} into the main subject image`);
      if (styleImage) autoPromptParts.push("apply the artistic style from the style reference image");
      if (poseImage) autoPromptParts.push("apply the pose from the pose reference image");
      
      if (finalPrompt) {
        if (autoPromptParts.length > 0) {
          // If user prompt exists, combine it intelligently with auto-prompts
          const autoPromptString = autoPromptParts.join(' and ');
           if (!'.?!'.includes(finalPrompt.slice(-1))) finalPrompt += '.';
          finalPrompt += ` Also, please ${autoPromptString}.`;
        }
      } else {
         if (autoPromptParts.length > 0) {
          finalPrompt = `Please ${autoPromptParts.join(' and ')}.`;
        } else {
          throw new Error("No editing instruction provided.");
        }
      }

      const outputInstructions: string[] = [];
      if (!matchAspectRatio) outputInstructions.push("the output image aspect ratio does not need to match the subject image, choose what fits best creatively");
      if (seamlessLighting) outputInstructions.push("ensure the entire scene, including all elements, has consistent, natural, and seamless lighting and blending to look like a single cohesive photograph");
      if (preserveFace) outputInstructions.push("it is crucial to preserve the subject's face, keeping it identical to the original");
      if (upscaleFactor > 1) outputInstructions.push(`the final image must be upscaled to ${upscaleFactor}x its current resolution, enhancing details to make it high-definition`);
      
      if (outputInstructions.length > 0) {
          if (finalPrompt && !'.?!'.includes(finalPrompt.slice(-1))) {
              finalPrompt += '.';
          }
          finalPrompt += ` Additional instructions: ${outputInstructions.join('; ')}.`;
      }
      
      const objectFiles = objectImages.map(img => img.file);
      const results = await editImageWithGemini(
          originalImage.file, 
          finalPrompt, 
          objectFiles, 
          styleImage?.file,
          backgroundImage?.file,
          poseImage?.file
      );
      const newHistory = [...editHistory.slice(0, historyIndex + 1), results];
      setEditHistory(newHistory);
      setHistoryIndex(newHistory.length - 1);
    } catch (e: any) {
      setError(e.message || 'An unexpected error occurred.');
    } finally {
      setIsLoading(false);
    }
  }, [originalImage, prompt, upscaleFactor, editHistory, historyIndex, objectImages, styleImage, poseImage, backgroundImage, preserveFace, seamlessLighting, matchAspectRatio]);
  
  const base64StringToFile = async (base64String: string, filename: string): Promise<File> => {
      const res = await fetch(base64String);
      const blob = await res.blob();
      return new File([blob], filename, { type: blob.type });
  };

  const handleUseAsBase = async (imageBase64: string) => {
    if (!imageBase64) return;
    setError(null);
    try {
        const newFileName = `generated-base-${Date.now()}.png`;
        const newFile = await base64StringToFile(imageBase64, newFileName);
        const newImage = { url: imageBase64, file: newFile };
        
        setOriginalImage(newImage);

        const img = new Image();
        img.onload = () => {
            setOriginalAspectRatio((img.naturalWidth / img.naturalHeight).toString());
        };
        img.src = imageBase64;
        
        setPrompt('');
        setObjectImages([]);
        setStyleImage(null);
        setPoseImage(null);
        setBackgroundImage(null);
        
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
        setError("Failed to use the selected image as the new base.");
        console.error(e);
    }
  };

  const handleUndo = () => {
    if (historyIndex >= 0) {
      setHistoryIndex(historyIndex - 1);
    }
  };
  
  const handleRedo = () => {
    if (historyIndex < editHistory.length - 1) {
      setHistoryIndex(historyIndex + 1);
    }
  };

  const resetState = () => {
    setOriginalImage(null);
    setBackgroundImage(null);
    setObjectImages([]);
    setStyleImage(null);
    setPoseImage(null);
    setEditHistory([]);
    setHistoryIndex(-1);
    setPrompt('');
    setUpscaleFactor(1);
    setError(null);
    setIsLoading(false);
    setMatchAspectRatio(true);
    setOriginalAspectRatio('4/5');
    setBackgroundAspectRatio('16/9');
    ['file-upload-main', 'file-upload-background', 'file-upload-object', 'file-upload-style', 'file-upload-pose'].forEach(id => {
        const fileInput = document.getElementById(id) as HTMLInputElement;
        if (fileInput) fileInput.value = '';
    });
  };

  const hasInstruction = prompt.trim().length > 0 || objectImages.length > 0 || styleImage !== null || poseImage !== null || backgroundImage !== null;
  
  const handlePreview = (url: string, index: number) => {
      setPreviewImage(url);
      setPreviewImageIndex(index);
  };
  
  const closePreview = useCallback(() => {
    setPreviewImage(null);
    setPreviewImageIndex(null);
  }, []);
  
  const navigatePreview = useCallback((direction: 'next' | 'prev') => {
      if (previewImageIndex === null) return;
      const results = editHistory[historyIndex];
      if (!results || results.length <= 1) return;

      let newIndex;
      if (direction === 'prev') {
        newIndex = (previewImageIndex - 1 + results.length) % results.length;
      } else { // 'next'
        newIndex = (previewImageIndex + 1) % results.length;
      }
      
      const newImageUrl = `data:image/png;base64,${results[newIndex].imageB64}`;
      setPreviewImage(newImageUrl);
      setPreviewImageIndex(newIndex);
  }, [previewImageIndex, historyIndex, editHistory]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
        if (!previewImage) return;

        if (e.key === 'ArrowLeft') {
            e.preventDefault();
            navigatePreview('prev');
        } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            navigatePreview('next');
        } else if (e.key === 'Escape') {
            e.preventDefault();
            closePreview();
        }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImage, navigatePreview, closePreview]);

  return (
    <div className="min-h-screen bg-white text-stone-700 flex flex-col p-4 sm:p-6 lg:p-8">
      <header className="text-center mb-10 pt-8">
        <h1 className="text-4xl sm:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-[#A89185] to-[#8A736A]">
          QOAR AI Photo Studio
        </h1>
      </header>

      <main className="flex-grow container mx-auto max-w-7xl">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
          {/* Controls Panel */}
          <div className="bg-white rounded-2xl p-6 shadow-lg border border-stone-200/80 flex flex-col space-y-6">
            {/* 1. UPLOAD SUBJECT */}
            <div>
              <label htmlFor="file-upload-main" className="block text-lg font-semibold text-stone-800 mb-2">1. Upload Subject</label>
              <div {...subjectDropHandler.dragProps} className={`mt-2 flex justify-center p-6 border-2 border-dashed rounded-xl transition-colors duration-300 ${subjectDropHandler.isDragging ? 'border-amber-500 bg-amber-100' : 'border-stone-300 bg-stone-50 hover:bg-amber-100'}`}>
                <div className="space-y-1 text-center">
                  <UploadIcon className="mx-auto h-12 w-12 text-stone-400" />
                  <div className="flex justify-center text-sm text-stone-600">
                    <label htmlFor="file-upload-main" className="relative cursor-pointer rounded-md font-medium text-[#8A736A] hover:text-[#5D4A43] transition-colors">
                      <span>{originalImage ? 'Change subject' : 'Upload a file'}</span>
                      <input id="file-upload-main" type="file" className="sr-only" accept="image/png, image/jpeg, image/webp" onChange={(e) => handleFileChange(e, 'original')} />
                    </label>
                    <p className="pl-1">or drag and drop</p>
                  </div>
                  <p className="text-xs text-stone-500">PNG, JPG, WEBP</p>
                </div>
              </div>
               {originalImage && <p className="text-sm text-stone-600 mt-2">Loaded: {originalImage.file.name}</p>}
            </div>

            {/* 2. SUBJECT TOOLS (Optional) */}
            <div className={`p-4 bg-stone-50 rounded-xl border border-stone-200 transition-opacity duration-300 ${!originalImage ? 'opacity-50' : ''}`}>
                <label className="flex items-center text-lg font-semibold text-stone-800">
                    <BrushIcon className="h-5 w-5 mr-2 text-stone-500" />
                    2. Subject Tools <span className="text-sm text-stone-500 ml-2 font-normal">(Optional)</span>
                </label>
                
                <div className="mt-4 space-y-6">
                    {/* Add Object Tool */}
                    <div>
                         <label className="flex items-center gap-2 text-sm font-medium text-stone-600 mb-2">
                            <CubeIcon className="h-5 w-5" />
                            Add Object(s)
                         </label>
                         <div {...objectDropHandler.dragProps} className={`mt-1 flex justify-center px-2 py-2 border-2 border-dashed rounded-xl transition-colors duration-300 ${objectDropHandler.isDragging && originalImage ? 'border-amber-500 bg-amber-100' : 'border-stone-300 bg-stone-50 hover:bg-amber-100'}`}>
                            <div className="space-y-1 text-center text-sm w-full">
                                <label htmlFor="file-upload-object" className={`relative rounded-md font-medium text-[#8A736A] hover:text-[#5D4A43] transition-colors ${originalImage ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                                <span>{objectImages.length > 0 ? 'Add more objects' : 'Upload object(s)'}</span>
                                <input id="file-upload-object" type="file" multiple className="sr-only" accept="image/png, image/jpeg, image/webp" onChange={(e) => handleFileChange(e, 'object')} disabled={!originalImage}/>
                                </label>
                                <span className="text-stone-600"> or drop</span>
                            </div>
                        </div>
                        {objectImages.length > 0 && (
                            <div className="mt-2 flex space-x-3 overflow-x-auto pb-2">
                                {objectImages.map((img, index) => (
                                <div key={`${img.file.name}-${index}`} className="relative flex-shrink-0 w-20 h-20 group">
                                    <img src={img.url} alt={`Object ${index + 1}`} className="w-full h-full object-cover rounded-lg shadow-sm border border-stone-200" />
                                    <button onClick={() => handleRemoveObjectImage(index)} className="absolute top-0 right-0 -mt-1 -mr-1 p-0.5 bg-white rounded-full text-stone-500 hover:text-red-600 hover:bg-red-100 transition-all duration-200 shadow opacity-0 group-hover:opacity-100" title={`Remove ${img.file.name}`}>
                                    <XCircleIcon className="h-5 w-5" />
                                    </button>
                                </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <hr className="border-stone-200/80" />
                    
                    {/* Add Background Tool */}
                    <div className="space-y-2">
                        <label className="flex items-center gap-2 text-sm font-medium text-stone-600">
                           <PhotoIcon className="h-5 w-5" />
                           Add Background
                        </label>
                        <div {...backgroundDropHandler.dragProps} className={`flex justify-center p-6 border-2 border-dashed rounded-xl transition-colors duration-300 ${backgroundDropHandler.isDragging && originalImage ? 'border-amber-500 bg-amber-100' : 'border-stone-300 bg-stone-50 hover:bg-amber-100'}`}>
                            <div className="space-y-1 text-center">
                                <UploadIcon className="mx-auto h-12 w-12 text-stone-400" />
                                <div className="flex justify-center text-sm text-stone-600">
                                <label htmlFor="file-upload-background" className={`relative rounded-md font-medium text-[#8A736A] hover:text-[#5D4A43] transition-colors ${originalImage ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                                    <span>{backgroundImage ? 'Change background' : 'Upload a file'}</span>
                                    <input id="file-upload-background" type="file" className="sr-only" accept="image/png, image/jpeg, image/webp" onChange={(e) => handleFileChange(e, 'background')} disabled={!originalImage} />
                                </label>
                                <p className="pl-1">or drag and drop</p>
                                </div>
                                <p className="text-xs text-stone-500">PNG, JPG, WEBP</p>
                            </div>
                        </div>
                        {backgroundImage && (
                            <div className="mt-2 flex items-center justify-between">
                                <p className="text-sm text-stone-600 truncate pr-2">Loaded: {backgroundImage.file.name}</p>
                                <button onClick={() => setBackgroundImage(null)} className="p-0.5 text-stone-500 hover:text-red-600" title={`Remove ${backgroundImage.file.name}`}>
                                    <XCircleIcon className="h-5 w-5 flex-shrink-0" />
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            
            {/* 3. ADD REFERENCES (Optional) */}
            <div className={`transition-opacity duration-300 ${!originalImage ? 'opacity-50' : ''}`}>
              <label className="block text-lg font-semibold text-stone-800 mb-2">3. Add References <span className="text-sm text-stone-500 font-normal">(Optional)</span></label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Style Reference */}
                  <div className="bg-stone-50 p-4 rounded-xl border border-stone-200">
                      <div className="flex items-center gap-2 text-md font-semibold text-stone-700 mb-2">
                          <BrushIcon className="h-5 w-5"/>
                          Style Reference
                      </div>
                      <p className="text-xs text-stone-500 mb-3">Transfer color, texture, and mood from an image.</p>
                      <div {...styleDropHandler.dragProps} className={`flex justify-center p-3 border-2 border-dashed rounded-lg transition-colors duration-300 ${styleDropHandler.isDragging && originalImage ? 'border-amber-500 bg-amber-100' : 'border-stone-300/70 hover:bg-amber-100'}`}>
                          <div className="space-y-1 text-center text-sm w-full">
                              <label htmlFor="file-upload-style" className={`relative rounded-md font-medium text-[#8A736A] hover:text-[#5D4A43] transition-colors ${originalImage ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                                  <span>{styleImage ? 'Change' : 'Upload'}</span>
                                  <input id="file-upload-style" type="file" className="sr-only" accept="image/png, image/jpeg, image/webp" onChange={(e) => handleFileChange(e, 'style')} disabled={!originalImage}/>
                              </label>
                              <span className="text-stone-600 text-xs"> or drop</span>
                          </div>
                      </div>
                      {styleImage && (
                          <div className="mt-2 relative inline-block w-16 h-16 group">
                              <img src={styleImage.url} alt="Style reference" className="w-full h-full object-cover rounded-md shadow-sm border border-stone-200" />
                              <button onClick={handleRemoveStyleImage} className="absolute top-0 right-0 -m-1 p-0.5 bg-white rounded-full text-stone-500 hover:text-red-600 hover:bg-red-100 transition-all shadow" title="Remove style image">
                                  <XCircleIcon className="h-5 w-5" />
                              </button>
                          </div>
                      )}
                  </div>
                  {/* Pose Reference */}
                   <div className="bg-stone-50 p-4 rounded-xl border border-stone-200">
                      <div className="flex items-center gap-2 text-md font-semibold text-stone-700 mb-2">
                          <UserIcon className="h-5 w-5"/>
                          Pose Reference
                      </div>
                      <p className="text-xs text-stone-500 mb-3">Copy the subject's pose. Best for full-body shots.</p>
                      <div {...poseDropHandler.dragProps} className={`flex justify-center p-3 border-2 border-dashed rounded-lg transition-colors duration-300 ${poseDropHandler.isDragging && originalImage ? 'border-amber-500 bg-amber-100' : 'border-stone-300/70 hover:bg-amber-100'}`}>
                          <div className="space-y-1 text-center text-sm w-full">
                              <label htmlFor="file-upload-pose" className={`relative rounded-md font-medium text-[#8A736A] hover:text-[#5D4A43] transition-colors ${originalImage ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                                  <span>{poseImage ? 'Change' : 'Upload'}</span>
                                  <input id="file-upload-pose" type="file" className="sr-only" accept="image/png, image/jpeg, image/webp" onChange={(e) => handleFileChange(e, 'pose')} disabled={!originalImage}/>
                              </label>
                              <span className="text-stone-600 text-xs"> or drop</span>
                          </div>
                      </div>
                      {poseImage && (
                          <div className="mt-2 relative inline-block w-16 h-16 group">
                              <img src={poseImage.url} alt="Pose reference" className="w-full h-full object-cover rounded-md shadow-sm border border-stone-200" />
                              <button onClick={handleRemovePoseImage} className="absolute top-0 right-0 -m-1 p-0.5 bg-white rounded-full text-stone-500 hover:text-red-600 hover:bg-red-100 transition-all shadow" title="Remove pose image">
                                  <XCircleIcon className="h-5 w-5" />
                              </button>
                          </div>
                      )}
                  </div>
              </div>
            </div>
            
            {/* 4. SELECTION SECTION */}
            <div className={`transition-opacity duration-300 ${!originalImage ? 'opacity-50' : ''}`}>
                <label className="block text-lg font-semibold text-stone-800 mb-2">4. Selection Section</label>
                <div className="space-y-4 bg-stone-50 p-4 rounded-xl border border-stone-200">
                    <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={matchAspectRatio}
                            onChange={(e) => setMatchAspectRatio(e.target.checked)}
                            disabled={!originalImage}
                            className="h-5 w-5 rounded border-stone-300 text-[#A89185] focus:ring-[#A89185]/50 transition-colors disabled:opacity-70"
                            aria-describedby="match-ratio-description"
                        />
                        <div>
                            <span className="text-sm font-medium text-stone-600">Match Subject Aspect Ratio</span>
                            <p id="match-ratio-description" className="text-xs text-stone-500">Output will have the same ratio as the subject. Uncheck for creative freedom.</p>
                        </div>
                    </label>
                </div>
            </div>

            {/* 5. DESCRIBE EDIT */}
            <div>
              <label htmlFor="prompt" className="block text-lg font-semibold text-stone-800 mb-2">5. Describe Your Edit <span className="text-sm text-stone-500 font-normal">(Optional)</span></label>
              <textarea
                id="prompt" rows={3}
                className="w-full bg-stone-50 border border-stone-300 rounded-lg shadow-sm p-3 focus:ring-2 focus:ring-[#A89185]/50 focus:border-[#A89185] transition-all duration-200 placeholder:text-stone-400"
                placeholder="e.g., 'Make the subject wear sunglasses'"
                value={prompt} onChange={(e) => setPrompt(e.target.value)} disabled={!originalImage}
              />
            </div>
            
            {/* 6. OUTPUT SETTINGS */}
            <div className={`transition-opacity duration-300 ${!originalImage ? 'opacity-50' : ''}`}>
              <label className="block text-lg font-semibold text-stone-800 mb-2">6. Output Settings</label>
              <div className="space-y-4 bg-stone-50 p-4 rounded-xl border border-stone-200">
                <div className="space-y-3">
                    <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={preserveFace}
                            onChange={(e) => setPreserveFace(e.target.checked)}
                            disabled={!originalImage}
                            className="h-5 w-5 rounded border-stone-300 text-[#A89185] focus:ring-[#A89185]/50 transition-colors disabled:opacity-70"
                            aria-describedby="preserve-face-description"
                        />
                        <div>
                            <span className="text-sm font-medium text-stone-600">Preserve Face</span>
                            <p id="preserve-face-description" className="text-xs text-stone-500">Keep the subject's face unchanged.</p>
                        </div>
                    </label>
                    <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={seamlessLighting}
                            onChange={(e) => setSeamlessLighting(e.target.checked)}
                            disabled={!originalImage}
                            className="h-5 w-5 rounded border-stone-300 text-[#A89185] focus:ring-[#A89185]/50 transition-colors disabled:opacity-70"
                            aria-describedby="seamless-lighting-description"
                        />
                        <div>
                            <span className="text-sm font-medium text-stone-600">Seamless Lighting & Blending</span>
                            <p id="seamless-lighting-description" className="text-xs text-stone-500">Ensure consistent lighting across all elements.</p>
                        </div>
                    </label>
                </div>
                <hr className="border-stone-200/80" />
                <div>
                  <label className="block text-sm font-medium text-stone-600">Upscale Resolution <span className="text-xs text-stone-500">(Optional)</span></label>
                  <p className="text-xs text-stone-500 mb-2">Increase the image resolution for better quality.</p>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {[1, 2, 4, 8].map((factor) => (
                      <button
                        key={factor}
                        onClick={() => setUpscaleFactor(factor)}
                        disabled={!originalImage}
                        className={`w-full text-sm inline-flex items-center justify-center px-4 py-2 border rounded-lg font-semibold transition-all duration-200 disabled:opacity-50 ${
                          upscaleFactor === factor
                            ? 'bg-[#A89185] text-white border-[#A89185] shadow-sm'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-amber-100'
                        }`}
                      >
                        {factor === 1 ? 'None' : `${factor}x`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            
            {/* ACTIONS */}
            <div className="flex flex-col gap-4 pt-2">
               <button onClick={handleEditRequest} disabled={isLoading || !originalImage || !hasInstruction} className="w-full inline-flex items-center justify-center px-6 py-3 border border-transparent text-base font-bold rounded-lg shadow-lg text-white bg-[#A89185] hover:bg-[#8A736A] disabled:bg-stone-400 disabled:shadow-none disabled:cursor-not-allowed transition-all duration-300 transform hover:scale-105 focus-visible-custom">
                {isLoading ? 'Generating...' : 'Generate'}
              </button>
              <div className="grid grid-cols-2 gap-3">
                <button title="Undo" onClick={handleUndo} disabled={historyIndex < 0} className="inline-flex items-center justify-center p-3 border border-stone-300 text-sm font-medium rounded-lg text-stone-600 bg-white hover:bg-amber-100 disabled:opacity-50 transition-colors">Undo</button>
                <button title="Redo" onClick={handleRedo} disabled={historyIndex >= editHistory.length - 1} className="inline-flex items-center justify-center p-3 border border-stone-300 text-sm font-medium rounded-lg text-stone-600 bg-white hover:bg-amber-100 disabled:opacity-50 transition-colors">Redo</button>
              </div>
            </div>

            <div className="pt-2"><hr className="border-stone-200" /></div>

            {(originalImage || editHistory.length > 0) && <button onClick={resetState} className="text-sm text-stone-500 hover:text-stone-700 transition-colors duration-200 pt-2">Start Over</button>}
            {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg relative" role="alert"><strong className="font-bold">Error: </strong><span className="block sm:inline">{error}</span><button onClick={() => setError(null)} className="absolute top-0 bottom-0 right-0 px-4 py-3" aria-label="Close"><XCircleIcon className="h-6 w-6 text-red-400 hover:text-red-600 transition-colors" /></button></div>}
          </div>

          {/* Image Display Area */}
          <div className="flex flex-col gap-8">
            <ImageDisplay 
                title={backgroundImage ? "Subject" : "Original"}
                imageUrl={originalImage?.url} 
                aspectRatio={originalAspectRatio}
            />
             
             {backgroundImage && (
                <ImageDisplay 
                    title="Background"
                    imageUrl={backgroundImage.url}
                    aspectRatio={backgroundAspectRatio}
                />
             )}
             
             {(editHistory.length > 0 || isLoading) && (
                <div id="results-section">
                    <h2 className="text-2xl font-bold text-stone-800 mb-6">AI Generations</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {isLoading ? (
                            [0, 1, 2].map(i => <ImageViewer key={i} title={`Result ${i + 1}`} imageUrl={null} isLoading={true} onPreview={() => {}} />)
                        ) : (
                            editHistory[historyIndex]?.map((result, index) => {
                                const imageUrl = result ? `data:image/png;base64,${result.imageB64}` : null;
                                return <ImageViewer key={index} title={`Result ${index + 1}`} imageUrl={imageUrl} onPreview={(url) => handlePreview(url, index)} onUseAsBase={handleUseAsBase} />;
                            })
                        )}
                    </div>
                    {editHistory.length > 0 && !isLoading && (
                        <div className="mt-8 p-4 bg-stone-100 text-stone-600 rounded-xl border border-stone-200/80 text-center">
                            <p>Are you satisfied? If not, you can tweak it and regenerate, or ask your friends for advice.</p>
                        </div>
                    )}
                </div>
            )}
          </div>
        </div>
      </main>

      <footer className="text-center text-stone-500 mt-16 text-sm max-w-4xl mx-auto px-4">
        <div className="mb-6 p-4 bg-stone-100 rounded-xl border border-stone-200/80">
            <p className="leading-relaxed text-stone-600">
              Made by Irfan, powered by Nano Banana, learning from all the complaints, dramas, and experiences of the executors
            </p>
        </div>
        <p>&copy; 2025 PT QOAR MEDIA KREATIF. All rights reserved.</p>
      </footer>

      {previewImage && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in-fast"
          onClick={closePreview}
        >
          <button
              onClick={(e) => { e.stopPropagation(); navigatePreview('prev'); }}
              className="absolute left-4 top-1/2 -translate-y-1/2 p-2 bg-white/20 rounded-full text-white hover:bg-white/40 transition-colors z-10 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Previous image"
              disabled={editHistory[historyIndex]?.length <= 1}
          >
              <ChevronLeftIcon className="w-8 h-8" />
          </button>
          <div
            className="relative bg-white rounded-2xl shadow-2xl p-6 max-w-5xl max-h-[95vh] w-full flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-grow overflow-auto flex items-center justify-center">
                <img src={previewImage} alt="Preview" className="max-w-full max-h-full object-contain rounded-lg" />
            </div>
            <div className="flex-shrink-0 flex flex-col sm:flex-row justify-center items-center gap-4 pt-4 border-t border-stone-200">
                <button 
                    onClick={closePreview}
                    className="w-full sm:w-auto px-6 py-2 bg-stone-200 text-stone-800 font-semibold rounded-lg hover:bg-stone-300 transition-colors focus-visible-custom"
                >
                    Close
                </button>
                <a
                    href={previewImage}
                    download="generated-image.png"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2 bg-[#A89185] text-white font-semibold rounded-lg hover:bg-[#8A736A] transition-colors focus-visible-custom"
                >
                    <DownloadIcon className="w-5 h-5" />
                    Download Image
                </a>
            </div>
            <button 
                onClick={closePreview}
                className="absolute top-3 right-3 p-2 bg-white/60 rounded-full text-stone-700 hover:bg-white/90 transition-colors"
                aria-label="Close preview"
            >
                <XCircleIcon className="w-7 h-7" />
            </button>
          </div>
          <button
              onClick={(e) => { e.stopPropagation(); navigatePreview('next'); }}
              className="absolute right-4 top-1/2 -translate-y-1/2 p-2 bg-white/20 rounded-full text-white hover:bg-white/40 transition-colors z-10 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Next image"
              disabled={editHistory[historyIndex]?.length <= 1}
          >
              <ChevronRightIcon className="w-8 h-8" />
          </button>
        </div>
      )}

      <style>{`
        @keyframes fade-in { 0% { opacity: 0; transform: translateY(-5px); } 100% { opacity: 1; transform: translateY(0); } }
        .animate-fade-in { animation: fade-in 0.3s ease-out; }
        @keyframes fade-in-fast { 0% { opacity: 0; } 100% { opacity: 1; } }
        .animate-fade-in-fast { animation: fade-in-fast 0.2s ease-out; }
      `}</style>
    </div>
  );
};

export default App;