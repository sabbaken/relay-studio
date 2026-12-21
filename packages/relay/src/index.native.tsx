import { Image, Linking, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { bannerAspectRatios, type PublishedBanner } from '@relay/contracts';
import { useBanner, type RelayBannerRequest } from './use-banner';

export interface RelayBannerProps extends RelayBannerRequest {
  style?: StyleProp<ViewStyle>;
}

export interface BannerViewProps {
  banner: PublishedBanner;
  style?: StyleProp<ViewStyle>;
}

export function BannerView({ banner, style }: BannerViewProps) {
  const strip = banner.format === 'strip';
  const square = banner.format === 'square';
  const onlyImage = banner.template === 'image-only';
  const image = banner.template === 'color-logo' ? banner.logoUrl : banner.imageUrl;
  if (onlyImage && !image) return null;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={onlyImage ? banner.imageAlt : undefined}
      onPress={() => { void Linking.openURL(banner.destinationUrl).catch(() => undefined); }}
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
        <Text numberOfLines={strip ? 1 : 2} style={{ color: banner.textColor, fontWeight: '700', flexShrink: 1 }}>
          {banner.copy.title}
        </Text>
        {!strip && banner.copy.description && <Text numberOfLines={2} style={{ color: banner.textColor }}>
          {banner.copy.description}
        </Text>}
        <Text numberOfLines={1} style={{
          maxWidth: strip ? '50%' : '100%', paddingHorizontal: 8, paddingVertical: strip ? 0 : 4,
          backgroundColor: banner.buttonColor, color: banner.buttonTextColor, borderRadius: 4,
        }}>{banner.copy.buttonText}</Text>
      </View>}
    </Pressable>
  );
}

export function RelayBanner({ style, ...request }: RelayBannerProps) {
  const banner = useBanner(request);
  return banner ? <BannerView banner={banner} style={style} /> : null;
}
