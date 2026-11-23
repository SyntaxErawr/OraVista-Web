import catalog from './serviceCatalog';

const durationLabel = minutes => {
  if (minutes < 60) return `(${minutes} mins)`;
  return `(${Math.floor(minutes / 60)}hr${minutes >= 120 ? 's' : ''}${minutes % 60 ? ` ${minutes % 60}mins` : ''})`;
};
export const PRICING_NOTICE = catalog.pricingNotice;
export const SERVICE_CATEGORIES = Object.fromEntries(catalog.categories.map(category => [category.name,
  category.services.map(service => ({...service, price:service.basePrice, duration:durationLabel(service.durationMinutes)})),
]));
