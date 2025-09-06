import React, { useRef, useEffect, useState, forwardRef, useImperativeHandle, ForwardedRef } from 'react';

interface CanvasEditorProps {
  imageUrl: string | null | undefined;
  brushSize: number;
  isBrushEnabled: boolean;
  aspectRatio: string;
  brushColor: string;
  title: string;
  isErasing?: boolean;
}

export interface CanvasEditorRef {
  getMaskAsBase64: () => Promise<string | undefined>;
  clearMask: () => void;
}

const CanvasEditor = forwardRef<CanvasEditorRef, CanvasEditorProps>(
  ({ imageUrl, brushSize, isBrushEnabled, aspectRatio, brushColor, title, isErasing = false }, ref: ForwardedRef<CanvasEditorRef>) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const maskCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas'));
    const [isDrawing, setIsDrawing] = useState(false);
    const [imageElement, setImageElement] = useState<HTMLImageElement | null>(null);
    const [maskVersion, setMaskVersion] = useState(0); // For forcing redraw on clear
    const [cursorStyle, setCursorStyle] = useState({ display: 'none', top: 0, left: 0 });

    // Effect to load the image from URL and reset mask
    useEffect(() => {
      if (imageUrl) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = imageUrl;
        img.onload = () => {
          setImageElement(img);
          // Set mask canvas size and clear it
          const maskCanvas = maskCanvasRef.current;
          maskCanvas.width = img.naturalWidth;
          maskCanvas.height = img.naturalHeight;
          const maskCtx = maskCanvas.getContext('2d');
          maskCtx?.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
          setMaskVersion(v => v + 1); // Trigger redraw
        };
      } else {
        setImageElement(null);
      }
    }, [imageUrl]);

    // Effect to draw/redraw the image and mask whenever aspect ratio or other props change
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        // Sync canvas resolution with its displayed size, which is controlled by aspect ratio
        canvas.width = canvas.offsetWidth;
        canvas.height = canvas.offsetHeight;
        
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (!imageElement) return;
        
        // Calculate aspect ratios
        const canvasAspect = canvas.width / canvas.height;
        const imageAspect = imageElement.naturalWidth / imageElement.naturalHeight;

        let drawWidth, drawHeight, drawX, drawY;

        if (imageAspect > canvasAspect) {
            drawWidth = canvas.width;
            drawHeight = drawWidth / imageAspect;
            drawX = 0;
            drawY = (canvas.height - drawHeight) / 2;
        } else {
            drawHeight = canvas.height;
            drawWidth = drawHeight * imageAspect;
            drawY = 0;
            drawX = (canvas.width - drawWidth) / 2;
        }

        // Draw the main image
        ctx.drawImage(imageElement, drawX, drawY, drawWidth, drawHeight);

        // Draw the mask on top if enabled
        if(isBrushEnabled) {
            ctx.globalAlpha = 0.4;
            ctx.drawImage(maskCanvasRef.current, drawX, drawY, drawWidth, drawHeight);
            ctx.globalAlpha = 1.0;
        }

    }, [imageElement, isBrushEnabled, brushSize, aspectRatio, maskVersion, brushColor, isErasing]);

    const getCoords = (e: React.MouseEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
      const canvas = canvasRef.current;
      const image = imageElement;
      if (!canvas || !image) return null;
      
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const canvasX = (e.clientX - rect.left) * scaleX;
      const canvasY = (e.clientY - rect.top) * scaleY;
      
      const canvasAspect = canvas.width / canvas.height;
      const imageAspect = image.naturalWidth / image.naturalHeight;
      let drawWidth, drawHeight, drawX, drawY;
      if (imageAspect > canvasAspect) {
        drawWidth = canvas.width;
        drawHeight = drawWidth / imageAspect;
        drawX = 0;
        drawY = (canvas.height - drawHeight) / 2;
      } else {
        drawHeight = canvas.height;
        drawWidth = drawHeight * imageAspect;
        drawY = 0;
        drawX = (canvas.width - drawWidth) / 2;
      }

      if (canvasX < drawX || canvasX > drawX + drawWidth || canvasY < drawY || canvasY > drawY + drawHeight) {
          return null; // Click was outside the image
      }

      const imgX = (canvasX - drawX) / drawWidth * image.naturalWidth;
      const imgY = (canvasY - drawY) / drawHeight * image.naturalHeight;

      return { x: imgX, y: imgY };
    };

    const startDrawing = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!isBrushEnabled) return;
      setIsDrawing(true);
      draw(e);
    };

    const stopDrawing = () => {
      setIsDrawing(false);
      const maskCtx = maskCanvasRef.current.getContext('2d');
      maskCtx?.beginPath();
    };

    const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!isDrawing || !isBrushEnabled) return;
      const coords = getCoords(e);
      if (!coords) return;
      
      const maskCtx = maskCanvasRef.current.getContext('2d');
      if (!maskCtx) return;

      maskCtx.globalCompositeOperation = isErasing ? 'destination-out' : 'source-over';
      maskCtx.lineWidth = brushSize * (imageElement!.naturalWidth / canvasRef.current!.width);
      maskCtx.lineCap = 'round';
      maskCtx.strokeStyle = brushColor;
      maskCtx.lineTo(coords.x, coords.y);
      maskCtx.stroke();
      maskCtx.beginPath();
      maskCtx.moveTo(coords.x, coords.y);

      requestAnimationFrame(() => {
        const canvas = canvasRef.current;
        if (!canvas || !imageElement) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        
        const canvasAspect = canvas.width / canvas.height;
        const imageAspect = imageElement.naturalWidth / imageElement.naturalHeight;
        let drawWidth, drawHeight, drawX, drawY;
        if (imageAspect > canvasAspect) {
            drawWidth = canvas.width;
            drawHeight = drawWidth / imageAspect;
            drawX = 0;
            drawY = (canvas.height - drawHeight) / 2;
        } else {
            drawHeight = canvas.height;
            drawWidth = drawHeight * imageAspect;
            drawY = 0;
            drawX = (canvas.width - drawWidth) / 2;
        }

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(imageElement, drawX, drawY, drawWidth, drawHeight);
        ctx.globalAlpha = 0.4;
        ctx.drawImage(maskCanvasRef.current, drawX, drawY, drawWidth, drawHeight);
        ctx.globalAlpha = 1.0;
      });
    };

    const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (isBrushEnabled) {
          const rect = e.currentTarget.getBoundingClientRect();
          setCursorStyle({
              display: 'block',
              top: e.clientY - rect.top,
              left: e.clientX - rect.left,
          });
      }
      draw(e);
    };

    const handleMouseLeave = () => {
        setCursorStyle({ display: 'none', top: 0, left: 0 });
        stopDrawing();
    };
    
    useImperativeHandle(ref, () => ({
      getMaskAsBase64: () => new Promise((resolve) => {
          const tempCanvas = document.createElement('canvas');
          const mask = maskCanvasRef.current;
          tempCanvas.width = mask.width;
          tempCanvas.height = mask.height;
          const tempCtx = tempCanvas.getContext('2d');
          if (!tempCtx) return resolve(undefined);

          tempCtx.fillStyle = 'black';
          tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
          tempCtx.drawImage(mask, 0, 0);
          tempCtx.globalCompositeOperation = 'source-in';
          tempCtx.fillStyle = 'white';
          tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
          
          const base64 = tempCanvas.toDataURL('image/png').split(',')[1];
          resolve(base64);
      }),
      clearMask: () => {
          const maskCtx = maskCanvasRef.current.getContext('2d');
          maskCtx?.clearRect(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height);
          setMaskVersion(v => v + 1);
      }
    }));

    return (
      <div className="w-full bg-white rounded-2xl shadow-lg p-6 flex flex-col items-center justify-center transition-all duration-300 border border-stone-200/80" style={{ aspectRatio }}>
        <h3 className="text-lg font-semibold text-stone-800 mb-4 self-start">{title}</h3>
        <div className="relative w-full h-full border border-stone-200 rounded-xl flex items-center justify-center overflow-hidden bg-stone-50">
          {imageUrl ? (
            <>
              {isBrushEnabled && (
                  <div
                      className="absolute rounded-full pointer-events-none -translate-x-1/2 -translate-y-1/2 shadow-md transition-all duration-75"
                      style={{
                          ...cursorStyle,
                          width: `${brushSize}px`,
                          height: `${brushSize}px`,
                          backgroundColor: isErasing ? 'rgba(255, 255, 255, 0.5)' : brushColor,
                          border: isErasing ? '2px solid #333' : `2px solid rgba(255, 255, 255, 0.8)`,
                          opacity: isErasing ? 1 : 0.5,
                      }}
                  />
              )}
              <canvas
                ref={canvasRef}
                className={`w-full h-full object-contain ${isBrushEnabled ? 'cursor-none' : ''}`}
                onMouseDown={startDrawing}
                onMouseUp={stopDrawing}
                onMouseLeave={handleMouseLeave}
                onMouseMove={handleMouseMove}
              />
            </>
          ) : (
            <div className="text-center text-stone-500">
              <p className="font-medium">Upload an image to start</p>
            </div>
          )}
        </div>
      </div>
    );
  }
);

export default CanvasEditor;