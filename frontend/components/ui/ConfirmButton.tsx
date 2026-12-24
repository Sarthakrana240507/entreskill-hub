"use client";

import { useState } from "react";
import Button, { type ButtonVariant, type ButtonSize } from "./Button";

interface ConfirmButtonProps {
  /** Text of the first button, e.g. "Cancel session". */
  label: string;
  /** Text of the confirming button, e.g. "Yes, cancel". */
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  disabled?: boolean;
}

/**
 * Two-step button for destructive actions: the first click asks "are you sure?" in place,
 * the second one performs the action. No modal, no browser dialog.
 */
export default function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  variant = "outline",
  size = "sm",
  isLoading,
  disabled,
}: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);

  if (!armed) {
    return (
      <Button size={size} variant={variant} disabled={disabled} onClick={() => setArmed(true)}>
        {label}
      </Button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2" role="group" aria-label={`Confirm: ${label}`}>
      <Button
        size={size}
        variant="danger"
        isLoading={isLoading}
        onClick={async () => {
          await onConfirm();
          setArmed(false);
        }}
      >
        {confirmLabel}
      </Button>
      <Button size={size} variant="ghost" onClick={() => setArmed(false)}>
        Keep
      </Button>
    </span>
  );
}
