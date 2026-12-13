/**
 * General nutrient references and plain-language explanations for Daily Health.
 *
 * Every number and statement here was checked against the linked official page (December 2026):
 *  - FDA, "Daily Value on the Nutrition and Supplement Facts Labels" (the reference amounts on US food labels)
 *  - FDA, "Sodium in Your Diet"
 *  - MedlinePlus (US National Library of Medicine) pages for each nutrient
 * Upper limits (Tolerable Upper Intake Levels) for calcium, iron, potassium and vitamin D are NOT included:
 * their official pages couldn't be checked, so Macroyum doesn't assess upper limits for them.
 *
 * These references are used for comparisons only when the user says they are 19 or older.
 * They are general population references, not personal requirements.
 */

export type Source = { name: string; url: string };

export const SOURCES = {
  fdaDv: { name: 'FDA — Daily Value on the Nutrition Facts label', url: 'https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels' },
  fdaSodium: { name: 'FDA — Sodium in Your Diet', url: 'https://www.fda.gov/food/nutrition-education-resources-materials/sodium-your-diet' },
  mpFiber: { name: 'MedlinePlus — Fiber', url: 'https://medlineplus.gov/ency/article/002470.htm' },
  mpProtein: { name: 'MedlinePlus — Protein in diet', url: 'https://medlineplus.gov/ency/article/002467.htm' },
  mpFats: { name: 'MedlinePlus — Dietary Fats', url: 'https://medlineplus.gov/dietaryfats.html' },
  mpCarbs: { name: 'MedlinePlus — Carbohydrates', url: 'https://medlineplus.gov/carbohydrates.html' },
  mpCalcium: { name: 'MedlinePlus — Calcium', url: 'https://medlineplus.gov/calcium.html' },
  mpIron: { name: 'MedlinePlus — Iron', url: 'https://medlineplus.gov/iron.html' },
  mpPotassium: { name: 'MedlinePlus — Potassium', url: 'https://medlineplus.gov/potassium.html' },
  mpVitaminD: { name: 'MedlinePlus — Vitamin D', url: 'https://medlineplus.gov/vitamind.html' },
} satisfies Record<string, Source>;

/**
 * target: an amount to reach (logged intake below it is shown as "below a general reference").
 * limit: a recommended amount to stay under — not a toxicity or "poisoning" threshold.
 * info: shown with its label reference (if any) but not judged.
 */
export type ReferenceKind = 'target' | 'limit' | 'info';

export type NutrientInfo = {
  /** Open Food Facts nutriment key. Values there are grams per 100 g/ml (energy in kcal). */
  key: string;
  label: string;
  unit: 'g' | 'mg' | 'µg' | 'kcal';
  /** Multiply an Open Food Facts value (grams) by this to get `unit`. */
  factor: number;
  kind: ReferenceKind;
  /** Daily reference in `unit`, for adults (19+). */
  reference?: number;
  referenceText: string;
  role: string;
  tooLittle?: string;
  tooMuch?: string;
  /** Extra caution specific to this nutrient. */
  note?: string;
  sources: Source[];
};

const NO_EFFECTS = 'The official pages used here don’t describe effects of too little or too much of this nutrient from food.';

