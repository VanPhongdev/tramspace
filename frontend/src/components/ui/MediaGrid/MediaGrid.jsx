import React from 'react';
import './MediaGrid.css';

export default function MediaGrid({ images = [], maxDisplay = 4 }) {
  if (!images || images.length === 0) return null;

  const displayImages = images.slice(0, maxDisplay);
  const remainingCount = images.length - maxDisplay;
  
  // Xác định layout class dựa trên số ảnh
  const layoutClass = displayImages.length >= 4 ? 4 : displayImages.length;

  return (
    <div className={`ui-media-grid ui-media-grid--${layoutClass}`}>
      {displayImages.map((img, index) => {
        const isLastImage = index === maxDisplay - 1;
        const showOverlay = isLastImage && remainingCount > 0;

        return (
          <div key={index} className="ui-media-cell">
            <img src={img.url || img} alt={`Media ${index}`} />
            {showOverlay && (
              <div className="ui-media-overlay">
                +{remainingCount}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
