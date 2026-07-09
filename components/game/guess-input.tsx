'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** The guess form: a single word input that clears itself when a guess is accepted. */
export function GuessInput({
  onGuess,
  disabled,
}: {
  onGuess: (word: string) => Promise<boolean>;
  disabled: boolean;
}) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Disabling the input while a guess is in flight drops focus; take it back
  // as soon as the round trip ends so rapid guessing never needs the mouse.
  useEffect(() => {
    if (!disabled) inputRef.current?.focus();
  }, [disabled]);

  return (
    <form
      className="flex w-full gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim().length === 0) return;
        // Only clear on an accepted guess — a rejection (or a rejected
        // promise) keeps the typed word so the player can fix a typo.
        void onGuess(value)
          .catch(() => false)
          .then((accepted) => {
            if (accepted) setValue('');
          });
      }}
    >
      <Input
        ref={inputRef}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="type a word"
        aria-label="Your guess"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        disabled={disabled}
        autoFocus
      />
      <Button type="submit" disabled={disabled}>
        Guess
      </Button>
    </form>
  );
}
