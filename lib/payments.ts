// Paid plans are open (owner's decision, 31/12/2026). Setting
// NEXT_PUBLIC_PAYMENTS_OPEN=0 and rebuilding closes them: only the no-card
// trial stays available, because Stripe cancels it without charging.
export const PAYMENTS_OPEN = process.env.NEXT_PUBLIC_PAYMENTS_OPEN !== '0';
