import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
  size?: 'sm' | 'md';
  id?: string;
  ariaLabel?: string;
  title?: string;
  className?: string;
  labelPosition?: 'right' | 'left';
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  size = 'md',
  id,
  ariaLabel,
  title,
  className = '',
  labelPosition = 'right',
}: ToggleSwitchProps) {
  const isSm = size === 'sm';
  const trackCls = isSm ? 'w-8 h-[18px]' : 'w-10 h-[22px]';
  const thumbCls = isSm ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const translateCls = checked
    ? isSm
      ? 'translate-x-[15px]'
      : 'translate-x-[20px]'
    : 'translate-x-[2px]';

  const switchButton = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || (typeof label === 'string' ? label : undefined)}
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A9FFF] focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#1B2838] ${trackCls} ${
        checked
          ? 'bg-[#1A9FFF] border-[#1A9FFF] dark:bg-[#1A9FFF] dark:border-[#66C0F4]'
          : 'bg-[#CBD6E2] border-[#B4C4D4] dark:bg-[#24384B] dark:border-[#3A5A75]'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        className={`pointer-events-none inline-block rounded-full bg-white shadow-sm transform transition-transform duration-150 ${thumbCls} ${translateCls}`}
      />
    </button>
  );

  if (!label && !description) {
    return <span className={`inline-flex items-center ${className}`}>{switchButton}</span>;
  }

  return (
    <div
      title={title}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`flex items-start gap-3 select-none ${
        labelPosition === 'left' ? 'justify-between flex-row-reverse' : ''
      } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
    >
      <span className="pt-0.5 shrink-0">{switchButton}</span>
      <span className="min-w-0 flex-1">
        {label && (
          <span className="block text-sm font-medium text-[#171A21] dark:text-[#E5EDF4] leading-snug">
            {label}
          </span>
        )}
        {description && (
          <span className="block text-xs text-[#6B7C8D] dark:text-[#8F98A0] leading-relaxed mt-0.5">
            {description}
          </span>
        )}
      </span>
    </div>
  );
}
