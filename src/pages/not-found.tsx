import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { HeartPulse, ArrowLeft, Home } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4">
      <div className="grid-pattern absolute inset-0 opacity-60" aria-hidden="true" />
      <div
        className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-primary/10 blur-3xl"
        aria-hidden="true"
      />
      <div className="relative flex flex-col items-center text-center">
        <Link to="/" className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-secondary shadow-lg">
          <HeartPulse className="h-7 w-7 text-white" />
        </Link>
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Error 404</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">Page not found</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
          The page you are looking for does not exist or has been moved. Check the address, or go
          back to a known page.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link to="/dashboard">
              <Home className="h-4 w-4" /> Go to dashboard
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/">
              <ArrowLeft className="h-4 w-4" /> Public website
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
