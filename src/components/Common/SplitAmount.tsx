import React from 'react';

interface SplitAmountProps {
  formatted: string;
  className?: string;
  decimalClassName?: string;
}

export const SplitAmount: React.FC<SplitAmountProps> = ({
  formatted,
  className = '',
  decimalClassName = 'text-[0.62em] opacity-65 font-semibold',
}) => {
  const match = formatted.match(/^(.*?)([.,]\d{2})(\D*)$/);

  if (!match) {
    return (
      <span className={`font-mono tabular-nums tracking-tight ${className}`}>
        {formatted}
      </span>
    );
  }

  const [, mainPart, decimalPart, suffixPart] = match;

  return (
    <span className={`font-mono tabular-nums tracking-tight inline-flex items-baseline ${className}`}>
      <span>{mainPart}</span>
      <span className={decimalClassName}>{decimalPart}</span>
      {suffixPart ? <span className="ml-1 text-[0.55em] opacity-75">{suffixPart.trim()}</span> : null}
    </span>
  );
};
