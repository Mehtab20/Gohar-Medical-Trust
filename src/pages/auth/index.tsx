import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { signIn, isSignInConfigured } from "@/lib/api/auth";
import { getApiErrorMessage } from "@/lib/api/http";
import { APP_NAME, APP_VERSION } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HeartPulse, Eye, EyeOff, ShieldCheck, ClipboardList, Users, BedDouble, ArrowLeft } from "lucide-react";
import { motion } from "framer-motion";

const highlights = [
  { icon: Users, title: "Patient records", text: "Registration, charts and history in one place." },
  { icon: BedDouble, title: "Wards and beds", text: "Admissions, transfers and discharges in real time." },
  { icon: ClipboardList, title: "Clinical workflows", text: "Lab, radiology, pharmacy and billing connected." },
];

export default function AuthPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const returnTo =
    new URLSearchParams(window.location.search).get("returnTo") ?? "/dashboard";

  // A session that already exists goes straight to the app.
  useEffect(() => {
    if (!auth.isLoading && auth.isAuthenticated) {
      navigate(returnTo, { replace: true });
    }
  }, [auth.isLoading, auth.isAuthenticated, navigate, returnTo]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    if (email.trim().length === 0 || password.length === 0) {
      setError("Enter your email and your password.");
      return;
    }

    setIsLoading(true);
    try {
      await signIn(email, password);
      await queryClient.invalidateQueries({ queryKey: ["identity"] });
      navigate(returnTo, { replace: true });
    } catch (caught) {
      setError(getApiErrorMessage(caught, "Sign-in failed. Try again."));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="grid-pattern absolute inset-0 opacity-60" aria-hidden="true" />
        <div
          className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-primary/30 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-secondary/25 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative">
          <Link to="/" className="inline-flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary shadow-lg">
              <HeartPulse className="h-5 w-5 text-white" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight">{APP_NAME}</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-sidebar-muted">
                Hospital Information System
              </p>
            </div>
          </Link>
        </div>

        <div className="relative max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sidebar-muted">
            Staff workspace
          </p>
          <h1 className="mt-3 text-3xl font-bold leading-tight tracking-tight text-balance">
            One calm place for every part of patient care.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-sidebar-foreground/70">
            Sign in with your hospital account. Access follows your role and every action is
            recorded.
          </p>

          <ul className="mt-8 space-y-4">
            {highlights.map((item) => (
              <li key={item.title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-sidebar-foreground">
                  <item.icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{item.title}</span>
                  <span className="block text-xs text-sidebar-foreground/60">{item.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative flex items-center gap-2 text-xs text-sidebar-foreground/50">
          <ShieldCheck className="h-3.5 w-3.5" />
          Protected health information. Authorised staff only. v{APP_VERSION}
        </p>
      </aside>

      {/* Form panel */}
      <main className="relative flex flex-col items-center justify-center bg-background px-4 py-10 sm:px-8">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_0%,hsl(var(--primary)/0.07),transparent_65%)]"
          aria-hidden="true"
        />
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-[400px]"
        >
          <div className="mb-8 flex flex-col items-center lg:hidden">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary shadow-lg shadow-primary/20">
              <HeartPulse className="h-7 w-7 text-white" />
            </div>
            <h1 className="mt-4 text-xl font-bold tracking-tight">{APP_NAME}</h1>
            <p className="text-sm text-muted-foreground">Hospital Information System</p>
          </div>

          <div className="rounded-2xl border bg-card p-6 shadow-card sm:p-8">
            <div className="mb-6">
              <h2 className="text-xl font-bold tracking-tight">Sign in to your account</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Use the account given to you by the hospital administrator.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="email">Email address</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="doctor@goharmedical.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  autoFocus
                  aria-invalid={Boolean(error)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    aria-invalid={Boolean(error)}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <p
                  className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
                  role="alert"
                >
                  {error}
                </p>
              )}
              {!isSignInConfigured() && (
                <p
                  className="rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                  role="status"
                >
                  This site has no sign-in settings yet. An administrator must set the Supabase URL
                  and anon key before a user can sign in.
                </p>
              )}

              <Button
                type="submit"
                className="mt-2 w-full"
                size="lg"
                disabled={isLoading || !isSignInConfigured()}
              >
                {isLoading ? "Signing in…" : "Sign in"}
              </Button>
            </form>

            <div className="mt-5 border-t pt-4 text-center text-xs text-muted-foreground">
              Forgot your password? Ask a hospital administrator to reset it.
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between text-xs text-muted-foreground">
            <Link to="/" className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to public website
            </Link>
            <span>&copy; {new Date().getFullYear()} {APP_NAME}</span>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
