import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'gold' | 'purple' | 'teal';

/* Variantes con alto contraste real en modo claro y modo oscuro */
const variants: Record<BadgeVariant, string> = {
  default: 'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-white/10 dark:text-slate-200 dark:border-white/15',
  success: 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  warning: 'bg-amber-50 text-amber-900 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  danger:  'bg-red-50 text-red-800 border border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
  info:    'bg-blue-50 text-blue-800 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  gold:    'bg-[#FDF2F2] text-[#A11520] border border-[#F5C2C7] dark:bg-[#E12D39]/20 dark:text-red-300 dark:border-[#E12D39]/35',
  purple:  'bg-purple-50 text-purple-800 border border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30',
  teal:    'bg-teal-50 text-teal-800 border border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
};

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
  dot?: boolean;
  icon?: ReactNode;
}

export default function Badge({ children, variant = 'default', className, dot, icon }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold leading-snug max-w-full whitespace-normal break-words text-left',
        variants[variant],
        className,
      )}
    >
      {icon ? <span className="shrink-0 flex items-center" aria-hidden="true">{icon}</span> : null}
      {!icon && dot ? <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" aria-hidden="true" /> : null}
      <span className="min-w-0">{children}</span>
    </span>
  );
}
