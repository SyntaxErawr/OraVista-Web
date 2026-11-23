import catalog from './serviceCatalog';
import {SERVICE_CATEGORIES, PRICING_NOTICE} from './clinicCatalog';

test('all web booking categories use the clinic-offer rates and distinguish quoted fees', () => {
  const services=Object.values(SERVICE_CATEGORIES).flat();
  const expected=[500,500,700,4000,1000,3500,null,null,null,3500,null];
  expect(services.map(service=>service.price)).toEqual(expected);
  expect(services).toHaveLength(11);
  services.forEach(service=>{
    const source=catalog.categories.flatMap(category=>category.services).find(item=>item.name===service.name);
    expect(service.priceLabel).toBe(source.priceLabel);
    expect(service.priceNote).toBe(source.priceNote);
  });
  expect(services.find(service=>service.name==='Braces Installation').priceLabel).toBe('₱4,000 down payment');
  expect(services.filter(service=>service.priceType==='quote').map(service=>service.priceLabel)).toEqual(Array(4).fill('Case to Case'));
  expect(PRICING_NOTICE).toMatch(/cash payments/);
});
