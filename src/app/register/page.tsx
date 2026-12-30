"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { nextFromLocation } from "@/lib/safe-next";
import { CoinpaySignInButton } from "@/components/coinpay-sign-in";
import { ProfileFields } from "@profullstack/profile/react";
import type { ProfileField } from "@profullstack/profile";

// Email has its own input; the shared @profullstack/profile component renders
// the other five (first/last name required, the rest optional).
const PROFILE_FIELDS: ProfileField[] = ["first_name", "last_name", "company_domain", "job_title", "linkedin_url"];
type ProfileValues = Partial<Record<ProfileField, string | null>>;

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [profile, setProfile] = useState<ProfileValues>({});
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ProfileField, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);
  // Where to land after signup, e.g. /numbers when they came to rent a number.
  const [next, setNext] = useState("/inbox");
  // Set by /i/<code>: an invite gives both people store credit once this account is confirmed.
  const [invite, setInvite] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    setNext(nextFromLocation());
    const code = new URLSearchParams(window.location.search).get("invite");
    if (code && /^[A-Za-z0-9-]{4,40}$/.test(code)) setInvite(code);
  }, []);

  const renting = next.startsWith("/numbers");

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setFieldErrors({});

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      setLoading(false);
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      setLoading(false);
      return;
    }

    // Validate the profile fields on the server before creating the account.
    const fields = { ...Object.fromEntries(PROFILE_FIELDS.map((k) => [k, profile[k] ?? ""])), email };
    const check = await fetch("/api/auth/signup-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    })
      .then((r) => r.json())
      .catch(() => null);
    if (!check?.ok) {
      setFieldErrors(check?.errors ?? {});
      setError(check?.error ?? "Could not check your details. Try again.");
      setLoading(false);
      return;
    }
    const p = check.profile as ProfileValues;

    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback${
          next === "/inbox" ? "" : `?next=${encodeURIComponent(next)}`
        }`,
        // Also saved on /auth/callback if the call below never lands.
        // The invite rides along too, so it still counts when the link is opened in another browser.
        data: { ...Object.fromEntries(PROFILE_FIELDS.map((k) => [k, p[k] ?? null])), ...(invite ? { invite_code: invite } : {}) },
      },
    });

    // An already-registered address comes back with no identities: never
    // write a profile for it. Best effort; the account exists either way.
    if (!error && data.user && (data.user.identities?.length ?? 0) > 0) {
      await fetch("/api/auth/signup-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, user_id: data.user.id }),
      }).catch(() => null);
    }

    if (error) {
      setError(error.message);
      setLoading(false);
    } else if (!data.session) {
      // Email confirmation is required: no session until the link is clicked.
      setConfirmSent(true);
      setLoading(false);
    } else {
      router.push(next);
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="flex justify-center">
            <Logo
              imageClassName="h-20 w-auto"
              className="flex items-center gap-3"
              priority
            />
          </div>
          <p className="text-gray-400 mt-2">Create your account</p>
          {invite && (
            <p className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">
              You were invited. Confirm your email and you and your friend each get $2.50 of credit toward a rented number.
            </p>
          )}
          {renting && (
            <p className="text-sm text-gray-500 mt-2">
              You do not need an account to buy a number: <Link href="/#buy" className="underline">pay with just your email</Link>.
            </p>
          )}
        </div>

        {confirmSent ? (
          <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-4 text-green-400 text-sm text-center">
            Check your email for a confirmation link to finish creating your account.
            {renting && " The link brings you straight back to renting your number."}
          </div>
        ) : (
        <>
        <CoinpaySignInButton next={next} label="Sign up with CoinPay" />

        <form onSubmit={handleRegister} className="space-y-4">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3 text-red-400 text-sm">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-300 mb-1">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="you@example.com"
            />
          </div>

          <ProfileFields
            fields={PROFILE_FIELDS}
            idPrefix="register-"
            values={profile}
            onChange={setProfile}
            errors={fieldErrors}
          />

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-300 mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              pattern=".{8,}"
              title="Password must be at least 8 characters"
              className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="••••••••"
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-300 mb-1">
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg font-medium transition-colors"
          >
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>
        </>
        )}

        <p className="text-center text-sm text-gray-400">
          Already have an account?{" "}
          <Link
            href={next === "/inbox" ? "/login" : `/login?next=${encodeURIComponent(next)}`}
            className="text-blue-400 hover:text-blue-300"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
