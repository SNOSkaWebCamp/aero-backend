import { cn } from 'cn';
import type { ComponentProps } from 'react';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      className={cn(
        'min-h-11 w-full min-w-0 rounded-control border border-input bg-background px-3 py-2.5 text-base placeholder:text-muted-foreground aria-invalid:border-destructive md:text-sm',
        className,
      )}
      {...props}
    />
  );
}
