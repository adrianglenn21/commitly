import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
  { variants: {
      variant: {
        default: "bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-[0_0_0_1px_rgba(16,185,129,.4)]",
        secondary: "bg-zinc-800/80 text-zinc-200 hover:bg-zinc-800 border border-zinc-700/60",
        outline: "border border-zinc-700/70 bg-transparent hover:bg-zinc-800/60 text-zinc-200",
        ghost: "hover:bg-zinc-800/70 text-zinc-300",
        danger: "bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20",
        link: "text-emerald-400 hover:underline underline-offset-4",
      },
      size: { default: "h-9 px-3.5", sm: "h-8 px-2.5 text-xs", lg: "h-10 px-5", icon: "h-8 w-8" },
    }, defaultVariants: { variant: "default", size: "default" } })

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> { asChild?: boolean }

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button"
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
})
Button.displayName = "Button"
export { Button, buttonVariants }
