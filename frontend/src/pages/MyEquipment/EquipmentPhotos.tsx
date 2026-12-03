import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { EquipmentImage } from '../../api/types';
import { Button } from '../../components/ui/Button';

const maxPhotos = 5;
const maxPhotoBytes = 5 * 1024 * 1024;
const photoType = /^image\/(jpeg|png|webp)$/;

function FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return url ? <img src={url} alt={file.name} className="aspect-square w-full rounded-control object-cover" /> : null;
}

export function EquipmentPhotos({ saved, files, onAdd, onRemoveFile, onRemovePhoto }: {
  saved: EquipmentImage[];
  files: File[];
  onAdd: (files: File[]) => void;
  onRemoveFile: (file: File) => void;
  onRemovePhoto: (id: string) => void;
}) {
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const count = saved.length + files.length;

  function choosePhotos(event: ChangeEvent<HTMLInputElement>) {
    const selection = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!selection.length) return;
    if (count + selection.length > maxPhotos) {
      setError('Можно добавить не больше 5 фото.');
      return;
    }
    if (selection.some((file) => !photoType.test(file.type))) {
      setError('Выберите изображения JPEG, PNG или WebP.');
      return;
    }
    if (selection.some((file) => file.size === 0 || file.size > maxPhotoBytes)) {
      setError('Выберите непустые файлы размером до 5 МБ.');
      return;
    }
    setError('');
    onAdd(selection);
  }

  return (
    <div className="grid gap-2">
      <p className="font-semibold">Фотографии</p>
      <p className="text-muted-foreground" id="equipment-photo-help">До 5 фото в формате JPEG, PNG или WebP, до 5 МБ каждое.</p>
      {count > 0 && (
        <ul aria-label="Фотографии объявления" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {saved.map((photo, index) => (
            <li key={photo.id} className="min-w-0">
              <img src={photo.url} alt={`Фото ${index + 1}`} className="aspect-square w-full rounded-control object-cover" />
              <Button variant="link" aria-label={`Удалить фото ${index + 1}`} onClick={() => onRemovePhoto(photo.id)}>Удалить</Button>
            </li>
          ))}
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="min-w-0">
              <FilePreview file={file} />
              <Button variant="link" aria-label={`Убрать ${file.name}`} onClick={() => onRemoveFile(file)}>Убрать</Button>
            </li>
          ))}
        </ul>
      )}
      <input ref={fileInput} hidden type="file" multiple accept="image/jpeg,image/png,image/webp"
        disabled={count >= maxPhotos} onChange={choosePhotos}
      />
      <Button variant="outline" className="justify-self-start" disabled={count >= maxPhotos}
        onClick={() => fileInput.current?.click()}
        aria-describedby={error ? 'equipment-photo-help equipment-photo-error' : 'equipment-photo-help'}
        aria-invalid={Boolean(error)}
      >
        Выбрать файлы
      </Button>
      {error && <p className="text-destructive" id="equipment-photo-error" role="alert">{error}</p>}
    </div>
  );
}
