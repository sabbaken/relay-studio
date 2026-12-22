import { productLogoLayer, productLogoLayerId, productNameLayerId, reflowTemplate, templateLayers } from './banner-template';
import { BannerCanvas, legacyLayers, unlinkTemplateCopy } from './banner-canvas';
import { PencilRuler, Trash2 } from 'lucide-react';
import { Card, CardTitle } from './components/ui/card';
import { Input } from './components/ui/input';
import { Textarea } from './components/ui/textarea';
import { StudioHeader, StudioSelect } from './components/studio-ui';
import { Button } from './components/ui/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { bannerFormats, bannerSizes, layerText, localizeLayers, supportedLocales, type BannerContent, type StudioAsset, type StudioBanner, type StudioDraft, type StudioProduct, type SupportedLocale } from '@relay/contracts';
import { BannerView } from '@sabbaken/relay';
import { mediaUrl } from './api';
import toast from 'react-hot-toast';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './components/ui/dialog';

function sizeLabel(format: StudioDraft['format']) {
  const { width, height } = bannerSizes[format];
  return `${width} × ${height} px`;
}
const formatNames = { square: 'Square', wide: 'Wide', strip: 'Strip' };
const languageFlags: Record<SupportedLocale, string> = {
  en: '🇬🇧', de: '🇩🇪', es: '🇪🇸', fil: '🇵🇭', fr: '🇫🇷', id: '🇮🇩',
  it: '🇮🇹', ms: '🇲🇾', no: '🇳🇴', pl: '🇵🇱', pt: '🇵🇹', ro: '🇷🇴',
  fi: '🇫🇮', sv: '🇸🇪', vi: '🇻🇳', tr: '🇹🇷', ru: '🇷🇺', uk: '🇺🇦',
  hi: '🇮🇳', bn: '🇧🇩', th: '🇹🇭', ko: '🇰🇷', zh: '🇨🇳', ja: '🇯🇵',
};
const languageOptions = supportedLocales.map(({ code, name }) => ({
  value: code, label: name, icon: languageFlags[code],
}));

export function newDraft(product?: StudioProduct): StudioDraft {
  return {
    targetProductId: product?.id ?? '',
    format: 'wide',
    draft: {
      template: 'color-logo', sourceLocale: 'en', translations: {},
      backgroundColor: '#ffffff', textColor: '#18181b', buttonColor: '#27272a', buttonTextColor: '#ffffff',
      destinationUrl: product?.url ?? '', imageAlt: '', imageId: null, logoId: null,
      layers: templateLayers('wide', product),
    },
  };
}

function draftSnapshot({ targetProductId, format, draft }: StudioDraft) {
  return JSON.stringify({ targetProductId, format, draft });
}

interface Props {
  banner: StudioBanner | null;
  products: StudioProduct[];
  assets: StudioAsset[];
  upload: (file: File) => Promise<StudioAsset>;
  save: (value: StudioDraft, publish: boolean) => Promise<StudioBanner>;
  translate: (id: string, locale?: BannerContent['sourceLocale']) => Promise<StudioBanner>;
  back: () => void;
  canvasOpen: boolean;
  setCanvasOpen: (open: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export function BannerEditor({ banner, products, assets, upload, save, translate, back, canvasOpen, setCanvasOpen, onDirtyChange }: Props) {
  const [value, setValue] = useState<StudioDraft>(() => {
    const initial = banner ?? newDraft(products[0]);
    const layers = unlinkTemplateCopy(initial.draft, initial.draft.layers ?? legacyLayers(initial));
    return { ...initial, draft: { ...initial.draft, layers } };
  });
  const [savedValue, setSavedValue] = useState(() => draftSnapshot(value));
  const dirty = draftSnapshot(value) !== savedValue;
  useLayoutEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  function acceptSaved(saved: StudioBanner) {
    setValue(saved);
    setSavedValue(draftSnapshot(saved));
  }

  const draftScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (canvasOpen) {
      window.scrollTo(0, 0);
    } else if (draftScroll.current !== null) {
      window.scrollTo(0, draftScroll.current);
      draftScroll.current = null;
    }
  }, [canvasOpen]);

