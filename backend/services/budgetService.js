const TRANSPORT_MODES = {
  'Own car': { ratePerKm: 9, label: 'Own car / self-drive' },
  'Taxi / cab': { ratePerKm: 16, label: 'Taxi / cab' },
  Bus: { ratePerKm: 2.2, label: 'KSRTC / private bus' },
  Train: { ratePerKm: 1.5, label: 'Train + local transport' },
  'Bike / two-wheeler': { ratePerKm: 3, label: 'Bike / two-wheeler' }
};

const TIER_RATES = {
  Budget: { nightly: 900, foodPerDay: 450, activityPerDay: 250 },
  Standard: { nightly: 2400, foodPerDay: 800, activityPerDay: 600 },
  Premium: { nightly: 6500, foodPerDay: 1400, activityPerDay: 1200 }
};

function determineTier(totalBudget, numberOfTravellers, numberOfDays, travelStyle) {
  if (travelStyle && TIER_RATES[travelStyle]) {
    return travelStyle;
  }
  const perPersonPerDay = totalBudget / numberOfTravellers / numberOfDays;
  if (perPersonPerDay >= 4500) return 'Premium';
  if (perPersonPerDay >= 2500) return 'Standard';
  return 'Budget';
}

/**
 * Calculate estimated trip budget breakdown using Footprint's planning heuristics.
 * All returned prices are planning estimates only.
 */
function calculateBudget({
  estimatedDistance = 200,
  numberOfDays,
  numberOfTravellers,
  totalBudget,
  transportationMode,
  travelStyle = '',
  stopCount
}) {
  const modeInfo = TRANSPORT_MODES[transportationMode];
  if (!modeInfo) {
    const err = new Error(`Unsupported transportation mode: ${transportationMode}`);
    err.statusCode = 400;
    throw err;
  }

  const stops = Number.isFinite(stopCount) && stopCount > 0 ? stopCount : numberOfDays * 3;
  const dist = Math.max(0, Number(estimatedDistance) || 0);

  const multiplier =
    transportationMode === 'Own car' || transportationMode === 'Taxi / cab'
      ? 2
      : Math.max(2, 2 * numberOfTravellers);

  const localHopFee = transportationMode === 'Bus' ? 60 : 150;
  const transportation = dist * modeInfo.ratePerKm * multiplier + stops * localHopFee;

  const budgetCategory = determineTier(
    totalBudget,
    numberOfTravellers,
    numberOfDays,
    travelStyle
  );

  const rates = TIER_RATES[budgetCategory];
  const rooms = Math.ceil(numberOfTravellers / 2);
  const nights = Math.max(0, numberOfDays - 1);

  const accommodation = nights * rooms * rates.nightly;
  const food = numberOfDays * numberOfTravellers * rates.foodPerDay;
  const entryTickets = stops * numberOfTravellers * 50;
  const activities = numberOfDays * numberOfTravellers * rates.activityPerDay;

  const subtotal = transportation + accommodation + food + entryTickets + activities;
  const miscellaneous = subtotal * 0.08;

  const breakdown = {
    Transportation: Math.round(transportation),
    Accommodation: Math.round(accommodation),
    Food: Math.round(food),
    'Entry tickets': Math.round(entryTickets),
    Activities: Math.round(activities),
    Miscellaneous: Math.round(miscellaneous)
  };

  const estimatedTotal = Object.values(breakdown).reduce((sum, val) => sum + val, 0);
  const costPerPerson = Math.round(estimatedTotal / numberOfTravellers);
  const costPerDay = Math.round(estimatedTotal / numberOfDays);
  const remainingBudget = Math.round(totalBudget - estimatedTotal);

  return {
    breakdown,
    estimatedTotal,
    costPerPerson,
    costPerDay,
    remainingBudget,
    exceedsBudget: remainingBudget < 0,
    budgetCategory,
    rooms,
    nightlyRate: rates.nightly,
    transportationLabel: modeInfo.label,
    isEstimate: true,
    disclaimer:
      'All costs, fares, and room rates are sample planning estimates, not live pricing. Verify before booking.'
  };
}

module.exports = {
  TRANSPORT_MODES,
  TIER_RATES,
  determineTier,
  calculateBudget
};
