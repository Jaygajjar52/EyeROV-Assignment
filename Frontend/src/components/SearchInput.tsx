import { useEffect, useId, useRef, useState } from 'react';
import { CloseIcon, SearchIcon } from './icons';

const DEBOUNCE_MS = 300;

interface SearchInputProps {
  initialValue: string;
  onCommit: (value: string) => void;
}

export function SearchInput({ initialValue, onCommit }: SearchInputProps) {
  const inputId = useId();
  const [value, setValue] = useState(initialValue);
  const [previousInitialValue, setPreviousInitialValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep the text box in sync when the URL query changes externally (clear filters,
  // browser back/forward, or a trimmed commit), without a synchronous setState in an effect.
  if (initialValue !== previousInitialValue) {
    setPreviousInitialValue(initialValue);
    if (value.trim() !== initialValue) {
      setValue(initialValue);
    }
  }

  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed === initialValue) {
      return undefined;
    }
    const timer = window.setTimeout(() => onCommit(trimmed), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [value, initialValue, onCommit]);

  function handleClear() {
    setValue('');
    onCommit('');
    inputRef.current?.focus();
  }

  return (
    <div className="field field-search">
      <label htmlFor={inputId}>Search</label>
      <div className="search-input-wrap">
        <span className="search-icon" aria-hidden="true">
          <SearchIcon />
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Search by equipment name"
          autoComplete="off"
          spellCheck={false}
        />
        {value !== '' && (
          <button
            type="button"
            className="search-clear"
            aria-label="Clear search"
            onClick={handleClear}
          >
            <CloseIcon />
          </button>
        )}
      </div>
    </div>
  );
}
