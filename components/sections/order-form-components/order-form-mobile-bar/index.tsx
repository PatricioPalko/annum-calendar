"use client";

import {
  getCalendarPrice,
  type CalendarTypes,
  type QuantityOption,
} from "@/app/types/types";
import { getDeliveryPrice } from "@/helpers/delivery";
import {
  getDiscountAmount,
  type DiscountCode,
} from "@/helpers/discount-codes";
import { PriceWithVat } from "@/components/ui/price-with-vat";
import { Button } from "@/components/ui/button";
import type { OrderPhotoUploadProgress } from "@/lib/upload-order-photos";
import { Loader2 } from "lucide-react";

type OrderFormMobileBarProps = {
  type: CalendarTypes;
  quantityOption: QuantityOption;
  customQuantity?: number;
  appliedDiscount?: DiscountCode | null;
  isSubmitting: boolean;
  submitDisabled?: boolean;
  /** Set while photos upload after submit. */
  uploadProgress?: OrderPhotoUploadProgress | null;
};


export function OrderFormMobileBar({
  type,
  quantityOption,
  customQuantity,
  appliedDiscount = null,
  isSubmitting,
  submitDisabled = false,
  uploadProgress = null,
}: OrderFormMobileBarProps) {
  const price = getCalendarPrice({ type, quantityOption, customQuantity });
  const discount = getDiscountAmount(price.totalPrice, appliedDiscount);
  const deliveryPrice = getDeliveryPrice();
  const totalPrice =
    discount.finalPrice !== null ? discount.finalPrice + deliveryPrice : null;

  const uploadPercent =
    uploadProgress && uploadProgress.total > 0
      ? Math.round((uploadProgress.uploaded / uploadProgress.total) * 100)
      : null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#EAD6DE] bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(62,15,40,0.12)] backdrop-blur lg:hidden">
      {uploadPercent !== null && (
        <div aria-hidden className="absolute inset-x-0 top-0 h-1 bg-[#EAD6DE]/60">
          <div
            className="h-full bg-[#FC5A61] transition-[width] duration-300"
            style={{ width: `${uploadPercent}%` }}
          />
        </div>
      )}
      <div className="mx-auto flex max-w-7xl items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#FC5A61]">
            Celkom
          </p>
          <p className="truncate font-heading text-lg font-extrabold text-[#3E0F28] sm:text-xl">
            {totalPrice !== null ? (
              <PriceWithVat
                value={totalPrice}
                vatClassName="text-[0.55em] font-medium text-[#3E0F28]/45"
              />
            ) : (
              "Cena na mieru"
            )}
          </p>
        </div>

        <Button
          type="submit"
          form="order-form"
          size="lg"
          variant="lime"
          className="shrink-0 px-5"
          disabled={isSubmitting || submitDisabled}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              {uploadProgress
                ? `Nahrávam ${uploadProgress.uploaded}/${uploadProgress.total}`
                : "Dokončujem..."}
            </>
          ) : (
            "Dokončiť"
          )}
        </Button>
      </div>
    </div>
  );
}
