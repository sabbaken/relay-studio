import { ImageIcon, Upload } from 'lucide-react';
import { Card, CardTitle } from './components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Textarea } from './components/ui/textarea';
import { EmptyState, StudioHeader, StudioSelect } from './components/studio-ui';
import { Button } from './components/ui/button';
import { useRef, useState } from 'react';
import { bannerFormats, bannerSizes, bannerTemplates, supportedLocales, type BannerCopy, type BannerContent, type StudioAsset, type StudioBanner, type StudioDraft, type StudioProduct, type SupportedLocale } from '@relay/contracts';
import { BannerView } from '@sabbaken/relay';
import { mediaUrl } from './api';

export const templateNames = { 'color-logo': 'Color and logo', 'image-text': 'Image and text', 'image-only': 'Image only' };
function sizeLabel(format: StudioDraft['format']) {
  const { width, height } = bannerSizes[format];
  return `${width} × ${height} px`;
}
const formatNames = { square: 'Square', wide: 'Wide', strip: 'Strip' };
const languageFlags: Record<SupportedLocale, string> = {
  en: '🇬🇧', pl: '🇵🇱', de: '🇩🇪', es: '🇪🇸', fr: '🇫🇷', ru: '🇷🇺', uk: '🇺🇦',
};
const languageOptions = supportedLocales.map(({ code, name }) => ({
  value: code, label: name, icon: languageFlags[code],
}));

const emptyCopy: BannerCopy = { title: '', description: '', buttonText: '' };
const colorLabels = { backgroundColor: 'Background', textColor: 'Text', buttonColor: 'Button', buttonTextColor: 'Button text color' } as const;

