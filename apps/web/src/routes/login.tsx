import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { VIEW_ENTER } from "@/components/layout/view-transition";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { cn } from "@/lib/utils";

export function LoginRoute() {
  const { token, login } = useAuth();
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (token) {
      navigate("/", { replace: true });
    }
  }, [token, navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await login(value.trim());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The token was rejected.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center p-6">
      <div className={cn("flex w-full max-w-xs flex-col items-center", VIEW_ENTER)}>
        <Logo />
        <h1 className="mt-6 text-center text-base font-medium">What's your server API token?</h1>

        <form className="mt-8 flex w-full flex-col gap-3" onSubmit={handleSubmit}>
          <label htmlFor="token" className="sr-only">
            Server API token
          </label>
          <Input
            id="token"
            name="token"
            type="password"
            autoComplete="current-password"
            autoFocus
            placeholder="Paste your API token"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <p className="min-w-0 break-words leading-snug">{error}</p>
            </div>
          ) : null}
          <Button
            type="submit"
            className="w-full"
            aria-busy={pending}
            disabled={pending || value.trim() === ""}
          >
            Continue with API key
          </Button>
        </form>
      </div>
    </main>
  );
}
