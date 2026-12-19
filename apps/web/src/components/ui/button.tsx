import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "group/btn inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium tracking-[-0.01em] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:transition-transform",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-[0_1px_0_0_rgb(255_255_255/0.12)_inset,0_1px_2px_rgb(5_11_20/0.2)] hover:bg-ink-2",
        accent:
          "bg-accent-bright text-ink-950 font-semibold shadow-[0_1px_0_0_rgb(255_255_255/0.35)_inset,0_8px_24px_-8px_rgb(46_196_166/0.6)] hover:bg-[#45d4b7] hover:shadow-[0_1px_0_0_rgb(255_255_255/0.35)_inset,0_10px_30px_-8px_rgb(46_196_166/0.8)]",
        outline: "border border-border-strong bg-white text-ink shadow-[0_1px_2px_rgb(5_11_20/0.05)] hover:bg-muted",
        glass: "border border-white/15 bg-white/[0.06] text-white backdrop-blur hover:bg-white/[0.12]",
        ghost: "hover:bg-muted",
        link: "text-accent underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-12 px-6 text-[15px]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { buttonVariants };
