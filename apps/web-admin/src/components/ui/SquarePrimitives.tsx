import React from 'react';

export interface SquareButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'outline' | 'success';
  size?: 'sm' | 'md' | 'lg';
}

export function SquareButton({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled,
  ...props
}: SquareButtonProps) {
  const base =
    'rounded-none font-mono text-xs uppercase tracking-wider font-semibold transition-colors focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed';

  const sizeClasses = {
    sm: 'px-2.5 py-1 text-[11px]',
    md: 'px-3.5 py-1.5 text-xs',
    lg: 'px-5 py-2 text-sm',
  };

  const variants = {
    primary: 'bg-blue-700 hover:bg-blue-600 text-white border border-blue-500',
    secondary: 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600',
    danger: 'bg-red-800 hover:bg-red-700 text-white border border-red-600',
    success: 'bg-emerald-800 hover:bg-emerald-700 text-white border border-emerald-600',
    outline: 'bg-transparent hover:bg-slate-800 text-slate-300 border border-slate-600',
  };

  return (
    <button
      className={`${base} ${sizeClasses[size]} ${variants[variant]} ${className}`}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  );
}

export interface SquareInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export function SquareInput({ label, error, className = '', ...props }: SquareInputProps) {
  return (
    <div className="w-full">
      {label && (
        <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
          {label}
        </label>
      )}
      <input
        className={`w-full rounded-none border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 font-mono focus:border-blue-500 focus:outline-none transition-colors ${
          error ? 'border-red-500' : ''
        } ${className}`}
        {...props}
      />
      {error && <span className="text-[11px] text-red-400 font-mono mt-0.5 block">{error}</span>}
    </div>
  );
}

export interface SquareSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { label: string; value: string }[];
}

export function SquareSelect({ label, error, options, className = '', ...props }: SquareSelectProps) {
  return (
    <div className="w-full">
      {label && (
        <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
          {label}
        </label>
      )}
      <select
        className={`w-full rounded-none border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white font-mono focus:border-blue-500 focus:outline-none transition-colors ${
          error ? 'border-red-500' : ''
        } ${className}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-slate-900 text-white">
            {opt.label}
          </option>
        ))}
      </select>
      {error && <span className="text-[11px] text-red-400 font-mono mt-0.5 block">{error}</span>}
    </div>
  );
}

export interface SquareBadgeProps {
  status: string;
  variant?: 'active' | 'suspended' | 'pending' | 'danger' | 'warning' | 'info' | 'neutral';
  className?: string;
}

export function SquareBadge({ status, variant = 'neutral', className = '' }: SquareBadgeProps) {
  const styles = {
    active: 'bg-emerald-950 text-emerald-400 border-emerald-600',
    suspended: 'bg-red-950 text-red-400 border-red-600',
    pending: 'bg-amber-950 text-amber-400 border-amber-600',
    danger: 'bg-rose-950 text-rose-300 border-rose-600',
    warning: 'bg-yellow-950 text-yellow-300 border-yellow-600',
    info: 'bg-blue-950 text-blue-400 border-blue-600',
    neutral: 'bg-slate-900 text-slate-300 border-slate-700',
  };

  return (
    <span
      className={`inline-block rounded-none border px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider ${styles[variant]} ${className}`}
    >
      {status}
    </span>
  );
}

export interface SquareCardProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function SquareCard({ title, subtitle, children, action, className = '' }: SquareCardProps) {
  return (
    <div className={`rounded-none border border-slate-700 bg-slate-900 shadow-sm ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 bg-slate-900/60">
          <div>
            {title && (
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                {title}
              </h3>
            )}
            {subtitle && <p className="text-[11px] text-slate-400">{subtitle}</p>}
          </div>
          {action && <div>{action}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  );
}
