import { env, validateEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { Restaurant } from '../models/Restaurant.js';
import { Category } from '../models/Category.js';
import { MenuItem } from '../models/MenuItem.js';
import { Table } from '../models/Table.js';
import { generateTableToken } from '../utils/tokenGenerator.js';

/**
 * Development/Demo seed data for Phase 1 (Cafe & Chinese Menu).
 * All records are idempotent: existing customized records are preserved via $setOnInsert.
 * Pass { resetMenu: true } (or CLI --reset-menu) to replace only categories and menu items
 * without touching restaurant settings, permanent table QR tokens, or orders.
 */
const DEMO_RESTAURANT = {
  name: 'Demo',
  tagline: 'Artisanal Coffee, Cafe Drinks & Fresh Chinese Kitchen',
  logoUrl: '',
  currency: 'INR',
  currencySymbol: '₹',
  isActive: true,
  settings: {
    allowSpecialInstructions: true,
    maxItemQuantity: 20,
    maxOrderItems: 50,
  },
};

const DEMO_CATEGORIES = [
  {
    name: 'Hot Coffee',
    slug: 'hot-coffee',
    description: 'Freshly pulled espresso, velvety steamed milk, and warm brews',
    displayOrder: 1,
  },
  {
    name: 'Cold Coffee & Frappes',
    slug: 'cold-coffee',
    description: 'Chilled espresso over ice and blended signature cafe frappes',
    displayOrder: 2,
  },
  {
    name: 'Coolers & Shakes',
    slug: 'coolers-shakes',
    description: 'Refreshing iced teas, mojitos, thick shakes, and fresh sodas',
    displayOrder: 3,
  },
  {
    name: 'Momos',
    slug: 'momos',
    description: 'Hand-folded dumplings served with house-roasted chilli garlic dip',
    displayOrder: 4,
  },
  {
    name: 'Noodles & Chinese',
    slug: 'noodles-chinese',
    description: 'Wok-tossed noodles and crispy Indo-Chinese favorites',
    displayOrder: 5,
  },
  {
    name: 'Cafe Bites & Desserts',
    slug: 'cafe-bites-desserts',
    description: 'Crisp cafe snacks, pastries, and warm chocolate desserts',
    displayOrder: 6,
  },
];

const DEMO_MENU_ITEMS = [
  // Hot Coffee
  {
    name: 'Classic Cappuccino',
    slug: 'classic-cappuccino',
    description: '[Demo] Double-shot espresso topped with rich, velvety steamed micro-foam.',
    imageUrl: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=800&q=80',
    pricePaise: 15000,
    categorySlug: 'hot-coffee',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 1,
  },
  {
    name: 'Cafe Latte',
    slug: 'cafe-latte',
    description: '[Demo] Smooth espresso blended with creamy steamed milk and light foam.',
    imageUrl: 'https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=800&q=80',
    pricePaise: 16000,
    categorySlug: 'hot-coffee',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 2,
  },
  {
    name: 'Hot Americano',
    slug: 'hot-americano',
    description: '[Demo] Bold double espresso diluted with hot filtered water for a clean finish.',
    imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80',
    pricePaise: 13000,
    categorySlug: 'hot-coffee',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 3,
  },
  {
    name: 'Hazelnut Cafe Mocha',
    slug: 'hazelnut-cafe-mocha',
    description: '[Demo] Espresso, dark chocolate ganache, roasted hazelnut, and steamed milk.',
    imageUrl: 'https://images.unsplash.com/photo-1578314675249-a6910f80cc4e?auto=format&fit=crop&w=800&q=80',
    pricePaise: 19000,
    categorySlug: 'hot-coffee',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 4,
  },

  // Cold Coffee & Frappes
  {
    name: 'Classic Cold Coffee',
    slug: 'classic-cold-coffee',
    description: '[Demo] Chilled espresso blended with milk, vanilla ice cream, and cocoa dust.',
    imageUrl: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80',
    pricePaise: 18000,
    categorySlug: 'cold-coffee',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 1,
  },
  {
    name: 'Iced Caramel Latte',
    slug: 'iced-caramel-latte',
    description: '[Demo] Double espresso poured over crystal ice, chilled milk, and salted caramel.',
    imageUrl: 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=800&q=80',
    pricePaise: 19500,
    categorySlug: 'cold-coffee',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 2,
  },
  {
    name: 'Belgian Chocolate Frappe',
    slug: 'belgian-chocolate-frappe',
    description: '[Demo] Thick ice-blended coffee with Belgian dark chocolate and whipped cream.',
    imageUrl: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=800&q=80',
    pricePaise: 21000,
    categorySlug: 'cold-coffee',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 3,
  },
  {
    name: 'Iced Americano',
    slug: 'iced-americano',
    description: '[Demo] Refreshing chilled double-shot espresso over ice and cold water.',
    imageUrl: 'https://images.unsplash.com/photo-1517959105821-eaf2591984ca?auto=format&fit=crop&w=800&q=80',
    pricePaise: 14000,
    categorySlug: 'cold-coffee',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 4,
  },

  // Coolers & Shakes
  {
    name: 'Fresh Mint Virgin Mojito',
    slug: 'fresh-mint-virgin-mojito',
    description: '[Demo] Crushed garden mint, fresh lime juice, brown sugar, and sparkling soda.',
    imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80',
    pricePaise: 14000,
    categorySlug: 'coolers-shakes',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 1,
  },
  {
    name: 'Peach Iced Tea',
    slug: 'peach-iced-tea',
    description: '[Demo] Slow-brewed black tea chilled with ripe peach nectar and lemon.',
    imageUrl: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=800&q=80',
    pricePaise: 13500,
    categorySlug: 'coolers-shakes',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 2,
  },
  {
    name: 'Oreo Cookie Thick Shake',
    slug: 'oreo-cookie-thick-shake',
    description: '[Demo] Creamy vanilla bean shake spun with crushed Oreo cookies and choco drizzle.',
    imageUrl: 'https://images.unsplash.com/photo-1577805947697-89e18249d767?auto=format&fit=crop&w=800&q=80',
    pricePaise: 19000,
    categorySlug: 'coolers-shakes',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 3,
  },
  {
    name: 'Fresh Lime Soda (Sweet & Salted)',
    slug: 'fresh-lime-soda',
    description: '[Demo] Classic chilled fizzy lime refresher balanced with rock salt and sugar.',
    imageUrl: 'https://images.unsplash.com/photo-1523677011781-c91d1bbe2f9e?auto=format&fit=crop&w=800&q=80',
    pricePaise: 11000,
    categorySlug: 'coolers-shakes',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 4,
  },

  // Momos
  {
    name: 'Classic Steamed Veg Momos',
    slug: 'classic-steamed-veg-momos',
    description: '[Demo] Eight delicate steamed dumplings filled with cabbage, carrot, and ginger.',
    imageUrl: 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=800&q=80',
    pricePaise: 16000,
    categorySlug: 'momos',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 1,
  },
  {
    name: 'Pan-Seared Chicken Kothey Momos',
    slug: 'pan-seared-chicken-kothey-momos',
    description: '[Demo] Crisp-bottomed dumplings stuffed with spiced minced chicken and chilli dip.',
    imageUrl: 'https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=800&q=80',
    pricePaise: 19500,
    categorySlug: 'momos',
    dietaryType: 'non-veg',
    isAvailable: true,
    displayOrder: 2,
  },
  {
    name: 'Truffle Cheese Corn Momos',
    slug: 'truffle-cheese-corn-momos',
    description: '[Demo] Steamed dumplings filled with sweet corn, aged cheddar, and truffle oil.',
    imageUrl: 'https://images.unsplash.com/photo-1541696432-82c6da8ce7bf?auto=format&fit=crop&w=800&q=80',
    pricePaise: 21000,
    categorySlug: 'momos',
    dietaryType: 'veg',
    isAvailable: false,
    displayOrder: 3,
  },

  // Noodles & Chinese
  {
    name: 'Street-Style Veg Hakka Noodles',
    slug: 'street-style-veg-hakka-noodles',
    description: '[Demo] High-flame wok-tossed noodles with julienned vegetables, soy, and white pepper.',
    imageUrl: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80',
    pricePaise: 21000,
    categorySlug: 'noodles-chinese',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 1,
  },
  {
    name: 'Chilli Garlic Chicken Noodles',
    slug: 'chilli-garlic-chicken-noodles',
    description: '[Demo] Hand-pulled noodles tossed with roasted chicken strips, burnt garlic, and chilli.',
    imageUrl: 'https://images.unsplash.com/photo-1552611052-33e04de081de?auto=format&fit=crop&w=800&q=80',
    pricePaise: 25500,
    categorySlug: 'noodles-chinese',
    dietaryType: 'non-veg',
    isAvailable: true,
    displayOrder: 2,
  },
  {
    name: 'Crispy Honey Chilli Potato',
    slug: 'crispy-honey-chilli-potato',
    description: '[Demo] Golden potato fingers glazed in sweet chilli sauce and toasted sesame seeds.',
    imageUrl: 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=800&q=80',
    pricePaise: 19000,
    categorySlug: 'noodles-chinese',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 3,
  },

  // Cafe Bites & Desserts
  {
    name: 'Peri-Peri Cafe Fries',
    slug: 'peri-peri-cafe-fries',
    description: '[Demo] Crisp skin-on French fries dusted with house peri-peri spice and garlic mayo.',
    imageUrl: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80',
    pricePaise: 15000,
    categorySlug: 'cafe-bites-desserts',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 1,
  },
  {
    name: 'Warm Dark Chocolate Brownie',
    slug: 'warm-dark-chocolate-walnut-brownie',
    description: '[Demo] 70% dark chocolate fudge brownie topped with toasted walnuts and cream.',
    imageUrl: 'https://images.unsplash.com/photo-1564355808539-22fda35bed7e?auto=format&fit=crop&w=800&q=80',
    pricePaise: 18000,
    categorySlug: 'cafe-bites-desserts',
    dietaryType: 'veg',
    isAvailable: true,
    displayOrder: 2,
  },
];

const buildTableNumbers = (count) =>
  Array.from({ length: count }, (_, i) => `T${String(i + 1).padStart(2, '0')}`);

export const seedDatabase = async ({
  clientUrl = env.clientUrl,
  restaurantName = env.restaurantName,
  restaurantTagline = env.restaurantTagline,
  tableCount = env.tableCount,
  resetMenu = false,
} = {}) => {
  // 1. Restaurant (insert only if none exists)
  let restaurant = await Restaurant.findOne({ name: restaurantName });
  if (!restaurant) {
    restaurant = await Restaurant.create({
      ...DEMO_RESTAURANT,
      name: restaurantName,
      tagline: restaurantTagline,
    });
  }

  if (resetMenu) {
    await MenuItem.deleteMany({});
    await Category.deleteMany({});
  }

  // 2. Categories (upsert with $setOnInsert so customized categories aren't overwritten)
  const categoryBySlug = new Map();
  for (const cat of DEMO_CATEGORIES) {
    const doc = await Category.findOneAndUpdate(
      { slug: cat.slug },
      { $setOnInsert: cat },
      { upsert: true, new: true }
    );
    categoryBySlug.set(cat.slug, doc);
  }

  // 3. Menu Items (upsert with $setOnInsert)
  let itemsCreatedOrVerified = 0;
  for (const item of DEMO_MENU_ITEMS) {
    const categoryDoc = categoryBySlug.get(item.categorySlug);
    if (!categoryDoc) continue;

    await MenuItem.findOneAndUpdate(
      { slug: item.slug },
      {
        $setOnInsert: {
          name: item.name,
          slug: item.slug,
          description: item.description,
          imageUrl: item.imageUrl,
          pricePaise: item.pricePaise,
          category: categoryDoc._id,
          dietaryType: item.dietaryType,
          isAvailable: item.isAvailable,
          isActive: true,
          displayOrder: item.displayOrder,
        },
      },
      { upsert: true, new: true }
    );
    itemsCreatedOrVerified += 1;
  }

  // 4. Tables (insert only if tableNumber does not exist; never regenerate existing tokens)
  const tableNumbers = buildTableNumbers(tableCount);
  const seededTables = [];
  for (const tableNumber of tableNumbers) {
    let table = await Table.findOne({ tableNumber });
    if (!table) {
      const qrToken = generateTableToken();
      const qrUrl = `${clientUrl.replace(/\/$/, '')}/menu/${qrToken}`;
      table = await Table.create({
        tableNumber,
        qrToken,
        qrUrl,
        capacity: 4,
        isActive: true,
      });
    }
    seededTables.push(table);
  }

  return {
    restaurant,
    categoriesCount: categoryBySlug.size,
    menuItemsCount: itemsCreatedOrVerified,
    tables: seededTables,
  };
};

// Run directly via CLI: `npm run seed` or `node seeds/seedData.js --reset-menu`
const isDirectExecution = process.argv[1] && process.argv[1].endsWith('seedData.js');
if (isDirectExecution) {
  (async () => {
    try {
      const resetMenu = process.argv.includes('--reset-menu');
      validateEnv({ requireMongo: true });
      await connectDatabase();
      const result = await seedDatabase({ resetMenu });
      console.log('--- Demo Seed Complete ---');
      console.log(`Restaurant: ${result.restaurant.name}`);
      console.log(`Categories: ${result.categoriesCount}`);
      console.log(`Menu Items: ${result.menuItemsCount}`);
      console.log('Tables:');
      result.tables.forEach((t) => {
        console.log(`  ${t.tableNumber} -> ${t.qrUrl}`);
      });
      await disconnectDatabase();
      process.exit(0);
    } catch (err) {
      console.error('Seed failed:', err.message);
      await disconnectDatabase();
      process.exit(1);
    }
  })();
}
