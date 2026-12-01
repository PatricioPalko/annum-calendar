import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        [
          "h-11 w-full min-w-0 rounded-md border border-[#EAD6DE] bg-white px-4 py-2.5",
          "text-base font-semibold text-[#3E0F28] shadow-sm transition-all duration-200 sm:text-sm",
          "placeholder:text-[#3E0F28]/40",
          "outline-none",
          "hover:border-[#FC5A61]/50 hover:bg-[#FFF7F4]",
          "focus-visible:border-[#FC5A61] focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[#FC5A61]/15",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-[#FFF7F4] disabled:text-[#3E0F28]/40 disabled:opacity-70",
          "aria-invalid:border-[#FC5A61] aria-invalid:bg-[#FFF7F4] aria-invalid:ring-4 aria-invalid:ring-[#FC5A61]/15",
          "file:mr-4 file:border-0 file:bg-transparent file:text-sm file:font-bold file:text-[#3E0F28]",
        ].join(" "),
        className,
      )}
      {...props}
    />
  );
}

export { Input };
