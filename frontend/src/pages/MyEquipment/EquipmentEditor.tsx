import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EquipmentWriteError, ownerEquipmentClient } from '../../api/client';
import type { Category, Equipment, EquipmentInput } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../hooks/useAuth';
import { loadCategories } from '../../hooks/useCatalog';
import { useResource } from '../../hooks/useResource';
import { paths } from '../../routes';
import { EquipmentFeedback } from './EquipmentFeedback';
import { EquipmentPhotos } from './EquipmentPhotos';

const control = 'w-full min-h-11 rounded-control border border-input bg-background px-3 py-2.5 text-base aria-invalid:border-destructive md:text-sm';

function amount(raw: string) {
  return raw.trim().replace(/^(\d{1,3})([ \u00a0\u202f]\d{3})+(?=[,.]|$)/, (part) => part.replace(/\s/g, ''))
    .replace(',', '.').replace(/^0+(?=\d)/, '');
}

function amountError(value: string, field: 'price' | 'deposit') {
  const price = field === 'price';
  if (!value) return 'Укажите цену за день.';
  if (Number(value) < 0 || (price && Number(value) === 0)) {
    return price ? 'Цена за день должна быть больше нуля.' : 'Залог не может быть отрицательным.';
  }
  if (Number(value) > 99_999_999.99) return price ? 'Цена должна быть меньше 100 млн ₽.' : 'Залог должен быть меньше 100 млн ₽.';
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) {
    return price ? 'Укажите цену в рублях. Например, 2 500 или 2 500,50.' : 'Укажите залог в рублях. Например, 500 или 500,50.';
  }
}

