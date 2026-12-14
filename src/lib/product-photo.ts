import type { OffProduct } from '@/lib/open-food-facts';

/** Which product photo to show, and which food type a product is (for the illustration when there's no photo). */

export type FoodKind =
  | 'produce' | 'plant' | 'seafood' | 'meat' | 'eggs' | 'dairy' | 'grains'
  | 'sweets' | 'drinks' | 'water' | 'alcohol' | 'oils' | 'food';

/** Plain names for each food type (photo placeholders, Daily Health variety). */
export const FOOD_KIND_LABELS: Record<FoodKind, string> = {
  produce: 'Fruit & vegetables',
  plant: 'Beans, nuts & seeds',
  seafood: 'Fish & seafood',
  meat: 'Meat',
  eggs: 'Eggs',
  dairy: 'Dairy',
  grains: 'Grains, bread & pasta',
  sweets: 'Sweets & snacks',
  drinks: 'Drinks',
  water: 'Water',
  alcohol: 'Alcoholic drinks',
  oils: 'Oils & fats',
  food: 'Food',
};

export const FOOD_KINDS: FoodKind[] = ['produce', 'plant', 'seafood', 'meat', 'eggs', 'dairy', 'grains', 'sweets', 'drinks', 'water', 'alcohol', 'oils', 'food'];

// Most specific first: e.g. waters are also beverages, cheeses are also dairies.
const BY_CATEGORY: [FoodKind, string[]][] = [
  ['water', ['en:waters']],
  ['alcohol', ['en:alcoholic-beverages']],
  ['drinks', ['en:beverages']],
  ['eggs', ['en:eggs']],
  ['dairy', ['en:dairies', 'en:cheeses', 'en:milks', 'en:yogurts']],
  ['seafood', ['en:seafood', 'en:fishes']],
  ['meat', ['en:meats', 'en:poultries']],
  ['oils', ['en:fats', 'en:vegetable-oils']],
  ['sweets', ['en:sweet-snacks', 'en:desserts', 'en:confectioneries', 'en:chocolates', 'en:biscuits-and-cakes', 'en:salty-snacks']],
  ['grains', ['en:cereals-and-potatoes', 'en:cereals-and-their-products', 'en:breads', 'en:pastas', 'en:rices']],
  ['produce', ['en:fruits', 'en:vegetables', 'en:fruits-and-vegetables-based-foods']],
  ['plant', ['en:legumes', 'en:nuts', 'en:seeds', 'en:plant-based-foods']],
];

// Only used when a product lists no categories.
const BY_NAME: [FoodKind, RegExp][] = [
  ['water', /\bwater\b/],
  ['eggs', /\beggs?\b/],
  ['dairy', /\b(milk|cheese|yog(h)?urt|butter)\b/],
  ['seafood', /\b(fish|salmon|tuna|shrimp|prawns?)\b/],
  ['meat', /\b(beef|pork|chicken|turkey|ham|sausages?)\b/],
  ['grains', /\b(rice|bread|pasta|oats?|cereal|flour)\b/],
  ['sweets', /\b(chocolate|candy|cookies?|biscuits?|cake|chips|crisps)\b/],
  ['produce', /\b(apples?|bananas?|oranges?|berries|fruit|vegetables?|tomato(es)?|carrots?|potato(es)?|salad)\b/],
  ['plant', /\b(beans?|lentils?|chickpeas?|nuts?|almonds?|peanuts?|tofu)\b/],
  ['drinks', /\b(juice|soda|tea|coffee|drink)\b/],
];

export function foodKind(product: OffProduct): FoodKind {
  const tags = product.categories_tags ?? [];
  for (const [kind, list] of BY_CATEGORY) if (list.some((t) => tags.includes(t))) return kind;
  if (tags.length > 0) return 'food';
  const name = `${product.product_name ?? ''} ${product.product_name_en ?? ''}`.toLowerCase();
  return BY_NAME.find(([, re]) => re.test(name))?.[0] ?? 'food';
}

export function parseFoodKind(value: unknown): FoodKind {
  return typeof value === 'string' && FOOD_KINDS.includes(value as FoodKind) ? (value as FoodKind) : 'food';
}

/** The product's front photo from Open Food Facts, if it has a usable (https) link. */
export function productPhotoUrl(product: OffProduct, size: 'small' | 'large'): string | undefined {
  const order = size === 'large' ? [product.image_front_url, product.image_front_small_url] : [product.image_front_small_url, product.image_front_url];
  return order.map((u) => u?.trim()).find((u): u is string => !!u && /^https:\/\/\S+$/.test(u));
}

