export interface LoadErrorListProps {
  fileName: string;
  errors: readonly string[];
}

/** Shows why a trajectory file could not be loaded. Announced to screen readers via role="alert". */
export function LoadErrorList({ fileName, errors }: LoadErrorListProps) {
  if (errors.length === 0) return null;
  return (
    <div role="alert" className="load-errors">
      <p className="load-errors-title">
        Could not load <strong>{fileName}</strong>:
      </p>
      <ul>
        {errors.map((error, i) => (
          <li key={`${String(i)}-${error}`}>{error}</li>
        ))}
      </ul>
    </div>
  );
}