function EquipmentForm({ categories, equipment }: { categories: Category[]; equipment?: Equipment }) {
  const navigate = useNavigate();
  const { retrySession } = useAuth();
  const [savedDraft, setSavedDraft] = useState(() => ({
    title: equipment?.title ?? '',
    description: equipment?.description ?? '',
    category_id: equipment ? String(equipment.category_id) : '',
    price_per_day: equipment?.price_per_day ?? '',
    deposit: equipment?.deposit ?? '',
  }));
  const [draft, setDraft] = useState(savedDraft);
  const listingId = useRef(equipment?.id ?? null);
  const [savedPhotos, setSavedPhotos] = useState(equipment?.images ?? []);
  const [removedPhotos, setRemovedPhotos] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState('');
  type Field = keyof typeof draft;
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [pending, setPending] = useState(false);
  const writing = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [failure, setFailure] = useState<'session' | 'access' | 'validation' | 'unknown'>();
  const price = amount(draft.price_per_day);
  const deposit = amount(draft.deposit.trim() || '0');
  const category = categories.find((option) => String(option.id) === draft.category_id);
  const errors: Partial<Record<Field, string>> = {
    title: draft.title.trim() ? undefined : 'Укажите название оборудования.',
    category_id: category ? undefined : 'Выберите категорию.',
    price_per_day: amountError(price, 'price'),
    deposit: amountError(deposit, 'deposit'),
  };
  const fieldsChanged = Object.keys(draft).some((field) => draft[field as Field] !== savedDraft[field as Field]);
  const dirty = fieldsChanged || files.length > 0 || removedPhotos.length > 0;
  const blocked = failure === 'access' || failure === 'session' || (!equipment && failure === 'unknown');
  const invalid = Object.values(errors).some(Boolean);

  function bind(name: Field) {
    const message = touched[name] && errors[name];
    return {
      id: name, name, value: draft[name],
      'aria-invalid': message ? true : undefined,
      'aria-describedby': message ? name + '-error' : undefined,
      onBlur: () => setTouched((previous) => ({ ...previous, [name]: true })),
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
        setDraft((previous) => ({ ...previous, [name]: event.target.value })),
    };
  }

  function fieldError(name: Field) {
    return touched[name] && errors[name] && <span id={name + '-error'} className="text-sm text-destructive">{errors[name]}</span>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current || blocked || invalid || !category || (equipment && !dirty)) return;
    const input: EquipmentInput = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      category_id: category.id,
      price_per_day: price,
      deposit,
    };
    writing.current = true;
    setPending(true);
    setFailure(undefined);
    setPhotoError('');
    let savingPhotos = false;
    try {
      if (!listingId.current || fieldsChanged) {
        listingId.current = await ownerEquipmentClient.save(listingId.current, input);
        setSavedDraft(draft);
      }

      const id = listingId.current;
      savingPhotos = true;
      for (const photoId of removedPhotos) {
        await ownerEquipmentClient.deleteImage(id, photoId);
        setRemovedPhotos((current) => current.filter((value) => value !== photoId));
        setSavedPhotos((current) => current.filter((photo) => photo.id !== photoId));
      }
      for (const file of files) {
        const photo = await ownerEquipmentClient.uploadImage(id, file);
        setSavedPhotos((current) => current.some(({ id }) => id === photo.id) ? current : [...current, photo]);
        setFiles((current) => current.filter((value) => value !== file));
      }
      if (mounted.current) void navigate(paths.ownerEquipment, { replace: true, state: { saved: equipment ? 'edit' : 'create' } });
    } catch (error) {
      const status = error instanceof EquipmentWriteError ? error.status : 0;
      if (savingPhotos && status !== 401 && status !== 403) {
        const message = status === 409 ? 'Достигнут лимит фотографий.' :
          status === 413 ? 'Файл превышает лимит размера.' :
          status === 415 ? 'Файл должен быть изображением JPEG, PNG или WebP.' :
          'Не удалось сохранить фотографии.';
        setPhotoError(`Объявление сохранено. ${message} Проверьте фото и повторите попытку.`);
      } else {
        setFailure(status === 401 ? 'session' : status === 403 || status === 404 ? 'access' : status === 422 ? 'validation' : 'unknown');
      }
    } finally {
      writing.current = false;
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} aria-busy={pending}
      className="rounded-control border border-border bg-background p-3 sm:p-6">
      <fieldset disabled={pending} className="grid min-w-0 gap-5 text-sm [&_label]:font-semibold">
        <div className="grid gap-2">
          <label htmlFor="title">Название</label>
          <Input {...bind('title')} required maxLength={255} placeholder="Например, шуруповёрт DeWalt" />
          {fieldError('title')}
        </div>
        <EquipmentPhotos
          saved={savedPhotos.filter(({ id }) => !removedPhotos.includes(id))}
          files={files}
          onAdd={(selection) => { setFiles((current) => [...current, ...selection]); setPhotoError(''); }}
          onRemoveFile={(file) => { setFiles((current) => current.filter((value) => value !== file)); setPhotoError(''); }}
          onRemovePhoto={(id) => { setRemovedPhotos((current) => [...current, id]); setPhotoError(''); }}
        />
        <div className="grid gap-2">
          <label htmlFor="description">Описание</label>
          <textarea {...bind('description')} rows={4} className={control} placeholder="Кратко опишите оборудование" />
        </div>
        <div className="grid gap-2">
          <label htmlFor="category_id">Категория</label>
          <select {...bind('category_id')} required className={control}>
            <option value="">Выберите категорию</option>
            {categories.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
          {fieldError('category_id')}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-6">
          <div className="grid min-w-0 content-start gap-2 wrap-anywhere">
            <label htmlFor="price_per_day">Цена за день</label>
            <div className="relative">
              <Input {...bind('price_per_day')} required inputMode="decimal" placeholder="2 500" className="pr-8" />
              <span aria-hidden="true" className="absolute inset-y-0 right-3 flex items-center text-muted-foreground">₽</span>
            </div>
            {fieldError('price_per_day')}
          </div>
          <div className="grid min-w-0 content-start gap-2 wrap-anywhere">
            <label htmlFor="deposit">Залог</label>
            <div className="relative">
              <Input {...bind('deposit')} inputMode="decimal" placeholder="0" className="pr-8" />
              <span aria-hidden="true" className="absolute inset-y-0 right-3 flex items-center text-muted-foreground">₽</span>
            </div>
            {fieldError('deposit')}
          </div>
        </div>
        {equipment && <p className="text-muted-foreground">Цена и залог в уже созданных заявках сохранятся.</p>}
        {categories.length === 0 && <p role="status">Пока нет доступных категорий.</p>}
      </fieldset>
      {photoError && <p role="alert" className="mt-4 text-sm text-destructive">{photoError}</p>}
      {failure && <div className="mt-4">
        <p role="alert" className="text-sm text-destructive">
          {failure === 'session' ? 'Сессия истекла. Проверьте вход, чтобы продолжить.' :
            failure === 'access' ? 'Объявление недоступно для сохранения.' :
            failure === 'validation' ? 'Сервер отклонил данные объявления. Проверьте поля и повторите попытку.' :
            equipment ? 'Не удалось подтвердить сохранение. Попробуйте ещё раз.' :
            'Не удалось подтвердить публикацию. Проверьте список объявлений перед повторным созданием.'}
        </p>
        {failure === 'session' && <Button variant="link" onClick={() => { retrySession(); setFailure(undefined); }}>Проверить сессию</Button>}
      </div>}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:flex sm:justify-end">
        {pending ? <Button disabled variant="outline" className="sm:min-w-28">Отмена</Button> :
          <Button asChild variant="outline" className="sm:min-w-28">
            <Link to={paths.ownerEquipment}>{!equipment && <span className="sm:hidden">Назад</span>}
              <span className={equipment ? '' : 'hidden sm:inline'}>Отмена</span>
            </Link>
          </Button>}
        <Button type="submit" className="sm:min-w-[162px]" disabled={pending || blocked || invalid || Boolean(listingId.current && !dirty)}>
          {pending ? 'Сохраняем…' : equipment ? 'Сохранить' :
            <><span className="sm:hidden">Создать</span><span className="hidden sm:inline">Опубликовать</span></>}
        </Button>
      </div>
    </form>
  );
}

