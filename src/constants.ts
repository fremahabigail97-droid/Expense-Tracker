/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Category, PaymentMethod } from './types';

export const CATEGORIES: Category[] = [
  'Food', 
  'Transport', 
  'Bills', 
  'Shopping', 
  'Entertainment', 
  'Health',
  'General'
];

export const CATEGORY_COLORS: Record<Category, string> = {
  Food: '#F87171', // Red
  Transport: '#60A5FA', // Blue
  Bills: '#34D399', // Emerald
  Shopping: '#FBBF24', // Amber
  Entertainment: '#A78BFA', // Purple
  Health: '#F472B6', // Pink
  General: '#9CA3AF', // Gray
};

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Mobile Money',
  'Card',
  'Bank Transfer'
];

export const CURRENCY = 'USD';
export const CURRENCY_SYMBOL = '$';
