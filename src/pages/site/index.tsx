import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  HeartPulse,
  MapPin,
  Phone,
  Stethoscope,
  Building2,
  Newspaper,
  Calendar,
  ShieldCheck,
  Clock,
  Menu,
  X,
  ArrowRight,
  Mail,
  BedDouble,
  FlaskConical,
  Pill,
  Ambulance,
  CheckCircle2,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/api/http";
import { getPublicSite, sendPublicContact } from "@/lib/api/public";
import { getInitials } from "@/lib/format";

const NAV_LINKS = [
  { href: "#services", label: "Services" },
  { href: "#departments", label: "Departments" },
  { href: "#doctors", label: "Doctors" },
  { href: "#news", label: "Health news" },
  { href: "#contact", label: "Contact" },
];

const SERVICES = [
  { icon: Stethoscope, title: "Outpatient clinic", text: "Consultations across general medicine and specialist clinics." },
  { icon: BedDouble, title: "Inpatient wards", text: "Monitored beds with round-the-clock nursing care." },
  { icon: FlaskConical, title: "Diagnostics lab", text: "Blood work, pathology and rapid test reporting." },
  { icon: Pill, title: "Pharmacy", text: "On-site pharmacy with prescription dispensing." },
  { icon: Ambulance, title: "Emergency care", text: "24-hour emergency reception and triage." },
  { icon: HeartPulse, title: "Preventive health", text: "Screenings, vaccinations and health advice." },
];

const STATS = [
  { value: "24/7", label: "Emergency services" },
  { value: "40+", label: "Doctors and specialists" },
  { value: "120", label: "Inpatient beds" },
  { value: "15k+", label: "Patients cared for" },
];

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-8 max-w-2xl">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
      {description && <p className="mt-2 text-muted-foreground">{description}</p>}
    </div>
  );
}

