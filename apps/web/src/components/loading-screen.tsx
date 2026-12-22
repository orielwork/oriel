import { Logo } from "@/components/logo";

export function LoadingScreen() {
  return (
    <main
      role="status"
      aria-label="Loading"
      className="fixed inset-0 z-50 flex animate-in items-center justify-center bg-background fade-in duration-150 ease-out"
    >
      <Logo className="animate-pulse" />
    </main>
  );
}
