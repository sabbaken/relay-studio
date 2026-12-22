import Konva from 'konva';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useHotkeys, type Hotkey, type UseHotkeyDefinition } from '@tanstack/react-hotkeys';
import { ContextMenu } from 'radix-ui';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Group, Image as CanvasImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva';
import { bannerSizes, buttonContentLayout, layerAnchors, layerText, supportedLocales, type BannerContent, type BannerLayer, type LayerAnchor, type StudioAsset, type StudioDraft, type SupportedLocale } from '@relay/contracts';
import { GripVertical, ImagePlus, Link2, Redo2, Type, Undo2 } from 'lucide-react';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Textarea } from './components/ui/textarea';

const round = (value: number) => Math.round(value * 10) / 10;
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, round(value)));

export function makeLayer(kind: BannerLayer['kind'], patch: Partial<BannerLayer> = {}): BannerLayer {
  return {
    id: crypto.randomUUID(), kind, name: kind === 'button' ? 'buttonText' : kind, x: 8, y: 4, width: 96, height: 22, rotation: 0,
    href: '', text: kind === 'button' ? 'Get the app' : kind === 'text' ? 'Text' : '',
    assetId: null, alt: '', color: kind === 'button' ? '#ffffff' : '#18181b',
    fill: '#18181b', fontFamily: 'sans-serif', fontSize: 13, bold: kind === 'button',
    padding: kind === 'button' ? 3 : 0, radius: kind === 'button' ? 4 : 0,
    ...(kind === 'button' && { contentAnchor: 'top-left', paddingX: 8 }),
    align: kind === 'button' ? 'center' : 'left', fit: kind === 'image' ? 'fill' : 'contain',
    ...patch,
  };
}

