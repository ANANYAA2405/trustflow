import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number, currency: string = 'INR'): string {
  if (currency === 'INR') {
    return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }
  return `${currency} ${amount.toLocaleString()}`;
}

export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(date: string | Date): string {
  return new Date(date).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatDateTime(date: string | Date): string {
  return `${formatDate(date)} ${formatTime(date)}`;
}

export function timeAgo(date: string | Date): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return formatDate(date);
}

export function getStateColor(state: string): string {
  switch (state) {
    case 'COMPLETED':
    case 'PAYMENT_CAPTURED':
      return '#22c55e';
    case 'PAYMENT_UNKNOWN':
    case 'RECOVERY_REQUIRED':
    case 'RECOVERY_IN_PROGRESS':
    case 'PAYMENT_LATE_AUTHORIZATION':
      return '#f59e0b';
    case 'PAYMENT_FAILED':
    case 'BLOCKED':
    case 'EXPIRED':
      return '#ef4444';
    case 'AUTHORIZED':
    case 'PAYMENT_AUTHORIZED':
    case 'ORDER_CREATED':
      return '#3b7fff';
    default:
      return '#8892a4';
  }
}

export function getStateBg(state: string): string {
  switch (state) {
    case 'COMPLETED':
    case 'PAYMENT_CAPTURED':
      return 'rgba(34,197,94,0.1)';
    case 'PAYMENT_UNKNOWN':
    case 'RECOVERY_REQUIRED':
    case 'RECOVERY_IN_PROGRESS':
      return 'rgba(245,158,11,0.1)';
    case 'PAYMENT_FAILED':
    case 'BLOCKED':
    case 'EXPIRED':
      return 'rgba(239,68,68,0.1)';
    case 'AUTHORIZED':
    case 'PAYMENT_AUTHORIZED':
      return 'rgba(59,127,255,0.1)';
    default:
      return 'rgba(136,146,164,0.1)';
  }
}
