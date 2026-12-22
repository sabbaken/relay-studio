import Konva from 'konva';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Group, Image as CanvasImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva';
import { bannerSizes, layerText, supportedLocales, type BannerContent, type BannerLayer, type StudioAsset, type StudioDraft, type SupportedLocale } from '@relay/contracts';
import { ArrowDown, ArrowUp, ImagePlus, Link2, Redo2, Trash2, Type, Undo2 } from 'lucide-react';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Textarea } from './components/ui/textarea';

const round = (value: number) => Math.round(value * 10) / 10;
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, round(value)));

export function makeLayer(kind: BannerLayer['kind'], patch: Partial<BannerLayer> = {}): BannerLayer {
  return {
    id: crypto.randomUUID(), kind, x: 8, y: 4, width: 96, height: 22, rotation: 0,
    href: '', text: kind === 'button' ? 'Get the app' : kind === 'text' ? 'Text' : '',
    assetId: null, alt: '', color: kind === 'button' ? '#ffffff' : '#18181b',
    fill: '#18181b', fontFamily: 'sans-serif', fontSize: 13, bold: kind === 'button',
    padding: kind === 'button' ? 3 : 0, radius: kind === 'button' ? 4 : 0,
    align: kind === 'button' ? 'center' : 'left', fit: 'contain',
    ...patch,
  };
}

export function templateLayers({ format, draft }: StudioDraft) {
  const { width, height } = bannerSizes[format];
  const strip = format === 'strip';
  const square = format === 'square';
  const imageId = draft.template === 'color-logo' ? draft.logoId : draft.imageId;
  const full = draft.template === 'image-only';
  const imageWidth = full ? width : Math.round(width * (square ? .55 : strip ? .08 : .28));
  const imageHeight = full ? height : Math.round(height * (square ? .42 : .8));
  const layers: BannerLayer[] = [];
  if (imageId) layers.push(makeLayer('image', {
    x: full ? 0 : square ? (width - imageWidth) / 2 : 8, y: full ? 0 : strip ? 2 : 8,
    width: imageWidth, height: imageHeight, assetId: imageId, alt: draft.imageAlt,
    href: full ? draft.destinationUrl : '', fit: draft.template === 'color-logo' ? 'contain' : 'cover',
  }));
  if (full) return layers;
  const x = imageId && !square ? imageWidth + 16 : 8;
  const y = imageId && square ? imageHeight + 16 : 8;
  const contentWidth = width - x - 8;
  layers.push(makeLayer('text', {
    x, y: strip ? 5 : y, width: strip ? Math.floor(contentWidth * .6) : contentWidth,
    height: strip ? 15 : 22, color: draft.textColor, bold: true,
    fontSize: strip ? 12 : 17, copyField: 'title', text: '',
  }));
  if (!strip) layers.push(makeLayer('text', {
    x, y: y + 24, width: contentWidth, height: 32, color: draft.textColor, copyField: 'description', text: '',
  }));
  const buttonWidth = strip ? Math.floor(contentWidth * .38) : Math.min(115, contentWidth);
  layers.push(makeLayer('button', {
    x: strip ? width - buttonWidth - 8 : x, y: strip ? 2 : height - 27, width: buttonWidth,
    height: strip ? 21 : 22, href: draft.destinationUrl, copyField: 'buttonText', text: '',
    fill: draft.buttonColor, color: draft.buttonTextColor, fontSize: strip ? 11 : 13,
  }));
  return layers;
}

export function unlinkTemplateCopy(draft: BannerContent, layers: BannerLayer[]) {
  return layers.map((layer) => {
    const { copyField, ...shared } = layer;
    if (!copyField) return layer;
    return {
      ...shared,
      text: layerText(layer, draft.translations[draft.sourceLocale]),
      localizedText: {
        ...Object.fromEntries(supportedLocales.flatMap(({ code }) => {
          const text = draft.translations[code]?.[copyField];
          return code !== draft.sourceLocale && text ? [[code, text]] : [];
        })),
        ...layer.localizedText,
      },
    };
  });
}

