const MAX_QTY = 50; // the API's limit

type Props = { name: string; qty: number; disabled: boolean; onChange: (qty: number) => void };

export function Stepper({ name, qty, disabled, onChange }: Props) {
  return (
    <span className="stepper">
      <button disabled={disabled} aria-label={qty === 1 ? `Remove ${name}` : `One less ${name}`} onClick={() => onChange(qty - 1)}>
        −
      </button>
      <span aria-live="polite">{qty}</span>
      <button disabled={disabled || qty >= MAX_QTY} aria-label={`One more ${name}`} onClick={() => onChange(qty + 1)}>
        +
      </button>
    </span>
  );
}
