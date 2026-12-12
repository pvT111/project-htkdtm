
import { useState } from 'react';
import {
  BedDouble,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

function isValidImageUrl(value) {
  if (typeof value !== 'string') return false;

  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

export default function RoomGallery({
  images = [],
  title = 'Phòng trọ'
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedImages, setFailedImages] = useState([]);

  const validImages = Array.isArray(images)
    ? [...new Set(images.filter(isValidImageUrl))]
    : [];

  const total = validImages.length;
  const currentIndex = selectedIndex < total
    ? selectedIndex
    : 0;

  const currentImage = validImages[currentIndex];

  function previousImage() {
    if (total > 0) {
      setSelectedIndex(
        (currentIndex - 1 + total) % total
      );
    }
  }

  function nextImage() {
    if (total > 0) {
      setSelectedIndex(
        (currentIndex + 1) % total
      );
    }
  }

  function markFailed(image) {
    setFailedImages(previous =>
      previous.includes(image)
        ? previous
        : [...previous, image]
    );
  }

  return (
    <div className="min-w-0 bg-slate-100">
      <div className="relative overflow-hidden">

        {currentImage &&
          !failedImages.includes(currentImage) ? (
          <img
            src={currentImage}
            alt={`${title} - ảnh ${currentIndex + 1}`}
            onError={() => markFailed(currentImage)}
            className="h-72 w-full object-cover sm:h-96 lg:h-[430px]"
          />
        ) : (
          <div className="flex h-72 flex-col items-center justify-center gap-3 text-slate-400 sm:h-96 lg:h-[430px]">
            <BedDouble className="h-14 w-14" />
            <p className="text-sm">
              Không có hình ảnh khả dụng
            </p>
          </div>
        )}

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={previousImage}
              aria-label="Ảnh trước"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-3 shadow"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={nextImage}
              aria-label="Ảnh tiếp theo"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-3 shadow"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}

        {total > 0 && (
          <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-3 py-1 text-sm text-white">
            {currentIndex + 1}/{total}
          </span>
        )}

      </div>

      {total > 1 && (
        <div className="flex gap-3 overflow-x-auto p-3">

          {validImages.map((image, index) => (
            <button
              type="button"
              key={image}
              onClick={() => setSelectedIndex(index)}
              aria-label={`Xem ảnh ${index + 1}`}
              aria-pressed={currentIndex === index}
              className={`shrink-0 overflow-hidden rounded-xl border-2 ${
                currentIndex === index
                  ? 'border-teal-600'
                  : 'border-transparent'
              }`}
            >
              {failedImages.includes(image) ? (
                <div className="flex h-16 w-24 items-center justify-center bg-slate-200">
                  <BedDouble className="h-6 w-6 text-slate-400" />
                </div>
              ) : (
                <img
                  src={image}
                  alt={`Ảnh thu nhỏ ${index + 1}`}
                  loading="lazy"
                  onError={() => markFailed(image)}
                  className="h-16 w-24 object-cover"
                />
              )}
            </button>
          ))}

        </div>
      )}
    </div>
  );
}
