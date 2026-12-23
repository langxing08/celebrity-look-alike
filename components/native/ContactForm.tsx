"use client";

// The contact page's working surface: name, email and message, posted by the
// site's own code to the site's own Worker (POST /api/_site/contact), which
// stores the message in the site's D1 database. The status line reports what
// happened, next to the form. Every word comes from lib/ui-strings.ts.
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { UiStrings } from "@/lib/ui-strings";

type FieldErrors = { name?: string; email?: string; message?: string };

export default function ContactForm({ t, path }: { t: UiStrings; path: string }) {
  const [working, setWorking] = useState(false);
  const [outcome, setOutcome] = useState<"" | "success" | "error">("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});

  function validate(): FieldErrors {
    const next: FieldErrors = {};
    if (!name.trim()) next.name = t.cfRequired;
    if (!/^\S+@\S+$/.test(email.trim())) next.email = t.cfEmailInvalid;
    if (!message.trim()) next.message = t.cfMessageInvalid;
    return next;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = validate();
    setErrors(next);
    if (next.name || next.email || next.message) {
      setOutcome("");
      return;
    }
    setWorking(true);
    setOutcome("");
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), message: message.trim(), path }),
      });
      if (!response.ok) throw new Error(`status_${response.status}`);
      setOutcome("success");
      setName("");
      setEmail("");
      setMessage("");
    } catch {
      setOutcome("error");
    } finally {
      setWorking(false);
    }
  }

  const statusText = working ? t.cfSending : outcome === "success" ? t.cfSuccess : outcome === "error" ? t.cfError : "";

  return (
    <form
      className="cf-form"
      data-shipsite-contact
      data-capability="contact-message"
      data-operation="send"
      data-state={working ? "working" : outcome === "success" ? "result" : outcome === "error" ? "error" : "idle"}
      onSubmit={onSubmit}
      noValidate
    >
      <h2 className="cf-title" id="contact-form-title">{t.cfLegend}</h2>
      <div className="cf-field">
        <label htmlFor="cf-name">{t.cfName}</label>
        <input
          id="cf-name"
          name="name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t.cfNamePh}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "cf-name-error" : undefined}
        />
        {errors.name ? (
          <p className="cf-error" id="cf-name-error">{errors.name}</p>
        ) : null}
      </div>
      <div className="cf-field">
        <label htmlFor="cf-email">{t.cfEmail}</label>
        <input
          id="cf-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t.cfEmailPh}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "cf-email-error" : undefined}
        />
        {errors.email ? (
          <p className="cf-error" id="cf-email-error">{errors.email}</p>
        ) : null}
      </div>
      <div className="cf-field">
        <label htmlFor="cf-message">{t.cfMessage}</label>
        <textarea
          id="cf-message"
          name="message"
          rows={6}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={t.cfMessagePh}
          aria-invalid={errors.message ? true : undefined}
          aria-describedby={errors.message ? "cf-message-error" : undefined}
        />
        {errors.message ? (
          <p className="cf-error" id="cf-message-error">{errors.message}</p>
        ) : null}
      </div>
      <button className="ss-primary cf-send" type="submit" disabled={working} aria-busy={working}>
        {working ? t.cfSending : t.cfSend}
      </button>
      <p className="cf-status" data-shipsite-status role="status" aria-live="polite">
        {statusText}
      </p>
    </form>
  );
}
