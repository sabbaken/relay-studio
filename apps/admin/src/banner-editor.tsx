import { Button } from './components/ui/button';
import { useRef, useState } from 'react';
import { bannerFormats, bannerTemplates, supportedLocales, type BannerCopy, type BannerContent, type StudioAsset, type StudioBanner, type StudioDraft, type StudioProduct } from '@relay/contracts';
import { BannerView } from '@your-scope/relay';
import { mediaUrl } from './api';

export const templateNames = { 'color-logo': 'Color and logo', 'image-text': 'Image and text', 'image-only': 'Image only' };
const ratios = { square: '1:1', wide: '3:1', strip: '10:1' };
const emptyCopy: BannerCopy = { title: '', description: '', buttonText: '' };
const colorLabels = { backgroundColor: 'Background', textColor: 'Text', buttonColor: 'Button', buttonTextColor: 'Button text color' } as const;

export function newDraft(product?: StudioProduct): StudioDraft {
  return {
    targetProductId: product?.id ?? '',
    format: 'wide',
    draft: {
      template: 'color-logo', sourceLocale: 'en', translations: {},
      backgroundColor: '#dbefca', textColor: '#20382b', buttonColor: '#20382b', buttonTextColor: '#ffffff',
      destinationUrl: product?.url ?? '', imageAlt: '', imageId: null, logoId: null,
    },
  };
}

interface Props {
  banner: StudioBanner | null;
  products: StudioProduct[];
  assets: StudioAsset[];
  upload: (file: File) => Promise<StudioAsset>;
  save: (value: StudioDraft, publish: boolean) => Promise<StudioBanner>;
  translate: (id: string, locale?: BannerContent['sourceLocale']) => Promise<StudioBanner>;
  back: () => void;
}

