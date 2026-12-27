import { useMemo } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { formatMoney, getCurrencySymbol } from '../utils/currency';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import { format, startOfMonth } from 'date-fns';
import { BarChart3 } from 'lucide-react';
import { EmptyState } from '../components/ui';

const BRAND = '#056663';
const BRAND_LIGHT = '#6fb3ae';
const axis = { axisLine: false, tickLine: false, tick: { fill: '#475569', fontSize: 12 } };

export default function Analytics() {
  const { expenses, users } = useData();
  const { currentUser, userProfile } = useAuth();

  if (!currentUser) return null;

  const currencySymbol = getCurrencySymbol(userProfile?.currency);

  const {
    totalSpent,
    categoryData,
    monthlyData,
    friendSpendingData,
    expenseCount,
  } = useMemo(() => {
    let totalSpent = 0;
    let expenseCount = 0;
    const categoryMap: Record<string, number> = {};
    const monthlyMap: Record<number, number> = {};
    const friendSpendingMap: Record<string, { name: string; iPaidForThem: number; theyPaidForMe: number }> = {};

    expenses.forEach(exp => {
      if (exp.type === 'settlement') return;

      const mySplit = exp.splits[currentUser.uid];
      const payerId = exp.payerId || exp.creatorId;

      if (mySplit?.owed > 0) {
        totalSpent += mySplit.owed;
        expenseCount++;

        const cat = exp.category || 'General';
        categoryMap[cat] = (categoryMap[cat] || 0) + mySplit.owed;

        const dateObj = exp.date?.toDate ? exp.date.toDate() : new Date(exp.date);
        const monthKey = startOfMonth(dateObj).getTime();
        monthlyMap[monthKey] = (monthlyMap[monthKey] || 0) + mySplit.owed;
      }

      if (payerId === currentUser.uid) {
        Object.entries(exp.splits).forEach(([uid, split]: [string, any]) => {
          if (uid !== currentUser.uid && split.owed > 0) {
            if (!friendSpendingMap[uid]) {
              friendSpendingMap[uid] = { name: users[uid]?.displayName || 'Unknown', iPaidForThem: 0, theyPaidForMe: 0 };
            }
            friendSpendingMap[uid].iPaidForThem += split.owed;
          }
        });
      } else {
        if (mySplit && mySplit.owed > 0) {
          if (!friendSpendingMap[payerId]) {
            friendSpendingMap[payerId] = { name: users[payerId]?.displayName || 'Unknown', iPaidForThem: 0, theyPaidForMe: 0 };
          }
          friendSpendingMap[payerId].theyPaidForMe += mySplit.owed;
        }
      }
    });

    const categoryData = Object.entries(categoryMap)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    const monthlyData = Object.entries(monthlyMap)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([month, value]) => ({ name: format(new Date(Number(month)), 'MMM yyyy'), value }));

    const friendSpendingData = Object.values(friendSpendingMap)
      .filter(d => d.iPaidForThem > 0 || d.theyPaidForMe > 0)
      .sort((a, b) => (b.iPaidForThem + b.theyPaidForMe) - (a.iPaidForThem + a.theyPaidForMe))
      .slice(0, 5);

    return { totalSpent, categoryData, monthlyData, friendSpendingData, expenseCount };
  }, [expenses, currentUser.uid, users]);

  const money = (amount: number) => formatMoney(amount, userProfile?.currency);
  const axisMoney = (value: number) =>
    currencySymbol + value.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });

  const ChartTooltip = ({ active, payload, label }: any) => active && payload?.length ? (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-lg">
      <p className="font-semibold text-slate-900">{label}</p>
      {payload.map((entry: any) => (
        <p key={entry.dataKey} className="text-slate-600">{entry.name}: {money(entry.value)}</p>
      ))}
    </div>
  ) : null;

  if (expenseCount === 0 && friendSpendingData.length === 0) {
    return <EmptyState icon={BarChart3} title="No spending yet" text="Add an expense to see where your money goes." />;
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section className="card p-5 sm:p-6">
        <h2 className="text-sm font-medium text-slate-600">Your share of all expenses</h2>
        <p className="mt-1 font-display text-3xl font-bold text-slate-900">{money(totalSpent)}</p>
        <p className="mt-1 text-sm text-slate-600">across {expenseCount} {expenseCount === 1 ? 'expense' : 'expenses'}</p>

        <h3 className="section-title mb-3 mt-6">By category</h3>
        <ul className="space-y-3">
          {categoryData.map(({ name, value }) => (
            <li key={name}>
              <div className="mb-1 flex justify-between gap-3 text-sm">
                <span className="text-slate-700">{name}</span>
                <span className="font-semibold text-slate-900">{money(value)}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100">
                <div className="h-2 rounded-full bg-[var(--color-brand)]" style={{ width: `${(value / categoryData[0].value) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="section-title mb-4">By month</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="name" {...axis} />
              <YAxis {...axis} tickFormatter={axisMoney} width={52} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
              <Bar dataKey="value" name="Your share" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={45} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {friendSpendingData.length > 0 && (
        <section className="card p-5 sm:p-6 lg:col-span-2">
          <h2 className="section-title mb-4">Who paid for whom</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={friendSpendingData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" {...axis} tickFormatter={(name: string) => name.split(' ')[0]} />
                <YAxis {...axis} tickFormatter={axisMoney} width={52} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                <Legend verticalAlign="top" height={36} iconType="circle" iconSize={8} formatter={text => <span className="text-sm text-slate-700">{text}</span>} />
                <Bar dataKey="iPaidForThem" name="You paid for them" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={35} />
                <Bar dataKey="theyPaidForMe" name="They paid for you" fill={BRAND_LIGHT} radius={[4, 4, 0, 0]} maxBarSize={35} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
