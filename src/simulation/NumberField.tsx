import { useId } from 'react';
import { describeRange, fieldSpec, type FieldKey } from './scenario.ts';
import { unitFor, type UnitSystem } from './units.ts';

export interface NumberFieldProps {
  fieldKey: FieldKey;
  value: string;
  system: UnitSystem;
  error: string | undefined;
  onChange: (key: FieldKey, text: string) => void;
}

/**
 * A text input (not type="number", which hides partly typed values and varies by locale) with
 * its unit, allowed range, and any error linked through aria-describedby.
 */
export function NumberField({ fieldKey, value, system, error, onChange }: NumberFieldProps) {
  const id = useId();
  const spec = fieldSpec(fieldKey);
  const { symbol } = unitFor(spec.dimension, system);
  const range = describeRange(spec, system);
  const hint = spec.hint ? `${spec.hint}; ${range}` : range;
  return (
    <div className="field">
      <label htmlFor={id}>{spec.label}</label>
      <div className="field-input">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={value}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
          onChange={(event) => {
            onChange(fieldKey, event.currentTarget.value);
          }}
        />
        {symbol !== '' && <span className="field-unit">{symbol}</span>}
      </div>
      <small id={`${id}-hint`} className="field-hint">
        {hint.charAt(0).toUpperCase() + hint.slice(1)}
      </small>
      {error && (
        <small id={`${id}-error`} className="field-error">
          {error}
        </small>
      )}
    </div>
  );
}