function ImageContent({ url, layer }: { url: string | null; layer: BannerLayer }) {
  const [loaded, setLoaded] = useState<{ url: string; image: HTMLImageElement }>();
  useEffect(() => {
    if (!url) return;
    const image = new window.Image();
    image.onload = () => setLoaded({ url, image });
    image.src = url;
    return () => { image.onload = null; };
  }, [url]);
  const image = loaded && loaded.url === url ? loaded.image : undefined;
  if (!image) return <Rect width={layer.width} height={layer.height} fill="#d4d4d8" cornerRadius={layer.radius} />;
  const { naturalWidth, naturalHeight } = image;
  const scale = Math.min(layer.width / naturalWidth, layer.height / naturalHeight);
  const width = layer.fit === 'contain' ? naturalWidth * scale : layer.width;
  const height = layer.fit === 'contain' ? naturalHeight * scale : layer.height;
  const cropScale = Math.max(layer.width / naturalWidth, layer.height / naturalHeight);
  const cropWidth = layer.width / cropScale;
  const cropHeight = layer.height / cropScale;
  return <CanvasImage image={image} x={(layer.width - width) / 2} y={(layer.height - height) / 2}
    width={width} height={height} cornerRadius={layer.radius} crop={layer.fit === 'cover' ? {
      x: (naturalWidth - cropWidth) / 2, y: (naturalHeight - cropHeight) / 2, width: cropWidth, height: cropHeight,
    } : undefined} />;
}

function guidesFor(edges: number[], targets: number[], threshold: number) {
  let nearest: { shift: number; line: number } | undefined;
  for (const edge of edges) {
    for (const line of targets) {
      const shift = line - edge;
      if (Math.abs(shift) <= threshold && (!nearest || Math.abs(shift) < Math.abs(nearest.shift))) nearest = { shift, line };
    }
  }
  return nearest;
}

const edges = (start: number, length: number) => [start, start + length / 2, start + length];

