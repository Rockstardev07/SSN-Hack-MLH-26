import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpenCheck,
  GraduationCap,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { AVAILABLE_CLASSES, type StudentClassName } from "../types";
import { AlertBanner, Button, Card, Input, Label, Select } from "../components/ui/primitives";

const DEMO_ACCOUNTS = [
  { role: "Professor", name: "Dr. Kavitha Raman", email: "prof@demo.edu", pass: "demo1234" },
  { role: "Student", name: "Arjun Nair", email: "arjun@demo.edu", pass: "demo1234" },
  { role: "Student", name: "Meera Iyer", email: "meera@demo.edu", pass: "demo1234" },
];

export default function LoginPage() {
  const { login, registerStudent } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [className, setClassName] = useState<StudentClassName | "">("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const performLogin = async (targetEmail: string, targetPass: string) => {
    setError(null);
    setLoading(true);
    try {
      const user = await login(targetEmail, targetPass);
      navigate(user.role === "professor" ? "/professor" : "/student", { replace: true });
    } catch (err: any) {
      setError(err?.message || "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "login") {
      performLogin(email, password);
      return;
    }
    if (!className) {
      setError("Please select your class (IOT A or IOT B).");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await registerStudent({
        name,
        email,
        password,
        roll_number: rollNumber,
        class_name: className,
      });
      navigate("/student", { replace: true });
    } catch (err: any) {
      setError(err?.message || "Unable to create student account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-ivory text-ink">
      {/* Left Brand Panel */}
      <div className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-navy p-12 text-ivory lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-champagne/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-champagne/10 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-champagne/50 bg-white/10 text-champagne shadow-card">
            <GraduationCap className="h-5 w-5" />
          </div>
          <span className="font-display text-xl font-semibold tracking-tight text-ivory">
            EduLens <span className="text-champagne">AI</span>
          </span>
        </div>

        <div className="relative z-10 max-w-md">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-champagne/40 bg-white/5 px-3 py-1 text-xs font-medium text-champagne">
            <Sparkles className="h-3.5 w-3.5" />
            Multimodal handwritten evaluation
          </div>
          <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight text-ivory">
            From handwritten answers to personalized academic improvement.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-ivory/75">
            Streamline rubric-based examination marking with professor-controlled AI review, then turn every evaluated script into an interactive tutoring and practice cycle.
          </p>

          <div className="mt-8 space-y-3.5 border-t border-white/15 pt-6">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-champagne/30 bg-white/5 text-champagne">
                <BookOpenCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-ivory">Rubric-first evaluation</div>
                <div className="text-xs text-ivory/70">Split-screen paper inspection with criterion-wise marks and audit trails.</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-champagne/30 bg-white/5 text-champagne">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-ivory">Strict approval & privacy</div>
                <div className="text-xs text-ivory/70">Students see only their own professor-approved results — never answer keys.</div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-ivory/55">
          Evaluate → Find weak topics → Explain → Practise → Measure
        </div>
      </div>

      {/* Right Sign-in Form */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-champagne/45 bg-navy text-champagne">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-semibold text-navy">
              EduLens <span className="text-amber">AI</span>
            </span>
          </div>

          <h2 className="font-display text-2xl font-semibold tracking-tight text-navy">
            {mode === "login" ? "Welcome back" : "Create student account"}
          </h2>
          <p className="mt-1 text-sm text-ink/70">
            {mode === "login"
              ? "Sign in with your professor or student account."
              : "Register as a student and select your class (IOT A or IOT B)."}
          </p>

          <div className="mt-4 inline-flex rounded-lg border border-stone bg-paper p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "login"
                  ? "bg-navy text-ivory shadow-sm"
                  : "text-ink/70 hover:text-navy"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "register"
                  ? "bg-navy text-ivory shadow-sm"
                  : "text-ink/70 hover:text-navy"
              }`}
            >
              Create student ID
            </button>
          </div>

          <Card className="mt-4 p-6">
            <form onSubmit={onSubmit} className="space-y-4">
              {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

              {mode === "register" && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="reg-name">Full Name</Label>
                    <Input
                      id="reg-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Priya Sundaram"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-roll">Roll Number</Label>
                      <Input
                        id="reg-roll"
                        required
                        value={rollNumber}
                        onChange={(e) => setRollNumber(e.target.value)}
                        placeholder="e.g. CS24-103"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-class">Class</Label>
                      <Select
                        id="reg-class"
                        required
                        value={className}
                        onChange={(e) => setClassName(e.target.value as StudentClassName | "")}
                      >
                        <option value="">Select class...</option>
                        {AVAILABLE_CLASSES.map((cls) => (
                          <option key={cls} value={cls}>
                            {cls}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={mode === "login" ? "prof@demo.edu" : "student@demo.edu"}
                    className="pl-9"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={mode === "register" ? 6 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pl-9"
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" size="lg" loading={loading}>
                {mode === "login" ? "Sign in" : "Create Student Account"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </Card>

          {/* Quick demo access */}
          <div className="mt-6">
            <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <UserCheck className="h-3.5 w-3.5" />
              Quick Demo Accounts
            </div>
            <div className="grid gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                    performLogin(acc.email, acc.pass);
                  }}
                  className="flex items-center justify-between rounded-xl border border-stone bg-paper px-3.5 py-2.5 text-left transition-all duration-150 hover:border-champagne hover:bg-champagne/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
                >
                  <div>
                    <div className="text-xs font-semibold text-navy">{acc.name}</div>
                    <div className="text-[11px] text-ink/60">{acc.email}</div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                      acc.role === "Professor"
                        ? "bg-navy text-ivory"
                        : "border border-stone bg-ivory text-ink"
                    }`}
                  >
                    {acc.role}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
