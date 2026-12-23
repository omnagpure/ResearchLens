import type { ComponentProps } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'border-0 bg-[#12584f] px-5 py-3 text-white enabled:hover:bg-[#073f39]',
        outline: 'border border-[#bad6ca] bg-white px-3 py-2 text-[#12584f]',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export function Button({ className, variant, asChild, ...props }:
  ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button'
  return <Comp data-slot="button" className={cn(buttonVariants({ variant }), className)} {...props} />
}