export function BannerEditor({ banner, products, assets, upload, save, translate, back }: Props) {
  const [value, setValue] = useState<StudioDraft>(() => banner ?? newDraft(products[0]));
  const picker = useRef<HTMLDialogElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedLocale, setSelectedLocale] = useState<BannerContent['sourceLocale'] | null>(null);
  const { draft, format, targetProductId } = value;
  const locale = selectedLocale ?? draft.sourceLocale;
  const sourceCopy = draft.translations[draft.sourceLocale];
  const localizedCopy = draft.translations[locale];
  const copy = localizedCopy ?? emptyCopy;
  const canTranslate = !!(targetProductId && sourceCopy?.title.trim() && sourceCopy.buttonText.trim());
  const onlyImage = draft.template === 'image-only';
  const slot = draft.template === 'color-logo' ? 'logoId' : 'imageId';
  const image = assets.find(({ id }) => id === draft[slot]);

  function update(patch: Partial<BannerContent>) {
    setValue((previous) => ({ ...previous, draft: { ...previous.draft, ...patch } }));
    setNotice('');
  }

  function changeCopy(field: keyof BannerCopy, text: string) {
    update({ translations: { ...draft.translations, [locale]: { ...copy, [field]: text } } });
  }

  function selectProduct(id: string) {
    const current = products.find((product) => product.id === targetProductId);
    const next = products.find((product) => product.id === id);
    setValue({ ...value, targetProductId: id, draft: {
      ...draft, destinationUrl: !draft.destinationUrl || draft.destinationUrl === current?.url ? next?.url ?? '' : draft.destinationUrl,
    } });
    setNotice('');
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function addImage(file?: File) {
    if (!file || busy) return;
    void perform(async () => update({ [slot]: (await upload(file)).id }));
  }

  async function commit(publish: boolean) {
    await perform(async () => {
      setValue(await save(value, publish));
      setNotice(publish ? 'Banner published' : 'Draft saved');
    });
  }

  async function generate(target?: BannerContent['sourceLocale']) {
    await perform(async () => {
      setNotice('Generating translations…');
      try {
        const saved = await save(value, false);
        setValue(saved);
        setValue(await translate(saved.id, target));
        setNotice(target ? 'Translation regenerated' : 'Translations generated');
      } catch (reason) {
        setNotice('');
        throw reason;
      }
    });
  }

  return <>
    <Button className="back" onClick={back}>← Banners</Button>
    <header className="page-heading editor-heading">
      <div><h1>{banner ? 'Edit banner' : 'New banner'}</h1><p>{banner?.published ? 'Published banner' : 'Draft banner'}</p></div>
      <div className="actions">
        <Button disabled={busy || !targetProductId} onClick={() => void commit(false)}>Save draft</Button>
        <Button variant="default" disabled={busy || !targetProductId} onClick={() => void commit(true)}>Publish</Button>
      </div>
    </header>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="editor-grid" inert={busy}>
      <div className="editor-fields">
        <section className="panel fields">
          <h2>Placement</h2>
          <label>Promoted product<select value={targetProductId} onChange={(event) => selectProduct(event.target.value)}>
            <option value="" disabled>Choose a product</option>
            {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select></label>
          <label>Destination URL<input type="url" value={draft.destinationUrl} onChange={(event) => update({ destinationUrl: event.target.value })} /></label>
          <fieldset><legend>Format</legend><div className="segments">
            {bannerFormats.map((item) => <Button key={item} aria-pressed={format === item} onClick={() => {
              setValue({ ...value, format: item });
              setNotice('');
            }}>{item} <small>{ratios[item]}</small></Button>)}
          </div></fieldset>
          <label>Template<select value={draft.template} onChange={(event) => update({ template: event.target.value as BannerContent['template'] })}>
            {bannerTemplates.map((template) => <option key={template} value={template}>{templateNames[template]}</option>)}
          </select></label>
        </section>
        <section className="panel fields">
          <h2>{slot === 'logoId' ? 'Logo' : 'Image'}</h2>
          <div className={dragging ? 'dropzone dragging' : 'dropzone'} onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }} onDragLeave={() => setDragging(false)} onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            addImage(event.dataTransfer.files[0]);
          }}>
            {image ? <><img src={mediaUrl(image.id)} alt="" /><span>{image.name}</span></> : <span>Drop an image here</span>}
            <div className="actions">
              <label className="button">Upload image<input type="file" className="sr-only" disabled={busy} accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => {
                addImage(event.currentTarget.files?.[0]);
                event.currentTarget.value = '';
              }} /></label>
              <Button onClick={() => picker.current?.showModal()}>From library</Button>
              {image && <Button onClick={() => update({ [slot]: null })}>Remove</Button>}
            </div>
          </div>
          {onlyImage && <label>Image description<input value={draft.imageAlt} maxLength={240} onChange={(event) => update({ imageAlt: event.target.value })} /></label>}
        </section>
        {!onlyImage && <section className="panel fields">
          <h2>Copy</h2>
          <label>Source language<select value={draft.sourceLocale} onChange={(event) => {
            update({ sourceLocale: event.target.value as BannerContent['sourceLocale'] });
            setSelectedLocale(null);
          }}>
            {supportedLocales.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select></label>
          <label>Editing and preview language<select value={locale} onChange={(event) => {
            setSelectedLocale(event.target.value as BannerContent['sourceLocale']);
            setNotice('');
          }}>
            {supportedLocales.map(({ code, name }) => <option key={code} value={code}>
              {name}{code === draft.sourceLocale ? ' (source)' : ''}
            </option>)}
          </select></label>
          <div className="actions">
            <Button disabled={!canTranslate} onClick={() => void generate()}>Generate translations</Button>
            {locale !== draft.sourceLocale && <Button disabled={!canTranslate} onClick={() => void generate(locale)}>
              {localizedCopy ? 'Regenerate this translation' : 'Generate this translation'}
            </Button>}
          </div>
          <label>Headline<input maxLength={100} value={copy.title} onChange={(event) => changeCopy('title', event.target.value)} /></label>
          <label>Description<textarea maxLength={240} value={copy.description} onChange={(event) => changeCopy('description', event.target.value)} /></label>
          <label>Button text<input maxLength={45} value={copy.buttonText} onChange={(event) => changeCopy('buttonText', event.target.value)} /></label>
          <div className="colors">
            {Object.entries(colorLabels).map(([field, label]) => {
              const key = field as keyof typeof colorLabels;
              return <label key={key}>{label}<input type="color" value={draft[key]} onChange={(event) => update({ [key]: event.target.value })} /></label>;
            })}
          </div>
        </section>}
      </div>
      <section className="panel preview">
        <div className="preview-heading"><h2>Web preview</h2><span>{ratios[format]}</span></div>
        <div className={`preview-area preview-${format}`} onClick={(event) => {
          if ((event.target as Element).closest('a')) event.preventDefault();
        }}>
          {!onlyImage && !localizedCopy && locale !== draft.sourceLocale ?
            <div className="placeholder">Generate or enter a translation to preview this language</div> :
            onlyImage && !draft.imageId ? <div className="placeholder">Choose an image to preview the banner</div> :
            <BannerView banner={{
              ...draft, id: banner?.id ?? 'preview', format, targetProductId, locale: onlyImage ? draft.sourceLocale : locale,
              copy: onlyImage ? null : copy, imageUrl: draft.imageId ? mediaUrl(draft.imageId) : null,
              logoUrl: draft.logoId ? mediaUrl(draft.logoId) : null,
            }} />}
        </div>
      </section>
    </div>
    <dialog ref={picker} className="library-dialog" aria-labelledby="library-title">
      <div className="preview-heading"><h2 id="library-title">Choose an image</h2><Button autoFocus onClick={() => picker.current?.close()}>Close</Button></div>
      {assets.length ? <div className="asset-grid">{assets.map((asset) => <Button className="asset" key={asset.id} onClick={() => {
        update({ [slot]: asset.id });
        picker.current?.close();
      }}><img src={mediaUrl(asset.id)} alt="" /><span>{asset.name}</span></Button>)}</div> : <p>No images uploaded yet.</p>}
    </dialog>
  </>;
}
