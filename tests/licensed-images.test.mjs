import { pickImage, searchTerms, commonsSearchUrl } from '../src/lib/licensed-images.ts';

let failed = 0;
const check = (name, ok) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) failed++; };

const page = (title, { license = 'cc-by-sa-4.0', cats = ['Category:Bananas'], mime = 'image/jpeg', index = 1, url = 'https://upload.wikimedia.org/x.jpg' } = {}) => ({
  index, title: `File:${title}.jpg`, categories: cats.map((c) => ({ title: c })),
  imageinfo: [{ thumburl: url, descriptionurl: 'https://commons.wikimedia.org/wiki/File:x.jpg', mime,
    extmetadata: { License: { value: license }, LicenseShortName: { value: license.toUpperCase() }, Artist: { value: '<a href="u">Jane <b>Doe</b></a>' } } }],
});

check('good photo accepted, author HTML stripped', pickImage([page('Banana-Single')], 'banana')?.author === 'Jane Doe');
check('CC0 accepted', !!pickImage([page('Banana', { license: 'cc0' })], 'banana'));
check('public domain accepted', !!pickImage([page('Banana', { license: 'pd' })], 'banana'));
check('NC licence rejected', !pickImage([page('Banana', { license: 'cc-by-nc-2.0' })], 'banana'));
check('ND licence rejected', !pickImage([page('Banana', { license: 'cc-by-nd-4.0' })], 'banana'));
check('unknown licence rejected', !pickImage([page('Banana', { license: '' })], 'banana'));
check('http (not https) rejected', !pickImage([page('Banana', { url: 'http://x/banana.jpg' })], 'banana'));
check('SVG/gif rejected', !pickImage([page('Banana', { mime: 'image/gif' })], 'banana'));
check('different food ("banana ketchup") rejected', !pickImage([page('Banana ketchup', { cats: ['Category:Ketchup', 'Category:Food'] })], 'banana'));
check('dish made with it rejected', !pickImage([page('Pancakes made with greek yogurt', { cats: ['Category:Yogurt'] })], 'greek yogurt'));
check('brand-looking word before it rejected', !pickImage([page('Yasuda yogurt 150ml', { cats: ['Category:Yogurt'] })], 'yogurt'));
check('packaging rejected', !pickImage([page('Edamame-Pack', { cats: ['Category:Edamame'] })], 'edamame'));
check('product brand in title rejected', !pickImage([page('Fage yogurt', { cats: ['Category:Yogurt'] })], 'yogurt', 'Fage'));
check('not filed under food (person named Crisp) rejected', !pickImage([page('Bob Crisp 1935', { cats: ['Category:Bob Crisp', 'Category:1935 portraits'] })], 'crisp'));
check('place after "from" allowed', !!pickImage([page('020231119 Peanut butter from Poland', { cats: ['Category:Peanut butter'] })], 'peanut butter'));
check('descriptive words allowed', !!pickImage([page('Sliced ripe banana on white background', { cats: ['Category:Bananas'] })], 'banana'));
check('fewest extra words wins', pickImage([page('Ripe banana bunch close', { index: 1 }), page('Banana', { index: 2, url: 'https://upload.wikimedia.org/best.jpg' })], 'banana')?.url === 'https://upload.wikimedia.org/best.jpg');

check('category searched before name', JSON.stringify(searchTerms({ key: 'k', name: 'Nutella', brand: 'Ferrero', categories: ['en:spreads', 'en:hazelnut-spreads'] })) === '["hazelnut spread","spread"]');
check('name used when no category, brand words removed', JSON.stringify(searchTerms({ key: 'k', name: 'Tilda Basmati rice 1kg', brand: 'Tilda' })) === '["basmati rice","rice"]');
check('cookies singular is cookie', searchTerms({ key: 'k', categories: ['en:cookies'] })[0] === 'cookie');
check('no name, no category: no search', searchTerms({ key: 'k' }).length === 0);
check('search URL has no key and asks for licence data', !/key=|token/i.test(commonsSearchUrl('banana')) && commonsSearchUrl('banana').includes('extmetadata'));

check('Apple II computer rejected', !pickImage([page('Apple II-IMG 7064', { cats: ['Category:Apple II'] })], 'apple'));
check('ceramic biscuit rejected', !pickImage([page('Biscuit (keramiek)', { cats: ['Category:Biscuit porcelain'] })], 'biscuit'));
check('sound chip rejected', !pickImage([page('AY-8912 Chip', { cats: ['Category:Sound chips'] })], 'chip'));
check('same food in a place category allowed', !!pickImage([page('Rice on a plate', { cats: ['Category:Rice in India'] })], 'rice'));
check('repeated name words deduped, head noun is soda', JSON.stringify(searchTerms({ key: 'k', name: 'Apple soda, apple' })) === '["apple soda","soda"]');
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
