import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { markLicensedImageFailed, useLicensedImage } from '@/lib/food-image-store';
import type { ImageLookup } from '@/lib/licensed-images';
import { FOOD_KIND_LABELS, type FoodKind } from '@/lib/product-photo';

/**
 * Every product gets an image, in this order:
 *  1. Its own package photo from Open Food Facts (contributors' photos, CC BY-SA).
 *  2. An openly licensed photo of the same kind of food from Wikimedia Commons, labelled
 *     "Similar food" and credited — never presented as the product.
 *  3. A bundled food-category illustration, labelled as an illustration.
 * A spinner shows while a photo is found or loading; a link that fails moves on to the next step.
 */

type Icon = SymbolViewProps['name'];
const KINDS: Record<FoodKind, { label: string; icon: Icon }> = {
  produce: { label: FOOD_KIND_LABELS.produce, icon: { ios: 'carrot.fill', android: 'nutrition', web: 'nutrition' } },
  plant: { label: FOOD_KIND_LABELS.plant, icon: { ios: 'leaf.fill', android: 'eco', web: 'eco' } },
  seafood: { label: FOOD_KIND_LABELS.seafood, icon: { ios: 'fish.fill', android: 'set_meal', web: 'set_meal' } },
  meat: { label: FOOD_KIND_LABELS.meat, icon: { ios: 'fork.knife.circle.fill', android: 'kebab_dining', web: 'kebab_dining' } },
  eggs: { label: FOOD_KIND_LABELS.eggs, icon: { ios: 'frying.pan.fill', android: 'egg', web: 'egg' } },
  dairy: { label: FOOD_KIND_LABELS.dairy, icon: { ios: 'mug.fill', android: 'local_drink', web: 'local_drink' } },
  grains: { label: FOOD_KIND_LABELS.grains, icon: { ios: 'basket.fill', android: 'bakery_dining', web: 'bakery_dining' } },
  sweets: { label: FOOD_KIND_LABELS.sweets, icon: { ios: 'birthday.cake.fill', android: 'cake', web: 'cake' } },
  drinks: { label: FOOD_KIND_LABELS.drinks, icon: { ios: 'cup.and.saucer.fill', android: 'local_cafe', web: 'local_cafe' } },
  water: { label: FOOD_KIND_LABELS.water, icon: { ios: 'drop.fill', android: 'water_drop', web: 'water_drop' } },
  alcohol: { label: FOOD_KIND_LABELS.alcohol, icon: { ios: 'wineglass.fill', android: 'wine_bar', web: 'wine_bar' } },
  oils: { label: FOOD_KIND_LABELS.oils, icon: { ios: 'drop.circle.fill', android: 'opacity', web: 'opacity' } },
  food: { label: FOOD_KIND_LABELS.food, icon: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' } },
};

// Links that failed to load this session aren't requested again.
// shortcut: session memory only for Open Food Facts links; a photo that comes back online shows after the app restarts.
const failedUrls = new Set<string>();

type Props = {
  url: string | undefined;
  kind: FoodKind;
  name?: string;
  /** How to find a similar-food photo when the product has none (see lib/food-image-store). */
  lookup?: ImageLookup;
  /** 'large' adds a caption (illustration notice or photo credit). */
  size: 'small' | 'large';
  style: StyleProp<ViewStyle>;
  background: string;
  tint: string;
};

export function ProductImage({ url, kind, name, lookup, size, style, background, tint }: Props) {
  const [failed, setFailed] = useState<string[]>([]);
  const [loadedUrl, setLoadedUrl] = useState<string>();
  const ownPhoto = url && /^https:\/\//.test(url) && !failed.includes(url) && !failedUrls.has(url) ? url : undefined;
  const similar = useLicensedImage(lookup, !ownPhoto);
  const { label, icon } = KINDS[kind];
  const large = size === 'large';

  // 1. The product's own photo.
  if (ownPhoto) {
    return (
      <Photo
        uri={ownPhoto}
        loaded={loadedUrl === ownPhoto}
        onLoad={() => setLoadedUrl(ownPhoto)}
        onError={() => {
          failedUrls.add(ownPhoto);
          setFailed((f) => [...f, ownPhoto]);
        }}
        style={style}
        background={background}
        tint={tint}
        a11y={name ? `Photo of ${name}` : 'Product photo'}>
        {large && <Text style={[styles.badge, styles.credit]}>Photo: Open Food Facts contributors · CC BY-SA</Text>}
      </Photo>
    );
  }

  // Looking for a similar-food photo.
  if (similar.status === 'loading') {
    return (
      <View style={[style, styles.center, { backgroundColor: background }]} accessible accessibilityLabel="Loading image">
        <ActivityIndicator color={tint} />
      </View>
    );
  }

  // 2. An openly licensed photo of the same kind of food.
  if (similar.status === 'found' && lookup && !failed.includes(similar.image.url)) {
    const img = similar.image;
    const credit = `Similar food photo, not this product. ${img.author}, ${img.license}, Wikimedia Commons`;
    return (
      <Photo
        uri={img.url}
        loaded={loadedUrl === img.url}
        onLoad={() => setLoadedUrl(img.url)}
        onError={() => {
          markLicensedImageFailed(lookup.key);
          setFailed((f) => [...f, img.url]);
        }}
        style={style}
        background={background}
        tint={tint}
        fit="cover"
        a11y={`Photo of ${img.term}, similar to ${name ?? 'this food'}, not this product`}>
        {large ? (
          <Pressable
            onPress={() => void WebBrowser.openBrowserAsync(img.pageUrl)}
            accessibilityRole="link"
            accessibilityLabel={`${credit}. Opens the photo’s page`}
            style={styles.creditBar}>
            <Text style={styles.creditTitle}>Similar food photo — not this product</Text>
            <Text style={styles.creditLine} numberOfLines={2}>
              {`Photo: ${img.author} · ${img.license} · Wikimedia Commons`}
            </Text>
          </Pressable>
        ) : (
          <Text style={[styles.badge, styles.similarTag]} importantForAccessibility="no">
            Similar
          </Text>
        )}
      </Photo>
    );
  }

  // 3. Bundled category illustration.
  const generic = kind === 'food';
  const a11y = generic ? 'No photo available. Food illustration, not this product' : `No photo available. ${label} illustration, not this product`;
  return (
    <View style={[style, styles.center, styles.illustration, { backgroundColor: background, borderColor: tint }]} accessible accessibilityLabel={a11y}>
      <View style={[styles.ring, large && styles.ringLarge, { borderColor: tint }]}>
        <SymbolView name={icon} size={large ? 48 : 20} tintColor={tint} />
      </View>
      {large && (
        <Text style={[styles.caption, { color: tint }]}>
          {generic ? 'Illustration — no photo of this food yet' : `${label} illustration — no photo of this product yet`}
        </Text>
      )}
    </View>
  );
}

function Photo({
  uri,
  loaded,
  onLoad,
  onError,
  style,
  background,
  tint,
  fit = 'contain',
  a11y,
  children,
}: {
  uri: string;
  loaded: boolean;
  onLoad: () => void;
  onError: () => void;
  style: StyleProp<ViewStyle>;
  background: string;
  tint: string;
  fit?: 'contain' | 'cover';
  a11y: string;
  children?: React.ReactNode;
}) {
  return (
    <View style={[style, styles.center, { backgroundColor: loaded && fit === 'contain' ? '#FFFFFF' : background }]}>
      {!loaded && <ActivityIndicator color={tint} style={StyleSheet.absoluteFill} />}
      <Image
        source={{ uri }}
        recyclingKey={uri}
        cachePolicy="memory-disk"
        contentFit={fit}
        transition={150}
        style={styles.fill}
        accessibilityLabel={a11y}
        onLoad={onLoad}
        onError={onError}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', gap: 8 },
  fill: { width: '100%', height: '100%' },
  caption: { fontSize: 14, fontWeight: '600', textAlign: 'center', paddingHorizontal: 16 },
  // Dashed frame + ring: reads as an illustration, not a photo.
  illustration: { borderWidth: 1, borderStyle: 'dashed' },
  ring: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  ringLarge: { width: 96, height: 96, borderRadius: 48 },
  badge: { position: 'absolute', color: '#FFFFFF', fontWeight: '600', overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.6)' },
  credit: { right: 8, bottom: 8, fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  similarTag: { left: 3, bottom: 3, fontSize: 10, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4 },
  creditBar: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, backgroundColor: 'rgba(0,0,0,0.6)' },
  creditTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  creditLine: { color: '#FFFFFF', fontSize: 11 },
});
