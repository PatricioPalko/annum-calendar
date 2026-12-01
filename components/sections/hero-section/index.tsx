import Image from "next/image";
import Link from "next/link";

import { SectionLink } from "@/components/sections/navigation/section-link";
import { Button } from "@/components/ui/button";
import { Heading, SectionLabel, Text } from "@/components/ui/typography";

const heroHighlights = [
  "Bez zložitého editora",
  "Vhodné ako vianočný darček",
] as const;

export function HeroSection() {
  return (
    <section className="relative mx-auto max-w-6xl py-4 sm:py-10">
      <div className="relative z-10 grid gap-8 md:grid-cols-[1.05fr_0.95fr] md:items-center lg:gap-12">
        <div className="relative">
          <SectionLabel>Kalendár spomienok</SectionLabel>

          <Heading
            as="h1"
            className="mt-3 max-w-xl md:text-5xl md:leading-[1.02] lg:text-7xl lg:leading-[0.98]"
          >
            Vaše momenty
            <span className="relative mt-1 block pb-3 text-secondary sm:pb-4">
              po celý rok.
              <span
                className="pointer-events-none absolute left-0 top-[88%] block w-[11.5rem] sm:w-[15rem] lg:w-[18rem]"
                aria-hidden
              >
                <Image
                  src="/line.svg"
                  alt=""
                  width={280}
                  height={16}
                  className="h-auto w-full"
                />
              </span>
            </span>
          </Heading>

          <Text variant="lead" className="mt-6 max-w-lg text-primary/80">
            Personalizovaný A3 fotokalendár z Vašich fotiek. Premeňte chvíle,
            ku ktorým sa radi vraciate, na kalendár spomienok — bez zložitého
            editora.
          </Text>

          <ul className="mt-6 space-y-2.5">
            {heroHighlights.map((item) => (
              <li
                key={item}
                className="flex items-center gap-3 text-sm font-semibold text-primary/75"
              >
                <span
                  className="size-1.5 shrink-0 rounded-full bg-secondary"
                  aria-hidden
                />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap gap-3">
            <Button variant="lime" size="lg" asChild>
              <Link href="/objednavka">Vytvoriť spomienky</Link>
            </Button>

            <Button variant="secondary" size="lg" asChild>
              <SectionLink sectionId="ako-to-funguje">
                Ako to prebieha
              </SectionLink>
            </Button>
          </div>
        </div>

        <div className="relative mx-auto w-2/3 max-w-xs md:w-full md:max-w-none lg:pt-4">
          <Image
            src="/hero1.webp"
            alt="Personalizovaný A3 fotokalendár z vlastných fotiek"
            width={800}
            height={1000}
            priority
            sizes="(min-width: 1024px) 540px, (min-width: 768px) 45vw, 66vw"
            className="aspect-4/5 w-full object-contain object-center"
          />
        </div>
      </div>
    </section>
  );
}
