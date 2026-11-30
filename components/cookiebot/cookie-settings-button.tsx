"use client";

import { useState } from "react";

import { isCookiebotEnabled } from "@/lib/analytics";

type CookieSettingsButtonProps = {
  className?: string;
  children?: React.ReactNode;
};

declare global {
  interface Window {
    Cookiebot?: {
      renew: () => void;
      consent?: {
        statistics?: boolean;
      };
    };
  }
}

/** Reopens the Cookiebot consent dialog so visitors can change their choice. */
export function CookieSettingsButton({
  className,
  children = "Nastavenia cookies",
}: CookieSettingsButtonProps) {
  const [isUnavailable, setIsUnavailable] = useState(false);

  if (!isCookiebotEnabled()) {
    return null;
  }

  function openCookieSettings() {
    if (typeof window.Cookiebot?.renew !== "function") {
      // The Cookiebot script did not load (e.g. an ad blocker stopped it).
      setIsUnavailable(true);
      return;
    }

    setIsUnavailable(false);
    window.Cookiebot.renew();
  }

  return (
    <>
      <button
        type="button"
        onClick={openCookieSettings}
        aria-haspopup="dialog"
        className={className}
      >
        {children}
      </button>

      {isUnavailable && (
        <p
          role="status"
          className="max-w-xs text-xs font-medium leading-5 text-[#3E0F28]/70"
        >
          Nastavenia cookies sa nepodarilo otvoriť. Ak používate blokovanie
          reklám, vypnite ho pre túto stránku a skúste to znova.
        </p>
      )}
    </>
  );
}
