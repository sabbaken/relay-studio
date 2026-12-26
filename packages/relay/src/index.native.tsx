import 'react-native-get-random-values';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { v4 as randomUUID } from 'uuid';
import { AppState, Image, Linking, Pressable, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { bannerAspectRatios, bannerSizes, buttonContentLayout, layerText, type BannerLayer, type PublishedBanner } from '../../contracts/src';
import { clientIdKey, useBanner, type RelayBannerRequest, type TrackBannerEvent } from './use-banner';
import { useBannerDismissal, type RelayBannerDismissal } from './use-banner-dismissal';

export type { RelayBannerDismissal } from './use-banner-dismissal';

type ViewElement = ComponentRef<typeof View>;

export interface RelayBannerProps extends RelayBannerRequest {
  dismissal?: RelayBannerDismissal;
  style?: StyleProp<ViewStyle>;
  /** Pass the host's visibility when a placement is inside a clipped or obscured container. */
  visible?: boolean;
}

export interface BannerViewProps {
  banner: PublishedBanner;
  style?: StyleProp<ViewStyle>;
}

export function BannerView({ banner, style }: BannerViewProps) {
  return <BannerLink banner={banner} style={style} />;
}

function BannerLayers({ banner, style, element, onClick }: BannerViewProps & {
  element?: Ref<ViewElement>;
  onClick?: () => void;
}) {
  const [width, setWidth] = useState(0);
  const size = bannerSizes[banner.format];
  const scale = width / size.width;
  return <View ref={element} collapsable={false} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    style={[{ width: '100%', aspectRatio: size.width / size.height, overflow: 'hidden', backgroundColor: banner.backgroundColor }, style]}>
    {!!banner.destinationUrl && <Pressable accessibilityRole="link"
      accessibilityLabel={banner.copy?.title || banner.imageAlt || 'Advertisement'}
      onPress={() => { onClick?.(); void Linking.openURL(banner.destinationUrl).catch(() => undefined); }}
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />}
    {width > 0 && banner.layers?.map((layer) => <NativeBannerLayer key={layer.id} layer={layer}
      banner={banner} scale={scale} width={width} onClick={onClick} />)}
  </View>;
}

function NativeBannerLayer({ layer, banner, scale, width, onClick }: {
  layer: BannerLayer;
  banner: PublishedBanner;
  scale: number;
  width: number;
  onClick?: () => void;
}) {
  const layout = buttonContentLayout(layer);
  const [measured, setMeasured] = useState({ width: 0, height: 0 });
  const uri = layer.assetId ? banner.layerAssets?.[layer.assetId] : undefined;
  const text = layerText(layer, banner.copy);
  const shapeSize = Math.min(layer.width, layer.height);
  const content = layer.kind === 'ellipse' ?
    <View style={{
      width: shapeSize * scale, height: shapeSize * scale, borderRadius: shapeSize * scale / 2,
      backgroundColor: layer.fill, transformOrigin: 'top left',
      transform: [{ scaleX: layer.width / shapeSize }, { scaleY: layer.height / shapeSize }],
    }} /> : layer.kind === 'rectangle' ? null : layer.kind === 'image' ?
    (uri && <Image source={{ uri }} accessibilityLabel={layer.alt}
      resizeMode={layer.fit === 'fill' ? 'stretch' : layer.fit}
      style={{ width: '100%', height: '100%', borderRadius: layer.radius * scale }} />) :
    <Text style={{
      color: layer.color, fontSize: layer.fontSize * scale, lineHeight: layer.fontSize * scale * 1.15,
      includeFontPadding: false, fontFamily: layer.fontFamily,
      fontWeight: layer.bold ? '700' : '400', textAlign: layer.align,
    }}>{layout && !text ? '\u00a0' : text}</Text>;
  const box = {
    ...(!layout && { width: '100%', height: '100%' }),
    overflow: 'hidden',
    borderRadius: layer.radius * scale,
    paddingHorizontal: layer.kind === 'image' ? 0 : (layout?.paddingX ?? layer.padding) * scale,
    paddingVertical: layer.kind === 'image' ? 0 : (layout?.paddingY ?? layer.padding) * scale,
    ...(layer.kind === 'rectangle' && { backgroundColor: layer.fill }),
    ...(layer.kind === 'button' && { backgroundColor: layer.fill, justifyContent: 'center' }),
  } satisfies ViewStyle;
  return <View pointerEvents={layer.href ? 'box-none' : 'none'} onLayout={layout ? (event) => {
    const { width, height } = event.nativeEvent.layout;
    setMeasured((previous) => previous.width === width && previous.height === height ? previous : { width, height });
  } : undefined} style={{
    position: 'absolute', top: layout ? 0 : layer.y * scale, left: layout ? 0 : layer.x * scale,
    ...(layout ? { maxWidth: width, alignSelf: 'flex-start' } : { width: layer.width * scale, height: layer.height * scale }),
    transformOrigin: 'top left',
    transform: layout ? [
      { translateX: layer.x * scale }, { translateY: layer.y * scale }, { rotate: `${layer.rotation}deg` },
      { translateX: -layout.anchorX * measured.width }, { translateY: -layout.anchorY * measured.height },
    ] : [{ rotate: `${layer.rotation}deg` }],
  }}>
    {layer.href ? <Pressable accessibilityRole="link" accessibilityLabel={layer.kind === 'image' ? layer.alt : text}
      onPress={() => { onClick?.(); void Linking.openURL(layer.href).catch(() => undefined); }}
      style={({ pressed }) => [box, pressed && { opacity: 0.8, transform: [{ scale: 0.96 }] }]}>
      {content}
    </Pressable> : <View style={box}>{content}</View>}
  </View>;
}

function BannerLink({ banner, style, element, onClick }: BannerViewProps & {
  element?: Ref<ViewElement>;
  onClick?: () => void;
}) {
  if (banner.layers) return <BannerLayers {...{ banner, style, element, onClick }} />;
  const strip = banner.format === 'strip';
  const square = banner.format === 'square';
  const onlyImage = banner.template === 'image-only';
  const image = banner.template === 'color-logo' ? banner.logoUrl : banner.imageUrl;
  if (onlyImage && !image) return null;

  return (
    <Pressable
      ref={element}
      accessibilityRole="link"
      accessibilityLabel={onlyImage ? banner.imageAlt : undefined}
      onPress={() => { onClick?.(); void Linking.openURL(banner.destinationUrl).catch(() => undefined); }}
      style={[{
        width: '100%', aspectRatio: bannerAspectRatios[banner.format], overflow: 'hidden',
        alignItems: 'center', justifyContent: 'center', flexDirection: square ? 'column' : 'row',
        gap: onlyImage ? 0 : 6, paddingHorizontal: onlyImage ? 0 : 8,
        backgroundColor: banner.backgroundColor,
      }, style]}
    >
      {image && <Image source={{ uri: image }} resizeMode={banner.template === 'color-logo' ? 'contain' : 'cover'} style={{
        width: onlyImage ? '100%' : square ? '55%' : strip ? '8%' : '28%',
        height: onlyImage ? '100%' : square ? '42%' : '100%',
      }} />}
      {banner.copy && <View style={{
        flexDirection: strip ? 'row' : 'column', alignItems: strip ? 'center' : 'flex-start',
        justifyContent: 'space-between', flexShrink: 1, flexGrow: strip ? 1 : 0, gap: 4,
      }}>
        <Text numberOfLines={strip ? 1 : 2} style={{ color: banner.textColor, fontWeight: '700', flexShrink: 1, ...(strip && { fontSize: 12 }) }}>
          {banner.copy.title}
        </Text>
        {!strip && banner.copy.description && <Text numberOfLines={2} style={{ color: banner.textColor }}>
          {banner.copy.description}
        </Text>}
        <Text numberOfLines={1} style={{
          maxWidth: strip ? '50%' : '100%', paddingHorizontal: 8, paddingVertical: strip ? 0 : 4,
          backgroundColor: banner.buttonColor, color: banner.buttonTextColor, borderRadius: 4,
          ...(strip && { fontSize: 12 }),
        }}>{banner.copy.buttonText}</Text>
      </View>}
    </Pressable>
  );
}

let clientId: Promise<string> | undefined;

function getInstallationId() {
  clientId ??= (async () => {
    const stored = await AsyncStorage.getItem(clientIdKey).catch(() => null);
    if (stored) return stored;
    const created = randomUUID();
    await AsyncStorage.setItem(clientIdKey, created).catch(() => undefined);
    return created;
  })();
  return clientId;
}

function TrackedBanner({ track, visible, ...props }: BannerViewProps & {
  track: TrackBannerEvent;
  visible: boolean;
}) {
  const element = useRef<ViewElement>(null);
  const { width, height } = useWindowDimensions();
  useEffect(() => {
    if (!visible || !element.current) return;
    let active = true;
    const measure = () => {
      if (AppState.currentState !== 'active') return;
      element.current?.measureInWindow((left, top, measuredWidth, measuredHeight) => {
        if (active && AppState.currentState === 'active' && measuredWidth > 0 && measuredHeight > 0 &&
            left < width && top < height && left + measuredWidth > 0 && top + measuredHeight > 0) {
          track('impression');
          active = false;
          clearInterval(timer);
        }
      });
    };
    // Parent scrolling can change window coordinates without a layout event.
    const timer = setInterval(measure, 200);
    measure();
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [height, track, visible, width]);
  return <BannerLink {...props} element={element} onClick={() => track('click')} />;
}

const dismissalStorage = {
  read: (key: string) => AsyncStorage.getItem(key),
  write: (key: string, value: string) => AsyncStorage.setItem(key, value),
};

export function RelayBanner({ style, visible = true, dismissal, ...request }: RelayBannerProps) {
  const delivery = useBanner(request, getInstallationId);
  const { hidden, onClose, closeLabel } = useBannerDismissal(request, delivery?.banner.id, dismissal, dismissalStorage);
  if (!delivery || hidden) return null;
  const { banner } = delivery;
  const content = <TrackedBanner key={delivery.deliveryId} {...delivery} style={onClose ? undefined : style} visible={visible} />;
  if (!onClose) return content;
  if (!banner.layers && banner.template === 'image-only' && !banner.imageUrl) return null;

  const strip = banner.format === 'strip';
  const size = strip ? 18 : 24;
  const stroke = { position: 'absolute', width: strip ? 10 : 12, height: 2, borderRadius: 1, backgroundColor: '#fff' } satisfies ViewStyle;
  return <View style={[{ width: '100%', position: 'relative' }, style]}>
    {content}
    <Pressable accessibilityRole="button" accessibilityLabel={closeLabel}
      onPress={onClose} hitSlop={8} style={({ pressed }) => ({
        position: 'absolute', top: strip ? 1 : 4, right: strip ? 2 : 4, zIndex: 1,
        width: size, height: size, borderRadius: size / 2,
        alignItems: 'center', justifyContent: 'center',
        backgroundColor: pressed ? 'rgba(0,0,0,0.8)' : 'rgba(0,0,0,0.6)',
      })}>
      <View style={[stroke, { transform: [{ rotate: '45deg' }] }]} />
      <View style={[stroke, { transform: [{ rotate: '-45deg' }] }]} />
    </Pressable>
  </View>;
}
