import { useState } from 'react';
import type { EquipmentImage } from '../../api/types';

export function EquipmentGallery({ title, images }: { title: string; images: EquipmentImage[] }) {
  const [selected, setSelected] = useState(0);
  const photo = images[selected] ?? images[0];
  if (!photo) return null;

  return (
    <figure className="mt-4 grid gap-2">
      <img src={photo.url} alt={title} className="aspect-[4/3] w-full rounded-control bg-muted object-contain" />
      {images.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Фотографии оборудования">
          {images.map((image, index) => (
            <button type="button" key={image.id} aria-label={`Показать фото ${index + 1}`}
              aria-pressed={photo.id === image.id} onClick={() => setSelected(index)}
              className="size-14 overflow-hidden rounded-control border border-input aria-pressed:border-primary">
              <img src={image.url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </figure>
  );
}
