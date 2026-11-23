import {appointmentPrice} from './appointmentPricing';

test('appointment prices distinguish pending quotes and estimates while preserving saved bills', () => {
  expect(appointmentPrice({service_type:'Root Canal (RCT)',amount:0,status:'Pending'})).toBe('Awaiting clinic quote');
  expect(appointmentPrice({service_type:'Root Canal Treatment',amount:'0.00',status:'Confirmed'})).toBe('Awaiting clinic quote');
  expect(appointmentPrice({service_type:'Dentures',amount:0,billing_status:'Paid'})).toBe('₱0.00');
  expect(appointmentPrice({service_type:'Root Canal (RCT)',amount:8000,billing_status:'Approved'})).toBe('₱8,000.00');
  expect(appointmentPrice({service_type:'Oral Prophylaxis',amount:500,status:'Pending'})).toBe('₱500.00 starting estimate');
  expect(appointmentPrice({service_type:'Braces Installation',amount:4000,status:'Confirmed'})).toBe('₱4,000.00 down payment');
  expect(appointmentPrice({service_type:'Braces Installation',amount:35000,status:'Confirmed'})).toBe('₱35,000.00');
  expect(appointmentPrice({service_type:'Braces Installation',amount:4000,billing_status:'Paid'})).toBe('₱4,000.00');
  expect(appointmentPrice({service_type:'Oral Prophylaxis',amount:1500,status:'Completed'})).toBe('₱1,500.00');
  expect(appointmentPrice({service_type:'Oral Prophylaxis',amount:'invalid'})).toBe('Not provided');
});
