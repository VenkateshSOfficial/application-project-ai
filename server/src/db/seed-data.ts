/** Delivered seed: 5 categories x 5 complete, fictional products. Prices are in paise (INR minor units). */
export interface SeedProduct {
  slug: string;
  name: string;
  priceMinor: number;
  rating: number;
  imageUrl: string;
  imageAlt: string;
}

export interface SeedCategory {
  slug: string;
  name: string;
  products: SeedProduct[];
}

function product(
  category: string,
  n: number,
  name: string,
  rupees: number,
  rating: number,
  what: string,
): SeedProduct {
  const slug = `${category}-${n}`;
  return {
    slug,
    name,
    priceMinor: rupees * 100,
    rating,
    imageUrl: `/images/products/${slug}.svg`,
    imageAlt: `${name}, an illustration of ${what}`,
  };
}

export const SEED_CATEGORIES: SeedCategory[] = [
  {
    slug: 'mobiles',
    name: 'Mobiles',
    products: [
      product('mobiles', 1, 'Aurora X1 Smartphone', 18999, 4.3, 'a smartphone'),
      product('mobiles', 2, 'Zephyr Lite 5G Phone', 12499, 4.1, 'a smartphone'),
      product('mobiles', 3, 'Nimbus Pro Max Phone', 54999, 4.7, 'a large smartphone'),
      product('mobiles', 4, 'Pebble Go Mini Phone', 7999, 3.9, 'a compact smartphone'),
      product('mobiles', 5, 'Orbit Fold Phone', 89999, 4.5, 'a foldable smartphone'),
    ],
  },
  {
    slug: 'laptops',
    name: 'Laptops',
    products: [
      product('laptops', 1, 'Meridian Air 14 Laptop', 64999, 4.4, 'a thin laptop'),
      product('laptops', 2, 'Granite Work 15 Laptop', 48999, 4.0, 'a laptop'),
      product('laptops', 3, 'Falcon Gamer 17 Laptop', 124999, 4.6, 'a gaming laptop'),
      product('laptops', 4, 'Willow Student 13 Laptop', 31999, 3.8, 'a small laptop'),
      product('laptops', 5, 'Summit Studio 16 Laptop', 159999, 4.8, 'a large laptop'),
    ],
  },
  {
    slug: 'tvs',
    name: 'TVs',
    products: [
      product('tvs', 1, 'Lumen 43 inch Smart TV', 26999, 4.2, 'a flat television'),
      product('tvs', 2, 'Vista 55 inch 4K TV', 42999, 4.5, 'a large television'),
      product('tvs', 3, 'Prism 65 inch OLED TV', 119999, 4.7, 'a wide television'),
      product('tvs', 4, 'Echo 32 inch HD TV', 13999, 3.9, 'a small television'),
      product('tvs', 5, 'Horizon 75 inch QLED TV', 189999, 4.6, 'a very large television'),
    ],
  },
  {
    slug: 'headphones',
    name: 'Headphones',
    products: [
      product('headphones', 1, 'Calm ANC Over-Ear Headphones', 8999, 4.4, 'over-ear headphones'),
      product('headphones', 2, 'Pulse Sport Earbuds', 2499, 4.0, 'wireless earbuds'),
      product('headphones', 3, 'Studio Mix Wired Headphones', 5499, 4.3, 'wired headphones'),
      product('headphones', 4, 'Drift Neckband Earphones', 1799, 3.8, 'a neckband headset'),
      product('headphones', 5, 'Aria True Wireless Earbuds', 6999, 4.5, 'true wireless earbuds'),
    ],
  },
  {
    slug: 'watches',
    name: 'Watches',
    products: [
      product('watches', 1, 'Chrono Fit Smartwatch', 4999, 4.1, 'a round smartwatch'),
      product('watches', 2, 'Classic Steel Analog Watch', 7499, 4.3, 'an analog watch'),
      product('watches', 3, 'Trail Rugged Sports Watch', 12999, 4.5, 'a sports watch'),
      product('watches', 4, 'Slate Band Fitness Tracker', 2999, 3.9, 'a fitness band'),
      product('watches', 5, 'Heritage Gold Dress Watch', 15999, 4.6, 'a dress watch'),
    ],
  },
];
