import { cn } from 'cn';
import type { ComponentProps } from 'react';

export function Popover({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      popover="auto"
      className={cn(
        'fixed inset-0 m-auto h-fit w-max max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-auto rounded-xl border border-border bg-background p-4 text-foreground shadow-lg',
        'supports-[position-area:bottom_span-left]:inset-auto supports-[position-area:bottom_span-left]:m-0 supports-[position-area:bottom_span-left]:mt-2 [position-area:bottom_span-left] [position-try-fallbacks:flip-block,flip-inline,flip-block_flip-inline,span-all]',
        className,
      )}
      {...props}
    />
  );
}
