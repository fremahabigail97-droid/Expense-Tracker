/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Wallet, 
  TrendingUp, 
  Calendar, 
  Search,
  PieChart as PieChartIcon,
  Settings,
  ArrowUpRight,
  LogOut,
  LogIn
} from 'lucide-react';
import { format, isSameDay, isSameWeek, isSameMonth, parseISO } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';
import { 
  onSnapshot, 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  query, 
  orderBy,
  getDocFromServer
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';

import { Expense, Budget, Category, PaymentMethod } from './types';
import { CATEGORIES, CATEGORY_COLORS, PAYMENT_METHODS, CURRENCY_SYMBOL } from './constants';
import { formatCurrency, cn } from './lib/utils';
import { db, auth, signInWithGoogle, logOut, handleFirestoreError, OperationType } from './lib/firebase';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [budget, setBudget] = useState<Budget>({ monthlyLimit: 2000, savingsGoal: 500, updatedAt: Date.now() });
  const [loading, setLoading] = useState(true);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [filterCategory, setFilterCategory] = useState<Category | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');

  // Verify connection
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if(error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    }
    testConnection();
  }, []);

  // Auth & Real-time Sync
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setExpenses([]);
        setLoading(false);
      }
    });

    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    if (!user) return;

    // Sync Expenses
    const expensesRef = collection(db, 'users', user.uid, 'expenses');
    const q = query(expensesRef, orderBy('date', 'desc'), orderBy('createdAt', 'desc'));
    
    const unsubscribeExpenses = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => doc.data() as Expense);
      setExpenses(data);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/expenses`);
    });

    // Sync Budget
    const budgetDocRef = doc(db, 'users', user.uid, 'budget', 'config');
    const unsubscribeBudget = onSnapshot(budgetDocRef, (docSnap) => {
      if (docSnap.exists()) {
        setBudget(docSnap.data() as Budget);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}/budget/config`);
    });

    return () => {
      unsubscribeExpenses();
      unsubscribeBudget();
    };
  }, [user]);

  // Calculations
  const stats = useMemo(() => {
    const now = new Date();
    const daily = expenses
      .filter(e => isSameDay(parseISO(e.date), now))
      .reduce((sum, e) => sum + e.amount, 0);
    
    const weekly = expenses
      .filter(e => isSameWeek(parseISO(e.date), now))
      .reduce((sum, e) => sum + e.amount, 0);
    
    const monthly = expenses
      .filter(e => isSameMonth(parseISO(e.date), now))
      .reduce((sum, e) => sum + e.amount, 0);

    return { daily, weekly, monthly, remaining: budget.monthlyLimit - monthly };
  }, [expenses, budget.monthlyLimit]);

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter(e => {
        const matchesCategory = filterCategory === 'All' || e.category === filterCategory;
        const matchesSearch = e.description.toLowerCase().includes(searchQuery.toLowerCase()) || 
                             e.category.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesCategory && matchesSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'date') return new Date(b.date).getTime() - new Date(a.date).getTime();
        return b.amount - a.amount;
      });
  }, [expenses, filterCategory, searchQuery, sortBy]);

  const addExpense = async (newExpense: Omit<Expense, 'id' | 'createdAt' | 'userId'>) => {
    if (!user) return;
    const id = uuidv4();
    const expense: Expense = {
      ...newExpense,
      id,
      userId: user.uid,
      createdAt: Date.now(),
    };
    
    const docPath = `users/${user.uid}/expenses/${id}`;
    try {
      await setDoc(doc(db, docPath), expense);
      setIsAddModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  };

  const addSampleData = async () => {
    if (!user) return;
    const now = new Date();
    const samples: Omit<Expense, 'id' | 'createdAt' | 'userId'>[] = [
      { date: format(now, 'yyyy-MM-dd'), category: 'Food', description: 'Gourmet Lunch', amount: 45.50, paymentMethod: 'Card' },
      { date: format(now, 'yyyy-MM-dd'), category: 'Transport', description: 'Uber Ride', amount: 22.00, paymentMethod: 'Mobile Money' },
      { date: format(now, 'yyyy-MM-dd'), category: 'Entertainment', description: 'Netflix Subscription', amount: 15.99, paymentMethod: 'Bank Transfer' },
      { date: format(now, 'yyyy-MM-dd'), category: 'Bills', description: 'Electricity Bill', amount: 120.00, paymentMethod: 'Card' },
      { date: format(now, 'yyyy-MM-dd'), category: 'Shopping', description: 'New Running Shoes', amount: 89.99, paymentMethod: 'Mobile Money' },
    ];
    
    for (const sample of samples) {
      await addExpense(sample);
    }
  };

  const deleteExpense = async (id: string) => {
    if (!user) return;
    const docPath = `users/${user.uid}/expenses/${id}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const updateBudget = async (newBudget: Omit<Budget, 'updatedAt'>) => {
    if (!user) return;
    const budgetData = { ...newBudget, updatedAt: Date.now() };
    const docPath = `users/${user.uid}/budget/config`;
    try {
      await setDoc(doc(db, docPath), budgetData);
      setIsBudgetModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-500 font-medium">Loading ZenSpend...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4 text-none">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full bg-white p-8 rounded-[32px] border border-slate-100 shadow-xl shadow-indigo-100/50 text-center space-y-8"
        >
          <div className="space-y-4">
            <div className="mx-auto p-4 bg-indigo-600 rounded-[24px] shadow-lg shadow-indigo-200 w-max">
              <Wallet className="w-10 h-10 text-white" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Welcome to ZenSpend</h1>
            <p className="text-slate-500">Mindful expense tracking for a better financial life. Securely sign in to start your journey.</p>
          </div>

          <button 
            onClick={signInWithGoogle}
            className="w-full flex items-center justify-center gap-3 py-4 border border-slate-200 rounded-2xl font-semibold text-slate-700 hover:bg-slate-50 transition-all active:scale-[0.98]"
          >
            <LogIn className="w-5 h-5 text-indigo-600" />
            Continue with Google
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans selection:bg-indigo-100 italic-none">
      {/* Background decoration */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-[10%] -left-[10%] w-[40%] h-[40%] bg-indigo-100/50 blur-[120px] rounded-full" />
        <div className="absolute top-[20%] -right-[5%] w-[30%] h-[30%] bg-blue-100/50 blur-[100px] rounded-full" />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10">
          <div className="flex items-center gap-4">
             <div className="p-2 bg-indigo-600 rounded-xl shadow-lg shadow-indigo-200">
                <Wallet className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">ZenSpend</h1>
                <p className="text-slate-500 text-sm">Welcome back, {user.displayName?.split(' ')[0]}</p>
              </div>
          </div>

          <div className="flex items-center gap-3">
            <button 
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full font-medium transition-all shadow-md active:scale-95"
            >
              <Plus className="w-5 h-5" />
              <span>Add Expense</span>
            </button>
            <button 
              onClick={logOut}
              className="p-2.5 bg-white border border-slate-200 rounded-full hover:bg-rose-50 hover:border-rose-100 hover:text-rose-600 transition-all shadow-sm"
              title="Sign Out"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Dashboard Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Main Content (Left) */}
          <div className="lg:col-span-8 space-y-8">
            
            {/* Stats Overview */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <StatCard 
                title="Daily Spent" 
                amount={stats.daily} 
                icon={<Calendar className="w-5 h-5 text-blue-600" />}
                color="blue"
              />
              <StatCard 
                title="Weekly Spent" 
                amount={stats.weekly} 
                icon={<TrendingUp className="w-5 h-5 text-indigo-600" />}
                color="indigo"
              />
              <StatCard 
                title="Remaining Budget" 
                amount={stats.remaining} 
                icon={<Wallet className="w-5 h-5 text-emerald-600" />}
                color={stats.remaining < 0 ? "rose" : "emerald"}
                isWarning={stats.remaining < 0}
              />
            </div>

            {/* Visual Insights Section */}
            <section className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                  <PieChartIcon className="w-5 h-5 text-indigo-500" />
                  Spending Insights
                </h2>
                <div className="flex gap-2 text-xs font-medium text-slate-400">
                  <span className="px-2 py-1 bg-slate-50 rounded-md">Category Breakdown</span>
                </div>
              </div>
              <div className="h-[300px] w-full">
                <OverviewCharts expenses={expenses} />
              </div>
            </section>

            {/* Activity Table */}
            <section className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-slate-50 space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-800">Recent Transactions</h2>
                  <div className="flex items-center gap-3">
                     <select 
                        value={sortBy} 
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="text-sm bg-slate-50 border-none rounded-lg px-3 py-1.5 focus:ring-0 text-slate-600 font-medium cursor-pointer"
                     >
                        <option value="date">Newest</option>
                        <option value="amount">Highest</option>
                     </select>
                  </div>
                </div>

                {/* Filters */}
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input 
                      type="text" 
                      placeholder="Search expenses..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 transition-all"
                    />
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {['All', ...CATEGORIES].map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setFilterCategory(cat as any)}
                        className={cn(
                          "px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all",
                          filterCategory === cat 
                            ? "bg-indigo-600 text-white shadow-md shadow-indigo-100" 
                            : "bg-slate-50 text-slate-500 hover:bg-slate-100"
                        )}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50/50 text-slate-400 text-xs font-semibold uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-4">Transaction</th>
                      <th className="px-6 py-4">Category</th>
                      <th className="px-6 py-4">Payment</th>
                      <th className="px-6 py-4">Amount</th>
                      <th className="px-6 py-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    <AnimatePresence mode="popLayout text-none">
                      {filteredExpenses.length > 0 ? (
                        filteredExpenses.map((expense) => (
                          <motion.tr 
                            layout
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0, x: -20 }}
                            key={expense.id} 
                            className="group hover:bg-slate-50/50 transition-colors"
                          >
                            <td className="px-6 py-4">
                              <div className="font-medium text-slate-800">{expense.description}</div>
                              <div className="text-xs text-slate-400 font-normal">{format(parseISO(expense.date), 'MMM d, yyyy')}</div>
                            </td>
                            <td className="px-6 py-4">
                              <span 
                                className="px-2.5 py-1 rounded-full text-xs font-medium"
                                style={{ 
                                  backgroundColor: `${CATEGORY_COLORS[expense.category]}15`,
                                  color: CATEGORY_COLORS[expense.category]
                                }}
                              >
                                {expense.category}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-500 font-medium">
                              {expense.paymentMethod}
                            </td>
                            <td className="px-6 py-4">
                              <span className="font-semibold text-slate-900">
                                {formatCurrency(expense.amount)}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <button 
                                onClick={() => deleteExpense(expense.id)}
                                className="p-2 text-slate-300 hover:text-rose-500 transition-colors"
                              >
                                <span className="sr-only">Delete</span>
                                <Plus className="w-4 h-4 rotate-45" />
                              </button>
                            </td>
                          </motion.tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="px-6 py-20 text-center space-y-4">
                            <p className="text-slate-400 italic">No transactions found. Start by adding one!</p>
                            <button 
                              onClick={addSampleData}
                              className="text-indigo-600 font-semibold text-sm hover:underline"
                            >
                              Add Sample Data
                            </button>
                          </td>
                        </tr>
                      )}
                    </AnimatePresence>
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Sidebar (Right) */}
          <div className="lg:col-span-4 space-y-8">
            {/* Monthly Budget Card */}
            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-800">Monthly Budget</h3>
                <button 
                  onClick={() => setIsBudgetModalOpen(true)}
                  className="text-indigo-600 text-xs font-semibold hover:underline"
                >
                  Edit
                </button>
              </div>
              
              <div className="space-y-2">
                <div className="flex items-end justify-between">
                  <div className="text-3xl font-bold text-slate-900 leading-none">
                    {formatCurrency(stats.monthly)}
                  </div>
                  <div className="text-sm text-slate-400 font-medium">
                    of {formatCurrency(budget.monthlyLimit)}
                  </div>
                </div>
                
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min((stats.monthly / budget.monthlyLimit) * 100, 100)}%` }}
                    className={cn(
                      "h-full rounded-full transition-all duration-500",
                      stats.monthly > budget.monthlyLimit ? "bg-rose-500" : "bg-indigo-600"
                    )}
                  />
                </div>
                
                <div className="flex justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Usage: {Math.round((stats.monthly / budget.monthlyLimit) * 100)}%</span>
                  {stats.remaining < 0 && <span className="text-rose-500">Over Budget!</span>}
                </div>
              </div>
            </div>

            {/* Savings Goal */}
            <div className="bg-indigo-900 p-6 rounded-3xl shadow-xl shadow-indigo-200/50 relative overflow-hidden text-white">
              <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 blur-3xl rounded-full -mr-16 -mt-16" />
              <div className="relative space-y-6">
                <div>
                  <h3 className="font-semibold text-indigo-200 mb-1">Savings Target</h3>
                  <div className="text-3xl font-bold text-white mb-2">{formatCurrency(budget.savingsGoal)}</div>
                  <p className="text-xs text-indigo-200 leading-relaxed">
                    Setting aside {CURRENCY_SYMBOL}{budget.savingsGoal} this month will put you at 12% of your yearly goal.
                  </p>
                </div>
                <button className="w-full py-3 bg-white/10 hover:bg-white/20 border border-white/20 rounded-2xl text-sm font-semibold transition-all">
                  Boost Savings
                </button>
              </div>
            </div>

            {/* Category Summary List */}
            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
              <h3 className="font-semibold text-slate-800 mb-6">Spending Category</h3>
              <div className="space-y-5">
                {CATEGORIES.map(cat => {
                  const catSpent = expenses
                    .filter(e => e.category === cat && isSameMonth(parseISO(e.date), new Date()))
                    .reduce((sum, e) => sum + e.amount, 0);
                  const percentage = stats.monthly > 0 ? (catSpent / stats.monthly) * 100 : 0;
                  
                  if (catSpent === 0) return null;

                  return (
                    <div key={cat} className="space-y-1.5">
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-slate-600">{cat}</span>
                        <span className="font-bold text-slate-900">{formatCurrency(catSpent)}</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-50 rounded-full overflow-hidden">
                        <div 
                          className="h-full rounded-full" 
                          style={{ 
                            width: `${percentage}%`, 
                            backgroundColor: CATEGORY_COLORS[cat] 
                          }} 
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Expense Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <ExpenseModal 
            onClose={() => setIsAddModalOpen(false)} 
            onSubmit={addExpense} 
          />
        )}
      </AnimatePresence>

      {/* Budget Modal */}
      <AnimatePresence>
        {isBudgetModalOpen && (
          <BudgetModal 
            onClose={() => setIsBudgetModalOpen(false)} 
            onSubmit={updateBudget}
            initialData={budget}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ... rest of subcomponents ...

function BudgetModal({ onClose, onSubmit, initialData }: any) {
  const [formData, setFormData] = useState({
    monthlyLimit: initialData.monthlyLimit.toString(),
    savingsGoal: initialData.savingsGoal.toString(),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      monthlyLimit: parseFloat(formData.monthlyLimit),
      savingsGoal: parseFloat(formData.savingsGoal),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-sm bg-white rounded-[32px] overflow-hidden shadow-2xl p-8 space-y-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-800">Set Monthly Target</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-50 rounded-full transition-colors">
            <Plus className="w-6 h-6 rotate-45 text-slate-400" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Monthly Limit</label>
            <input 
              type="number" 
              required
              value={formData.monthlyLimit}
              onChange={e => setFormData(p => ({ ...p, monthlyLimit: e.target.value }))}
              className="w-full p-4 bg-slate-50 border-none rounded-2xl text-lg font-bold text-slate-900"
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Savings Goal</label>
            <input 
              type="number" 
              required
              value={formData.savingsGoal}
              onChange={e => setFormData(p => ({ ...p, savingsGoal: e.target.value }))}
              className="w-full p-4 bg-slate-50 border-none rounded-2xl text-lg font-bold text-slate-900"
            />
          </div>
          <button 
            type="submit"
            className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold transition-all shadow-lg shadow-indigo-100"
          >
            Update Plan
          </button>
        </form>
      </motion.div>
    </div>
  );
}

// --- Subcomponents ---

function StatCard({ title, amount, icon, color, isWarning }: any) {
  const colorMap: any = {
    blue: "text-blue-600 bg-blue-50",
    indigo: "text-indigo-600 bg-indigo-50",
    emerald: "text-emerald-600 bg-emerald-50",
    rose: "text-rose-600 bg-rose-50",
  };

  return (
    <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm group hover:shadow-md transition-all">
      <div className="flex items-center justify-between mb-4">
        <div className={cn("p-2 rounded-xl transition-colors", colorMap[color])}>
          {icon}
        </div>
        <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <span>+2.4%</span>
          <ArrowUpRight className="w-3 h-3" />
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{title}</p>
        <p className={cn(
          "text-2xl font-bold tracking-tight",
          isWarning ? "text-rose-600" : "text-slate-900"
        )}>
          {formatCurrency(amount)}
        </p>
      </div>
    </div>
  );
}

import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';

function OverviewCharts({ expenses }: { expenses: Expense[] }) {
  const monthlyExpenses = expenses.filter(e => isSameMonth(parseISO(e.date), new Date()));
  
  const data = CATEGORIES.map(cat => ({
    name: cat,
    value: monthlyExpenses.filter(e => e.category === cat).reduce((sum, e) => sum + e.amount, 0),
    color: CATEGORY_COLORS[cat]
  })).filter(d => d.value > 0);

  if (monthlyExpenses.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-slate-300 italic text-sm">
        No spending data yet.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          innerRadius={80}
          outerRadius={100}
          paddingAngle={8}
          dataKey="value"
          stroke="none"
        >
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip 
           contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }}
           formatter={(value: number) => [formatCurrency(value), 'Spent']}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

function ExpenseModal({ onClose, onSubmit }: any) {
  const [formData, setFormData] = useState({
    description: '',
    amount: '',
    category: 'General' as Category,
    paymentMethod: 'Cash' as PaymentMethod,
    date: format(new Date(), 'yyyy-MM-dd'),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!formData.description || !formData.amount) return;
    onSubmit({
      ...formData,
      amount: parseFloat(formData.amount),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="w-full max-w-lg bg-white rounded-[32px] overflow-hidden shadow-2xl"
      >
        <div className="p-8 space-y-8">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-slate-800">Add Expense</h2>
            <button onClick={onClose} className="p-2 hover:bg-slate-50 rounded-full transition-colors">
              <Plus className="w-6 h-6 rotate-45 text-slate-400" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Amount</label>
              <div className="relative">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-2xl font-bold text-slate-400">{CURRENCY_SYMBOL}</span>
                <input 
                  autoFocus
                  type="number" 
                  step="0.01"
                  required
                  placeholder="0.00"
                  value={formData.amount}
                  onChange={e => setFormData(prev => ({ ...prev, amount: e.target.value }))}
                  className="w-full pl-12 pr-5 py-4 bg-slate-50 border-none rounded-2xl text-3xl font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 transition-all placeholder:text-slate-200"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Category</label>
                <select 
                  value={formData.category}
                  onChange={e => setFormData(prev => ({ ...prev, category: e.target.value as any }))}
                  className="w-full p-4 bg-slate-50 border-none rounded-2xl text-sm font-medium focus:ring-2 focus:ring-indigo-500"
                >
                  {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Date</label>
                <input 
                  type="date"
                  required
                  value={formData.date}
                  onChange={e => setFormData(prev => ({ ...prev, date: e.target.value }))}
                  className="w-full p-4 bg-slate-50 border-none rounded-2xl text-sm font-medium focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Description</label>
              <input 
                type="text" 
                required
                placeholder="What did you buy?"
                value={formData.description}
                onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))}
                className="w-full px-5 py-4 bg-slate-50 border-none rounded-2xl text-sm font-medium focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Payment Method</label>
              <div className="flex gap-2 p-1 bg-slate-50 rounded-2xl overflow-x-auto no-scrollbar">
                {PAYMENT_METHODS.map(method => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, paymentMethod: method }))}
                    className={cn(
                      "flex-1 px-4 py-3 rounded-xl text-xs font-bold whitespace-nowrap transition-all",
                      formData.paymentMethod === method 
                        ? "bg-white text-indigo-600 shadow-sm border border-indigo-100" 
                        : "text-slate-400 hover:text-slate-600"
                    )}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>

            <button 
              type="submit"
              className="w-full py-5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-bold text-lg transition-all shadow-lg shadow-indigo-100 active:scale-[0.98]"
            >
              Confirm Transaction
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
