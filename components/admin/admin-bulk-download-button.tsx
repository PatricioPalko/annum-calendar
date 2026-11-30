"use client";

import { Download, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../ui/button";
import { cn } from "@/lib/utils";

type AdminBulkDownloadButtonProps = {
  disabled?: boolean;
};

type DownloadResult = {
  tone: "info" | "warning" | "error";
  message: string;
};

function countHeader(response: Response, name: string) {
  const value = Number(response.headers.get(name) ?? 0);

  return Number.isFinite(value) ? value : 0;
}

function formatOrders(count: number) {
  if (count === 1) {
    return "1 objednávku";
  }

  return count >= 2 && count <= 4
    ? `${count} objednávky`
    : `${count} objednávok`;
}

function describeExport(response: Response): DownloadResult {
  const exported = countHeader(response, "X-Export-Exported");
  const skipped = countHeader(response, "X-Export-Skipped");
  const remaining = countHeader(response, "X-Export-Remaining");
  const parts = [`Stiahnuté: ${formatOrders(exported)}.`];

  if (skipped > 0) {
    parts.push(
      `${formatOrders(skipped)} sa nepodarilo pripraviť (chýbajúce alebo poškodené fotky). Ostávajú nestiahnuté, skúste ich stiahnuť jednotlivo.`,
    );
  }

  if (remaining > 0) {
    parts.push(
      `Zostáva ešte ${formatOrders(remaining)}, kliknite znova pre ďalší ZIP.`,
    );
  }

  return {
    tone: skipped > 0 ? "warning" : "info",
    message: parts.join(" "),
  };
}

export function AdminBulkDownloadButton({
  disabled = false,
}: AdminBulkDownloadButtonProps) {
  const router = useRouter();
  const [isDownloading, setIsDownloading] = useState(false);
  const [result, setResult] = useState<DownloadResult | null>(null);

  async function handleDownload() {
    setResult(null);

    try {
      setIsDownloading(true);

      const response = await fetch("/api/admin/orders/download-undownloaded");

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;

        setResult({
          tone: "error",
          message: body?.message ?? "ZIP sa nepodarilo pripraviť.",
        });
        return;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = "nestiahnute-objednavky.zip";
      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(url);

      setResult(describeExport(response));
      router.refresh();
    } catch {
      setResult({
        tone: "error",
        message: "ZIP sa nepodarilo stiahnuť. Skontrolujte pripojenie.",
      });
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5 sm:max-w-sm">
      <Button
        variant="secondary"
        size="sm"
        onClick={handleDownload}
        disabled={disabled || isDownloading}
        className="h-9 w-full gap-1.5 px-3 text-sm whitespace-nowrap sm:w-auto sm:self-end"
      >
        {isDownloading ? (
          <Loader2 className="size-4 shrink-0 animate-spin" />
        ) : (
          <Download className="size-4 shrink-0" />
        )}

        {isDownloading ? "Pripravujem ZIP..." : "Stiahnuť všetky nestiahnuté"}
      </Button>

      {result && (
        <p
          role={result.tone === "error" ? "alert" : "status"}
          className={cn(
            "text-xs font-semibold leading-5",
            result.tone === "info" && "text-[#3E0F28]/70",
            result.tone === "warning" && "text-amber-800",
            result.tone === "error" && "text-[#FC5A61]",
          )}
        >
          {result.message}
        </p>
      )}
    </div>
  );
}
