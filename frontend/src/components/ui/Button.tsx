import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';
import type { ComponentProps } from 'react';

const buttonVariants = cva(
  'inline-flex min-h-11 min-w-0 max-w-full cursor-pointer items-center justify-center rounded-control text-center text-sm leading-snug no-underline wrap-anywhere transition-[color,background-color,border-color] disabled:cursor-default disabled:opacity-65 disabled:aria-busy:cursor-wait',
  {
    variants: {
      variant: {
        default: 'bg-primary px-3.5 py-2.5 font-semibold text-primary-foreground hover:bg-primary-hover',
        secondary: 'border border-accent-border bg-accent px-3.5 py-2.5 font-semibold text-destructive hover:bg-accent-hover',
        outline: 'border border-input px-3.5 py-2.5 font-medium text-navy hover:bg-muted',
        inverse: 'border border-white/70 px-3.5 py-2.5 font-medium text-white hover:bg-white/10',
        ghost: 'text-inherit hover:bg-muted',
        link: 'text-destructive hover:underline',
      },
    },
  },
);

export function Button({
  asChild = false,
  className,
  type = 'button',
  variant = 'default',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'button';

  return (
    <Component
      type={asChild ? undefined : type}
      data-slot="button"
      data-variant={variant}
      className={cn(buttonVariants({ variant }), className)}
      {...props}
    />
  );
}
