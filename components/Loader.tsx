import React from 'react';

const Loader = () => {
  return (
    <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex flex-col items-center justify-center z-10">
      <div className="flex items-center justify-center space-x-2">
        <div className="w-4 h-4 rounded-full bg-[#A89185] animate-pulse [animation-delay:-0.3s]"></div>
        <div className="w-4 h-4 rounded-full bg-[#A89185] animate-pulse [animation-delay:-0.15s]"></div>
        <div className="w-4 h-4 rounded-full bg-[#A89185] animate-pulse"></div>
      </div>
      <p className="mt-4 text-base font-medium text-[#8A736A] text-center px-2">Applying creative magic...</p>
    </div>
  );
};

export default Loader;