export function newDraft(product?: StudioProduct): StudioDraft {
  return {
    targetProductId: product?.id ?? '',
    format: 'wide',
    draft: {
      template: 'color-logo', sourceLocale: 'en', translations: {},
      backgroundColor: '#f4f4f5', textColor: '#18181b', buttonColor: '#18181b', buttonTextColor: '#ffffff',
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
  const uploadInput = useRef<HTMLInputElement>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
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

  function previewImage(id: string | null) {
    return id ? mediaUrl(id, assets.find((asset) => asset.id === id)?.revision) : null;
  }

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
    <StudioHeader title={banner ? 'Edit banner' : 'New banner'} parent={{ title: 'Banners', onClick: back }}>
      <Button size="sm" variant="outline" disabled={busy || !targetProductId} onClick={() => void commit(false)}>Save draft</Button>
      <Button size="sm" disabled={busy || !targetProductId} onClick={() => void commit(true)}>Publish</Button>
    </StudioHeader>
    <div className="workspace">
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      <div className="editor-grid" inert={busy}>
        <div className="editor-fields">
          <Card className="fields">
            <CardTitle>Placement</CardTitle>
            <div className="field"><label htmlFor="promoted-product">Promoted product</label>
              <StudioSelect id="promoted-product" value={targetProductId} options={products.map(({ id, name }) => ({ value: id, label: name }))} onChange={selectProduct} />
            </div>
            <label>Destination URL<Input type="url" value={draft.destinationUrl} onChange={(event) => update({ destinationUrl: event.target.value })} /></label>
            <div className="field"><label htmlFor="banner-format">Format</label>
              <StudioSelect id="banner-format" value={format} options={bannerFormats.map((item) => ({
                value: item, label: `${formatNames[item]} · ${sizeLabel(item)}`,
              }))} onChange={(selected) => {
                setValue((previous) => ({ ...previous, format: selected }));
                setNotice('');
              }} />
            </div>
            <div className="field"><label htmlFor="template">Template</label>
              <StudioSelect id="template" value={draft.template} options={bannerTemplates.map((template) => ({ value: template, label: templateNames[template] }))} onChange={(template) => update({ template })} />
            </div>
          </Card>
          <Card className="fields">
            <CardTitle>{slot === 'logoId' ? 'Logo' : 'Image'}</CardTitle>
            <div className={dragging ? 'dropzone dragging' : 'dropzone'} onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }} onDragLeave={() => setDragging(false)} onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              addImage(event.dataTransfer.files[0]);
            }}>
              {image ? <><img src={mediaUrl(image.id, image.revision)} alt="" /><span>{image.name}</span></> : <span>Drop an image here</span>}
              <div className="actions">
                <Button variant="outline" onClick={() => uploadInput.current?.click()}><Upload />Upload image</Button>
                <input ref={uploadInput} type="file" hidden disabled={busy} accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => {
                  addImage(event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }} />
                <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}>
                  <DialogTrigger asChild><Button variant="outline">From library</Button></DialogTrigger>
                  <DialogContent className="max-h-[80dvh] overflow-auto">
                    <DialogHeader><DialogTitle>Choose an image</DialogTitle></DialogHeader>
                    {assets.length ? <div className="asset-grid">{assets.map((asset) => <Button variant="outline" className="asset h-auto whitespace-normal" key={asset.id} onClick={() => {
                      update({ [slot]: asset.id });
                      setLibraryOpen(false);
                    }}><img src={mediaUrl(asset.id, asset.revision)} alt="" /><span>{asset.name}</span></Button>)}</div> :
                      <EmptyState icon={ImageIcon} title="No images uploaded" />}
                  </DialogContent>
                </Dialog>
                {image && <Button variant="ghost" onClick={() => update({ [slot]: null })}>Remove</Button>}
              </div>
            </div>
            {onlyImage && <label>Image description<Input value={draft.imageAlt} maxLength={240} onChange={(event) => update({ imageAlt: event.target.value })} /></label>}
          </Card>
          {!onlyImage && <Card className="fields">
            <CardTitle>Copy</CardTitle>
            <div className="field"><label htmlFor="source-language">Source language</label>
              <StudioSelect id="source-language" value={draft.sourceLocale} options={languageOptions} onChange={(sourceLocale) => {
                update({ sourceLocale });
                setSelectedLocale(null);
              }} />
            </div>
            <div className="field"><label htmlFor="preview-language">Editing and preview language</label>
              <StudioSelect id="preview-language" value={locale} options={languageOptions.map((option) => ({
                ...option, label: option.value === draft.sourceLocale ? `${option.label} (source)` : option.label,
              }))} onChange={(selected) => {
                setSelectedLocale(selected);
                setNotice('');
              }} />
            </div>
            <div className="actions">
              <Button variant="outline" disabled={!canTranslate} onClick={() => void generate()}>Generate translations</Button>
              {locale !== draft.sourceLocale && <Button variant="outline" disabled={!canTranslate} onClick={() => void generate(locale)}>
                {localizedCopy ? 'Regenerate this translation' : 'Generate this translation'}
              </Button>}
            </div>
            <label>Headline<Input maxLength={100} value={copy.title} onChange={(event) => changeCopy('title', event.target.value)} /></label>
            <label>Description<Textarea maxLength={240} value={copy.description} onChange={(event) => changeCopy('description', event.target.value)} /></label>
            <label>Button text<Input maxLength={45} value={copy.buttonText} onChange={(event) => changeCopy('buttonText', event.target.value)} /></label>
            <div className="colors">
              {Object.entries(colorLabels).map(([field, label]) => {
                const key = field as keyof typeof colorLabels;
                return <label key={key}>{label}<Input type="color" value={draft[key]} onChange={(event) => update({ [key]: event.target.value })} /></label>;
              })}
            </div>
          </Card>}
        </div>
        <Card className="preview">
          <div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Web preview</CardTitle><span className="text-sm text-muted-foreground">{sizeLabel(format)} · 100%</span></div>
          <div className="preview-area" onClick={(event) => {
            if ((event.target as Element).closest('a')) event.preventDefault();
          }}>
            <div className="preview-frame" style={bannerSizes[format]}>
              {!onlyImage && !localizedCopy && locale !== draft.sourceLocale ?
                <div className="placeholder">Add a translation to preview this language</div> :
                onlyImage && !draft.imageId ? <div className="placeholder">Choose an image to preview the banner</div> :
                <BannerView banner={{
                  ...draft, id: banner?.id ?? 'preview', format, targetProductId, locale: onlyImage ? draft.sourceLocale : locale,
                  copy: onlyImage ? null : copy, imageUrl: previewImage(draft.imageId),
                  logoUrl: previewImage(draft.logoId),
                }} />}
            </div>
          </div>
        </Card>
      </div>
    </div>
  </>;
}
