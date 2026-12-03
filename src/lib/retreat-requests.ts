const localPlans = [
  { id: 'single', label: 'Pago único', payments: 1, amount: 610000 },
  { id: '2_payments', label: '2 pagos', payments: 2, amount: 330000 },
  { id: '3_payments', label: '3 pagos', payments: 3, amount: 230000 },
  { id: '4_payments', label: '4 pagos', payments: 4, amount: 185000 },
] as const;

// International pricing uses the approved starting price. Other offers use
// the same implied rate, rounded to whole dollars, pending a separate price list.
export const retreatUsdStart = 400;
const usdAtLaunch = (pesos: number) => Math.round(pesos * retreatUsdStart / localPlans[0].amount);
const internationalPlans = localPlans.map(plan => ({
  ...plan,
  id: 'usd_' + plan.id,
  label: plan.payments === 1 ? 'One payment' : plan.payments + ' payments',
  amount: usdAtLaunch(plan.amount),
}));
export const retreatPaymentPlans = [...localPlans, ...internationalPlans];
export const retreatPlansFor = (english: boolean) => english ? internationalPlans : localPlans;
export const circleUsdMonthly = usdAtLaunch(20000);

const localRebates = [
  { id: 'with_friend', label: 'Inscripción con un amigo o una amiga', discount: '10% de descuento' },
  { id: 'own_tent', label: 'Alojamiento en carpa propia', discount: '$50.000 de descuento' },
] as const;
const internationalRebates = [
  { id: 'with_friend', label: 'Registering with a friend', discount: '10% off' },
  { id: 'usd_own_tent', label: 'Staying in your own tent', discount: 'USD ' + usdAtLaunch(50000) + ' off' },
];
export const retreatRebates = [...localRebates, internationalRebates[1]];
export const retreatRebatesFor = (english: boolean) => english ? internationalRebates : localRebates;

export const undecidedPayment = 'undecided';
export const undecidedPaymentFor = (english: boolean) => english ? 'usd_undecided' : undecidedPayment;
export const retreatReference = /\bSOMA-[0-9A-F]{12}\b/i;

const pesos = new Intl.NumberFormat('es-AR');
export const retreatPrice = (amount: number, english = false) => english ? 'USD ' + amount : '$' + pesos.format(amount);

export function retreatPaymentLabel(plan: typeof retreatPaymentPlans[number]) {
  if (plan.id.startsWith('usd_')) return plan.payments === 1
    ? plan.label + ' · ' + retreatPrice(plan.amount, true)
    : plan.payments + ' payments of ' + retreatPrice(plan.amount, true) + ' · Total ' + retreatPrice(plan.payments * plan.amount, true);
  return plan.payments === 1
    ? plan.label + ' · ' + retreatPrice(plan.amount)
    : plan.payments + ' cuotas de ' + retreatPrice(plan.amount) + ' · Total ' + retreatPrice(plan.payments * plan.amount);
}