  function openCanvas() {
    draftScroll.current = window.scrollY;
    setCanvasOpen(true);
  }

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedLocale, setSelectedLocale] = useState<BannerContent['sourceLocale'] | null>(null);
  const [translationDialogOpen, setTranslationDialogOpen] = useState(false);
  const [translationLocales, setTranslationLocales] = useState<SupportedLocale[]>([]);
  const { draft, format, targetProductId } = value;
  const allTranslationLocales = supportedLocales.filter(({ code }) => code !== draft.sourceLocale).map(({ code }) => code);
  const allSelected = translationLocales.length === allTranslationLocales.length;
  const someSelected = translationLocales.length > 0 && !allSelected;
  const locale = selectedLocale ?? draft.sourceLocale;
  const canTranslate = !!targetProductId && draft.layers?.some((layer) => (layer.kind === 'text' || layer.kind === 'button') && layer.text.trim());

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
    let layers = draft.layers;
    if (!banner && layers) {
      const currentLogo = productLogoLayer(format, current);
      const nextLogo = productLogoLayer(format, next);
      const canSwapLogo = layers.find((layer) => layer.id === productLogoLayerId)?.assetId === currentLogo?.assetId;
      if (canSwapLogo) {
        const reflowed = reflowTemplate(layers, templateLayers(format, current), templateLayers(format, next));
        layers = (reflowed ?? layers).flatMap((layer) => {
          if (layer.id !== productLogoLayerId) return [layer];
          return nextLogo ? [{ ...layer, assetId: nextLogo.assetId }] : [];
        });
        if (!reflowed && nextLogo && !currentLogo) layers = [...layers, nextLogo];
      }
      layers = layers.map((layer) => layer.id === productNameLayerId && layer.text === current?.name
        ? { ...layer, text: next?.name ?? 'Product name', localizedText: undefined }
        : layer);
    }
    setValue({ ...value, targetProductId: id, draft: {
      ...draft, destinationUrl: !draft.destinationUrl || draft.destinationUrl === current?.url ? next?.url ?? '' : draft.destinationUrl,
      layers: layers?.map((layer) => layer.href && layer.href === current?.url
        ? { ...layer, href: next?.url ?? '' }
        : layer),
    } });
    setNotice('');
  }

  function changeFormat(selected: StudioDraft['format']) {
    setValue((previous) => {
      if (selected === previous.format) return previous;
      const product = products.find(({ id }) => id === previous.targetProductId);
      const layers = !banner && previous.draft.layers && reflowTemplate(
        previous.draft.layers, templateLayers(previous.format, product), templateLayers(selected, product),
      );
      if (layers) return { ...previous, format: selected, draft: { ...previous.draft, layers } };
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
    try {
      await action();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function commit(publish: boolean) {
    await perform(async () => {
      acceptSaved(await save(value, publish));
      setNotice(publish ? 'Banner published' : 'Draft saved');
    });
  }

  async function generate(target?: BannerContent['sourceLocale']) {
    await perform(async () => {
      setNotice('Generating translations…');
      try {
        const saved = await save(value, false);
        acceptSaved(saved);
        acceptSaved(await translate(saved.id, target));
        setNotice(target ? 'Translation regenerated' : 'Translations generated');
      } catch (reason) {
        setNotice('');
        throw reason;
      }
    });
  }

  function openTranslationDialog() {
    setTranslationLocales(supportedLocales.map(({ code }) => code).filter((code) => code !== draft.sourceLocale));
    setTranslationDialogOpen(true);
  }

  async function generateSelected() {
    if (!translationLocales.length) return;
    setTranslationDialogOpen(false);
    await perform(async () => {
      setNotice('Generating translations…');
      try {
        const saved = await save(value, false);
        let translated = saved;
        for (const code of translationLocales) translated = await translate(translated.id, code);
        acceptSaved(translated);
        setNotice(`Translations generated for ${translationLocales.length} ${translationLocales.length === 1 ? 'language' : 'languages'}`);
      } catch (reason) {
        setNotice('');
        throw reason;
      }
    });
  }

  const previewLocales = supportedLocales.filter(({ code }) => code === draft.sourceLocale ||
    draft.translations[code] != null || draft.layers?.some((layer) => layer.localizedText?.[code] !== undefined));
  function removeLocalization(code: SupportedLocale) {
    if (previewLocales.length < 2) return;
    const index = previewLocales.findIndex((locale) => locale.code === code);
    const replacement = code === draft.sourceLocale ? previewLocales[(index + 1) % previewLocales.length] : undefined;
    const sourceLocale = replacement?.code ?? draft.sourceLocale;
    const sourceCopy = draft.translations[sourceLocale] ?? draft.translations[draft.sourceLocale];
    const translations = { ...draft.translations };
    delete translations[code];
    update({
      sourceLocale,
      translations,
      layers: draft.layers?.map((layer) => {
        const text = replacement && (layer.kind === 'text' || layer.kind === 'button')
          ? layerText(layer, sourceCopy, sourceLocale)
          : layer.text;
        if (!layer.localizedText) return text === layer.text ? layer : { ...layer, text };
        const localizedText = { ...layer.localizedText };
        delete localizedText[code];
        if (replacement) delete localizedText[sourceLocale];
        return { ...layer, text, localizedText };
      }),
    });
    setSelectedLocale((selected) => selected === code ? null : selected);
    setNotice(replacement ? `Localization removed from draft. Source language is now ${replacement.name}.` : 'Localization removed from draft');
  }

  const previewBanner = {
    ...draft, id: banner?.id ?? 'preview', format, targetProductId,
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
  const status = notice && <p className="notice" role="status">{notice}</p>;
  const title = banner ? 'Edit banner' : 'New banner';
  const settings = <>
    {placement}
    <label>Destination URL<Input type="url" value={draft.destinationUrl} onChange={(event) => {
      const destinationUrl = event.target.value;
      update({ destinationUrl, layers: draft.layers?.map((layer) =>
        (layer.href || layer.kind === 'button') && layer.href === draft.destinationUrl ? { ...layer, href: destinationUrl } : layer,
      ) });
    }} /></label>
  </>;

  return <>
    <div hidden={canvasOpen}>
      <StudioHeader title={title} parent={{ title: 'Banners', onClick: back }} className="banner-editor-header">
        <Button size="sm" variant="outline" disabled={busy} onClick={openCanvas}><PencilRuler />Edit on Canvas</Button>
        {saveActions}
      </StudioHeader>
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
                    if (layer.kind !== 'text' && layer.kind !== 'button') return layer;
                    const localizedText = { ...layer.localizedText, [draft.sourceLocale]: layer.text };
                    delete localizedText[sourceLocale];
                    return { ...layer, localizedText, text: layerText(layer, null, sourceLocale) };
                  }) });
                  setSelectedLocale(null);
                }} />
              </div>
              <div className="field"><label htmlFor="preview-language">Editing language</label>{languagePicker}</div>
              <div className="actions">
                <Button variant="outline" disabled={!canTranslate || busy} onClick={openTranslationDialog}>Generate translations</Button>
                {locale !== draft.sourceLocale && <Button variant="outline" disabled={!canTranslate} onClick={() => void generate(locale)}>Translate this language</Button>}
              </div>
              {draft.layers?.filter((layer) => layer.kind === 'text' || layer.kind === 'button').map((layer, index) => {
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
            <CardTitle>Web preview</CardTitle>
            {previewLocales.map(({ code, name }) => <section key={code} className="preview-language">
              <div className="preview-language-header">
                <h3 lang={code}>{name}</h3>
                {previewLocales.length > 1 && <Button type="button" variant="ghost" size="icon-sm"
                  className="preview-language-remove text-destructive hover:text-destructive"
                  aria-label={`Remove ${name} localization`} title={`Remove ${name} localization`}
                  onClick={() => removeLocalization(code)}>
                  <Trash2 />
                </Button>}
              </div>
              <div className="preview-area canvas-preview-link">
                <div className="preview-frame" style={bannerSizes[format]} inert>
                  <BannerView banner={{ ...previewBanner, locale: code, layers: localizeLayers(draft, code) }} />
                </div>
                <button type="button" className="canvas-preview-overlay" aria-label={`Edit ${name} preview on Canvas`} onClick={() => {
                  setSelectedLocale(code);
                  openCanvas();
                }} />
              </div>
            </section>)}
          </Card>
        </div>
      </div>
    </div>
    <Dialog open={translationDialogOpen} onOpenChange={setTranslationDialogOpen}>
      <DialogContent aria-describedby="translation-dialog-description">
        <DialogHeader>
          <DialogTitle>Generate translations</DialogTitle>
          <DialogDescription id="translation-dialog-description">Choose the languages to regenerate. Existing translations for selected languages will be replaced.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={allSelected} ref={(element) => {
              if (element) element.indeterminate = someSelected;
            }} onChange={() => setTranslationLocales(allSelected ? [] : allTranslationLocales)} />
            Select all languages
          </label>
          <Button type="button" size="sm" variant="outline" onClick={() => setTranslationLocales(allTranslationLocales.filter((code) =>
            draft.translations[code] == null && !draft.layers?.some((layer) =>
              (layer.kind === 'text' || layer.kind === 'button') && layer.localizedText?.[code] !== undefined)))}>
            Select without translation
          </Button>
        </div>
        <div className="grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {supportedLocales.filter(({ code }) => code !== draft.sourceLocale).map(({ code, name }) => (
            <label key={code} className="flex cursor-pointer items-center gap-2 rounded-md border p-2 text-sm">
              <input type="checkbox" checked={translationLocales.includes(code)} onChange={(event) => setTranslationLocales((current) =>
                event.target.checked ? [...current, code] : current.filter((item) => item !== code))} />
              <span>{languageFlags[code]} {name}</span>
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setTranslationDialogOpen(false)}>Cancel</Button>
          <Button type="button" disabled={busy || translationLocales.length === 0} onClick={() => void generateSelected()}>
            Generate {translationLocales.length ? `(${translationLocales.length})` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <div hidden={!canvasOpen}>
      <BannerCanvas key={`${format}-${draft.sourceLocale}`} size={bannerSizes[format]} background={draft.backgroundColor}
        layers={draft.layers ?? []} locale={locale} sourceLocale={draft.sourceLocale} assetUrl={previewImage} assets={assets}
        active={canvasOpen} disabled={busy} onChange={(layers, backgroundColor) => update({ layers, backgroundColor })}
        renderHeader={(tools) => <StudioHeader title="Canvas" parent={{ title, onClick: () => setCanvasOpen(false) }}
          sidebar={false} center={tools}>{saveActions}</StudioHeader>}
        feedback={notice && <div className="design-feedback">{status}</div>}
        upload={(file, complete) => { void perform(async () => complete(await upload(file))); }} />
    </div>
  </>;
}