export const NUTRIENTS: NutrientInfo[] = [
  {
    key: 'fiber',
    label: 'Fibre',
    unit: 'g',
    factor: 1,
    kind: 'target',
    reference: 28,
    referenceText: '28 g a day (FDA Daily Value). MedlinePlus gives 21–38 g a day for older children, teens and adults.',
    role: 'Fibre adds bulk to the diet, aids digestion and helps prevent constipation.',
    tooLittle: 'MedlinePlus notes that, in research, diets low in fibre over time have been linked with higher rates of some conditions, such as heart disease and diabetes. That is a population finding, not something a food log can show about you.',
    tooMuch: 'MedlinePlus notes that a large amount of fibre in a short time can cause gas, bloating and cramps, and that too much may interfere with absorbing some minerals.',
    sources: [SOURCES.fdaDv, SOURCES.mpFiber],
  },
  {
    key: 'proteins',
    label: 'Protein',
    unit: 'g',
    factor: 1,
    kind: 'target',
    reference: 50,
    referenceText: '50 g a day (FDA Daily Value). MedlinePlus describes a range of 10–35% of daily calorie needs for healthy adults.',
    role: 'Your body uses protein to repair cells and make new ones.',
    tooLittle: NO_EFFECTS,
    sources: [SOURCES.fdaDv, SOURCES.mpProtein],
  },
  {
    key: 'sodium',
    label: 'Sodium',
    unit: 'mg',
    factor: 1000,
    kind: 'limit',
    reference: 2300,
    referenceText: 'Less than 2,300 mg a day for adults (Dietary Guidelines for Americans, via FDA). This is a recommended limit, not a toxicity threshold. Limits for children under 14 are lower.',
    role: 'Sodium is needed in small amounts to keep a balance of body fluids and keep muscles and nerves working.',
    tooMuch: 'FDA notes that diets higher in sodium are associated with a higher risk of developing high blood pressure. Risk depends on many things, including the amount over time and personal circumstances.',
    note: 'Most of the sodium in food logs comes from salt listed on packaged foods. Salt you add while cooking or at the table isn’t counted.',
    sources: [SOURCES.fdaSodium, SOURCES.fdaDv],
  },
  {
    key: 'saturated-fat',
    label: 'Saturated fat',
    unit: 'g',
    factor: 1,
    kind: 'limit',
    reference: 20,
    referenceText: '20 g a day (FDA Daily Value, an amount not to exceed). MedlinePlus says saturated fats should make up less than 10% of daily calories. This is a recommended limit, not a toxicity threshold.',
    role: 'Fats give you energy and help your body absorb vitamins.',
    tooMuch: 'MedlinePlus suggests limiting saturated fats for better health, including healthier cholesterol levels.',
    sources: [SOURCES.fdaDv, SOURCES.mpFats],
  },
  {
    key: 'calcium',
    label: 'Calcium',
    unit: 'mg',
    factor: 1000,
    kind: 'target',
    reference: 1300,
    referenceText: '1,300 mg a day (FDA Daily Value). MedlinePlus lists 1,000 mg a day for adults 19–50, with different amounts at other ages.',
    role: 'Calcium builds and maintains strong bones; the body stores almost all of it in bones and teeth.',
    tooLittle: 'MedlinePlus notes that not getting enough calcium over a long time can contribute to conditions that weaken bones, such as osteoporosis. Only a qualified health professional can assess this.',
    note: 'Many packaged foods don’t list calcium, so this is often unknown. Upper limits aren’t assessed by Macroyum.',
    sources: [SOURCES.fdaDv, SOURCES.mpCalcium],
  },
  {
    key: 'iron',
    label: 'Iron',
    unit: 'mg',
    factor: 1000,
    kind: 'target',
    reference: 18,
    referenceText: '18 mg a day (FDA Daily Value). Needs differ a lot by age and life stage.',
    role: 'Your body uses iron to make hemoglobin, a protein in red blood cells.',
    tooMuch: 'MedlinePlus notes that too much iron, for example from taking too many supplements, can be harmful. Supplements aren’t part of food logs.',
    note: 'Many packaged foods don’t list iron, so this is often unknown. Upper limits aren’t assessed by Macroyum.',
    sources: [SOURCES.fdaDv, SOURCES.mpIron],
  },
  {
    key: 'potassium',
    label: 'Potassium',
    unit: 'mg',
    factor: 1000,
    kind: 'target',
    reference: 4700,
    referenceText: '4,700 mg a day (FDA Daily Value).',
    role: 'Potassium helps nerves work and muscles contract.',
    tooLittle: NO_EFFECTS,
    note: 'Most packaged foods don’t list potassium, so this is usually unknown. If you have kidney disease, your needs may differ — MedlinePlus notes kidneys keep potassium in balance.',
    sources: [SOURCES.fdaDv, SOURCES.mpPotassium],
  },
  {
    key: 'vitamin-d',
    label: 'Vitamin D',
    unit: 'µg',
    factor: 1_000_000,
    kind: 'target',
    reference: 20,
    referenceText: '20 µg (micrograms) a day (FDA Daily Value).',
    role: 'Vitamin D helps your body absorb calcium.',
    tooLittle: 'MedlinePlus notes that a long-term lack of vitamin D can affect bone health. Food logs can’t show your vitamin D level.',
    note: 'Your skin also makes vitamin D from sunlight, and few foods list it, so food logs say little about your vitamin D.',
    sources: [SOURCES.fdaDv, SOURCES.mpVitaminD],
  },
  {
    key: 'energy-kcal',
    label: 'Energy',
    unit: 'kcal',
    factor: 1,
    kind: 'info',
    referenceText: 'No target is used: energy needs vary a lot from person to person.',
    role: 'Food energy comes mainly from carbohydrates, fats and protein; carbohydrates are the body’s main source of energy.',
    sources: [SOURCES.mpCarbs, SOURCES.mpFats],
  },
  {
    key: 'carbohydrates',
    label: 'Carbohydrates',
    unit: 'g',
    factor: 1,
    kind: 'info',
    reference: 275,
    referenceText: 'Food labels use 275 g a day as a reference (FDA Daily Value). Shown for information only.',
    role: 'Your body breaks carbohydrates down into glucose, the main source of energy for cells, tissues and organs.',
    sources: [SOURCES.fdaDv, SOURCES.mpCarbs],
  },
  {
    key: 'fat',
    label: 'Total fat',
    unit: 'g',
    factor: 1,
    kind: 'info',
    reference: 78,
    referenceText: 'Food labels use 78 g a day as a reference (FDA Daily Value). Shown for information only.',
    role: 'Fats give you energy and help your body absorb vitamins.',
    sources: [SOURCES.fdaDv, SOURCES.mpFats],
  },
  {
    key: 'sugars',
    label: 'Sugars',
    unit: 'g',
    factor: 1,
    kind: 'info',
    referenceText: 'There is no Daily Value for total sugars. FDA’s reference (50 g) is for added sugars, which product data usually doesn’t separate, so it isn’t used here.',
    role: 'Sugars are a kind of carbohydrate, used by the body for energy.',
    sources: [SOURCES.fdaDv, SOURCES.mpCarbs],
  },
];

export const NUTRIENT_KEYS = NUTRIENTS.map((n) => n.key);
