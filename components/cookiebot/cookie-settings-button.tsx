"use client";

import { useState } from "react";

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

/**
 * Reopens the Cookiebot consent dialog so visitors can change their choice.
 * Always rendered: where Cookiebot is not running (development, a missing
 * Cookiebot ID, an ad blocker), the click explains that instead.
 */
export function CookieSettingsButton({
  className,
  children = "Nastavenia cookies",
}: CookieSettingsButtonProps) {
  const [isUnavailable, setIsUnavailable] = useState(false);

  function openCookieSettings() {
    if (typeof window.Cookiebot?.renew !== "function") {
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
          Nastavenia cookies sa teraz nepodarilo otvoriť. Ak používate
          blokovanie reklám, vypnite ho pre túto stránku a skúste to znova.
        </p>
      )}
    </>
  );
}
