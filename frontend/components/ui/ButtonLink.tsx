import Link from "next/link";
import React from "react";
import { buttonClasses, ButtonSize, ButtonVariant } from "@/components/ui/Button";

interface ButtonLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/**
 * A real link that looks like a <Button>. Use this instead of <Link><Button/></Link>:
 * a button nested in an anchor is invalid HTML and confuses keyboards and screen readers.
 */
export default function ButtonLink({ href, variant, size, className, children, ...props }: ButtonLinkProps) {
  return (
    <Link href={href} className={buttonClasses({ variant, size, className })} {...props}>
      {children}
    </Link>
  );
}
