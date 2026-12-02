// Realistic sample data for screenshots and the layout audit (not shipped in the app).
(() => {
  const t = new Date(), d = n => { const x = new Date(t); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
  const f = n => { const x = new Date(t); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  let i = 0; const id = () => '9-' + (++i);
  const E = (n, kind, rs, o = {}) => ({ id: id(), kind, p: rs * 100, date: d(n), t: i, ...o });
  const entries = [
    E(40, 'Opening cash', 85000), E(30, 'Income', 62000, { item: 'Salary' }), E(1, 'Income', 62000, { item: 'Salary' }),
    E(0, 'Expense', 640, { item: 'Family dinner', shop: 'Haldiram’s', category: 'Food', who: 'Myself, Wife, Mother', channel: 'In store', food: 'Dine-in / outside', fast: 'Regular food' }),
    E(0, 'Card purchase', 2499, { item: 'Running shoes', shop: 'Decathlon', platform: 'Decathlon app', channel: 'Online order', category: 'Shopping', who: 'Myself', loan: 'HDFC card' }),
    E(1, 'Expense', 1860, { item: 'Monthly groceries', shop: 'D-Mart', category: 'Groceries', who: 'Home' }),
    E(2, 'Expense', 380, { item: 'Pizza night', platform: 'Swiggy', channel: 'Online order', category: 'Food', who: 'Home', food: 'Ordered delivery', fast: 'Fast food' }),
    E(3, 'SIP contribution', 5000, { loan: 'Nifty 50 index fund' }),
    E(4, 'Expense', 1450, { item: 'Electricity bill', category: 'Bills', who: 'Home' }),
    E(5, 'Expense', 900, { item: 'Medicines', shop: 'Apollo Pharmacy', category: 'Health', who: 'Wife' }),
    E(6, 'Lend', 3000, { loan: 'Rahul', due: f(10) }),
    E(7, 'Expense', 2200, { item: 'Train tickets', platform: 'IRCTC', channel: 'Online order', category: 'Travel', who: 'Home' }),
    E(8, 'Expense', 1200, { item: 'School books', category: 'Education', who: 'Home' }),
    E(9, 'Expense', 520, { item: 'Chai & snacks', category: 'Food', who: 'Myself', food: 'Takeaway', fast: 'Snacks' }),
  ];
  const rules = [
    { id: '8-1', title: 'Home loan EMI', date: f(3), every: 'month', count: 0, end: '', lead: 2, time: '09:00', skip: [], paid: [], kind: 'Expense', p: 1850000 },
    { id: '8-2', title: 'Nifty 50 SIP', date: f(8), every: 'month', count: 0, end: '', lead: 1, time: '09:00', skip: [], paid: [], kind: 'SIP contribution', p: 500000, loan: 'Nifty 50 index fund' },
    { id: '8-9', card: true, kind: 'Card bill payment', loan: 'HDFC Millennia', title: 'HDFC Millennia bill', date: f(5), every: 'month', count: 0, end: '', lead: 3, leads: [7, 3, 0], time: '10:00', skip: [], paid: [], bills: { [f(5)]: { t: 1845000, m: 92000 } } },
    { id: '8-3', title: 'Bike insurance', date: f(40), every: 'year', count: 0, end: '', lead: 7, time: '10:00', skip: [], paid: [], kind: 'Expense', p: 210000 },
  ];
  localStorage.setItem('kosh', JSON.stringify({ v: 2, entries, rules, budgets: { Food: 400000, Groceries: 600000, Shopping: 300000 },
    settings: { theme: window.__theme || 'light', backupEvery: 'weekly', backupKeep: 15, lastBackup: Date.now() - 3600e3, backupFrom: 0 } }));
})();