export function legacyLayers({ format, draft }: StudioDraft) {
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
    height: strip ? 21 : 22, contentAnchor: undefined, paddingX: undefined, href: draft.destinationUrl, copyField: 'buttonText', text: '',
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
      name: layer.name ?? copyField,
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

const lineHeight = 1.15;
const buttonText = (text: string) => text || '\u00a0';

function measureButton(layer: BannerLayer, text: string, maxWidth: number) {
  const layout = buttonContentLayout(layer);
  if (!layout) return undefined;
  const label = new Konva.Text({
    text: buttonText(text), fontSize: layer.fontSize, fontFamily: layer.fontFamily,
    fontStyle: layer.bold ? 'bold' : 'normal', lineHeight,
  });
  const textWidth = Math.min(label.width(), maxWidth - layout.paddingX * 2);
  label.width(textWidth);
  const width = textWidth + layout.paddingX * 2;
  const height = label.height() + layout.paddingY * 2;
  label.destroy();
  return { ...layout, width, height, textWidth };
}

const anchorNames: Record<LayerAnchor, string> = {
  'top-left': 'Top left', 'top-center': 'Top center', 'top-right': 'Top right',
  'center-left': 'Center left', center: 'Center', 'center-right': 'Center right',
  'bottom-left': 'Bottom left', 'bottom-center': 'Bottom center', 'bottom-right': 'Bottom right',
};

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

export function BannerCanvas({ size, background, layers, locale, sourceLocale, active, disabled, assetUrl, assets, onChange, upload }: {
  size: { width: number; height: number };
  background: string;
  layers: BannerLayer[];
  locale: SupportedLocale;
  sourceLocale: SupportedLocale;
  active: boolean;
  disabled: boolean;
  assetUrl: (id: string | null) => string | null;
  assets: StudioAsset[];
  onChange: (layers: BannerLayer[]) => void;
  upload: (file: File, complete: (asset: StudioAsset) => void) => void;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sorting, setSorting] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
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
  const contentSizes = useMemo(() => new Map(layers.map((layer) => [
    layer.id, measureButton(layer, layerText(layer, null, editingSource ? undefined : locale), size.width),
  ])), [layers, editingSource, locale, size.width]);
  const selected = layers.find(({ id }) => id === selectedId);
  const selectedLayout = selected && contentSizes.get(selected.id);
  const layerList = [...layers].reverse();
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
  }, [selected, selectedLayout, scale, active]);

  useEffect(() => {
    if (active) container.current?.focus({ preventScroll: true });
  }, [active]);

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
  function remove(layer = selected) {
    if (!layer) return;
    commit(layers.filter(({ id }) => id !== layer.id));
    if (layer.id === selectedId) select(undefined);
  }
  function reorder(id: string, over: string) {
    const from = layers.findIndex((layer) => layer.id === id);
    const to = layers.findIndex((layer) => layer.id === over);
    if (from >= 0 && to >= 0 && from !== to) commit(arrayMove(layers, from, to));
  }
  function changeButtonSizing(layer: BannerLayer, contentAnchor?: LayerAnchor) {
    const previous = contentSizes.get(layer.id);
    const next = measureButton({ ...layer, contentAnchor }, textFor(layer), size.width);
    const dx = (next ? next.width * next.anchorX : 0) - (previous ? previous.width * previous.anchorX : 0);
    const dy = (next ? next.height * next.anchorY : 0) - (previous ? previous.height * previous.anchorY : 0);
    const angle = layer.rotation * Math.PI / 180;
    patch(layer.id, {
      contentAnchor,
      x: limit(layer.x + dx * Math.cos(angle) - dy * Math.sin(angle), -10000, 10000),
      y: limit(layer.y + dx * Math.sin(angle) + dy * Math.cos(angle), -10000, 10000),
      ...(!next && previous && { width: limit(previous.width, 1, 2000), height: limit(previous.height, 1, 2000) }),
    });
  }
  function drag(node: Konva.Node, id: string, bypass: boolean) {
    if (!snap || bypass) { setGuides({}); return; }
    const relativeTo = node.getParent() ?? undefined;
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

  function duplicate(layer = selected) {
    if (!layer || layers.length >= 50) return;
    const copy = { ...layer, id: crypto.randomUUID(), x: limit(layer.x + 8, -10000, 10000), y: limit(layer.y + 8, -10000, 10000) };
    const index = layers.indexOf(layer) + 1;
    commit([...layers.slice(0, index), copy, ...layers.slice(index)]);
    select(copy.id);
  }

  function layerMenu(layer?: BannerLayer) {
    const index = layer ? layers.indexOf(layer) : -1;
    const above = layers[index + 1];
    const below = layers[index - 1];
    return <ContextMenu.Portal>
      <ContextMenu.Content className="canvas-context-menu" onCloseAutoFocus={(event) => {
        event.preventDefault();
        container.current?.focus({ preventScroll: true });
      }}>
        {layer ? <>
          <ContextMenu.Item disabled={layers.length >= 50} onSelect={() => duplicate(layer)}>Duplicate</ContextMenu.Item>
          <ContextMenu.Item disabled={!above} onSelect={() => above && reorder(layer.id, above.id)}>Move layer up</ContextMenu.Item>
          <ContextMenu.Item disabled={!below} onSelect={() => below && reorder(layer.id, below.id)}>Move layer down</ContextMenu.Item>
          <ContextMenu.Item onSelect={() => remove(layer)}>Delete</ContextMenu.Item>
        </> : <>
          <ContextMenu.Item disabled={layers.length >= 50} onSelect={() => add('text')}>Add text</ContextMenu.Item>
          <ContextMenu.Item disabled={layers.length >= 50} onSelect={() => add('button')}>Add button</ContextMenu.Item>
          <ContextMenu.Item disabled={layers.length >= 50} onSelect={() => add('image')}>Add image</ContextMenu.Item>
        </>}
      </ContextMenu.Content>
    </ContextMenu.Portal>;
  }

  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const;
  const selectionHotkeys = { enabled: !!selected };
  const shortcuts: UseHotkeyDefinition[] = [
    { hotkey: 'Mod+Z', callback: undo, options: { enabled: !!history.past.length } },
    { hotkey: 'Mod+Shift+Z', callback: redo, options: { enabled: !!history.future.length } },
    { hotkey: 'Control+Y', callback: redo, options: { enabled: !!history.future.length } },
    { hotkey: 'Delete', callback: () => remove(), options: selectionHotkeys },
    { hotkey: 'Backspace', callback: () => remove(), options: selectionHotkeys },
    { hotkey: 'Mod+D', callback: () => duplicate(), options: selectionHotkeys },
    { hotkey: 'Escape', callback: () => select(undefined), options: selectionHotkeys },
    ...Object.entries(directions).flatMap(([key, [x, y]]) => [1, 10].map((distance) => ({
      hotkey: (distance === 1 ? key : `Shift+${key}`) as Hotkey,
      options: { enabled: !!selected, requireReset: false },
      callback: () => {
        if (selected) patch(selected.id, {
          x: limit(selected.x + x * distance, -10000, 10000),
          y: limit(selected.y + y * distance, -10000, 10000),
        });
      },
    }))),
  ];
  useHotkeys(shortcuts.map((entry) => ({
    ...entry,
    options: { ...entry.options, enabled: entry.options?.enabled && active && !disabled && !menuOpen && !sorting },
  })), { target: editor, ignoreInputs: true });

  return <div className="canvas-editor" ref={editor}>
    <div className="canvas-toolbar">
        <Button size="sm" variant="outline" disabled={layers.length >= 50} onClick={() => add('text')}><Type />Text</Button>
        <Button size="sm" variant="outline" disabled={layers.length >= 50} onClick={() => add('button')}><Link2 />Button</Button>
        <Button size="sm" variant="outline" disabled={layers.length >= 50} onClick={() => add('image')}><ImagePlus />Image</Button>
        <Button size="icon-sm" variant="ghost" aria-label="Undo" onClick={undo} disabled={!history.past.length}><Undo2 /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Redo" onClick={redo} disabled={!history.future.length}><Redo2 /></Button>
        <label className="canvas-snap"><input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} /> Snap</label>
    </div>
    <div className="canvas-main" aria-label="Artboard">
      <div ref={surround} className="canvas-surround">
        <ContextMenu.Root onOpenChange={setMenuOpen}>
          <ContextMenu.Trigger asChild>
            <div ref={container} className="canvas-viewport" tabIndex={0} aria-label="Banner canvas">
              <Stage ref={stage} width={size.width * scale + 2 * gutter} height={size.height * scale + 2 * gutter}
                onContextMenu={(event) => {
                  const node = event.target.findAncestor('.banner-layer', true);
                  if (node) select(node.id().slice('layer-'.length));
                  else if (!event.target.findAncestor('Transformer', true)) select(undefined);
                  container.current?.focus({ preventScroll: true });
                }}
                onPointerDown={(event) => {
                  if (event.evt.button === 0 && event.target === event.target.getStage()) select(undefined);
                  container.current?.focus({ preventScroll: true });
                }}>
                <Layer x={gutter} y={gutter} scaleX={scale} scaleY={scale} listening={false}><Rect {...size} fill={background} stroke="#00000022" strokeWidth={1 / scale} /></Layer>
                <Layer x={gutter} y={gutter} scaleX={scale} scaleY={scale}>
                  {layers.map((layer) => {
                    const layout = contentSizes.get(layer.id);
                    const width = layout?.width ?? layer.width;
                    const height = layout?.height ?? layer.height;
                    return <Group key={layer.id} id={`layer-${layer.id}`} name="banner-layer" x={layer.x} y={layer.y}
                      offsetX={layout ? width * layout.anchorX : 0} offsetY={layout ? height * layout.anchorY : 0}
                      rotation={layer.rotation} draggable onPointerDown={(event) => {
                        if (event.evt.button === 0) select(layer.id);
                      }}
                      onDragMove={(event) => drag(event.target, layer.id, event.evt.altKey)}
                      onDragEnd={(event) => {
                        setGuides({});
                        patch(layer.id, { x: limit(event.target.x(), -10000, 10000), y: limit(event.target.y(), -10000, 10000) });
                      }} onTransformEnd={(event) => {
                        const node = event.target;
                        const dimensions = layout ? {} : {
                          width: limit(width * node.scaleX(), 1, 2000),
                          height: limit(height * node.scaleY(), 1, 2000),
                        };
                        node.scale({ x: 1, y: 1 });
                        patch(layer.id, { ...dimensions, x: limit(node.x(), -10000, 10000), y: limit(node.y(), -10000, 10000),
                          rotation: round(node.rotation() % 360) });
                      }}>
                      <Rect width={width} height={height} cornerRadius={layer.radius}
                        fill={layer.kind === 'button' ? layer.fill : 'transparent'} />
                      {layer.kind === 'image' ? <ImageContent url={assetUrl(layer.assetId)} layer={layer} /> :
                        <Text x={layout?.paddingX} y={layout?.paddingY}
                          width={layout?.textWidth ?? width} height={layout ? height - layout.paddingY * 2 : height}
                          text={layout ? buttonText(textFor(layer)) : textFor(layer)}
                          fontSize={layer.fontSize} fontFamily={layer.fontFamily} fontStyle={layer.bold ? 'bold' : 'normal'}
                          fill={layer.color} align={layer.align} verticalAlign={layer.kind === 'button' ? 'middle' : 'top'}
                          lineHeight={lineHeight} padding={layout ? 0 : layer.padding} ellipsis={!layout} />}
                    </Group>;
                  })}
                  <Transformer ref={transformer} flipEnabled={false} keepRatio={false} resizeEnabled={!selectedLayout}
                    anchorSize={8 / scale} anchorStroke="#2563eb" borderStroke="#2563eb" borderStrokeWidth={1 / scale}
                    rotateAnchorOffset={18 / scale}
                    boundBoxFunc={(oldBox, next) => next.width < 2 * scale || next.height < 2 * scale ? oldBox : next} />
                </Layer>
                <Layer x={gutter} y={gutter} scaleX={scale} scaleY={scale} listening={false}>
                  {guides.x !== undefined && <Line points={[guides.x, 0, guides.x, size.height]} stroke="#db2777" strokeWidth={1 / scale} />}
                  {guides.y !== undefined && <Line points={[0, guides.y, size.width, guides.y]} stroke="#db2777" strokeWidth={1 / scale} />}
                </Layer>
              </Stage>
            </div>
          </ContextMenu.Trigger>
          {layerMenu(selected)}
        </ContextMenu.Root>
      </div>
      <div className="canvas-meta canvas-size">{size.width} × {size.height} px · {Math.round(scale * 100)}%</div>
    </div>
    <aside className="canvas-layers fields" aria-label="Layers">
        <h2>Layers</h2>
        {layers.length === 0 && <span className="canvas-meta">Add text, a button, or an image.</span>}
        <DndContext sensors={sensors} collisionDetection={closestCenter}
          onDragStart={({ active: dragged }) => {
            select(String(dragged.id));
            setSorting(true);
          }} onDragCancel={() => setSorting(false)}
          onDragEnd={({ active: dragged, over }) => {
            setSorting(false);
            if (over) reorder(String(dragged.id), String(over.id));
          }}>
          <SortableContext items={layerList.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
            <div className="canvas-layer-list">
              {layerList.map((layer) => <ContextMenu.Root key={layer.id} onOpenChange={setMenuOpen}>
                <SortableLayer id={layer.id} selected={layer.id === selectedId} select={() => select(layer.id)}
                  name={layer.kind === 'image' ? assets.find(({ id }) => id === layer.assetId)?.name ?? 'Image' :
                    layer.name || layer.text || layer.kind}>
                  {layer.kind === 'image' ? <ImagePlus /> : layer.kind === 'button' ? <Link2 /> : <Type />}
                </SortableLayer>
                {layerMenu(layer)}
              </ContextMenu.Root>)}
            </div>
          </SortableContext>
        </DndContext>
    </aside>
    <aside className="canvas-inspector fields" aria-label="Properties">
      <h2>Properties</h2>
      {selected ? <>
        <label>Layer name<Input value={selected.name ?? ''} maxLength={100}
          onChange={(event) => patch(selected.id, { name: event.target.value })} /></label>
        {selected.kind === 'button' && <div className="canvas-property-grid">
          <div className="field">
            <label htmlFor="button-sizing">Size</label>
            <select id="button-sizing" value={selectedLayout ? 'content' : 'fixed'}
              onChange={(event) => changeButtonSizing(selected, event.target.value === 'content' ? 'top-left' : undefined)}>
              <option value="content">Fit content</option>
              <option value="fixed">Fixed</option>
            </select>
          </div>
          {selectedLayout && <div className="field">
            <label htmlFor="button-anchor">Anchor</label>
            <select id="button-anchor" value={selected.contentAnchor}
              onChange={(event) => changeButtonSizing(selected, event.target.value as LayerAnchor)}>
              {Object.entries(anchorNames).map(([anchor, name]) => <option key={anchor} value={anchor}>{name}</option>)}
            </select>
          </div>}
        </div>}
        <div className="canvas-property-grid">
          {([
            ['x', 'X', -10000, 10000], ['y', 'Y', -10000, 10000],
            ...(!selectedLayout ? [['width', 'Width', 1, 2000], ['height', 'Height', 1, 2000]] as const : []),
            ['rotation', 'Rotation', -360, 360],
            ...(selected.kind !== 'image' ? [['fontSize', 'Font size', 1, 200], ['padding', selectedLayout ? 'Padding Y' : 'Padding', 0, 100]] as const : []),
            ...(selectedLayout ? [['paddingX', 'Padding X', 0, 100]] as const : []),
            ...(selected.kind !== 'text' ? [['radius', 'Corners', 0, 100]] as const : []),
          ] as const).map(([field, label, min, max]) => <label key={field}>{label}
            <NumberField key={`${selected.id}-${field}`} value={selected[field] ?? selected.padding} min={min} max={max}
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
          <Textarea id="layer-copy" value={textFor(selected)} maxLength={500}
            onChange={(event) => {
              const text = event.target.value;
              patch(selected.id, editingSource ? { text } : { localizedText: { ...selected.localizedText, [locale]: text } });
            }} />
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

function SortableLayer({ id, name, selected, select, children }: {
  id: string;
  name: string;
  selected: boolean;
  select: () => void;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return <ContextMenu.Trigger asChild>
    <div ref={setNodeRef} className="canvas-layer-row" data-dragging={isDragging}
      style={{ transform: CSS.Transform.toString(transform), transition }} onContextMenu={select}>
      <Button ref={setActivatorNodeRef} size="icon-sm" variant="ghost" className="canvas-layer-handle"
        {...attributes} {...listeners} aria-label={`Reorder ${name}`}>
        <GripVertical />
      </Button>
      <Button size="sm" variant={selected ? 'secondary' : 'ghost'} aria-pressed={selected} onClick={select}>
        {children}<span>{name}</span>
      </Button>
    </div>
  </ContextMenu.Trigger>;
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