export function BannerCanvas({ size, background, layers, locale, sourceLocale, preview, assetUrl, assets, onChange, upload }: {
  size: { width: number; height: number };
  background: string;
  layers: BannerLayer[];
  locale: SupportedLocale;
  sourceLocale: SupportedLocale;
  preview?: ReactNode;
  assetUrl: (id: string | null) => string | null;
  assets: StudioAsset[];
  onChange: (layers: BannerLayer[]) => void;
  upload: (file: File, complete: (asset: StudioAsset) => void) => void;
}) {
  const [selectedId, select] = useState<string>();
  const [available, setAvailable] = useState({ width: 0, height: Infinity });
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const [snap, setSnap] = useState(true);
  const [history, setHistory] = useState<{ past: BannerLayer[][]; future: BannerLayer[][] }>({ past: [], future: [] });
  const container = useRef<HTMLDivElement>(null);
  const surround = useRef<HTMLDivElement>(null);
  const stage = useRef<Konva.Stage>(null);
  const transformer = useRef<Konva.Transformer>(null);
  const picker = useRef<HTMLInputElement>(null);
  const editingSource = locale === sourceLocale;
  const language = supportedLocales.find(({ code }) => code === locale)?.name;
  const textFor = (layer: BannerLayer) => layerText(layer, null, editingSource ? undefined : locale);
  const selected = layers.find(({ id }) => id === selectedId);
  const gutter = 24;
  const fitWidth = Math.max(1, (available.width || size.width + 2 * gutter) - 2 * gutter) / size.width;
  const fitHeight = Math.max(1, available.height - 2 * gutter) / size.height;
  const scale = Math.min(3, fitWidth, fitHeight);

  useEffect(() => {
    const node = surround.current;
    if (!node) return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (!contentRect.width) return;
      const height = window.matchMedia('(min-width: 1000px)').matches ? contentRect.height : Infinity;
      setAvailable({ width: contentRect.width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = selected && stage.current?.findOne(`#layer-${selected.id}`);
    transformer.current?.nodes(node ? [node] : []);
    transformer.current?.forceUpdate();
  }, [selected, scale]);

  function commit(next: BannerLayer[]) {
    setHistory(({ past }) => ({ past: [...past.slice(-49), layers], future: [] }));
    onChange(next);
  }
  function undo() {
    const previous = history.past.at(-1);
    if (!previous) return;
    setHistory({ past: history.past.slice(0, -1), future: [layers, ...history.future] });
    onChange(previous);
  }
  function redo() {
    const [next, ...future] = history.future;
    if (!next) return;
    setHistory({ past: [...history.past, layers], future });
    onChange(next);
  }
  function patch(id: string, value: Partial<BannerLayer>) {
    commit(layers.map((layer) => layer.id === id ? { ...layer, ...value } : layer));
  }
  function add(kind: BannerLayer['kind'], asset?: StudioAsset) {
    if (layers.length >= 50) return;
    const offset = (layers.length % 8) * 8;
    const layer = makeLayer(kind, {
      x: 8 + offset, y: size.height === 25 ? 2 : 6 + offset,
      height: kind === 'image' ? Math.min(72, size.height - 4) : Math.min(24, size.height - 4),
      ...(asset && { assetId: asset.id, alt: '' }),
    });
    commit([...layers, layer]);
    select(layer.id);
  }
  function remove() {
    if (!selected) return;
    commit(layers.filter(({ id }) => id !== selected.id));
    select(undefined);
  }
  function reorder(direction: number) {
    const index = layers.findIndex(({ id }) => id === selectedId);
    if (index < 0 || !layers[index + direction]) return;
    const next = [...layers];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    commit(next);
  }
  function drag(node: Konva.Node, id: string, bypass: boolean) {
    if (!snap || bypass) { setGuides({}); return; }
    const relativeTo = stage.current ?? undefined;
    const box = node.getClientRect({ relativeTo });
    const peers = layers.filter((layer) => layer.id !== id).flatMap((layer) => {
      const peer = stage.current?.findOne(`#layer-${layer.id}`);
      return peer ? [peer.getClientRect({ relativeTo })] : [];
    });
    const x = guidesFor(edges(box.x, box.width), [...edges(0, size.width), ...peers.flatMap((p) => edges(p.x, p.width))], 5 / scale);
    const y = guidesFor(edges(box.y, box.height), [...edges(0, size.height), ...peers.flatMap((p) => edges(p.y, p.height))], 5 / scale);
    node.position({ x: node.x() + (x?.shift ?? 0), y: node.y() + (y?.shift ?? 0) });
    setGuides({ x: x?.line, y: y?.line });
  }

  return <div className="canvas-editor">
    <div className="canvas-toolbar">
        <Button size="sm" variant="outline" disabled={layers.length >= 50} onClick={() => add('text')}><Type />Text</Button>
        <Button size="sm" variant="outline" disabled={layers.length >= 50} onClick={() => add('button')}><Link2 />Button</Button>
        <Button size="sm" variant="outline" disabled={layers.length >= 50} onClick={() => add('image')}><ImagePlus />Image</Button>
        <Button size="icon-sm" variant="ghost" aria-label="Undo" onClick={undo} disabled={!history.past.length}><Undo2 /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Redo" onClick={redo} disabled={!history.future.length}><Redo2 /></Button>
        <label className="canvas-snap"><input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} /> Snap</label>
    </div>
    <div className="canvas-main" aria-label="Artboard">
      <div ref={surround} className="canvas-surround" hidden={!!preview}>
        <div ref={container} className="canvas-viewport" tabIndex={0} aria-label="Banner canvas" onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            if (event.shiftKey) redo(); else undo();
          }
          if (selected && (event.key === 'Delete' || event.key === 'Backspace')) {
            event.preventDefault();
            remove();
          }
          const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
          const step = steps[event.key];
          if (selected && step) {
            event.preventDefault();
            const distance = event.shiftKey ? 10 : 1;
            patch(selected.id, { x: limit(selected.x + step[0] * distance, -10000, 10000), y: limit(selected.y + step[1] * distance, -10000, 10000) });
          }
        }}>
          <Stage ref={stage} x={gutter} y={gutter} width={size.width * scale + 2 * gutter} height={size.height * scale + 2 * gutter} scaleX={scale} scaleY={scale}
            onPointerDown={(event) => {
              if (event.target === event.target.getStage()) select(undefined);
              container.current?.focus({ preventScroll: true });
            }}>
            <Layer listening={false}><Rect {...size} fill={background} stroke="#00000022" strokeWidth={1 / scale} /></Layer>
            <Layer>
              {layers.map((layer) => <Group key={layer.id} id={`layer-${layer.id}`} x={layer.x} y={layer.y}
                rotation={layer.rotation} draggable onPointerDown={() => select(layer.id)}
                onDragMove={(event) => drag(event.target, layer.id, event.evt.altKey)}
                onDragEnd={(event) => {
                  setGuides({});
                  patch(layer.id, { x: limit(event.target.x(), -10000, 10000), y: limit(event.target.y(), -10000, 10000) });
                }} onTransformEnd={(event) => {
                  const node = event.target;
                  const width = limit(layer.width * node.scaleX(), 1, 2000);
                  const height = limit(layer.height * node.scaleY(), 1, 2000);
                  node.scale({ x: 1, y: 1 });
                  patch(layer.id, { x: limit(node.x(), -10000, 10000), y: limit(node.y(), -10000, 10000),
                    width, height, rotation: round(node.rotation() % 360) });
                }}>
                <Rect width={layer.width} height={layer.height} cornerRadius={layer.radius}
                  fill={layer.kind === 'button' ? layer.fill : 'transparent'} />
                {layer.kind === 'image' ? <ImageContent url={assetUrl(layer.assetId)} layer={layer} /> :
                  <Text width={layer.width} height={layer.height} text={textFor(layer)}
                    fontSize={layer.fontSize} fontFamily={layer.fontFamily} fontStyle={layer.bold ? 'bold' : 'normal'}
                    fill={layer.color} align={layer.align} verticalAlign={layer.kind === 'button' ? 'middle' : 'top'}
                    lineHeight={1.15} padding={layer.padding} ellipsis />}
              </Group>)}
              <Transformer ref={transformer} flipEnabled={false} keepRatio={selected?.kind === 'image'}
                anchorSize={8 / scale} anchorStroke="#2563eb" borderStroke="#2563eb" borderStrokeWidth={1 / scale}
                rotateAnchorOffset={18 / scale}
                boundBoxFunc={(oldBox, next) => next.width < 2 * scale || next.height < 2 * scale ? oldBox : next} />
            </Layer>
            <Layer listening={false}>
              {guides.x !== undefined && <Line points={[guides.x, 0, guides.x, size.height]} stroke="#db2777" strokeWidth={1 / scale} />}
              {guides.y !== undefined && <Line points={[0, guides.y, size.width, guides.y]} stroke="#db2777" strokeWidth={1 / scale} />}
            </Layer>
          </Stage>
        </div>
      </div>
      {preview && <div className="canvas-preview">{preview}</div>}
      <div className="canvas-meta canvas-size">{size.width} × {size.height} px{!preview && ` · ${Math.round(scale * 100)}%`}</div>
    </div>
    <aside className="canvas-layers fields" aria-label="Layers">
        <h2>Layers</h2>
        {layers.length === 0 && <span className="canvas-meta">Add text, a button, or an image.</span>}
        <div className="canvas-layer-list">
          {[...layers].reverse().map((layer) => <Button key={layer.id} size="sm" variant={layer.id === selectedId ? 'secondary' : 'ghost'}
            aria-pressed={layer.id === selectedId} onClick={() => select(layer.id)}>
            {layer.kind === 'image' ? <ImagePlus /> : layer.kind === 'button' ? <Link2 /> : <Type />}
            <span>{layer.kind === 'image' ? assets.find(({ id }) => id === layer.assetId)?.name ?? 'Image' :
              layer.text || layer.kind}</span>
          </Button>)}
        </div>
        {selected && <div className="actions">
          <Button size="icon-sm" variant="outline" aria-label="Move layer forward" disabled={selected === layers.at(-1)} onClick={() => reorder(1)}><ArrowUp /></Button>
          <Button size="icon-sm" variant="outline" aria-label="Move layer backward" disabled={selected === layers[0]} onClick={() => reorder(-1)}><ArrowDown /></Button>
          <Button size="icon-sm" variant="outline" aria-label="Delete layer" onClick={remove}><Trash2 /></Button>
        </div>}
    </aside>
    <aside className="canvas-inspector fields" aria-label="Properties">
      <h2>Properties</h2>
      {selected ? <>
        <div className="canvas-property-grid">
          {([
            ['x', 'X', -10000, 10000], ['y', 'Y', -10000, 10000], ['width', 'Width', 1, 2000],
            ['height', 'Height', 1, 2000], ['rotation', 'Rotation', -360, 360],
            ...(selected.kind !== 'image' ? [['fontSize', 'Font size', 1, 200], ['padding', 'Padding', 0, 100]] as const : []),
            ...(selected.kind !== 'text' ? [['radius', 'Corners', 0, 100]] as const : []),
          ] as const).map(([field, label, min, max]) => <label key={field}>{label}
            <NumberField key={`${selected.id}-${field}`} value={selected[field]} min={min} max={max}
              onChange={(value) => patch(selected.id, { [field]: value })} />
          </label>)}
        </div>
        {selected.kind === 'image' ? <>
          <label>Image<select value={selected.assetId ?? ''} onChange={(event) => patch(selected.id, { assetId: event.target.value || null })}>
            <option value="">Choose from library</option>
            {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
          </select></label>
          <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>Upload image</Button>
          <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) upload(file, (asset) => patch(selected.id, { assetId: asset.id }));
          }} />
          <label>Image description<Input value={selected.alt} maxLength={240} onChange={(event) => patch(selected.id, { alt: event.target.value })} /></label>
          <label>Image fit<select value={selected.fit} onChange={(event) => patch(selected.id, { fit: event.target.value as BannerLayer['fit'] })}>
            <option value="contain">Fit</option><option value="cover">Crop</option><option value="fill">Stretch</option>
          </select></label>
        </> : <>
          <label htmlFor="layer-copy">Text · {language}</label>
          <Textarea id="layer-copy" value={editingSource ? selected.text : selected.localizedText?.[locale] ?? ''}
            placeholder={editingSource ? undefined : selected.text} maxLength={500}
            onChange={(event) => {
              const text = event.target.value;
              patch(selected.id, editingSource ? { text } : { localizedText: { ...selected.localizedText, [locale]: text } });
            }} />
          {!editingSource && !selected.localizedText?.[locale] && selected.text && <div className="canvas-meta">Showing source text</div>}
          <div className="canvas-property-grid">
            <label>Font<select value={selected.fontFamily} onChange={(event) => patch(selected.id, { fontFamily: event.target.value as BannerLayer['fontFamily'] })}>
              <option value="sans-serif">Sans serif</option><option value="serif">Serif</option><option value="monospace">Monospace</option>
            </select></label>
            <label>Alignment<select value={selected.align} onChange={(event) => patch(selected.id, { align: event.target.value as BannerLayer['align'] })}>
              <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
            </select></label>
            <label>Text color<Input type="color" value={selected.color} onChange={(event) => patch(selected.id, { color: event.target.value })} /></label>
            {selected.kind === 'button' && <label>Fill<Input type="color" value={selected.fill} onChange={(event) => patch(selected.id, { fill: event.target.value })} /></label>}
          </div>
          <label className="canvas-snap"><input type="checkbox" checked={selected.bold} onChange={(event) => patch(selected.id, { bold: event.target.checked })} /> Bold</label>
        </>}
        <label>Link URL<Input type="url" placeholder="https://" value={selected.href} maxLength={2048}
          onChange={(event) => patch(selected.id, { href: event.target.value })} /></label>
      </> : <p className="canvas-meta">Select a layer to edit its properties.</p>}
    </aside>
  </div>;
}

function NumberField({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string>();
  return <Input type="number" step="any" min={min} max={max} value={draft ?? value}
    onChange={(event) => setDraft(event.target.value)} onBlur={() => {
      if (draft && Number.isFinite(Number(draft))) {
        const next = limit(Number(draft), min, max);
        if (next !== value) onChange(next);
      }
      setDraft(undefined);
    }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />;
}
