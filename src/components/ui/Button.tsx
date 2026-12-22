import { Pencil, Trash2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';
import Spinner from './Spinner';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size    = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:   Variant;
  size?:      Size;
  loading?:   boolean;
  icon?:      React.ReactNode;
  iconRight?: React.ReactNode;
}

const variants: Record<Variant, string> = {
  primary:
    'bg-[#C81E2B] !text-white hover:bg-[#A11520] border border-transparent',
  secondary:
    'border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D]',
  ghost:
    'border border-transparent text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10',
  danger:
    'bg-red-700 !text-white hover:bg-red-800 border border-transparent',
};

const sizes: Record<Size, string> = {
  sm: 'min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-[13px] gap-1.5',
  md: 'min-h-[44px] px-4 py-2 text-sm gap-2',
  lg: 'min-h-[46px] px-5 py-2.5 text-sm gap-2',
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, icon, iconRight, className, children, disabled, type = 'button', ...props }, ref) => {
    const label = typeof children === 'string' ? children.trim() : '';
    const edit = /^Editar\b/.test(label);
    const remove = /^(Eliminar|Quitar)\b/.test(label);
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center font-semibold rounded-lg whitespace-normal sm:whitespace-nowrap text-center',
          'transition-colors duration-150 select-none cursor-pointer',
          'disabled:opacity-70 disabled:cursor-not-allowed',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E2B] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0E1117]',
          variants[variant],
          edit && 'om-edit',
          remove && 'om-remove',
          sizes[size],
          className,
        )}
        {...props}
      >
        {loading ? (
          <Spinner size={size === 'sm' ? 14 : 16} color={variant === 'primary' || variant === 'danger' ? '#FFFFFF' : '#C81E2B'} />
        ) : (
          icon ?? (edit ? <Pencil size={15} className="md:hidden" /> : remove ? <Trash2 size={15} className="md:hidden" /> : null)
        )}
        {children}
        {!loading && iconRight}
      </button>
    );
  },
);

Button.displayName = 'Button';
export default Button;