export default function PublicSitePage() {
  const query = useQuery({ queryKey: ["public-site"], queryFn: getPublicSite, retry: false });
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("Appointment inquiry");
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const contactMutation = useMutation({
    mutationFn: sendPublicContact,
    onSuccess: (result) => {
      setReference(result.reference);
      setName("");
      setPhone("");
      setEmail("");
      setMessage("");
      toast.success("Your message was sent", { description: `Reference ${result.reference}` });
    },
    onError: (err) =>
      toast.error("Could not send the message", {
        description: getApiErrorMessage(err, "Try again."),
      }),
  });

  const site = query.data;
  const loading = query.isLoading;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary shadow-sm">
              <HeartPulse className="h-5 w-5 text-white" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-bold tracking-tight">Gohar Medical Trust</span>
              <span className="hidden text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground sm:block">
                Care you can trust
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Website sections">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/auth"
              className="hidden h-9 items-center rounded-lg border border-input bg-background px-3 text-sm font-medium shadow-sm transition-colors hover:border-primary/30 hover:bg-muted sm:inline-flex"
            >
              Staff sign in
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen((open) => !open)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border md:hidden"
              aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="border-t bg-background px-4 py-3 md:hidden">
            <nav className="flex flex-col gap-1" aria-label="Website sections">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileNavOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {link.label}
                </a>
              ))}
              <Link
                to="/auth"
                className="mt-2 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground"
              >
                Staff sign in
              </Link>
            </nav>
          </div>
        )}
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b bg-gradient-to-b from-primary/[0.07] via-background to-background">
        <div className="grid-pattern absolute inset-0 opacity-70" aria-hidden="true" />
        <div
          className="absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-secondary/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="absolute -left-24 top-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.07] px-3 py-1 text-xs font-semibold text-primary">
              <ShieldCheck className="h-3.5 w-3.5" /> Trusted community hospital
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight text-balance sm:text-5xl">
              Care you can trust, <span className="text-primary">close to home.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Gohar Medical Trust provides outpatient care, inpatient wards, diagnostics,
              pharmacy and 24-hour emergency services for our community.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button size="lg" asChild>
                <a href="#contact">
                  <Calendar className="h-4 w-4" /> Book an appointment
                </a>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#departments">Explore departments</a>
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-primary" /> Emergency open 24 hours
              </span>
              <span className="flex items-center gap-1.5">
                <Phone className="h-4 w-4 text-primary" /> Front desk callback for every inquiry
              </span>
            </div>
          </div>

          {/* Hero card */}
          <div className="relative">
            <div className="rounded-3xl border bg-card p-6 shadow-pop">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Today at a glance</p>
                  <p className="mt-1 text-lg font-bold tracking-tight">Gohar Medical Trust</p>
                </div>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <HeartPulse className="h-5 w-5" />
                </span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                {STATS.map((stat) => (
                  <div key={stat.label} className="rounded-2xl border bg-background/60 p-4">
                    <p className="text-2xl font-bold tracking-tight tabular-nums text-primary">{stat.value}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{stat.label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center gap-3 rounded-2xl bg-muted/70 p-3.5 text-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-sm">
                  <Phone className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-medium">Need help now?</p>
                  <p className="text-xs text-muted-foreground">Send a message below and the front desk will call you back.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Load error */}
      {query.isError && (
        <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
          <div
            role="alert"
            className="rounded-2xl border border-destructive/25 bg-destructive/[0.04] px-4 py-3 text-sm text-muted-foreground"
          >
            The website content could not be loaded now. Please try again shortly.
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Services */}
        <section id="services" className="scroll-mt-24 py-16 sm:py-20">
          <SectionHeading
            eyebrow="What we offer"
            title="Services built around the patient"
            description="From first consultation to follow-up, our teams work together under one roof."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service) => (
              <div
                key={service.title}
                className="group rounded-2xl border bg-card p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-card-hover"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <service.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-semibold">{service.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{service.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Departments */}
        <section id="departments" className="scroll-mt-24 border-t py-16 sm:py-20">
          <SectionHeading
            eyebrow="Clinical departments"
            title="Departments"
            description="Find the right team and where to go for your visit."
          />
          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-40 rounded-2xl" />
              ))}
            </div>
          ) : (site?.departments ?? []).length === 0 ? (
            <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              Department information will appear here soon.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(site?.departments ?? []).map((dept) => (
                <div
                  key={dept.name}
                  className="flex flex-col rounded-2xl border bg-card p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary/10 text-secondary">
                      <Building2 className="h-5 w-5" />
                    </span>
                    <h3 className="pt-1.5 font-semibold">{dept.name}</h3>
                  </div>
                  {dept.description && (
                    <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">{dept.description}</p>
                  )}
                  {(dept.location || dept.phone) && (
                    <div className="mt-4 space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                      {dept.location && (
                        <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-primary" /> {dept.location}</p>
                      )}
                      {dept.phone && (
                        <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-primary" /> {dept.phone}</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Doctors */}
        <section id="doctors" className="scroll-mt-24 border-t py-16 sm:py-20">
          <SectionHeading
            eyebrow="Meet the team"
            title="Our doctors"
            description="Experienced clinicians supported by a dedicated nursing team."
          />
          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-28 rounded-2xl" />
              ))}
            </div>
          ) : (site?.doctors ?? []).length === 0 ? (
            <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              Doctor profiles will appear here soon.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(site?.doctors ?? []).map((doctor) => (
                <div
                  key={doctor.fullName}
                  className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {getInitials(doctor.fullName)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{doctor.fullName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {doctor.department ?? "Consultant"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* About pages */}
        {(site?.pages ?? []).length > 0 && (
          <section id="about" className="scroll-mt-24 border-t py-16 sm:py-20">
            <SectionHeading eyebrow="About us" title="About the hospital" />
            <div className="grid gap-5 md:grid-cols-2">
              {(site?.pages ?? []).map((page) => (
                <article key={page.slug} className="rounded-2xl border bg-card p-6 shadow-card">
                  <h3 className="text-lg font-semibold tracking-tight">{page.title}</h3>
                  {page.summary && <p className="mt-1 text-sm text-muted-foreground">{page.summary}</p>}
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed">{page.body}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* News */}
        <section id="news" className="scroll-mt-24 border-t py-16 sm:py-20">
          <SectionHeading
            eyebrow="Health news"
            title="News and health articles"
            description="Updates from our team and practical health advice."
          />
          {loading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-48 rounded-2xl" />
              ))}
            </div>
          ) : (site?.articles ?? []).length === 0 ? (
            <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              No articles have been published yet.
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {(site?.articles ?? []).map((article) => (
                <article
                  key={article.slug}
                  className="flex flex-col rounded-2xl border bg-card p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-amber-700 dark:text-accent">
                      <Newspaper className="h-4 w-4" />
                    </span>
                    {article.category && (
                      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                        {article.category}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 font-semibold leading-snug">{article.title}</h3>
                  {article.excerpt && (
                    <p className="mt-1.5 text-sm text-muted-foreground">{article.excerpt}</p>
                  )}
                  <p className="mt-3 line-clamp-4 whitespace-pre-wrap text-sm leading-relaxed">
                    {article.body}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Contact */}
        <section id="contact" className="scroll-mt-24 border-t py-16 sm:py-20">
          <div className="grid gap-8 rounded-3xl border bg-card p-6 shadow-card sm:p-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="eyebrow">Get in touch</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                Contact and appointment inquiries
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Send a message and our front desk will call you back. Do not share sensitive
                medical details in this form.
              </p>

              <ul className="mt-6 space-y-3 text-sm">
                <li className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Phone className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-xs text-muted-foreground">Phone</span>
                    <span className="font-medium">Front desk callback</span>
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Mail className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-xs text-muted-foreground">Response time</span>
                    <span className="font-medium">Same working day</span>
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Clock className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-xs text-muted-foreground">Emergency</span>
                    <span className="font-medium">Open 24 hours, every day</span>
                  </span>
                </li>
              </ul>
            </div>

            <div>
              {reference && (
                <div
                  className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-300/50 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
                  role="status"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Your message was received. Reference <strong>{reference}</strong>. The front desk will contact you.
                  </span>
                </div>
              )}
              <form
                className="grid gap-4 sm:grid-cols-2"
                noValidate={false}
                onSubmit={(event) => {
                  event.preventDefault();
                  contactMutation.mutate({
                    name: name.trim(),
                    phone: phone.trim(),
                    email: email.trim() || undefined,
                    subject: subject.trim() || undefined,
                    message: message.trim(),
                  });
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="pub-name" className="text-xs">Your name *</Label>
                  <Input
                    id="pub-name"
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="Full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pub-phone" className="text-xs">Phone *</Label>
                  <Input
                    id="pub-phone"
                    type="tel"
                    required
                    minLength={5}
                    maxLength={30}
                    placeholder="Phone number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pub-email" className="text-xs">Email <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input
                    id="pub-email"
                    type="email"
                    maxLength={160}
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pub-subject" className="text-xs">Subject</Label>
                  <Input
                    id="pub-subject"
                    maxLength={160}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="pub-message" className="text-xs">Message *</Label>
                  <Textarea
                    id="pub-message"
                    required
                    minLength={5}
                    maxLength={2000}
                    rows={4}
                    placeholder="How can we help you?"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                  <Button type="submit" disabled={contactMutation.isPending}>
                    {contactMutation.isPending ? "Sending…" : "Send message"}
                    {!contactMutation.isPending && <ArrowRight className="h-4 w-4" />}
                  </Button>
                  <span className="text-xs text-muted-foreground">Your details are used only to answer your inquiry.</span>
                </div>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t bg-muted/40">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.2fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary">
                <HeartPulse className="h-5 w-5 text-white" />
              </span>
              <span className="text-sm font-bold tracking-tight">Gohar Medical Trust</span>
            </div>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
              A community hospital in Pakistan offering outpatient care, inpatient wards,
              diagnostics, pharmacy and 24-hour emergency services.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Explore</p>
            <ul className="mt-3 space-y-2 text-sm">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="text-muted-foreground transition-colors hover:text-primary">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">For staff</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/auth" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                  <UserRound className="h-3.5 w-3.5" /> Staff sign in
                </Link>
              </li>
              <li className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Patient information is protected. Staff and patients sign in separately.
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-5 text-center text-xs text-muted-foreground sm:px-6">
            &copy; {new Date().getFullYear()} Gohar Medical Trust. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
