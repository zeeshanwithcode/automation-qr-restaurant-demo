import { ApiError } from '../../utils/ApiError.js';

export const PAYMENT_STATES = {
  CREATED: 'CREATED',
  PENDING: 'PENDING',
  AUTHORIZED: 'AUTHORIZED',
  CAPTURED: 'CAPTURED',
  PAID: 'PAID',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
  REFUNDED: 'REFUNDED',
  PARTIALLY_REFUNDED: 'PARTIALLY_REFUNDED',
};

const VALID_TRANSITIONS = {
  CREATED: ['PENDING', 'AUTHORIZED', 'CAPTURED', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED'],
  PENDING: ['AUTHORIZED', 'CAPTURED', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED'],
  AUTHORIZED: ['CAPTURED', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED'],
  CAPTURED: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'],
  PAID: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  FAILED: [],
  CANCELLED: [],
  EXPIRED: [],
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  REFUNDED: [],
};

export const canTransitionPayment = (fromState, toState) => {
  if (fromState === toState) return true;
  const allowed = VALID_TRANSITIONS[fromState] || [];
  return allowed.includes(toState);
};

export const assertPaymentTransition = (fromState, toState) => {
  if (!canTransitionPayment(fromState, toState)) {
    throw new ApiError(
      400,
      `Invalid payment state transition from ${fromState} to ${toState}.`
    );
  }
};

export const isCollectedPaymentState = (state) =>
  ['PAID', 'CAPTURED', 'PARTIALLY_REFUNDED'].includes(state);