export function EquipmentEditor() {
  const { id } = useParams();
  const { session } = useAuth();
  const categories = useResource(loadCategories, '');
  const detail = useResource(loadDetail, id ?? '');
  const listing = detail.status === 'ready' && detail.data?.status === 'ok' ? detail.data.data : undefined;

  return (
    <section className="mx-auto max-w-[792px]" aria-labelledby="equipment-form-title">
      <h1 id="equipment-form-title" className="mb-5 text-[26px] font-bold text-navy md:text-[32px]">
        {id ? 'Редактировать объявление' : 'Добавить оборудование'}
      </h1>
      {id && detail.status !== 'ready' ? <EquipmentFeedback status={detail.status} retry={detail.retry} /> :
        detail.status === 'ready' && detail.data && detail.data.status !== 'ok' ?
          <EquipmentFeedback status={detail.data.status} retry={detail.retry} /> :
        listing && listing.owner_id !== session?.id ? <EquipmentFeedback status="forbidden" retry={detail.retry} /> :
        categories.status !== 'ready' ? <EquipmentFeedback status={categories.status} retry={categories.retry} /> :
        <EquipmentForm key={id ?? 'new'} categories={categories.data} equipment={listing} />}
      {(categories.status !== 'ready' || (id && listing?.owner_id !== session?.id)) &&
        <Link to={paths.ownerEquipment} className="mt-4 inline-flex min-h-11 items-center">К моим объявлениям</Link>}
    </section>
  );
}

const loadDetail = (id: string, signal: AbortSignal) =>
  id ? ownerEquipmentClient.detail(id, signal) : Promise.resolve(null);
