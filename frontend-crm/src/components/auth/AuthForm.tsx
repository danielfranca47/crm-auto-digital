import * as React from "react";
import { useId, useState } from "react";
import { CircleAlert, CircleCheck, Eye, EyeOff } from "lucide-react";
import { Link, type LinkProps } from "react-router-dom";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function AuthHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-8 space-y-2">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="text-muted-foreground">{description}</p>}
    </header>
  );
}

interface AuthFieldProps extends Omit<React.ComponentProps<"input">, "ref"> {
  label: string;
  hint?: string;
}

/** Campo com etiqueta ligada; em `type="password"` traz o botão de mostrar/ocultar. */
export function AuthField({ label, hint, type, className, ...props }: AuthFieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {hint && <span className="font-normal text-muted-foreground"> ({hint})</span>}
      </Label>
      <div className="relative">
        <Input
          {...props}
          id={id}
          type={isPassword && visible ? "text" : type}
          className={cn("h-11 border-muted-foreground/60 bg-card", isPassword && "pr-12", className)}
        />
        {isPassword && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-0.5 top-0.5 text-muted-foreground hover:bg-transparent hover:text-foreground"
            aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
            onClick={() => setVisible((v) => !v)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </Button>
        )}
      </div>
    </div>
  );
}

// Texto escuro sobre o azul também no tema claro: branco ficaria abaixo de 4.5:1.
export function AuthSubmit({ className, ...props }: ButtonProps) {
  return (
    <Button type="submit" size="lg" className={cn("w-full [.light_&]:text-foreground", className)} {...props} />
  );
}

export function AuthNotice({ kind, children }: { kind: "error" | "success"; children: React.ReactNode }) {
  const isError = kind === "error";
  const Icon = isError ? CircleAlert : CircleCheck;
  return (
    <Alert
      role={isError ? "alert" : "status"}
      className={
        isError
          ? "border-destructive bg-destructive/10 [&>svg]:text-destructive"
          : "border-success bg-success/10 [&>svg]:text-success"
      }
    >
      <Icon className="h-4 w-4" />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export function AuthLink({ className, ...props }: LinkProps) {
  return (
    <Link
      className={cn(
        "rounded-sm font-medium text-foreground underline decoration-primary underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      {...props}
    />
  );
}
