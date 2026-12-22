import { BannerCanvas, legacyLayers, unlinkTemplateCopy } from './banner-canvas';
import { PencilRuler } from 'lucide-react';
import { Card, CardTitle } from './components/ui/card';
import { Input } from './components/ui/input';
import { Textarea } from './components/ui/textarea';
import { StudioHeader, StudioSelect } from './components/studio-ui';
import { Button } from './components/ui/button';
import { useState } from 'react';
import { bannerFormats, bannerSizes, layerText, localizeLayers, type BannerLayer, supportedLocales, type BannerContent, type StudioAsset, type StudioBanner, type StudioDraft, type StudioProduct, type SupportedLocale } from '@relay/contracts';
import { BannerView } from '@sabbaken/relay';
import { mediaUrl } from './api';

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

export function newDraft(product?: StudioProduct): StudioDraft {
  const value: StudioDraft = {
    targetProductId: product?.id ?? '',
    format: 'wide',
    draft: {
      template: 'color-logo', sourceLocale: 'en', translations: {},
      backgroundColor: '#f4f4f5', textColor: '#18181b', buttonColor: '#18181b', buttonTextColor: '#ffffff',
      destinationUrl: product?.url ?? '', imageAlt: '', imageId: null, logoId: null,
    },
  };
  const initialText = { title: product?.name ?? 'Your headline', description: 'Add a short description', buttonText: 'Learn more' };
  const layers = legacyLayers(value).map(({ copyField, ...layer }): BannerLayer => ({
    ...layer, name: copyField, text: copyField ? initialText[copyField].slice(0, 500) : layer.text,
    ...(layer.kind === 'button' && { contentAnchor: 'top-left', paddingX: 8 }),
  }));
  return { ...value, draft: { ...value.draft, layers } };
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
  const [value, setValue] = useState<StudioDraft>(() => {
    const initial = banner ?? newDraft(products[0]);
    const layers = unlinkTemplateCopy(initial.draft, initial.draft.layers ?? legacyLayers(initial));
    return { ...initial, draft: { ...initial.draft, layers } };
  });
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedLocale, setSelectedLocale] = useState<BannerContent['sourceLocale'] | null>(null);
  const { draft, format, targetProductId } = value;
  const locale = selectedLocale ?? draft.sourceLocale;
  const canTranslate = !!targetProductId && draft.layers?.some((layer) => layer.kind !== 'image' && layer.text.trim());

  function previewImage(id: string | null) {
    return id ? mediaUrl(id, assets.find((asset) => asset.id === id)?.revision) : null;
  }

  function update(patch: Partial<BannerContent>) {
    setValue((previous) => ({ ...previous, draft: { ...previous.draft, ...patch } }));
    setNotice('');
  }

  function selectProduct(id: string) {
    const current = products.find((product) => product.id === targetProductId);
    const next = products.find((product) => product.id === id);
    setValue({ ...value, targetProductId: id, draft: {
      ...draft, destinationUrl: !draft.destinationUrl || draft.destinationUrl === current?.url ? next?.url ?? '' : draft.destinationUrl,
      layers: draft.layers?.map((layer) => layer.href && layer.href === current?.url
        ? { ...layer, href: next?.url ?? '' }
        : layer),
    } });
    setNotice('');
  }

  function changeFormat(selected: StudioDraft['format']) {
    setValue((previous) => {
      const before = bannerSizes[previous.format];
      const after = bannerSizes[selected];
      const sx = after.width / before.width;
      const sy = after.height / before.height;
      const textScale = Math.min(sx, sy);
      return { ...previous, format: selected, draft: {
        ...previous.draft,
        ...(previous.draft.layers && { layers: previous.draft.layers.map((layer) => ({
          ...layer,
          x: Math.max(-10000, Math.min(10000, layer.x * sx)),
          y: Math.max(-10000, Math.min(10000, layer.y * sy)),
          width: Math.max(1, Math.min(2000, layer.width * sx)),
          height: Math.max(1, Math.min(2000, layer.height * sy)),
          fontSize: Math.max(1, Math.min(200, layer.fontSize * textScale)),
          radius: Math.min(100, layer.radius * textScale),
          padding: Math.min(100, layer.padding * textScale),
          ...(layer.paddingX === undefined ? {} : { paddingX: Math.min(100, layer.paddingX * textScale) }),
        })) }),
      } };
    });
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

  const previewBanner = {
    ...draft, layers: localizeLayers(draft, locale), id: banner?.id ?? 'preview', format, targetProductId, locale,
    copy: null, imageUrl: null, logoUrl: null,
    layerAssets: Object.fromEntries(assets.map((asset) => [asset.id, mediaUrl(asset.id, asset.revision)])),
  };

  const placement = <>
    <div className="field"><label htmlFor="promoted-product">Promoted product</label>
      <StudioSelect id="promoted-product" value={targetProductId} options={products.map(({ id, name }) => ({ value: id, label: name }))} onChange={selectProduct} />
    </div>
    <div className="field"><label htmlFor="banner-format">Format</label>
      <StudioSelect id="banner-format" value={format} options={bannerFormats.map((item) => ({
        value: item, label: `${formatNames[item]} · ${sizeLabel(item)}`,
      }))} onChange={changeFormat} />
    </div>
  </>;
  const languagePicker = <StudioSelect id="preview-language" value={locale} options={languageOptions.map((option) => ({
    ...option, label: option.value === draft.sourceLocale ? `${option.label} (source)` : option.label,
  }))} onChange={(selected) => {
    setSelectedLocale(selected);
    setNotice('');
  }} />;
  const saveActions = <>
    <Button size="sm" variant="outline" disabled={busy || !targetProductId} onClick={() => void commit(false)}>Save draft</Button>
    <Button size="sm" disabled={busy || !targetProductId} onClick={() => void commit(true)}>Publish</Button>
  </>;
  const status = <>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
  </>;
  const title = banner ? 'Edit banner' : 'New banner';
  const settings = <>
    {placement}
    <label>Destination URL<Input type="url" value={draft.destinationUrl} onChange={(event) => {
      const destinationUrl = event.target.value;
      update({ destinationUrl, layers: draft.layers?.map((layer) =>
        (layer.href || layer.kind === 'button') && layer.href === draft.destinationUrl ? { ...layer, href: destinationUrl } : layer,
      ) });
    }} /></label>
    <label>Background<Input type="color" value={draft.backgroundColor} onChange={(event) => update({ backgroundColor: event.target.value })} /></label>
  </>;

  return <>
    <div hidden={canvasOpen}>
      <StudioHeader title={title} parent={{ title: 'Banners', onClick: back }} sidebar={false}>{saveActions}</StudioHeader>
      <div className="workspace">
        {status}
        <div className="editor-grid" inert={busy}>
          <div className="editor-fields">
            <Card className="fields">
              <CardTitle>Placement</CardTitle>
              {settings}
            </Card>
            <Card className="fields">
              <CardTitle>Localizations</CardTitle>
              <div className="field"><label htmlFor="source-language">Source language</label>
                <StudioSelect id="source-language" value={draft.sourceLocale} options={languageOptions} onChange={(sourceLocale) => {
                  if (sourceLocale === draft.sourceLocale) return;
                  update({ sourceLocale, layers: draft.layers?.map((layer) => {
                    if (layer.kind === 'image') return layer;
                    const localizedText = { ...layer.localizedText, [draft.sourceLocale]: layer.text };
                    delete localizedText[sourceLocale];
                    return { ...layer, localizedText, text: layerText(layer, null, sourceLocale) };
                  }) });
                  setSelectedLocale(null);
                }} />
              </div>
              <div className="field"><label htmlFor="preview-language">Editing and preview language</label>{languagePicker}</div>
              <div className="actions">
                <Button variant="outline" disabled={!canTranslate} onClick={() => void generate()}>Generate translations</Button>
                {locale !== draft.sourceLocale && <Button variant="outline" disabled={!canTranslate} onClick={() => void generate(locale)}>Translate this language</Button>}
              </div>
              {draft.layers?.filter((layer) => layer.kind !== 'image').map((layer, index) => {
                const fieldId = `localized-layer-${index}`;
                return <div key={layer.id} className="field">
                  <label htmlFor={fieldId}>{layer.name || (layer.kind === 'button' ? 'Button text' : 'Text')}</label>
                  <Textarea id={fieldId} maxLength={500} value={layerText(layer, null, locale === draft.sourceLocale ? undefined : locale)}
                    onChange={(event) => {
                      const text = event.target.value;
                      update({ layers: draft.layers?.map((item) => item.id !== layer.id ? item :
                        locale === draft.sourceLocale ? { ...item, text } :
                          { ...item, localizedText: { ...item.localizedText, [locale]: text } },
                      ) });
                    }} />
                </div>;
              })}
            </Card>
          </div>
          <Card className="preview">
            <div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Web preview</CardTitle><span className="text-sm text-muted-foreground">{sizeLabel(format)} · 100%</span></div>
            <div className="preview-area canvas-preview-link">
              <div className="preview-frame" style={bannerSizes[format]} inert>
                <BannerView banner={previewBanner} />
              </div>
              <button type="button" className="canvas-preview-overlay" aria-label="Edit web preview on canvas" onClick={() => setCanvasOpen(true)} />
            </div>
            <div className="actions"><Button size="sm" variant="outline" onClick={() => setCanvasOpen(true)}><PencilRuler />Edit on Canvas</Button></div>
          </Card>
        </div>
      </div>
    </div>
    <div hidden={!canvasOpen}>
      <div className="design-editor">
        <StudioHeader title="Canvas" parent={{ title, onClick: () => setCanvasOpen(false) }} sidebar={false}>
          {saveActions}
        </StudioHeader>
        {(error || notice) && <div className="design-feedback">{status}</div>}
        <div className="design-body" inert={busy || !canvasOpen}>
          <BannerCanvas key={`${format}-${draft.sourceLocale}`} size={bannerSizes[format]} background={draft.backgroundColor}
            layers={draft.layers ?? []} locale={locale} sourceLocale={draft.sourceLocale} assetUrl={previewImage} assets={assets}
            active={canvasOpen} disabled={busy} onChange={(layers) => update({ layers })} upload={(file, complete) => {
              void perform(async () => complete(await upload(file)));
            }} />
        </div>
      </div>
    </div>
  </>;
}
