// Paid plans stay closed until the business is registered (30/12/2026). Closed by
// default: opening them takes NEXT_PUBLIC_PAYMENTS_OPEN=1 and a new build.
// The no-card trial stays available because Stripe cancels it without charging.
export const PAYMENTS_OPEN = process.env.NEXT_PUBLIC_PAYMENTS_OPEN === '1';
