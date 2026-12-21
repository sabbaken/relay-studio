import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

const buttonVariants = cva('button', {
  variants: { variant: { default: 'primary', outline: '' } },
  defaultVariants: { variant: 'outline' },
});

type ButtonProps = ComponentProps<'button'> & VariantProps<typeof buttonVariants>;

export function Button({ variant, className, ...props }: ButtonProps) {
  return <button data-slot="button" className={buttonVariants({ variant, className })} {...props} />;
}
