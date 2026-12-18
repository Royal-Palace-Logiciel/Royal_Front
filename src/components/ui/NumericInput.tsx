import React, { useEffect, useRef } from 'react';

type NumericInputProps = React.InputHTMLAttributes<HTMLInputElement>;

const nonNegativeValue = (value: string | number | readonly string[] | undefined) => {
  if (value === undefined) return undefined;
  const text = String(value);
  return text !== '' && Number(text) < 0 ? '0' : value;
};

export const NumericInput: React.FC<NumericInputProps> = ({
  min,
  max,
  step,
  className,
  style,
  disabled,
  readOnly,
  value,
  defaultValue,
  onChange,
  onKeyDown,
  ...props
}) => {
  const initialValue = value !== undefined ? value : defaultValue;
  const lastValidValue = useRef(String(nonNegativeValue(initialValue) ?? ''));
  const numericMin = min === undefined ? 0 : Number(min);
  const safeMin = Number.isFinite(numericMin) ? Math.max(0, numericMin) : 0;
  const numericMax = max === undefined ? Number.POSITIVE_INFINITY : Number(max);
  const safeMax = Number.isFinite(numericMax) ? numericMax : Number.POSITIVE_INFINITY;
  const useHundredStep = Number(step) === 100;
  const inputRef = useRef<HTMLInputElement>(null);
  const safeValue = nonNegativeValue(value);
  const safeDefaultValue = nonNegativeValue(defaultValue);

  useEffect(() => {
    if (value !== undefined) {
      lastValidValue.current = String(nonNegativeValue(value) ?? '');
    }
  }, [value]);

  const handleChange: React.ChangeEventHandler<HTMLInputElement> = (event) => {
    const nextValue = event.currentTarget.value;
    if (nextValue !== '' && Number(nextValue) < 0) {
      event.currentTarget.value = lastValidValue.current;
      return;
    }

    lastValidValue.current = nextValue;
    onChange?.(event);
  };

  const changeByHundred = (direction: 1 | -1) => {
    const input = inputRef.current;
    if (!input) return;

    const currentValue = input.value === '' ? safeMin : Number(input.value);
    const nextValue = Math.max(safeMin, Math.min(safeMax, currentValue + direction * 100));
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    valueSetter?.call(input, String(nextValue));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const handleKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (event) => {
    onKeyDown?.(event);
    if (!useHundredStep || event.defaultPrevented || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;

    event.preventDefault();
    changeByHundred(event.key === 'ArrowUp' ? 1 : -1);
  };

  const input = (
    <input
      {...props}
      type="number"
      min={safeMin}
      max={max}
      step={useHundredStep ? 'any' : step}
      className={`${className || ''}${useHundredStep ? ' w-full [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none' : ''}`}
      style={useHundredStep ? { ...style, paddingRight: '2rem' } : style}
      ref={inputRef}
      disabled={disabled}
      readOnly={readOnly}
      {...(value !== undefined ? { value: safeValue } : { defaultValue: safeDefaultValue })}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
    />
  );

  const canUseStepper = !disabled && !readOnly && (value === undefined || Boolean(onChange));
  if (!useHundredStep || !canUseStepper) return input;

  const wrapperClassName = className?.split(/\s+/).includes('flex-1')
    ? 'relative min-w-0 flex-1'
    : 'relative w-full';

  return (
    <div className={wrapperClassName}>
      {input}
      <div className="absolute inset-y-0 right-0 flex w-7 flex-col">
        <button
          type="button"
          aria-label="Augmenter de 100"
          title="Augmenter de 100"
          onClick={() => changeByHundred(1)}
          className="flex-1 rounded-tr-lg text-xs leading-none text-muted hover:bg-black/5 hover:text-primary"
        >
          +
        </button>
        <button
          type="button"
          aria-label="Diminuer de 100"
          title="Diminuer de 100"
          onClick={() => changeByHundred(-1)}
          className="flex-1 rounded-br-lg text-xs leading-none text-muted hover:bg-black/5 hover:text-primary"
        >
          −
        </button>
      </div>
    </div>
  );
};
