/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Category = 
  | 'Food' 
  | 'Transport' 
  | 'Bills' 
  | 'Shopping' 
  | 'Entertainment' 
  | 'Health'
  | 'General';

export type PaymentMethod = 'Cash' | 'Mobile Money' | 'Card' | 'Bank Transfer';

export interface Expense {
  id: string;
  date: string;
  category: Category;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  createdAt: number;
  userId: string;
}

export interface Budget {
  monthlyLimit: number;
  savingsGoal: number;
  updatedAt: number;
}

export interface SpendingSummary {
  daily: number;
  weekly: number;
  monthly: number;
  remainingBalance: number;
}
