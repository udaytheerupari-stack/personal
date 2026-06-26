import React, { useState } from "react";
import { supabase } from "./supabaseClient";
import { Activity, Mail, Lock, Loader2 } from "lucide-react";

export default function AuthScreen() {
  const [mode, setMode] = useState("signin"); // signin | signup
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null); // { type: 'error'|'success', text }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMessage({ type: "error", text: error.message });
    } else {
      const { error } = await supabase.auth.signUp({ email, password });
      if (error) {
        setMessage({ type: "error", text: error.message });
      } else {
        setMessage({
          type: "success",
          text: "Account created. Check your email to confirm, then sign in.",
        });
      }
    }
    setLoading(false);
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-brand-mark"><Activity size={20} strokeWidth={2.5} /></div>
          <div>
            <div className="auth-brand-title">APEX TERMINAL</div>
            <div className="auth-brand-sub">Performance Intelligence</div>
          </div>
        </div>

        <h1 className="auth-heading">{mode === "signin" ? "Sign in" : "Create your account"}</h1>
        <p className="auth-sub">
          {mode === "signin"
            ? "Your trades, strategies, and settings sync across every device."
            : "One account, synced everywhere you trade."}
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          <label className="auth-field">
            <span><Mail size={14} /> Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <label className="auth-field">
            <span><Lock size={14} /> Password</span>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
            />
          </label>

          {message && (
            <div className={`auth-message ${message.type}`}>{message.text}</div>
          )}

          <button type="submit" className="auth-submit" disabled={loading}>
            {loading ? <Loader2 size={16} className="spin" /> : mode === "signin" ? "Sign in" : "Sign up"}
          </button>
        </form>

        <button
          className="auth-switch"
          onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMessage(null); }}
        >
          {mode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
        </button>
      </div>

      <style>{AUTH_CSS}</style>
    </div>
  );
}

const AUTH_CSS = `
.auth-screen {
  min-height: 100vh;
  display: flex; align-items: center; justify-content: center;
  background: radial-gradient(ellipse at 20% 0%, #131c30 0%, #0a0e17 45%, #060911 100%);
  font-family: 'Inter', sans-serif;
  padding: 20px;
}
.auth-card {
  width: 100%; max-width: 380px;
  background: rgba(22,28,44,0.7);
  border: 1px solid rgba(124,144,184,0.18);
  border-radius: 18px;
  padding: 32px 28px;
  backdrop-filter: blur(14px);
}
.auth-brand { display: flex; align-items: center; gap: 10px; margin-bottom: 28px; }
.auth-brand-mark {
  width: 36px; height: 36px; border-radius: 10px;
  background: linear-gradient(135deg, #00D9C0, #7C5CFF);
  display: flex; align-items: center; justify-content: center; color: #051019;
}
.auth-brand-title { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 14px; color: #e7ecf6; letter-spacing: 0.03em; }
.auth-brand-sub { font-size: 10px; color: #5a6580; }
.auth-heading { font-family: 'Space Grotesk', sans-serif; font-size: 22px; font-weight: 700; color: #e7ecf6; margin: 0 0 6px; }
.auth-sub { font-size: 12.5px; color: #8b97b3; margin: 0 0 24px; line-height: 1.5; }
.auth-form { display: flex; flex-direction: column; gap: 14px; }
.auth-field { display: flex; flex-direction: column; gap: 6px; font-size: 11px; color: #8b97b3; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
.auth-field span { display: flex; align-items: center; gap: 6px; }
.auth-field input {
  background: rgba(6,10,18,0.55); border: 1px solid rgba(124,144,184,0.18);
  border-radius: 8px; padding: 10px 12px; color: #e7ecf6; font-size: 13px;
  font-family: 'Inter', sans-serif; outline: none;
}
.auth-field input:focus { border-color: #00D9C0; }
.auth-message { font-size: 12px; padding: 9px 11px; border-radius: 8px; }
.auth-message.error { background: rgba(255,92,92,0.1); border: 1px solid rgba(255,92,92,0.3); color: #ffb3b3; }
.auth-message.success { background: rgba(0,217,192,0.1); border: 1px solid rgba(0,217,192,0.3); color: #7fe8d8; }
.auth-submit {
  margin-top: 4px; padding: 11px; border-radius: 9px; border: none;
  background: linear-gradient(135deg, #00D9C0, #00b8a3); color: #04140f;
  font-weight: 700; font-size: 13px; cursor: pointer;
  display: flex; align-items: center; justify-content: center; gap: 8px;
}
.auth-submit:disabled { opacity: 0.6; cursor: not-allowed; }
.auth-switch {
  display: block; width: 100%; text-align: center; margin-top: 18px;
  background: none; border: none; color: #00D9C0; font-size: 12px; font-weight: 600; cursor: pointer;
}
.spin { animation: authspin 1s linear infinite; }
@keyframes authspin { to { transform: rotate(360deg); } }
`;
